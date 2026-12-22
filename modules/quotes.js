/* ==========================================================================
   Quotes module — build, approve, send and close out quotes
   Routes: #quotes and #quotes--<id> share one master-detail screen (list left,
           quote right, edited in place) · #quotes--new--<rfqId> · #quotes--<id>--edit (alias)
   Ported from "OnePort CRM Deals" (quote document, charges, terms, deal strip)
   and the OnePort365 customer portal (quote list, accept / decline, shipment
   on acceptance), plus the RFQ & Quotes UAT cases (margin, currency, validity,
   revisions, expiry, locking, CSV export).
   ========================================================================== */
(function(){
const D = OP.data, esc = OP.esc, I = OP.icon;

const MARGIN_MIN = 0.15, GP_MIN_USD = 500;            // CEO exception only below the floor: overall margin under 15% OR overall GP under $500 (margin on sell)
const FLOOR = MARGIN_MIN;                              // meter marker
const mOf = c => +c.sell > 0 && c.cost !== '' && c.cost != null ? (+c.sell - +c.cost) / +c.sell : null;
const sellFor = (cost, m) => m < 1 ? r2(+cost / (1 - m)) : '';
/* the margin to show: the one typed and saved on the line, else worked out from cost and sell */
const mShown = c => c.margin !== '' && c.margin != null && isFinite(c.margin) ? +c.margin : mOf(c);
const tooManyDp = v => /\.\d{3,}$/.test(String(v).trim());
/* V2-3840: margin 0% up to (not including) 100%, at most 2 decimals; a sell price below cost would be a negative margin.
   100% only arises from a cost of 0 with a sell price typed, so a typed margin must be below 100%. */
const marginErr = v => +v < 0 ? "Margin can't be negative" : +v >= 100 ? 'Margin must be below 100%' : tooManyDp(v) ? 'Use at most 2 decimal places' : '';
const sellErr = (v, cost) => tooManyDp(v) ? 'Use at most 2 decimal places' : cost === '' || cost == null ? '' : +v < +cost ? "Margin can't be negative" : '';
const FX = { USD:1, EUR:0.92, GBP:0.79 };              // per 1 USD; NGN comes from the quote's own rate
const DEFAULT_FX = 1550;
const BASES = ['Per container','Per BL','Per shipment','Per kg','Per CBM','Per unit','Per truck','Per day','Minimum'];
const CURS = ['USD','NGN','EUR','GBP'];
const PRESETS = [['Ocean freight','Per container'],['Air freight','Per kg'],['Terminal handling (THC)','Per container'],['Documentation fee','Per BL'],['Customs clearance','Per BL'],
  ['Haulage to warehouse','Per container'],['Cargo insurance','Per shipment'],['Carbon levy','Per container'],['Pickup at origin','Per shipment'],['NAFDAC permit','Per container'],['Screening & handling','Per shipment'],['Port charges','Per unit']];
const STATUS_CHIP = { Draft:['Draft','grey'], Ready:['Ready','lime'], Sent:['Awaiting Customer Decision','gold'], Accepted:['Accepted','green'], Declined:['Declined','red'], Expired:['Expired','red'] };
const DECLINE_REASONS = ['Price too high','Transit time too long','Chose another forwarder','No longer needed','Other'];
const TERMS = [
  'All documents related to clearing shipments are to be provided by the CLIENT where we do not handle documentation.',
  'CLIENT to ensure that all the details are correct and in order.',
  'CLIENT ensures that all permits required for the importation of their commodity are provided and valid at the time of import.',
  'The goods imported are the same as the goods declared on all documents provided.',
  'CLIENT to ensure timely payment of duty.',
  'CLIENT to offload SERVICE PROVIDER\'s trucks within 24 hours of arrival at facility; truck demurrage of ₦30,000 per day applies for delays.',
  'CLIENT to provide the delivery address accurately on the DATASHEET.',
  'Any force majeure, incident or accident will be notified to the CLIENT and necessary solutions will be provided.',
  'The count of days halts where we have to resolve queries or incomplete documentation.',
  'For NAFDAC regulated items, CLIENT to provide samples within 24 hours of discharge for 2nd stamping to effect full release.',
  'For chemicals requiring EUC certificates, CLIENT to provide certificates ahead of customs clearing.',
  'All shipments from China and India must be accompanied by laboratory stamped CRIA.',
];
const DEFAULT_TERMS = 'Rates valid for cargo loaded within validity. Subject to space and equipment availability. Local charges at destination as per carrier tariff.';

/* ---------- helpers ---------- */
const svcKind = s => /LCL/.test(s) ? 'lcl' : /Air/.test(s) ? 'air' : /Haulage/.test(s) ? 'haul' : /Customs/.test(s) ? 'customs' : /Ro-Ro/.test(s) ? 'roro' : 'fcl';
const short = p => String(p||'').replace(/\s*\(.*$/, '').trim() || '—';
const code = p => (/\(([A-Z]{3,5})\)/.exec(p||'')||[])[1] || '';
const nowIso = () => { const n = new Date(); return OP.fmt.iso(OP.TODAY) + 'T' + String(n.getHours()).padStart(2,'0') + ':' + String(n.getMinutes()).padStart(2,'0'); };
const userName = id => OP.user(id)?.name || (id && OP.persona?.()?.user?.id === id ? OP.persona().user.name : '—');
const companyName = id => OP.company(id)?.name || '—';
const fm = (n, cur) => OP.fmt.money(Math.round((+n||0)*100)/100, cur, { decimals:2 });
const pct = m => m == null || !isFinite(m) ? '—' : (m*100).toFixed(1) + '%';
const r2 = n => Math.round((+n||0)*100)/100;
const addDays = (d, n) => { const x = new Date(OP.fmt.toDate(d instanceof Date ? d : String(d).slice(0,10))); x.setDate(x.getDate()+n); return OP.fmt.iso(x); };
const no = what => `Your role can't ${what}`;
const dis = (ok, what) => ok ? '' : `disabled title="${esc(no(what))}"`;
const canBuild = () => OP.can('quotes.create');
const canApprove = () => OP.can('quotes.approve');
const meId = () => OP.me()?.id || D.currentUserId;
const isCust = () => !!OP.isCustomer?.();
const isException = q => q.approval?.status === 'Pending' ? q.approval.kind === 'margin' : totals(q).below;
const approvePerm = q => isException(q) ? 'quotes.approveMargin' : 'quotes.approve';
const canApproveQ = q => OP.can(approvePerm(q));
const waitingOn = q => isException(q) ? 'CEO' : 'Head of Commercial';
const canExpire = () => OP.can('quotes.create') || OP.can('quotes.send');
const routeOf = r => r ? (svcKind(r.service)==='haul' && r.haulage ? `${short(r.haulage.pickup)} → ${short(r.haulage.delivery)}` : `${short(r.origin)} → ${short(r.destination)}`) : '—';

function rate(cur, q){ return cur === 'NGN' ? (+q.fx || +OP.data.fxNGNperUSD || DEFAULT_FX) : (FX[cur] || 1); }
function conv(amount, from, q){ return from === q.currency ? amount : amount / rate(from, q) * rate(q.currency, q); }
function totals(q){
  let cost = 0, sell = 0, low = null; const curs = new Set();
  (q.charges||[]).forEach(c => {
    const cur = c.cur || q.currency; curs.add(cur);
    cost += conv((+c.cost||0)*(+c.qty||0), cur, q); sell += conv((+c.sell||0)*(+c.qty||0), cur, q);
    const m = mOf(c);
    if (m != null && (!low || m < low.m)) low = { m, desc:c.desc };
  });
  const discount = +q.discount || 0, total = sell - discount, profit = total - cost;
  const margin = total > 0 ? profit / total : null;
  // gate on the overall summary only: CEO exception if margin under 15% or GP under $500 (GP converted to USD at the quote's rate)
  const gpUsd = conv(profit, q.currency, { ...q, currency:'USD' });
  const lowM = margin != null && margin < MARGIN_MIN - 5e-5, lowGp = gpUsd < GP_MIN_USD - 1e-6;
  const below = (q.charges||[]).length > 0 && sell > 0 && (lowM || lowGp);
  const gpTxt = q.currency === 'USD' ? `GP ${fm(profit,'USD')}` : `GP ${fm(profit, q.currency)} (≈ ${fm(gpUsd,'USD')})`;
  const reason = !below ? '' : [lowM ? `margin ${pct(margin)} < ${MARGIN_MIN*100}%` : '', lowGp ? `${gpTxt} < $${GP_MIN_USD}` : ''].filter(Boolean).join(' and ');
  const bySection = {}; (q.charges||[]).forEach(c => { const s = c.section || 'Other Charges', b = bySection[s] = bySection[s] || { cost:0, sell:0 }; b.cost += conv((+c.cost||0)*(+c.qty||0), c.cur || q.currency, q); b.sell += conv((+c.sell||0)*(+c.qty||0), c.cur || q.currency, q); });
  return { cost, sell, discount, total, profit, margin, low, below, reason, gpUsd, bySection, mixed: [...curs].some(c => c !== q.currency) };
}
const validUntil = q => q.validUntil || addDays(q.issued, q.validDays || 7);
const lapsed = q => ['Draft','Ready','Sent'].includes(q.status) && validUntil(q) < OP.fmt.iso(OP.TODAY);
const needsApproval = q => q.approval && q.approval.status === 'Pending';
function chip(q){
  if (q.status === 'Draft' && needsApproval(q)) return `<span class="qt-chips">${OP.chip('Pending approval','gold','clock')}${OP.chip('Draft','grey')}</span>`;
  if (q.status === 'Draft' && q.approval?.status === 'Rejected') return OP.chip('Approval rejected','red');
  const [l,k] = STATUS_CHIP[q.status] || [q.status,'grey']; return OP.chip(l,k);
}
const statusLabel = q => q.status === 'Draft' && needsApproval(q) ? 'Pending approval' : (STATUS_CHIP[q.status]?.[0] || q.status);
const sig = q => JSON.stringify((q.charges||[]).map(c => [c.desc,c.qty,c.cost,c.sell,c.cur])) + '|' + (q.discount||0) + '|' + q.currency;
const hist = (q, text, by = meId()) => (q.history = q.history || []).push({ at: nowIso(), by, text });

/* ---------- demo seed for the approval / customer flow ---------- */
(function seedQuotes(){
  const q17 = D.quotes.find(q => q.id === 'Q-26-11-017');   // Manuchar: out with the customer, so the customer persona can act on it
  if (q17 && q17.status === 'Ready') Object.assign(q17, { status:'Sent', issued:'2026-11-27T10:00', sentAt:'2026-11-27T10:00', validUntil:'2026-12-05', validDays:8, followUp:'2026-12-01',
    approval:{ status:'Approved', kind:'normal', by:'u-ka', decidedAt:'2026-11-27T09:40', requestedBy:'u-ea', at:'2026-11-27T09:10' } });
  const q23 = D.quotes.find(q => q.id === 'Q-26-11-023');   // the margin gate now runs on the overall summary: keep this demo quote below the floor
  if (q23) { const oc = q23.charges.find(c => /ocean/i.test(c.desc)); if (oc) { oc.margin = .05; oc.sell = Math.round(oc.cost / .95); } }
  const r20 = D.rfqs.find(r => r.id === 'RFQ-26-11-020');   // a normal (Head of Commercial) approval waiting in the queue
  if (r20 && !D.quotes.some(q => q.id === 'Q-26-11-019')) {
    D.quotes.push({ id:'Q-26-11-019', rfqId:r20.id, dealId:r20.dealId, companyId:r20.companyId, ownerId:r20.ownerId, preparedById:'u-ea', status:'Draft', issued:'2026-11-28T10:20', validDays:7, validUntil:'2026-12-05', currency:'USD',
      sections:['Haulage','Other Charges'],
      charges:[{ section:'Haulage', desc:'Apapa → Agbara haulage 40FT', basis:'Per truck', unit:'TRK', qty:2, cost:600, margin:.3333, sell:900, cur:'USD', carrier:'OnePort Haulage', route:'Apapa → Agbara', transit:'1 day', comment:'' },
               { section:'Other Charges', desc:'Escort & security', basis:'Per truck', unit:'TRK', qty:2, cost:150, margin:.25, sell:200, cur:'USD', comment:'' }],
      terms:'Rates valid for cargo loaded within validity. Subject to space and equipment availability. Local charges at destination as per carrier tariff.', carrier:'OnePort Haulage', transit:'1 day',
      approval:{ status:'Pending', kind:'normal', requestedBy:'u-ea', at:'2026-11-28T10:25' } });
    r20.quoteIds = r20.quoteIds || []; r20.quoteIds.push('Q-26-11-019'); if (r20.status === 'New') { r20.status = 'Pricing'; r20.pricingOwnerId = r20.pricingOwnerId || 'u-ea'; }
    const d = D.deals.find(x => x.id === r20.dealId); if (d) { d.quoteIds = d.quoteIds || []; d.quoteIds.push('Q-26-11-019'); }
  }
  const r15 = D.rfqs.find(r => r.id === 'RFQ-26-11-015');   // Manuchar: approved and Ready, so Sales can send it live to the customer persona
  if (r15 && !D.quotes.some(q => q.id === 'Q-26-11-018')) {
    D.quotes.push({ id:'Q-26-11-018', rfqId:r15.id, dealId:r15.dealId, companyId:r15.companyId, ownerId:r15.ownerId, preparedById:'u-ea', status:'Ready', issued:'2026-11-28T12:00', validDays:12, validUntil:'2026-12-10', currency:'USD',
      sections:['Ocean Freight','Other Charges'],
      charges:[{ section:'Ocean Freight', desc:'Maersk ocean freight 20FT', basis:'Per container', unit:'20FT', qty:3, cost:1850, margin:.1591, sell:2200, cur:'USD', carrier:'Maersk', route:'DKAAR → NGAPP', transit:'21 days', comment:'' },
               { section:'Other Charges', desc:'Customs clearance', basis:'Per BL', unit:'BL', qty:1, cost:380, margin:.1739, sell:460, cur:'USD', comment:'' }],
      terms:'Rates valid for cargo loaded within validity. Subject to space and equipment availability. Local charges at destination as per carrier tariff.', carrier:'Maersk', transit:'21 days',
      approval:{ status:'Approved', kind:'normal', by:'u-ka', decidedAt:'2026-11-28T15:30', requestedBy:'u-ea', at:'2026-11-28T12:05' } });
    r15.quoteIds = r15.quoteIds || []; r15.quoteIds.push('Q-26-11-018');
    const d = D.deals.find(x => x.id === r15.dealId); if (d) { d.quoteIds = d.quoteIds || []; d.quoteIds.push('Q-26-11-018'); }
  }
  const r22 = D.rfqs.find(r => r.id === 'RFQ-26-11-022');
  if (r22 && !D.quotes.some(q => q.id === 'Q-26-11-022')) {   // approved and ready for Sales to send
    D.quotes.push({ id:'Q-26-11-022', rfqId:r22.id, dealId:r22.dealId, companyId:r22.companyId, ownerId:r22.ownerId, preparedById:'u-se', status:'Ready', issued:'2026-11-27T15:10', validDays:9, validUntil:'2026-12-06', currency:'USD',
      charges:[{ desc:'Air freight', basis:'Per kg', qty:410, cost:3.4, margin:.16, sell:4.05, cur:'USD' }, { desc:'Screening & handling', basis:'Per shipment', qty:1, cost:150, margin:.2, sell:187.5, cur:'USD' }],
      terms:'Rates valid for cargo loaded within validity. Subject to space and equipment availability. Local charges at destination as per carrier tariff.', carrier:'Air France Cargo', transit:'3 days',
      approval:{ status:'Approved', kind:'normal', by:'u-ka', decidedAt:'2026-11-28T09:30', requestedBy:'u-se', at:'2026-11-27T15:12' } });
    r22.quoteIds = r22.quoteIds || []; r22.quoteIds.push('Q-26-11-022');
    const d = D.deals.find(x => x.id === r22.dealId); if (d) { d.quoteIds = d.quoteIds || []; d.quoteIds.push('Q-26-11-022'); }
  }
})();

/* ---------- enrich shared records (runs before OP.boot) ---------- */
D.quotes.forEach(q => {
  q.version = q.version || 1; q.fx = q.fx || DEFAULT_FX; q.discount = q.discount || 0; q.versions = q.versions || [];
  q.freeDays = q.freeDays ?? (q.carrier ? 7 : null);
  q.charges.forEach(c => { c.cur = c.cur || q.currency; });
  if (q.belowMargin && !q.approval) q.approval = { status:'Pending', kind:'margin', requestedBy: q.preparedById, at: q.issued };
  if (!q.history) {
    q.history = [{ at:q.issued, by:q.preparedById, text:`Quote created from ${q.rfqId}` }];
    if (q.approval?.status === 'Pending') q.history.push({ at:q.issued, by:q.preparedById, text: q.approval.kind === 'margin' ? 'Submitted for approval: CEO exception approval required (margin under 15% or GP under $500)' : 'Submitted for approval' });
    if (q.approval?.status === 'Approved') q.history.push({ at:q.approval.decidedAt, by:q.approval.by, text:'Approved: ready to send' });
    if (['Sent','Accepted','Declined'].includes(q.status)) { q.sentAt = q.sentAt || q.issued; q.history.push({ at:q.issued, by:q.ownerId, text:`Sent to ${OP.contact(OP.rfq(q.rfqId)?.contactId)?.name || 'customer'}` }); }
    if (q.status === 'Accepted') q.history.push({ at:q.acceptedAt || q.issued, by:q.ownerId, text:'Customer accepted the quote' });
    if (q.status === 'Expired') q.history.push({ at:addDays(q.issued, q.validDays||7), by:null, text:'Quote expired without a response' });
  }
  if (q.approval?.status === 'Approved' && !q.approvedSig) q.approvedSig = sig(q);
  if (q.status === 'Accepted' && !q.shipmentId) { const s = D.shipments.find(x => x.quoteId === q.id); if (s) q.shipmentId = s.id; }
});

const ui = { q:'', tab:'all', owner:'', cur:'', scroll:0, searchOpen:false };

function nextQuoteId(){
  const t = OP.TODAY, pre = `Q-${String(t.getFullYear()).slice(2)}-${String(t.getMonth()+1).padStart(2,'0')}-`;
  return pre + String(Math.max(0, ...D.quotes.map(q => +String(q.id).slice(-3) || 0)) + 1).padStart(3,'0');
}
function nextShipmentId(mode, branch){
  if (typeof OP.nextShipmentId === 'function') return OP.nextShipmentId({ mode, branch: branch || 'Lagos', date: OP.TODAY });
  return 'Z' + (/import/i.test(mode)?'I':'E') + 'LOS' + OP.fmt.iso(OP.TODAY).slice(2,7).replace('-','') + String(D.shipments.length + 1).padStart(4,'0');
}
function denied(el){
  el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('lock',24)}</div><h3>You don't have access to Quotes</h3><p>Your role (${esc(OP.me()?.role||'')}) can't view quotes. Ask a Super Admin to update your role in <a class="link" href="${OP.link('users','roles')}">User Management</a>.</p></div></div>`;
}
function notFound(el, id, what='Quote'){
  OP.setCrumbs([{label:'Quotes', href:OP.link('quotes')}, {label:id}]);
  el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('quote',24)}</div><h3>${what} ${esc(id)} not found</h3><p>It may have been removed or the link is wrong.</p><a class="btn btn-dark" href="${OP.link('quotes')}">Back to Quotes</a></div></div>`;
}

/* ======================================================================
   LIST

/* ======================================================================
   MASTER–DETAIL  (#quotes, #quotes--<id>, #quotes--new--<rfqId>)
   Left: ALL QUOTES list with status tabs. Right: the quote itself, edited in place.
   ====================================================================== */
const CUST_TABS = [['all','All'],['Sent','Awaiting your decision'],['Accepted','Accepted'],['Declined','Declined']];
const custVisible = q => q.companyId === OP.me()?.companyId && ['Sent','Accepted','Declined'].includes(q.status);
const TABS = [['all','All'],['Draft','Draft'],['approval','Pending approval'],['Ready','Ready'],['Sent','Sent'],['Accepted','Accepted'],['Declined','Declined'],['Expired','Expired']];
function matches(q, t){ if (!t || t === 'all') return true; if (t === 'approval') return q.status === 'Draft' && needsApproval(q); if (t === 'Draft') return q.status === 'Draft' && !needsApproval(q); return q.status === t; }
function baseFiltered(){
  const s = ui.q.trim().toLowerCase();
  return D.quotes.filter(q => {
    if (isCust() && !custVisible(q)) return false;
    if (ui.owner && q.preparedById !== ui.owner && q.ownerId !== ui.owner) return false;
    if (ui.cur && q.currency !== ui.cur) return false;
    if (!s) return true;
    const r = OP.rfq(q.rfqId);
    return [q.id, q.rfqId, q.dealId, companyName(q.companyId), r?.service, r?.origin, r?.destination, q.carrier, userName(q.preparedById), userName(q.ownerId)].join(' ').toLowerCase().includes(s);
  }).sort((a,b) => String(b.issued).localeCompare(String(a.issued)) || String(b.id).localeCompare(String(a.id)));
}
const filtered = () => baseFiltered().filter(q => matches(q, ui.tab));
const svcLine = s => String(s||'').replace(/^Ocean Freight (FCL|LCL|Ro-Ro)$/, 'Ocean Freight · $1');
const longPlace = p => String(p||'').replace(/\s*\([^)]*\)/, '').trim();
const routeLong = r => r ? `${longPlace(r.origin) || '—'} → ${longPlace(r.destination) || '—'}` : '—';
const SECTIONS = ['Ocean Freight','Air Freight','Origin Charges','Haulage','Other Charges'];
const SEC_DEF = { 'Ocean Freight':['Ocean freight','Per container'], 'Air Freight':['Air freight','Per kg'], 'Origin Charges':['','Per BL'], 'Haulage':['Haulage to warehouse','Per container'], 'Other Charges':['','Per shipment'] };
const sectionOf = d => /ro-ro|ocean|sea freight|lcl freight/i.test(d) ? 'Ocean Freight' : /air freight/i.test(d) ? 'Air Freight' : /haulage|truck/i.test(d) ? 'Haulage' : /thc|terminal|documentation|origin|screening|carbon|pickup|port charges/i.test(d) ? 'Origin Charges' : 'Other Charges';
const sectionsOf = w => SECTIONS.filter(s => (w.sections||[]).includes(s) || (w.charges||[]).some(c => c.section === s));
const defaultSections = r => { const k = svcKind(r?.service||''); return k === 'air' ? ['Air Freight','Origin Charges'] : k === 'haul' ? ['Haulage'] : k === 'customs' ? ['Other Charges'] : ['Ocean Freight','Origin Charges']; };
D.quotes.forEach(q => { q.charges.forEach(c => { c.section = c.section || sectionOf(c.desc); }); q.sections = q.sections || sectionsOf(q); q.termsList = q.termsList || TERMS.slice(); });

function exportCsv(list){
  if (!list.length) return OP.toast('Nothing to export: no quotes match the filters', 'error');
  const q = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
  const head = ['Quote','Version','Customer','RFQ','Deal','Status','Currency','Total','Cost','Margin %','Valid until','Carrier','Prepared by','Issued'];
  const rows = list.map(x => { const t = totals(x); return [x.id, x.version, companyName(x.companyId), x.rfqId, x.dealId, statusLabel(x), x.currency, t.total.toFixed(2), t.cost.toFixed(2), t.margin==null?'':(t.margin*100).toFixed(1), validUntil(x), x.carrier||'', userName(x.preparedById), OP.fmt.date(x.issued)].map(q).join(','); });
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([[head.map(q).join(','), ...rows].join('\n')], {type:'text/csv'})); a.download = `quotes-${OP.fmt.iso(OP.TODAY)}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); } catch(e) {}
  OP.toast(`Exported ${list.length} quote${list.length===1?'':'s'} to CSV`);
}
function newQuoteModal(){
  if (!canBuild()) return OP.toast(no('build quotes'), 'error');
  const open = D.rfqs.filter(r => ['New','Pricing','Quoted'].includes(r.status)).sort((a,b) => String(b.created).localeCompare(String(a.created)));
  OP.modal({ title:'New quote', sub:'Pick the RFQ to price. Customer, route and cargo are copied from it.',
    body:`<div class="field"><label for="nq-r">RFQ <span class="req">*</span></label><select class="select" id="nq-r">${OP.options(open.map(r=>({value:r.id,label:`${r.id} · ${companyName(r.companyId)} · ${routeOf(r)}`})), '', 'Select an RFQ')}</select>
      <span class="hint">Only RFQs that are New, In pricing or Quoted are listed. To raise a new request, <a class="link" href="${OP.link('rfq','new')}">create an RFQ</a>.</span></div>`,
    actions:[{label:'Cancel'},{label:'Build quote', kind:'dark', onClick:(close, root) => { const v = root.querySelector('#nq-r').value; if (!v) { root.querySelector('.field').classList.add('err'); return false; } close(); OP.go('quotes','new',v); }}]});
}
function filterModal(){
  const people = D.users.filter(u => D.quotes.some(q => q.preparedById === u.id || q.ownerId === u.id));
  OP.modal({ title:'Filter quotes', body:`<div class="stack">
      <div class="field"><label for="qf-o">Owner or preparer</label><select class="select" id="qf-o">${OP.options(people.map(u=>({value:u.id,label:u.name})), ui.owner, 'Anyone')}</select></div>
      <div class="field"><label for="qf-c">Currency</label><select class="select" id="qf-c">${OP.options(CURS, ui.cur, 'Any currency')}</select></div></div>`,
    actions:[{label:'Export CSV', kind:'outline', icon:'download', onClick:() => { exportCsv(filtered()); return false; }},{label:'Clear', onClick:(close) => { ui.owner = ''; ui.cur = ''; close(); OP.refresh(); }},{label:'Apply filters', kind:'dark', onClick:(close, root) => { ui.owner = root.querySelector('#qf-o').value; ui.cur = root.querySelector('#qf-c').value; close(); OP.refresh(); }}]});
}

function master(el, sel){
  if (!OP.can('quotes.view')) return denied(el);
  if (isCust()) { if (!CUST_TABS.some(t => t[0] === ui.tab)) ui.tab = 'all'; ui.owner = ''; ui.cur = ''; if (sel?.rfq) sel = null; }
  else if (!TABS.some(t => t[0] === ui.tab)) ui.tab = 'all';
  const explicit = !!sel;
  if (sel?.q) { OP.setCrumbs([{label:'Quotes', href:OP.link('quotes')}, {label:sel.q.id}]); document.title = sel.q.id + ' · Quotes · OnePort 365 Backoffice'; }
  if (sel?.rfq) OP.setCrumbs([{label:'Quotes', href:OP.link('quotes')}, {label:`New quote · ${sel.rfq.id}`}]);
  el.innerHTML = `<div class="qt qt-md ${explicit?'qt-has':''}"><aside class="card qt-lp" aria-label="All quotes"></aside><section class="card qt-rp"></section></div>`;
  const lp = el.querySelector('.qt-lp'), rp = el.querySelector('.qt-rp');
  const activeId = sel?.q?.id || (sel?.rfq ? null : filtered()[0]?.id);
  paintList(lp, activeId);
  if (sel?.rfq) return pane(rp, null, sel.rfq);
  if (sel?.q && isCust() && !custVisible(sel.q)) { rp.innerHTML = `<div class="empty"><div class="e-ico">${I('lock',24)}</div><h3>This quote isn't available</h3><p>It may not have been sent to you yet. Ask your OnePort365 account manager for the quote link.</p></div>`; return; }
  const q = sel?.q || OP.quote(activeId);
  if (q) pane(rp, q, OP.rfq(q.rfqId) || {});
  else rp.innerHTML = `<div class="empty"><div class="e-ico">${I('quote',24)}</div><h3>No quote selected</h3><p>${isCust() ? 'Quotes sent to you appear here.' : 'Pick a quote from the list, or build a new one from an RFQ.'}</p></div>`;
}

function paintList(lp, activeId){
  const base = baseFiltered(), list = base.filter(q => matches(q, ui.tab)), nf = (ui.owner?1:0) + (ui.cur?1:0);
  lp.innerHTML = `<div class="qt-lh"><span class="qt-cap">All quotes</span>
      <button class="btn btn-outline btn-xs btn-icon ${ui.searchOpen||ui.q?'on':''}" id="qt-sbtn" aria-label="Search quotes">${I('search',14)}</button>
      ${isCust() ? '' : `<button class="btn btn-outline btn-xs" id="qt-fbtn">${I('filter',13)}Filter${nf?` <span class="count-badge">${nf}</span>`:''}</button>
      <button class="btn btn-primary btn-xs" id="qt-new" ${dis(canBuild(),'build quotes')}>${I('plus',13)}New</button>`}</div>
    <div class="qt-ls" ${ui.searchOpen||ui.q?'':'hidden'}><label class="search">${I('search',15)}<input class="input" id="qt-q" placeholder="Quote, RFQ, customer, carrier…" value="${esc(ui.q)}" aria-label="Search quotes"></label></div>
    <div class="qt-tabs" role="tablist">${(isCust() ? CUST_TABS : TABS).map(([k,l]) => `<button class="qt-tab ${ui.tab===k?'on':''}" data-t="${k}" role="tab" aria-selected="${ui.tab===k}">${l} (${base.filter(q=>matches(q,k)).length})</button>`).join('')}</div>
    <div class="qt-shw">Showing ${list.length} of ${D.quotes.length} quotes</div>
    <div class="qt-cards">${list.length ? list.map(q => { const r = OP.rfq(q.rfqId);
      return `<a class="qt-card ${q.id===activeId?'on':''}" href="${OP.link('quotes',q.id)}" data-id="${q.id}">
        <span class="qt-card-a"><b>${q.id}</b>${chip(q)}</span>
        <span class="qt-card-c">${esc(companyName(q.companyId))}</span>
        <span class="qt-card-s">${esc(svcLine(r?.service))}</span>
        <span class="qt-card-r">${esc(routeLong(r))}</span>
        <span class="qt-card-d">${String(q.issued).slice(0,10)}</span></a>`; }).join('')
      : `<div class="empty qt-lempty"><p>No quotes in this view.</p>${ui.q||nf?'<button class="link" id="qt-clr">Clear search and filters</button>':''}</div>`}</div>`;
  const $ = s => lp.querySelector(s);
  const cards = $('.qt-cards');
  cards.scrollTop = ui.scroll || 0;
  const on = lp.querySelector('.qt-card.on'); if (on && (on.offsetTop < cards.scrollTop || on.offsetTop > cards.scrollTop + cards.clientHeight - 60)) cards.scrollTop = Math.max(0, on.offsetTop - cards.offsetTop - 8);
  OP.qsa('.qt-card', lp).forEach(a => a.addEventListener('click', () => { ui.scroll = cards.scrollTop; }));
  $('#qt-sbtn').onclick = () => { ui.searchOpen = !ui.searchOpen; const box = $('.qt-ls'); box.hidden = !ui.searchOpen && !ui.q; if (!box.hidden) $('#qt-q').focus(); };
  $('#qt-q').addEventListener('input', OP.debounce(e => { ui.q = e.target.value; ui.searchOpen = true; ui.scroll = 0; paintList(lp, activeId); const i = lp.querySelector('#qt-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 160));
  if ($('#qt-fbtn')) { $('#qt-fbtn').onclick = filterModal; $('#qt-new').onclick = newQuoteModal; }
  OP.qsa('.qt-tab', lp).forEach(b => b.onclick = () => { ui.tab = b.dataset.t; ui.scroll = 0; paintList(lp, activeId); });
  const clr = $('#qt-clr'); if (clr) clr.onclick = () => { ui.q = ''; ui.owner = ''; ui.cur = ''; OP.refresh(); };
}

/* ---------- right pane ---------- */
const STATUS_OPTS = [['Draft','Draft'],['approval','Pending approval'],['Ready','Ready · approved'],['Sent','Sent – Awaiting Customer'],['Accepted','Accepted'],['Declined','Declined'],['Expired','Expired']];
const curOf = q => q.status === 'Draft' && needsApproval(q) ? 'approval' : q.status;
function allowed(q, t){
  if (!q || isCust()) return false;
  const cur = curOf(q);
  if (t === cur) return true;
  const C = OP.can('quotes.create'), S = OP.can('quotes.send'), R = OP.can('quotes.respond'), X = t === 'Expired' && canExpire();
  if (cur === 'Draft') return (t === 'approval' && C && q.charges.length > 0) || X;
  if (cur === 'approval') return (t === 'Ready' && canApproveQ(q)) || (t === 'Draft' && C) || X;
  if (cur === 'Ready') return (t === 'Draft' && C) || (t === 'Sent' && S && !lapsed(q)) || X;
  if (cur === 'Sent') return (t === 'Draft' && C) || (t === 'Accepted' && R && !lapsed(q)) || (t === 'Declined' && R) || X;
  return false;
}
/* ---------- live draft-quote layout: sections fed by the rate book ---------- */
const FREIGHT = ['Ocean Freight','Air Freight','Haulage'];
const isFreight = s => FREIGHT.includes(s);
const CHG_BASES = ['Per container','Per BL','Per shipment','Per kg','Per CBM','Per AWB','Per container per day','Per unit','Per truck','Per day','Minimum','% of cargo value'];
const UNIT = { 'Per CBM':'CBM', 'Per kg':'KG', 'Per container':'CTR', 'Per BL':'BL', 'Per shipment':'SHPT', 'Minimum':'MIN', 'Per truck':'TRK', 'Per unit':'UNIT', 'Per day':'DAY', 'Per AWB':'AWB', 'Per container per day':'CTR/DAY' };
const unitOf = c => c.unit || UNIT[c.basis] || 'UNIT';
const today = () => OP.fmt.iso(OP.TODAY);
const portFmtQ = p => String(p||'').replace(/\),\s*/, ') ') || '—';
const placeObj = (p, codeHint) => {
  const c = codeHint || code(p);
  const known = (D.rates||[]).map(x => [x.origin, x.destination]).flat().find(l => l && l.code === c);
  if (known) return { code:known.code, name:known.name, country:known.country };
  const m = /^(.*?)\s*\(([A-Z0-9]{3,6})\),?\s*(.*)$/.exec(String(p||''));
  return m ? { code:m[2], name:m[1], country:m[3] } : { code: c || String(p||'').replace(/[^A-Za-z]/g,'').slice(0,6).toUpperCase(), name: p || c, country:'' };
};
const LOGO = OP.logo(44);
const DEFAULT_ADDRESS = '25 Marina Street, Lagos Island,\nLagos, Nigeria';

/* suggestions for one section, from OP.data.rates (expired / not-yet-valid rates left out) */
function suggestFor(section, r){
  const k = svcKind(r.service||''), t = today(), oc = code(r.origin), dc = code(r.destination);
  const all = (D.rates||[]).filter(x => (!x.validTo || x.validTo >= t) && (!x.validFrom || x.validFrom <= t));
  let pool, title;
  if (section === 'Ocean Freight') { const load = k === 'lcl' ? 'LCL' : (k === 'fcl' || k === 'customs') ? 'FCL' : null; pool = all.filter(x => x.mode === 'ocean' && (!load || x.load === load)); title = `Available ${load || 'ocean'} rates`; }
  else if (section === 'Air Freight') { pool = all.filter(x => x.mode === 'air'); title = 'Available air rates'; }
  else if (section === 'Haulage') { const m = r.shipmentType === 'Export' ? 'exportHaulage' : 'importHaulage'; pool = all.filter(x => x.mode === m); title = 'Available haulage rates'; }
  else { pool = all.filter(x => x.mode === 'other'); title = 'Available charges'; }
  let list = pool, note = '';
  if (isFreight(section) && section !== 'Haulage') {
    const exact = pool.filter(x => x.origin?.code === oc && x.destination?.code === dc), dest = pool.filter(x => x.destination?.code === dc);
    if (exact.length) list = exact; else if (dest.length) { list = dest; note = `No rates on ${oc||'—'} → ${dc||'—'} yet. Showing rates into ${dc}.`; } else if (pool.length) note = `No rates on ${oc||'this origin'} → ${dc||'this destination'} yet. Showing every ${title.replace('Available ','')}.`;
  } else {
    const at = section === 'Origin Charges' ? oc : section === 'Haulage' ? (r.shipmentType === 'Export' ? oc : dc) : dc;
    const hit = pool.filter(x => x.origin?.code === at || x.destination?.code === at);
    if (hit.length) list = hit; else if (pool.length) note = `Nothing listed at ${at || 'this port'} yet. Showing all.`;
  }
  return { title, note, list: list.slice().sort((a,b) => String(a.carrier||a.chargeName).localeCompare(String(b.carrier||b.chargeName))).slice(0, 40) };
}
function rowsFromRate(rt, r, section){
  const groupsUnit = { '20':'20FT', '40':'40FT', '40HC':'40HC' };
  return linesFromRate(rt, r).map(l => {
    const m = /(20FT|40FT|40HC)$/.exec(l.desc);
    return { ...l, section, carrier: rt.mode === 'other' ? '' : rt.carrier, route: rt.mode === 'other' ? '' : `${rt.origin?.code || ''} → ${rt.destination?.code || ''}`,
      unit: m ? m[1] : (UNIT[l.basis] || 'UNIT'), transit: rt.transitDays != null ? `${rt.transitDays} days` : '', comment:'' };
  });
}
function rateCard(rt, r, added, canAdd){
  const lines = linesFromRate(rt, r), p = rt.prices || {};
  const head = rt.mode === 'other' ? `${esc(rt.chargeName || 'Charge')}${rt.origin?.name ? ` (${esc(String(rt.origin.name).toLowerCase())})` : ''}` : `${esc(rt.carrier)} — ${esc(rt.origin?.code||'')} — ${esc(rt.destination?.code||'')}`;
  const sub = rt.mode === 'other' ? `${OP.fmt.money(+p.amount, rt.currency)} · ${esc(p.basis || '')}`
    : `${lines.map(l => `${OP.fmt.money(l.cost, l.cur)} per ${esc((UNIT[l.basis] || l.basis).replace('CTR', (/(20FT|40FT|40HC)$/.exec(l.desc)||[])[1] || 'CTR'))}`).join(' · ')} · ${esc(String(rt.type||'').toLowerCase())}${rt.transitDays != null ? ` · Transit: ${rt.transitDays} days` : ''}`;
  return `<div class="qt-sg"><div class="qt-sg-t"><b>${head}</b><span>${sub} · valid to ${OP.fmt.date(rt.validTo)}</span></div>
    ${canAdd ? `<button type="button" class="btn btn-dark btn-xs qt-sg-add" data-rate="${esc(rt.id)}" ${added ? 'disabled' : ''}>${I('plus',13)}Add</button>` : ''}</div>`;
}
function nextRateId(mode){
  const same = (D.rates||[]).filter(x => x.mode === mode && /^RT-[A-Z]+-\d+$/.test(x.id));
  const pre = same[0] ? same[0].id.split('-')[1] : ({ ocean:'OC', air:'AF', exportHaulage:'EH', importHaulage:'IH', other:'OT' })[mode] || 'QT';
  const n = Math.max(0, ...(D.rates||[]).filter(x => String(x.id).startsWith('RT-'+pre+'-')).map(x => +String(x.id).split('-')[2] || 0)) + 1;
  return `RT-${pre}-${String(n).padStart(4,'0')}`;
}
/* "+ Add new rate": compact rate-book entry pre-filled from the quote */
function newRateModal(section, r, w, onAdd){
  if (!(OP.can('rates.upload') || OP.can('quotes.create'))) return OP.toast(no('add rates'), 'error');
  const k = svcKind(r.service||''), oc = code(r.origin), dc = code(r.destination);
  const mode = section === 'Ocean Freight' ? 'ocean' : section === 'Air Freight' ? 'air' : section === 'Haulage' ? (r.shipmentType === 'Export' ? 'exportHaulage' : 'importHaulage') : 'other';
  const load = mode === 'ocean' ? (k === 'lcl' ? 'LCL' : 'FCL') : null;
  const carriers = [...new Set((D.rates||[]).filter(x => x.mode === mode || (mode.includes('Haulage') && /Haulage/.test(x.mode))).map(x => x.carrier))].sort();
  const cur0 = mode === 'other' ? (w.currency === 'NGN' ? 'NGN' : 'NGN') : 'USD';
  const sizes = [...new Set((r.containers||[]).map(sizeKey))];
  const fld = (name, label, inner, req) => `<div class="field"><label for="nr-${name}">${label}${req?' <span class="req">*</span>':''}</label>${inner}</div>`;
  const inp = (name, v, type='text', extra='') => `<input class="input" id="nr-${name}" name="${name}" type="${type}" value="${esc(v ?? '')}" ${extra}>`;
  const appliesDefault = mode === 'other' ? (k === 'air' ? `Air ${(r.shipmentType||'import').toLowerCase()}` : `Ocean ${(r.shipmentType||'import').toLowerCase()}`) : '';
  const APPLIES = ['Ocean import','Ocean export','Air import','Air export','Haulage','All shipments'];
  const priceFields = mode === 'other'
    ? fld('basis','Basis', `<select class="select" id="nr-basis" name="basis">${OP.options(['Per container','Per BL','Per shipment','Per kg','Per AWB','Per container per day','Per CBM','% of cargo value'], 'Per shipment')}</select>`, 1) + fld('amount','Amount', inp('amount','', 'number', 'min="0" step="any"'), 1)
    : load === 'LCL' ? fld('perCbm','Per CBM', inp('perCbm','', 'number','min="0" step="any"'), 1) + fld('min','Minimum', inp('min','', 'number','min="0" step="any"'))
    : mode === 'air' ? fld('perKg','Per kg', inp('perKg','', 'number','min="0" step="any"'), 1) + fld('min','Minimum', inp('min','', 'number','min="0" step="any"'))
    : `${fld('p20', mode === 'ocean' ? "20'" : "20' truck", inp('p20','', 'number','min="0" step="any"'), sizes.includes('20'))}${fld('p40', mode === 'ocean' ? "40'" : "40' truck", inp('p40','', 'number','min="0" step="any"'), sizes.includes('40'))}${mode === 'ocean' ? fld('p40HC','40HC', inp('p40HC','', 'number','min="0" step="any"'), sizes.includes('40HC')) : ''}`;
  const hasLane = mode !== 'other';
  const oDefault = mode === 'importHaulage' ? dc : mode === 'exportHaulage' ? '' : oc, dDefault = mode === 'exportHaulage' ? oc : mode === 'importHaulage' ? '' : dc;
  OP.modal({ title:'Add new rate', sub:`${section} · goes into the rate book (${({ocean:'Ocean Freight', air:'Air Freight', exportHaulage:'Export Haulage', importHaulage:'Import Haulage', other:'Other Charges'})[mode]}${load?` · ${load}`:''}) and onto this quote`, size:'wide',
    body:`<form class="form-grid qt-nr" id="nr-form" novalidate>
      ${mode === 'other' ? fld('chargeName','Charge name', inp('chargeName',''), 1) : ''}
      ${fld('carrier', mode === 'air' ? 'Airline' : mode.includes('Haulage') ? 'Haulier' : mode === 'other' ? 'Provider' : 'Carrier', `<input class="input" id="nr-carrier" name="carrier" list="nr-carriers" value="" placeholder="Type or pick"><datalist id="nr-carriers">${carriers.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`, 1)}
      ${hasLane ? fld('origin', mode === 'exportHaulage' ? 'Pickup town' : mode === 'importHaulage' ? 'Port' : 'Origin (code)', inp('origin', oDefault, 'text', 'placeholder="e.g. NGAPP"'), 1) + fld('destination', mode === 'importHaulage' ? 'Delivery town' : mode === 'exportHaulage' ? 'Port' : 'Destination (code)', inp('destination', dDefault, 'text', 'placeholder="e.g. BEANR"'), 1)
        : fld('location','Location (code)', inp('location', section === 'Origin Charges' ? oc : dc, 'text', 'placeholder="e.g. NGAPP"'), 1) + fld('appliesTo','Applies to', `<select class="select" id="nr-appliesTo" name="appliesTo">${OP.options(APPLIES, appliesDefault)}</select>`, 1)}
      ${fld('currency','Currency', `<select class="select" id="nr-currency" name="currency">${OP.options(['USD','NGN','EUR'], cur0)}</select>`, 1)}
      ${fld('type','Rate type', `<select class="select" id="nr-type" name="type">${OP.options(['Spot','Contract'], 'Spot')}</select>`)}
      ${priceFields}
      ${hasLane ? fld('transitDays','Transit (days)', inp('transitDays','', 'number','min="0" step="1"')) + (mode !== 'air' ? fld('freeDays','Free days', inp('freeDays','', 'number','min="0" step="1"')) : '') : ''}
      ${fld('validFrom','Valid from', inp('validFrom', today(), 'date'), 1)}${fld('validTo','Valid to', inp('validTo', addDays(OP.TODAY, 30), 'date'), 1)}
      <div class="full" id="nr-err"></div></form>`,
    actions:[{label:'Cancel'},{label:'Add rate', kind:'dark', icon:'plus', onClick:(close, root) => {
      const v = n => (root.querySelector('#nr-'+n)?.value || '').trim(), num = n => v(n) === '' ? null : +v(n);
      const errs = [];
      if (mode === 'other' && !v('chargeName')) errs.push('Enter the charge name.');
      if (!v('carrier')) errs.push('Enter the carrier / provider.');
      if (hasLane && (!v('origin') || !v('destination'))) errs.push('Enter the origin and destination.');
      if (!hasLane && !v('location')) errs.push('Enter the location code.');
      let prices;
      if (mode === 'other') { prices = { amount:num('amount'), basis:v('basis') }; if (!(prices.amount > 0)) errs.push('Enter an amount above 0.'); }
      else if (load === 'LCL') { prices = { perCbm:num('perCbm'), min:num('min') || 0 }; if (!(prices.perCbm > 0)) errs.push('Enter the price per CBM.'); }
      else if (mode === 'air') { prices = { perKg:num('perKg'), min:num('min') || 0 }; if (!(prices.perKg > 0)) errs.push('Enter the price per kg.'); }
      else { prices = {}; ['20','40', ...(mode === 'ocean' ? ['40HC'] : [])].forEach(s => { const x = num('p'+s); if (x != null) prices[s] = x; }); if (!Object.values(prices).some(x => x > 0)) errs.push('Enter at least one container price.'); sizes.filter(s => s !== '40HC' || mode === 'ocean').forEach(s => { if (!(prices[s] > 0)) errs.push(`Enter the ${s === '40HC' ? '40HC' : s + "'"} price this RFQ needs.`); }); }
      if (!v('validFrom') || !v('validTo') || v('validTo') < v('validFrom')) errs.push('Valid to must be on or after valid from.');
      if (v('validTo') && v('validTo') < today()) errs.push('Valid to cannot be in the past.');
      if (errs.length) { root.querySelector('#nr-err').innerHTML = `<div class="qt-note bad">${I('alert',15)}<span>${errs.map(esc).join('<br>')}</span></div>`; return false; }
      const carrier = v('carrier'), known = (D.rates||[]).find(x => x.carrier === carrier);
      const place = (val, rfqStr) => { const up = val.toUpperCase(); if (rfqStr && code(rfqStr) === up) return placeObj(rfqStr, up); const kn = (D.rates||[]).map(x => [x.origin, x.destination]).flat().find(l => l && (l.code === up || String(l.name).toUpperCase() === up)); return kn ? { code:kn.code, name:kn.name, country:kn.country } : { code: up.replace(/[^A-Z0-9]/g,'').slice(0,8) || up, name: val, country: '' }; };
      const origin = hasLane ? place(v('origin'), v('origin').toUpperCase() === oc ? r.origin : v('origin').toUpperCase() === dc ? r.destination : null) : place(v('location'), v('location').toUpperCase() === oc ? r.origin : v('location').toUpperCase() === dc ? r.destination : null);
      const destination = hasLane ? place(v('destination'), v('destination').toUpperCase() === dc ? r.destination : v('destination').toUpperCase() === oc ? r.origin : null) : origin;
      const at = nowIso(), by = meId();
      const rt = { id: nextRateId(mode), mode, load, carrier, carrierCode: known?.carrierCode || carrier.replace(/[^A-Za-z0-9]/g,'').slice(0,4).toUpperCase(), origin, destination,
        type: v('type') || 'Spot', cls: mode === 'ocean' ? 'FAK' : mode === 'air' ? 'General' : mode === 'other' ? 'General' : 'Dry', currency: v('currency'), prices,
        transitDays: hasLane ? num('transitDays') : null, freeDays: hasLane && mode !== 'air' ? num('freeDays') : null, validFrom: v('validFrom'), validTo: v('validTo'),
        uploadedBy: by, uploadedAt: at, source:'Quote builder', sheet:null, history:[{ at, by, action:`Added from quote builder (${r.id})` }],
        ...(mode === 'other' ? { chargeName: v('chargeName'), appliesTo: v('appliesTo') } : {}) };
      D.rates = D.rates || []; D.rates.push(rt);
      OP.emit('data', { type:'rate', id: rt.id });
      close(); onAdd(rt); OP.toast('Rate added to the rate book and this quote');
    }}]});
}

function pane(rp, q, r){
  const isNew = !q;
  if (!isNew && isCust()) return customerPane(rp, q, r);
  const editable = canBuild() && (isNew || (q.status === 'Draft' && !needsApproval(q)));   // Draft stays editable; pending/approved/sent… are read-only
  const k = svcKind(r.service||''), ship = q?.shipmentId && OP.shipment(q.shipmentId);
  const oc = code(r.origin), dc = code(r.destination);
  const w = isNew ? { rfqId:r.id, currency: k === 'customs' ? 'NGN' : 'USD', fx: DEFAULT_FX, charges:[], sections: [], discount:0, freeDays:'', terms: DEFAULT_TERMS, termsList: TERMS.slice(), notes:'', version:1, status:'Draft', validDays:'', address: DEFAULT_ADDRESS }
    : JSON.parse(JSON.stringify(q));
  if (!isNew) { w.validDays = q.validDays || Math.max(1, Math.round((OP.fmt.toDate(validUntil(q)) - OP.fmt.toDate(String(q.issued).slice(0,10)))/864e5)); w.address = w.address || DEFAULT_ADDRESS; }
  w.sections = sectionsOf(w);
  w.charges.forEach(c => { if (isFreight(c.section)) { c.carrier = c.carrier ?? (w.carrier || ''); c.route = c.route ?? `${oc || '—'} → ${dc || '—'}`; c.transit = c.transit ?? (w.transit || ''); } c.unit = c.unit || unitOf(c); c.comment = c.comment || ''; });
  let dirty = false; const markDirty = () => { dirty = true; };
  const t0 = totals(w), lp = !isNew && lapsed(q), pending = !isNew && needsApproval(q), contact = OP.contact(r.contactId);
  const curSt = isNew ? 'Draft' : q.status === 'Draft' && pending ? 'approval' : q.status;
  const approvedish = !isNew && ['Ready','Sent','Accepted','Declined','Expired'].includes(q.status);
  const B = (id, label, kind, icon, ok, why) => `<button class="btn btn-${kind} btn-xs" id="${id}" ${ok?'':`disabled title="${esc(why)}"`}>${icon?I(icon,14):''}${label}</button>`;
  const f = (label, val) => `<div><div class="qt-k">${label}</div><div class="qt-v">${val == null || val === '' ? '—' : val}</div></div>`;
  const cargoBox = () => {
    const kg = n => n == null || n === '' ? '' : OP.fmt.num(Math.round(+n)), cm = n => +n ? `${OP.fmt.num(+n)} cm` : '', vol = (l,wd,h) => +l && +wd && +h ? (l*wd*h/6000).toFixed(2) : '';
    const box = (t, inner) => `<div class="qt-cbox"><div class="qt-cbox-t">${t}</div><div class="qt-g4">${inner}</div></div>`;
    if (k === 'lcl') { const l = r.lcl || {}; return box('Container details', f('Cargo type',esc(r.cargoType || l.cls)) + f('Commodity description',esc(l.commodity || r.commodity)) + f('Container type',esc(l.type)) + f('Count', l.count ?? l.packages) + f('Weight (kg)', kg(l.weight)) + f('Width', cm(l.width)) + f('Length', cm(l.length)) + f('Height', cm(l.height)) + f('Volumetric weight', vol(l.length,l.width,l.height)) + f('HS code', esc(l.hs))); }
    if (k === 'air') { const a = r.air || {}; return box('Cargo details', f('Cargo type',esc(r.cargoType || a.cls || 'General cargo')) + f('Commodity description',esc(a.commodity||r.commodity)) + f('Count', a.pieces) + f('Weight (kg)', kg(a.weight)) + f('Width', cm(a.w)) + f('Length', cm(a.l)) + f('Height', cm(a.h)) + f('Chargeable weight (kg)', OP.fmt.num(chg(r)||0,1))); }
    if (k === 'haul') { const h = r.haulage || {}; return box('Truck details', f('Cargo type',esc(r.cargoType || h.cls)) + f('Commodity description',esc(r.commodity)) + f('Container size',esc(h.size)) + f('Truck type',esc(h.truck)) + f('Count',h.count) + f('Weight (kg)', h.weight ? kg(h.weight*1000) : '')); }
    return (r.containers||[]).map(c => box('Container details', f('Cargo type',esc(r.cargoType || c.cls)) + f('Commodity description',esc(c.commodity)) + f('Container size',esc(c.size)) + f('Container type',esc(c.type)) + f('Count',c.count) + f('Weight (kg)', c.weight != null ? kg(c.weight*1000) : '') + (c.hs ? f('HS code', esc(c.hs)) : ''))).join('');
  };
  const callouts = [
    (isNew || (q.status === 'Draft' && !pending)) ? (q?.approval?.status === 'Rejected'
      ? `<div class="qt-banner bad">${I('x',17)}<div><b>Approval rejected by ${esc(userName(q.approval.by))}</b><span>${q.approval.reason ? `Why? ${esc(apWhy(q.approval))}` : `“${esc(q.approval.note)}”`}. Change the prices, then submit it for approval again.</span></div></div>`
      : `<div class="qt-banner">${I('clock',17)}<div><b>Approval required before this quote can go out</b><span>Submit it for approval when it's ready. Sales can send or download it only once it has been approved.</span></div></div>`) : '',
    pending ? (() => { const exc = isException(q), can = canApproveQ(q);
      return `<div class="qt-call warn">${I('clock',16)}<div><b>${exc ? 'CEO exception approval required.' : 'Pending approval · Head of Commercial.'}</b> ${exc ? `Overall ${t0.reason || `margin ${pct(t0.margin)}, GP ${fm(t0.profit, w.currency)}`} (exception threshold: margin under ${MARGIN_MIN*100}% or GP under $${GP_MIN_USD}).` : `Overall margin ${pct(t0.margin)}, GP ${fm(t0.profit, w.currency)}.`} Submitted by ${esc(userName(q.approval.requestedBy))} on ${OP.fmt.dateTime(q.approval.at)}.
        <div class="row-tight qt-call-a">${can ? B('qt-approve', exc ? 'Approve exception' : 'Approve', 'dark', 'check', true) + B('qt-reject','Reject','danger-outline','x', true) : `<span class="qt-wait">${I('user',14)}${exc ? `Waiting on CEO — exception: ${esc(t0.reason || 'margin under 15% or GP under $500')}` : 'Waiting on Head of Commercial'}${exc && canBuild() ? ' · or set the status back to Draft and re-price' : ''}</span>`}</div></div></div>`; })() : '',
    !isNew && q.approval?.status === 'Approved' && ['Ready','Sent','Accepted'].includes(q.status) ? `<div class="qt-call info">${I('shield',16)}<div>${q.approval.kind === 'margin' ? 'Exception approved' : 'Approved'} by <b>${esc(userName(q.approval.by))}</b> on ${OP.fmt.dateTime(q.approval.decidedAt)}${q.approval.reason ? `. Why? ${esc(apWhy(q.approval))}` : q.approval.note?`: “${esc(q.approval.note)}”`:''}.${q.status === 'Ready' && !OP.can('quotes.send') ? ' Waiting on Sales to send it.' : ''}</div></div>` : '',
    !isNew && q.status === 'Declined' ? `<div class="qt-call bad">${I('thumbDown',16)}<div><b>Declined${q.declineReason?`: ${esc(q.declineReason)}`:''}.</b> ${esc(q.declineNote||'')}</div></div>` : '',
    lp ? `<div class="qt-call bad">${I('clock',16)}<div><b>Validity ended ${OP.fmt.dateLong(validUntil(q))}.</b> The customer can no longer accept this quote.
      <div class="row-tight qt-call-a">${B('qt-extend','Extend validity','dark','calendar', canExpire(), no('extend quote validity'))}${B('qt-expire2','Mark expired','danger-outline','clock', canExpire(), no('expire quotes'))}</div></div></div>` : '',
  ].join('');
  const showSubmit = canBuild() && (isNew || (q.status === 'Draft' && !pending));
  const issued = isNew ? OP.TODAY : OP.fmt.toDate(String(q.issued).slice(0,10));

  rp.innerHTML = `
    <div class="qt-ph">
      <a class="btn btn-ghost btn-xs qt-back" href="${OP.link('quotes')}">${I('chevLeft',14)}All quotes</a>
      <div class="qt-ph-t"><b>${isNew ? 'New quote' : q.id}</b>${!isNew && q.version>1?`<span class="chip chip-grey">v${q.version}</span>`:''}${pending ? OP.chip('Pending approval','gold','clock') : ''}<span class="muted">${esc(companyName(isNew ? r.companyId : q.companyId))} · ${esc(routeLong(r))}</span></div>
      <div class="qt-ph-a">
        <select class="select qt-stsel" id="qt-st" aria-label="Quote status" ${isNew || !STATUS_OPTS.some(([v]) => v !== curSt && allowed(q, v)) ? `disabled ${!isNew?`title="${esc(no("change this quote's status"))}"`:''}` : ''}>${STATUS_OPTS.map(([v,l]) => `<option value="${v}" ${v===curSt?'selected':''} ${isNew||allowed(q,v)?'':'disabled'}>${l}</option>`).join('')}</select>
        <button class="btn btn-outline btn-sm" id="qt-pdf" ${approvedish ? '' : 'disabled title="Available once the quote has been approved"'}>${I('doc',15)}PDF</button>
        <button class="btn btn-outline btn-sm btn-icon" id="qt-more" aria-label="More actions" ${isNew?'disabled':''}>${I('moreV',16)}</button>
      </div>
    </div>
    <div class="qt-pb">
      <div class="qt-wrap">
      ${callouts}
      <article class="qt-docc">
        ${showSubmit ? `<div class="qt-docc-top"><button class="btn btn-primary" id="qt-submit">${I('send',16)}Submit For Approval</button></div>` : ''}
        <div class="qt-lh2">
          <div class="qt-logo">${LOGO}</div>
          <div class="qt-lh2-r"><b>${isNew ? nextQuoteId() : q.id}${!isNew && q.version>1?` · v${q.version}`:''}</b><span>Date: ${issued.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</span>
            <label class="qt-valid2">Valid for ${editable ? `<input id="qt-vdays" type="number" min="1" step="1" value="${esc(w.validDays)}" aria-label="Valid for (days)">` : `<b>${esc(w.validDays)}</b>`} days</label></div>
        </div>
        <div class="qt-addr2"><p id="qt-addr">${esc(w.address).replace(/\n/g,'<br>')}</p>${editable ? `<button class="btn btn-outline btn-xs" id="qt-aedit">${I('edit',13)}Edit</button>` : ''}</div>
        <details class="qt-book" open>
          <summary><b>Booking Details</b>${(() => { const lockedR = r.status === 'Quoted' || (D.quotes || []).some(x => x.rfqId === r.id && x.status === 'Accepted');   /* same rule as the RFQ page */
            return `<a class="btn btn-outline btn-xs" ${OP.can('rfq.create') && r.id && !lockedR ? `href="${OP.link('rfq',r.id,'edit')}"` : `aria-disabled="true" title="${esc(lockedR ? "Quoted or accepted RFQs can't be edited" : no('edit RFQs'))}"`}>${I(lockedR ? 'lock' : 'edit',13)}Edit Booking</a>`; })()}<a class="qt-rfql" href="${OP.link('rfq',r.id)}">${esc(r.id||'')}</a>${I('chevDown',16)}</summary>
          <div class="qt-g4">
            ${f('Service type', esc(r.service))}${f('Company name', `<b>${esc(companyName(r.companyId))}</b>`)}${f('Customer name', esc(contact?.name))}${f('Email address', esc(r.email||contact?.email))}
            ${f(k==='haul'?'Pickup address':k==='air'?'Airport of departure':'Port of loading', esc(portFmtQ(r.origin)))}${f(k==='haul'?'Delivery address':k==='air'?'Airport of destination':'Port of destination', esc(portFmtQ(r.destination)))}${f('Total value of goods', esc(String(r.goodsValue||'').replace(/,/g,'')))}${f('BL number', esc(r.bl))}
            ${f('Branch', esc(r.branch))}${f('Source', esc(r.source || 'Backoffice'))}${k === 'lcl' ? '' : f('Incoterms', esc(r.incoterm))}
          </div>
          ${cargoBox()}
        </details>
        <div id="qt-secs"></div>
        ${editable ? `<div class="qt-addsec"><span>Add new section:</span>${SECTIONS.map(s => `<button class="btn btn-outline btn-xs" data-addsec="${s}" ${w.sections.includes(s)?'disabled':''}>${I('plus',13)}${s}</button>`).join('')}</div>` : ''}
        <div id="qt-tot" class="qt-tot"></div>
        <div id="qt-errs"></div>
        <div class="qt-red">${I('info',16)}<span><b>NOTE:</b> Duty and tax advised are subject to verification and assessment by NCS upon arrival of cargo. 7.5% VAT will be applicable at the time of invoicing. Please note this offer is firm for acceptance within 48hours, otherwise above offer will be considered as invalid. Storage / detention / demurrage charges (if any) are as per receipted.</span></div>
        <div class="qt-terms-h"><b>OnePort365 Terms and Conditions</b>${editable?`<button class="btn btn-outline btn-xs" id="qt-tedit">${I('edit',13)}Edit</button>`:''}</div>
        <div id="qt-terms"></div>
      </article>
      </div>
    </div>
    ${editable ? `<div class="qt-pf"><span class="qt-dirty" id="qt-dirty"></span><button class="btn btn-outline btn-sm" id="qt-cancel">Cancel</button><button class="btn btn-primary btn-sm" id="qt-save">Save Quote</button></div>`
      : !isNew ? `<div class="qt-pf"><span class="muted small">${I('lock',13)} ${q.status === 'Accepted' && ship ? `Accepted · shipment <a class="link" href="${OP.link('shipments',ship.id)}">${ship.id}</a> (${esc(ship.status)}) · read only.` : `${esc(statusLabel(q))} · read only.`}${canBuild()?(q.status==='Sent'?' Pick Draft in the status menu to revise it, or duplicate it.':needsApproval(q)?' To change prices, set the status back to Draft.':' Duplicate it to change prices.'):''}</span>${canBuild()?`<button class="btn btn-outline btn-sm" id="qt-dup">${I('copy',14)}Duplicate</button>`:''}</div>` : ''}`;
  const $ = s => rp.querySelector(s), on = (s, fn) => { const n = $(s); if (n) n.onclick = fn; };
  const repaint = () => { markDirty(); paintSecs(); paintTot(); paintDirty(); paintAdd(); };

  /* terms + address */
  const paintTerms = () => { $('#qt-terms').innerHTML = `${w.terms ? `<p class="qt-terms-p">${esc(w.terms)}</p>` : ''}<ol class="qt-terms">${(w.termsList||TERMS).map(x => `<li>${esc(x)}</li>`).join('')}</ol>`; };
  paintTerms();
  on('#qt-tedit', () => OP.modal({ title:'Edit terms and conditions', sub:'Applies to this quote only. One condition per line.', size:'wide',
    body:`<div class="stack"><div class="field"><label for="te-q">Quote terms</label><textarea class="textarea" id="te-q">${esc(w.terms||'')}</textarea></div>
      <div class="field"><label for="te-l">OnePort365 terms and conditions</label><textarea class="textarea" id="te-l" style="min-height:220px">${esc((w.termsList||TERMS).join('\n'))}</textarea></div>
      <button class="link" id="te-reset" type="button">Reset to the standard terms</button></div>`,
    onOpen(root){ root.querySelector('#te-reset').onclick = () => { root.querySelector('#te-l').value = TERMS.join('\n'); root.querySelector('#te-q').value = DEFAULT_TERMS; }; },
    actions:[{label:'Cancel'},{label:'Apply', kind:'dark', onClick:(close, root) => { w.terms = root.querySelector('#te-q').value.trim(); w.termsList = root.querySelector('#te-l').value.split('\n').map(x => x.trim()).filter(Boolean); markDirty(); paintTerms(); paintDirty(); close(); OP.toast('Terms updated. Save the quote to keep them.'); }}]}));
  on('#qt-aedit', () => OP.modal({ title:'Edit company address', sub:'Shown under the logo on this quote.',
    body:`<div class="field"><label for="ad-t">Address</label><textarea class="textarea" id="ad-t">${esc(w.address)}</textarea></div>`,
    actions:[{label:'Cancel'},{label:'Apply', kind:'dark', onClick:(close, root) => { w.address = root.querySelector('#ad-t').value.trim() || DEFAULT_ADDRESS; $('#qt-addr').innerHTML = esc(w.address).replace(/\n/g,'<br>'); markDirty(); paintDirty(); close(); }}]}));
  const vd = $('#qt-vdays'); if (vd) vd.addEventListener('input', e => { w.validDays = e.target.value === '' ? '' : +e.target.value; e.target.classList.remove('qt-bad'); markDirty(); paintDirty(); });

  /* sections */
  const closedPanels = new Set();
  const secCur = s => { const cs = [...new Set(w.charges.filter(c => c.section === s).map(c => c.cur || w.currency))]; return cs.length === 1 ? cs[0] : w.currency; };
  const secSub = s => { const cur = secCur(s); return w.charges.filter(c => c.section === s).reduce((a,c) => a + conv((+c.sell||0)*(+c.qty||0), c.cur||w.currency, {...w, currency:cur}), 0); };
  const n = (k2, v, cls='', ph='') => `<input class="qt-in qt-num ${cls}" data-k="${k2}" type="number" step="any" value="${esc(v ?? '')}" placeholder="${esc(ph)}" aria-label="${k2}">`;
  const t = (k2, v, cls='', ph='') => `<input class="qt-in ${cls}" data-k="${k2}" value="${esc(v ?? '')}" placeholder="${esc(ph)}" aria-label="${k2}">`;
  const sizeCols = (k === 'fcl' || k === 'customs' || k === 'roro') ? [...new Set((r.containers||[]).map(c => String(c.size||'').replace(/\s+/g,'').replace('FTHC','HC')))].filter(Boolean) : [];
  const sizeCount = sz => (r.containers||[]).filter(c => String(c.size||'').replace(/\s+/g,'').replace('FTHC','HC') === sz).reduce((a,c) => a + (+c.count||0), 0);
  function lineRow(c, i){
    const m = mShown(c), cur = c.cur || w.currency, unit = unitOf(c), hasSell = c.sell !== '' && c.sell != null;
    const x = editable ? `<button type="button" class="qt-x qt-rm" aria-label="Remove line">×</button>` : '';
    const sellTd = hasSell ? `<td class="nowrap qt-sellc">${fm(c.sell, cur)}</td>` : '<td>—</td>';
    if (isFreight(c.section)) {
      if (!editable) return `<tr><td>${esc(c.carrier)}</td><td class="nowrap">${esc(c.route)}</td><td class="nowrap">${OP.fmt.num(c.qty, c.qty%1?2:0)} ${esc(unit)}</td><td class="nowrap strong">${fm(c.cost, cur)} <span class="qt-u2">/ ${esc(unit)}</span></td><td>${pct(m)}</td>${sellTd}<td>${esc(c.transit)}</td><td>${esc(c.desc)}</td></tr>`;
      return `<tr data-i="${i}"><td class="qt-xc">${x}</td><td>${t('carrier', c.carrier, 'w90', 'Carrier')}</td><td>${t('route', c.route, 'w110', 'POL → POD')}</td>
        <td><span class="qt-u">${n('qty', c.qty, 'w52')}<em>${esc(unit)}</em></span></td><td><span class="qt-u">${n('cost', c.cost, 'w72')}<em>${esc(cur)} / ${esc(unit)}</em></span></td>
        <td><span class="qt-u">${n('margin', m == null ? '' : r2(m*100), 'w52 qt-m', '%')}<em>%</em></span></td><td><span class="qt-u">${n('sell', c.sell, 'w72', 'Sell')}<em>${esc(cur)}</em></span></td>
        <td>${t('transit', c.transit, 'w80', 'e.g. 21 days')}</td><td>${t('desc', c.desc, 'w160', 'Description')}</td></tr>`;
    }
    if (!editable) { const perCtr = /container/i.test(c.basis||'') && sizeCols.length;
      return `<tr><td>${esc(c.desc)}</td><td>${perCtr ? 1 : OP.fmt.num(c.qty, c.qty%1?2:0)}</td>${sizeCols.map(sz => `<td>${perCtr ? sizeCount(sz) : '—'}</td>`).join('')}<td class="nowrap strong">${fm(c.cost, cur)}</td><td>${pct(m)}</td>${sellTd}<td>${esc(c.basis)}</td><td>${esc(c.comment)}</td></tr>`; }
    return `<tr data-i="${i}"><td class="qt-cname">${c.rateId ? `<span>${esc(c.desc)}</span>` : t('desc', c.desc, 'w150', 'Charge name')}</td><td class="qt-xc">${x}</td>
      <td>${n('qty', c.qty, 'w52')}</td><td><span class="qt-u">${n('cost', c.cost, 'w72')}<em>${esc(cur)}</em></span></td><td><span class="qt-u">${n('margin', m == null ? '' : r2(m*100), 'w52 qt-m', '%')}<em>%</em></span></td>
      <td><span class="qt-u">${n('sell', c.sell, 'w72', 'Sell')}<em>${esc(cur)}</em></span></td><td><select class="qt-in qt-sel" data-k="basis" aria-label="Basis">${OP.options(CHG_BASES.includes(c.basis) ? CHG_BASES : [c.basis, ...CHG_BASES], c.basis)}</select></td>
      <td>${t('comment', c.comment, 'w120', 'Add…')}</td></tr>`;
  }
  function paintSecs(){
    const secs = sectionsOf(w), canAdd = editable;
    $('#qt-secs').innerHTML = secs.map(s => {
      const idx = w.charges.map((c,i) => [c,i]).filter(([c]) => c.section === s), fr = isFreight(s), cur = secCur(s), sg = editable ? suggestFor(s, r) : null;
      const head = fr ? `${editable?'<th></th>':''}<th>Carrier</th><th>Route</th><th>Unit</th><th>Cost (${cur})</th><th>Margin %</th><th>Sell (${cur})</th><th>Transit</th><th>Description</th>`
        : `<th>Basis</th>${editable?'<th></th>':''}<th>Unit</th>${editable ? '' : sizeCols.map(sz => `<th>${esc(sz)}</th>`).join('')}<th>Cost</th><th>Margin %</th><th>Sell</th><th>Description</th><th>Comment</th>`;
      const cols = (fr ? 8 : 7 + (editable ? 0 : sizeCols.length)) + (editable ? 1 : 0);
      const emptyTxt = fr ? `No ${s === 'Ocean Freight' ? (k === 'lcl' ? 'LCL' : 'FCL') + ' rates' : s === 'Air Freight' ? 'air rates' : 'haulage rates'} added yet.${editable ? ' Pick one from the available rates below.' : ''}` : `No charges added yet.${editable ? ' Pick one from the available charges below.' : ''}`;
      const added = new Set(w.charges.filter(c => c.section === s && c.rateId).map(c => c.rateId));
      return `<section class="qt-cs2" data-sec="${s}">
        <div class="qt-cs2-h"><b>${s}</b>${editable ? `<button type="button" class="qt-trash" data-act="rmsec" data-sec="${s}" aria-label="Remove ${s} section">${I('trash',15)}</button>` : ''}</div>
        <div class="qt-cw2"><table class="qt-t2 ${fr?'fr':'ch'} ${editable?'':'ro'}"><thead><tr>${head}</tr></thead><tbody>${idx.length ? idx.map(([c,i]) => lineRow(c,i)).join('') : `<tr><td colspan="${cols}" class="qt-empty2">${emptyTxt}</td></tr>`}</tbody></table></div>
        ${sg ? `<details class="qt-avail" ${closedPanels.has(s) ? '' : 'open'} data-sec="${s}"><summary>${I('chevDown',14)}${esc(sg.title)} — click to ${closedPanels.has(s) ? 'expand' : 'collapse'}</summary>
          <div class="qt-avail-b">${sg.note ? `<p class="qt-avail-n">${esc(sg.note)}</p>` : ''}${sg.list.length ? sg.list.map(rt => rateCard(rt, r, added.has(rt.id), canAdd)).join('') : `<p class="qt-avail-n">No valid ${esc(sg.title.replace('Available ','').toLowerCase())} in the rate book yet.</p>`}
          ${(OP.can('rates.upload') || OP.can('quotes.create')) ? `<button type="button" class="link qt-newrate" data-act="newrate" data-sec="${s}">${I('plus',13)} Add new rate</button>` : ''}</div></details>` : ''}
        <div class="qt-sub2">Sub Total: <b data-sub="${s}">${OP.fmt.money(r2(secSub(s)), cur)}</b></div>
      </section>`; }).join('');
    OP.qsa('.qt-avail', rp).forEach(d => d.addEventListener('toggle', () => { const s = d.dataset.sec; d.open ? closedPanels.delete(s) : closedPanels.add(s); const sm = d.querySelector('summary'); sm.lastChild.textContent = sm.lastChild.textContent.replace(/click to \w+/, `click to ${d.open ? 'collapse' : 'expand'}`); }));
  }
  function onLine(e){
    const tr = e.target.closest('tr[data-i]'); if (!tr) return; const c = w.charges[+tr.dataset.i], key = e.target.dataset.k; if (!key) return;
    const v = e.target.value;
    if (!['cost','margin','sell'].includes(key)) e.target.classList.remove('qt-bad');
    if (['desc','basis','carrier','route','transit','comment'].includes(key)) { c[key] = v; if (key === 'basis') c.unit = UNIT[v] || c.unit; }
    else if (key === 'qty') c.qty = v === '' ? '' : +v;
    /* Margin and Sell are both editable: typing one calculates the other (V2-3840).
       The typed value is kept exactly (max 2 decimals); the calculated one is rounded to 2 decimals. */
    else if (['cost','margin','sell'].includes(key)) {
      const mi = tr.querySelector('[data-k=margin]'), si = tr.querySelector('[data-k=sell]');
      const setErr = (field, msg) => { c.lineErr = msg ? { field, msg } : null; [mi, si].forEach(x => { x.classList.remove('qt-bad'); x.title = ''; }); if (msg) { const el = field === 'margin' ? mi : si; el.classList.add('qt-bad'); el.title = msg; } };
      const fromMargin = () => { if (c.margin === '' || c.cost === '') return; c.sell = sellFor(+c.cost, +c.margin); si.value = c.sell; };
      const fromSell = () => { const err = sellErr(si.value, c.cost); setErr('sell', err); if (!err && c.cost !== '' && +si.value > 0) { const p = r2((+si.value - +c.cost) / +si.value * 100); c.margin = p / 100; mi.value = p; } };
      if (key === 'cost') { c.cost = v === '' ? '' : +v; e.target.classList.remove('qt-bad');
        /* the margin is kept and sell recalculated; a sell typed before the cost (or one that was below it) is checked again */
        if (c.lineErr?.field === 'sell' || (c.margin === '' && si.value !== '')) fromSell();
        else if (!c.lineErr) fromMargin(); }
      else if (key === 'margin') {
        if (v === '') { c.margin = ''; c.sell = ''; si.value = ''; setErr(); }
        else { const err = marginErr(v); setErr('margin', err); if (!err) { c.margin = +v / 100; fromMargin(); } }
      } else {
        if (v === '') { c.sell = ''; c.margin = ''; mi.value = ''; setErr(); }
        else { c.sell = +v; const err = sellErr(v, c.cost); setErr('sell', err);
          if (!err && c.cost !== '' && +v > 0) { const pctTyped = r2((+v - +c.cost) / +v * 100); c.margin = pctTyped / 100; mi.value = pctTyped; } }
      }
    }
    const sb = rp.querySelector(`[data-sub="${c.section}"]`); if (sb) sb.textContent = OP.fmt.money(r2(secSub(c.section)), secCur(c.section));
    markDirty(); paintTot(); paintDirty();
  }
  if (editable) {
    const box = $('#qt-secs');
    box.addEventListener('input', onLine); box.addEventListener('change', onLine);
    box.addEventListener('click', e => {
      const rm = e.target.closest('.qt-rm'); if (rm) { w.charges.splice(+rm.closest('tr').dataset.i, 1); repaint(); return; }
      const add = e.target.closest('.qt-sg-add'); if (add) { const s = add.closest('[data-sec]').dataset.sec, rt = (D.rates||[]).find(x => x.id === add.dataset.rate); if (rt) { rowsFromRate(rt, r, s).forEach(l => w.charges.push(l)); repaint(); } return; }
      const b = e.target.closest('[data-act]'); if (!b) return; const s = b.dataset.sec;
      if (b.dataset.act === 'newrate') newRateModal(s, r, w, rt => { rowsFromRate(rt, r, s).forEach(l => w.charges.push(l)); repaint(); });
      if (b.dataset.act === 'rmsec') {
        const drop = () => { w.charges = w.charges.filter(c => c.section !== s); w.sections = sectionsOf(w).filter(x => x !== s); repaint(); };
        const cnt = w.charges.filter(c => c.section === s).length;
        cnt ? OP.confirm({ title:`Remove ${s}?`, message:`${cnt} line${cnt===1?'':'s'} in this section will be removed when you save.`, confirmLabel:'Remove section', danger:true, onConfirm: drop }) : drop();
      }
    });
    OP.qsa('[data-addsec]', rp).forEach(b => b.onclick = () => { w.sections = [...sectionsOf(w), b.dataset.addsec]; repaint(); setTimeout(() => rp.querySelector(`.qt-cs2[data-sec="${b.dataset.addsec}"]`)?.scrollIntoView({ block:'nearest' }), 20); });
  }
  function paintAdd(){ OP.qsa('[data-addsec]', rp).forEach(b => b.disabled = sectionsOf(w).includes(b.dataset.addsec)); }
  function paintDirty(){ const d = $('#qt-dirty'); if (d) d.innerHTML = dirty ? '<i></i>Unsaved changes' : ''; }

  /* Quote summary: every section converted into the quote currency (internal only) */
  $('#qt-tot').innerHTML = `<div class="qt-sum-h"><b>Quote summary</b><span class="muted small" id="tt-fxnote"></span></div>
    <div class="qt-tot-c">
      ${editable ? `<label>Quote currency <select class="qt-in qt-sel" id="qt-cur">${OP.options(CURS, w.currency)}</select></label><label>Exchange rate $1 = ₦ <input class="qt-in qt-num w72" id="qt-fx" type="number" min="1" step="any" value="${esc(w.fx)}"></label>
        <label>Discount (${esc(w.currency)}) <input class="qt-in qt-num w72" id="qt-discount" type="number" min="0" step="any" value="${esc(w.discount||'')}" placeholder="0"></label>` : `<span>Currency <b>${esc(w.currency)}</b></span><span>Exchange rate <b>$1 = ₦${OP.fmt.num(+w.fx || DEFAULT_FX)}</b></span>${w.discount ? `<span>Discount <b>−${fm(w.discount, w.currency)}</b></span>` : ''}`}
    </div>
    <div class="qt-tot-g">
      <div><span>Cost</span><b id="tt-cost"></b></div><div><span>Sell</span><b id="tt-sell"></b></div>
      <div><span>Profit</span><b id="tt-profit"></b></div><div><span>Margin</span><b id="tt-margin"></b></div>
      <div class="qt-tot-big"><span>Total</span><b id="tt-total"></b></div>
    </div>`;
  if (editable) {
    $('#qt-cur').onchange = e => { w.currency = e.target.value; repaint(); };
    $('#qt-fx').addEventListener('input', e => { w.fx = e.target.value === '' ? '' : +e.target.value; markDirty(); paintTot(); paintDirty(); });
    $('#qt-discount').addEventListener('input', e => { w.discount = e.target.value === '' ? 0 : +e.target.value; markDirty(); paintTot(); paintDirty(); });
  }
  function paintTot(){
    const tt = totals(w), approved = !isNew && q.approval?.status === 'Approved' && q.approvedSig === sig(w), missing = w.charges.filter(c => !(+c.sell > 0)).length;
    $('#tt-fxnote').textContent = tt.mixed ? `Other currencies converted at $1 = ₦${OP.fmt.num(+w.fx || DEFAULT_FX)}` : '';
    $('#tt-cost').textContent = fm(tt.cost, w.currency); $('#tt-sell').textContent = fm(tt.sell, w.currency);
    $('#tt-profit').textContent = fm(tt.profit, w.currency); $('#tt-profit').className = tt.profit < 0 ? 'red' : 'green';
    $('#tt-margin').textContent = pct(tt.margin); $('#tt-margin').className = tt.below ? 'red' : '';
    $('#tt-total').textContent = fm(tt.total, w.currency);
  }
  paintSecs(); paintTot();

  /* save */
  function save(opts = {}){
    const errs = []; OP.qsa('.qt-bad', rp).forEach(x => x.classList.remove('qt-bad'));
    const mark = (sel, msg) => { rp.querySelector(sel)?.classList.add('qt-bad'); errs.push(msg); };
    if (!w.charges.length) errs.push('Add at least one line: open a section and add a rate or charge.');
    w.charges.forEach((c,i) => {
      const row = `tr[data-i="${i}"]`, nm = `${c.section}, line ${w.charges.filter((x,j) => j <= i && x.section === c.section).length}`;
      if (!String(c.desc||'').trim()) mark(`${row} [data-k=desc]`, `${nm}: enter a description.`);
      if (!(+c.qty > 0)) mark(`${row} [data-k=qty]`, `${nm}: unit must be more than 0.`);
      if (c.cost === '' || +c.cost < 0) mark(`${row} [data-k=cost]`, `${nm}: enter a cost of 0 or more.`);
      if (c.sell === '' || c.sell == null) { mark(`${row} [data-k=margin]`, `Set a margin or sell price for ${c.section} · ${isFreight(c.section) ? `${c.carrier || ''} ${String(c.route||'').replace(/\s/g,'')}`.trim() : c.desc}`); rp.querySelector(`${row} [data-k=sell]`)?.classList.add('qt-bad'); }
      else if (!(+c.sell > 0)) mark(`${row} [data-k=sell]`, `${nm}: sell must be more than 0.`);
      if (c.lineErr) mark(`${row} [data-k=${c.lineErr.field}]`, `${nm}: ${c.lineErr.msg}`);
    });
    if (!(+w.validDays >= 1) || !Number.isInteger(+w.validDays)) mark('#qt-vdays', 'Enter how many days the quote is valid for.');
    if (!(+w.fx > 0)) mark('#qt-fx', 'Exchange rate must be more than 0.');
    const tt = totals(w);
    if (w.discount < 0 || (w.discount > 0 && w.discount >= tt.sell)) mark('#qt-discount', 'Discount must be 0 or more and less than the total sell.');
    if (errs.length) { $('#qt-errs').innerHTML = `<div class="qt-note bad" role="alert">${I('alert',15)}<span>${errs.slice(0,5).map(esc).join('<br>')}${errs.length>5?`<br>and ${errs.length-5} more`:''}</span></div>`; const bad = rp.querySelector('.qt-bad') || $('#qt-errs'); bad.scrollIntoView({block:'center'}); bad.focus?.(); return null; }
    $('#qt-errs').innerHTML = '';
    const charges = w.charges.map(c => ({ section:c.section, desc:String(c.desc).trim(), basis:c.basis, qty:+c.qty, cost:+c.cost, margin: c.margin !== '' && c.margin != null ? Math.round(+c.margin*10000)/10000 : (+c.sell>0 ? Math.round((+c.sell - +c.cost)/+c.sell*10000)/10000 : ''), sell:+c.sell, cur:c.cur || w.currency,
      unit:c.unit, carrier:c.carrier || '', route:c.route || '', transit:c.transit || '', comment:c.comment || '', ...(c.rateId?{rateId:c.rateId, src:c.src}:{}) }));
    const firstFr = charges.find(c => isFreight(c.section));
    const now = nowIso(), issuedDay = isNew ? OP.fmt.iso(OP.TODAY) : String(q.issued).slice(0,10);
    const fields = { currency:w.currency, fx:+w.fx, charges, sections: sectionsOf(w), discount:+w.discount||0, carrier: firstFr?.carrier || w.carrier || null, transit: firstFr?.transit || w.transit || null,
      terms:w.terms, termsList:w.termsList, notes:w.notes, address:w.address, validDays:+w.validDays, validUntil: addDays(issuedDay, +w.validDays) };
    let rec = q, changed = true; const wasPending = !isNew && needsApproval(q), wasReady = !isNew && q.status === 'Ready';
    if (isNew) {
      rec = Object.assign({ id: nextQuoteId(), rfqId:r.id, dealId:r.dealId, companyId:r.companyId, ownerId:r.ownerId, preparedById:meId(), status:'Draft', issued:now, version:1, versions:[], history:[] }, fields);
      hist(rec, `Quote created from ${r.id}`);
      D.quotes.unshift(rec);
      r.quoteIds = r.quoteIds || []; if (!r.quoteIds.includes(rec.id)) r.quoteIds.push(rec.id);
      const deal = OP.deal(r.dealId); if (deal) { deal.quoteIds = deal.quoteIds || []; if (!deal.quoteIds.includes(rec.id)) deal.quoteIds.push(rec.id); }
      if (r.status === 'New') r.status = 'Pricing';
      if (!r.pricingOwnerId) r.pricingOwnerId = meId();
      (r.history = r.history || []).push({ at:now, by:meId(), text:`Quote ${rec.id} prepared` });
    } else {
      changed = sig(q) !== sig({...q, ...fields});
      Object.assign(rec, fields); hist(rec, changed ? 'Charges updated' : 'Quote details updated');
    }
    rec.belowMargin = tt.below;
    let msg = `${rec.id} saved`;
    if (isNew) msg = `${rec.id} saved as draft. Submit it for approval when pricing is done.`;
    else if (changed && wasPending) { submitInternal(rec); msg = rec.approval.kind === 'margin' ? `${rec.id} re-priced and resubmitted to the CEO for exception approval` : `${rec.id} re-priced and resubmitted to the Head of Commercial`; }
    else if (changed && (wasReady || rec.approval?.status === 'Approved')) { rec.status = 'Draft'; rec.approval = null; rec.approvedSig = null; hist(rec, 'Prices changed after approval: approval cleared'); msg = `${rec.id} saved. Prices changed, so submit it for approval again.`; }
    dirty = false;
    OP.emit('data', { type:'quote', id:rec.id }); OP.emit('data', { type:'rfq', id:r.id }); OP._renderRail?.();
    if (!opts.quiet) OP.toast(msg);
    if (!opts.stay) { if (isNew) OP.go('quotes', rec.id); else OP.refresh(); }
    return rec;
  }
  on('#qt-save', () => save());
  on('#qt-cancel', () => { if (isNew) return OP.go('rfq', r.id); if (dirty) OP.toast('Changes discarded'); OP.refresh(); });
  on('#qt-dup', () => duplicate(q));
  const submitFlow = () => {
    if (isNew) { const rec = save({ quiet:true, stay:true }); if (!rec) return; OP.go('quotes', rec.id); setTimeout(() => submitApproval(rec), 60); return; }
    if (dirty && editable) { if (!save({ quiet:true, stay:true })) return; }
    submitApproval(q);
  };
  on('#qt-submit', submitFlow);
  if (isNew) return;

  /* status dropdown: each change runs the real flow */
  const st = $('#qt-st');
  st.onchange = () => {
    const tv = st.value; st.value = curSt;
    if (dirty && editable) { if (!save({ quiet:true, stay:true })) return; OP.toast(`${q.id} saved`); OP.refresh(); }
    transition(q, tv);
  };
  on('#qt-pdf', () => previewModal(q));
  on('#qt-approve', () => approvalModal(q, true));
  on('#qt-reject', () => approvalModal(q, false));
  on('#qt-extend', () => extendModal(q));
  on('#qt-expire2', () => expire(q));
  on('#qt-more', e => {
    const items = [], cur = curOf(q);
    if (cur === 'approval' && canApproveQ(q)) items.push({ label: isException(q) ? 'Approve exception' : 'Approve quote', icon:'check', onClick: () => approvalModal(q, true) }, { label:'Reject approval', icon:'x', onClick: () => approvalModal(q, false) });
    if (cur === 'Draft') items.push({ label:'Submit for approval', icon:'send', onClick: submitFlow });
    if (cur === 'Ready') items.push({ label:'Send to customer', icon:'send', onClick: () => sendModal(q) });
    if (cur === 'Sent') items.push({ label:'Record accepted', icon:'thumbUp', onClick: () => acceptModal(q) }, { label:'Record declined', icon:'thumbDown', onClick: () => declineModal(q) }, { label:'Set follow-up', icon:'calendar', onClick: () => followUpModal(q) }, { label:'Revise quote (new version)', icon:'edit', onClick: () => revise(q) });
    if (['Draft','Ready','Sent'].includes(q.status)) items.push({ label:'Extend validity', icon:'clock', onClick: () => extendModal(q) });
    if (q.status === 'Accepted' && ship) items.push(ship ? { label:`Open shipment ${ship.id}`, icon:'ship', onClick: () => OP.go('shipments', ship.id) } : null);
    if (items.length) items.push('-');
    items.push({ label:'Preview customer copy (PDF)', icon:'eye', onClick: () => approvedish ? previewModal(q) : OP.toast('The customer copy is available once the quote has been approved', 'error') });
    items.push({ label:'Activity & versions', icon:'activity', onClick: () => activityDrawer(q) });
    items.push({ label:'Duplicate as new draft', icon:'copy', onClick: () => duplicate(q) });
    items.push({ label:'Open RFQ ' + q.rfqId, icon:'rfq', onClick: () => OP.go('rfq', q.rfqId) });
    if (['Draft','Ready','Sent'].includes(q.status)) items.push('-', { label:'Mark as expired', icon:'clock', danger:true, onClick: () => expire(q) });
    OP.menu(e.currentTarget, items);
  });
}

/* ---------- customer persona: the quote link view ---------- */
function customerPane(rp, q, r){
  const lp = lapsed(q), t = totals(q), me = OP.me();
  const banner = q.status === 'Accepted' ? `<div class="qt-call ok">${I('check',16,2.2)}<div><b>${q.acceptedVia === 'recorded by sales' ? 'Your acceptance was recorded by our team' : 'You accepted this quote'}${q.acceptedAt?` on ${OP.fmt.dateLong(q.acceptedAt)}`:''}.</b> Our team will contact you to book the shipment.</div></div>`
    : q.status === 'Declined' ? `<div class="qt-call bad">${I('thumbDown',16)}<div><b>${q.declinedVia === 'quote link' ? 'You declined this quote' : 'Our team recorded that you declined this quote'}${q.declineReason?`: ${esc(q.declineReason)}`:''}.</b> ${q.declinedVia === 'quote link' ? esc(q.declineNote||'') + ' Thank you for letting us know.' : 'Contact your account manager if this isn’t right.'}</div></div>`
    : lp ? `<div class="qt-call bad">${I('clock',16)}<div><b>This quote expired on ${OP.fmt.dateLong(validUntil(q))}.</b> Contact your account manager for an updated quote.</div></div>`
    : `<div class="qt-call info">${I('info',16)}<div>Please review the quote and accept or decline it by <b>${OP.fmt.dateLong(validUntil(q))}</b>.</div></div>`;
  rp.innerHTML = `
    <div class="qt-ph">
      <a class="btn btn-ghost btn-xs qt-back" href="${OP.link('quotes')}">${I('chevLeft',14)}All quotes</a>
      <div class="qt-ph-t"><b>${q.id}</b><span class="muted">${esc(companyName(q.companyId))} · ${esc(routeLong(r))}</span></div>
      <div class="qt-ph-a">${chip(q)}<button class="btn btn-outline btn-sm" id="qt-pdf">${I('doc',15)}PDF</button></div>
    </div>
    <div class="qt-pb">${banner}${customerHtml(q, r, true)}</div>
    ${q.status === 'Sent' && !lp ? `<div class="qt-pf"><span class="muted small">Total <b class="gold">${fm(t.total, q.currency)}</b> · valid until ${OP.fmt.dateLong(validUntil(q))}</span><button class="btn btn-outline btn-sm" id="qc-dec">Decline</button><button class="btn btn-primary btn-sm" id="qc-acc">${I('check',15)}Accept quote</button></div>` : ''}`;
  const on = (sel, fn) => { const n = rp.querySelector(sel); if (n) n.onclick = fn; };
  on('#qt-pdf', () => previewModal(q));
  on('#qc-acc', () => {
    if (!guard('quotes.customer','accept quotes')) return;
    OP.confirm({ title:`Accept ${q.id}?`, message:`You accept ${esc(fm(t.total, q.currency))} for ${esc(routeLong(r))}, valid until ${OP.fmt.dateLong(validUntil(q))}. OnePort365 will contact you to book the shipment.`, confirmLabel:'Accept quote',
      onConfirm: () => {
        q.status = 'Accepted'; q.acceptedAt = OP.fmt.iso(OP.TODAY); q.acceptedVia = 'quote link'; q.acceptedBy = me?.name;
        hist(q, `Accepted by ${me?.name || 'customer'} (customer) via quote link`, null);
        OP.notify({ text:`${companyName(q.companyId)} accepted ${q.id} (${fm(t.total, q.currency)}) via the quote link. Create the shipment.`, href:OP.link('quotes',q.id), module:'quotes' });
        if (q.dealId) OP.emit('data', { type:'deal', id:q.dealId, quoteAccepted:q.id });
        shipOnAccept(q); done(q, `Thank you. You accepted ${q.id}.`);
      } });
  });
  on('#qc-dec', () => {
    if (!guard('quotes.customer','decline quotes')) return;
    OP.modal({ title:`Decline ${q.id}`, sub:'Tell us why, so our commercial team can follow up.',
      body:`<div class="stack"><div class="field"><label for="cd-r">Reason <span class="req">*</span></label><select class="select" id="cd-r">${OP.options(DECLINE_REASONS,'','Select a reason')}</select><span class="err-msg" hidden>Select a reason.</span></div>
        <div class="field"><label for="cd-n">Additional note</label><textarea class="textarea" id="cd-n" placeholder="Optional"></textarea></div></div>`,
      actions:[{label:'Cancel'},{label:'Decline quote', kind:'danger', onClick:(close, root) => {
        const reason = root.querySelector('#cd-r').value, f = root.querySelector('#cd-r').closest('.field');
        if (!reason) { f.classList.add('err'); f.querySelector('.err-msg').hidden = false; return false; }
        q.status = 'Declined'; q.declineReason = reason; q.declineNote = root.querySelector('#cd-n').value.trim(); q.declinedAt = nowIso(); q.declinedVia = 'quote link';
        hist(q, `Declined by ${me?.name || 'customer'} (customer) via quote link: ${reason}${q.declineNote?` · ${q.declineNote}`:''}`, null);
        OP.notify({ text:`${companyName(q.companyId)} declined ${q.id}: ${reason}.`, href:OP.link('quotes',q.id), module:'quotes' });
        close(); done(q, `You declined ${q.id}. Thank you for letting us know.`);
      }}]});
  });
}
function transition(q, t){
  const cur = curOf(q), lbl = (STATUS_OPTS.find(o => o[0] === t)||[t,t])[1];
  if (!allowed(q, t)) return OP.toast((t === 'Sent' || t === 'Accepted') && lapsed(q) ? 'Validity has lapsed. Extend it first.' : t === 'approval' && !q.charges.length ? 'Add charges before submitting for approval' : cur === 'approval' && t === 'Ready' ? `Your role can't approve this quote. Waiting on ${waitingOn(q)}.` : `Your role can't move this quote to ${lbl.toLowerCase()}`, 'error');
  if (t === 'approval') return submitApproval(q);
  if (t === 'Ready') return approvalModal(q, true);
  if (t === 'Draft') {
    if (cur === 'Sent') return revise(q);
    if (cur === 'approval') { q.approval = null; hist(q, 'Withdrawn from approval'); return done(q, `${q.id} withdrawn from approval`); }
    q.status = 'Draft'; q.approval = null; q.approvedSig = null; hist(q, 'Moved back to draft: needs approval again'); return done(q, `${q.id} moved back to draft`);
  }
  if (t === 'Sent') return sendModal(q);
  if (t === 'Accepted') return acceptModal(q);
  if (t === 'Declined') return declineModal(q);
  if (t === 'Expired') return expire(q);
}
function submitInternal(q){
  const t = totals(q), kind = t.below ? 'margin' : 'normal';
  q.status = 'Draft'; q.belowMargin = t.below; q.approvedSig = null;
  q.approval = { status:'Pending', kind, requestedBy:meId(), at:nowIso() };
  hist(q, kind === 'margin' ? `Submitted for approval: CEO exception approval required (${t.reason})` : 'Submitted for approval: waiting on Head of Commercial');
  OP.notify({ text: kind === 'margin' ? `CEO exception approval required: quote ${q.id} for ${companyName(q.companyId)} (${t.reason}).` : `Quote ${q.id} for ${companyName(q.companyId)} is waiting on Head of Commercial approval.`, href:OP.link('quotes',q.id), module:'quotes' });
}
function submitApproval(q, after){
  if (!guard('quotes.create','submit quotes for approval')) return;
  if (!q.charges.length) return OP.toast('Add charges before submitting for approval', 'error');
  const unset = q.charges.find(c => !(+c.sell > 0)); if (unset) return OP.toast(`Set a margin or sell price for ${unset.section} · ${unset.carrier ? unset.carrier + ' ' + String(unset.route||'').replace(/\s/g,'') : unset.desc}`, 'error');
  const t = totals(q);
  OP.confirm({ title:`Submit ${q.id} for approval?`, confirmLabel:'Submit For Approval',
    message: t.below ? `This quote needs <b>CEO exception approval</b>: ${esc(t.reason)} (exception threshold: margin under ${MARGIN_MIN*100}% or GP under $${GP_MIN_USD}). It goes to the CEO only.`
      : `This goes to the <b>Head of Commercial</b> for approval. Overall margin ${pct(t.margin)}, GP ${fm(t.profit, q.currency)}.`,
    onConfirm: () => { submitInternal(q); if (after) after();
      done(q, q.approval.kind === 'margin' ? `${q.id} submitted to the CEO for exception approval (${t.reason})` : `${q.id} submitted to the Head of Commercial for approval`); } });
}
function customerHtml(q, r, inline){
  const t = totals(q), secs = sectionsOf(q), c = OP.contact(r.contactId);
  const st = inline ? '' : `<style>body{font-family:Poppins,Segoe UI,sans-serif;color:#0f2a1a;max-width:860px;margin:32px auto;padding:0 20px;font-size:13px}table{width:100%;border-collapse:collapse;margin:6px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #e7e9e2}th{background:#f4f6ef;font-size:12px}td.n,th.n{text-align:right}.red{background:#d92d20;color:#fff;padding:12px 14px;border-radius:8px}h1{font-size:20px;margin:0}.muted{color:#7a8278}.tot{text-align:right;font-size:16px}</style>`;
  return `${st}<div class="qt-cc">
    <div class="qt-cc-h"><div><div class="qt-brand">${OP.logo(44)}</div><div class="muted">${esc(q.address || '25 Marina Street, Lagos Island, Lagos, Nigeria').replace(/\n/g, ' ')}</div></div>
      <div class="qt-cc-r"><b>${q.id}${q.version>1?` · v${q.version}`:''}</b><div class="muted">Issued ${OP.fmt.dateLong(q.sentAt||q.issued)}</div><div class="qt-valid">Valid until ${OP.fmt.dateLong(validUntil(q))}</div></div></div>
    <p><b>${esc(companyName(q.companyId))}</b>${c?` · ${esc(c.name)} · ${esc(r.email||c.email)}`:''}<br>${esc(r.service||'')} · ${esc(r.origin||'')} → ${esc(r.destination||'')} · ${esc(r.incoterm||'')}${q.carrier?` · ${esc(q.carrier)}`:''}${q.transit?` · ${esc(q.transit)} transit`:''}</p>
    ${secs.map(s => { const ls = q.charges.filter(x => x.section === s); return `<h4 class="qt-cc-s">${s}</h4><div class="qt-cc-tw"><table class="tbl"><thead><tr><th>Description</th><th>Basis</th><th class="n num">Qty</th><th class="n num">Unit price</th><th class="n num">Total</th></tr></thead><tbody>${ls.map(x => `<tr><td>${esc(x.desc)}</td><td>${esc(x.basis)}</td><td class="n num">${x.qty}</td><td class="n num">${fm(x.sell, x.cur||q.currency)}</td><td class="n num">${fm(x.sell*x.qty, x.cur||q.currency)}</td></tr>`).join('')}</tbody></table></div>`; }).join('')}
    <p class="tot qt-cc-t">${t.discount?`Discount −${fm(t.discount,q.currency)}<br>`:''}Total <b>${fm(t.total, q.currency)}</b>${t.mixed?`<br><span class="muted small">Converted at $1 = ₦${OP.fmt.num(q.fx)}</span>`:''}</p>
    ${q.notes?`<p><b>Note:</b> ${esc(q.notes)}</p>`:''}
    <div class="red qt-red"><span><b>NOTE:</b> Duty and tax advised are subject to verification and assessment by NCS upon arrival of cargo. 7.5% VAT will be applicable at the time of invoicing. Please note this offer is firm for acceptance within 48hours, otherwise above offer will be considered as invalid. Storage / detention / demurrage charges (if any) are as per receipted.</span></div>
    ${q.terms?`<p>${esc(q.terms)}</p>`:''}<h4 class="qt-cc-s">OnePort365 terms and conditions</h4><ol class="qt-terms">${(q.termsList||TERMS).map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>`;
}
function previewModal(q){
  const r = OP.rfq(q.rfqId) || {};
  OP.modal({ title:`${q.id} · customer copy`, sub:'What the customer receives. Cost and margin are never shown.', size:'xwide', body: customerHtml(q, r, true),
    actions:[{label:'Close'},{label:'Download', kind:'dark', icon:'download', onClick:() => {
      try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`<!doctype html><meta charset="utf-8"><title>${q.id}</title>` + customerHtml(q, r, false)], {type:'text/html'})); a.download = `${q.id}-customer-copy.html`; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); } catch(e) {}
      OP.toast(`Customer copy of ${q.id} downloaded. Print it to PDF from your browser.`); return false; }}]});
}
function activityDrawer(q){
  const t = totals(q);
  OP.drawer({ eyebrow:'Quote', title:`${q.id} · activity`, body:`<div class="stack">
    ${(q.versions||[]).length ? `<section class="card card-pad"><div class="card-title">Versions</div><div class="qt-vers">
      <div class="qt-ver on"><b>v${q.version}</b><span>Current · ${esc(statusLabel(q))}</span><b class="tnum">${fm(t.total,q.currency)}</b></div>
      ${[...q.versions].reverse().map((v,i) => `<button class="qt-ver" data-ver="${q.versions.length-1-i}"><b>v${v.version}</b><span>${esc(v.status)} · ${OP.fmt.date(v.at)}</span><b class="tnum">${fm(v.total, v.currency)}</b></button>`).join('')}</div></section>` : ''}
    <section class="card card-pad"><div class="card-title">Activity</div><ol class="qt-tl">${[...(q.history||[])].reverse().map(h => `<li><span class="qt-dot"></span><div><div>${esc(h.text)}</div><div class="muted xs">${h.by?esc(userName(h.by))+' · ':''}${OP.fmt.dateTime(h.at)}</div></div></li>`).join('')}</ol></section></div>`,
    onOpen(root){ OP.qsa('[data-ver]', root).forEach(b => b.onclick = () => versionModal(q, q.versions[+b.dataset.ver])); } });
}


const kv = (k, v) => `<div><div class="k">${k}</div><div class="v">${v || '—'}</div></div>`;
const cCount = r => (r.containers||[]).reduce((s,c) => s + (+c.count||0), 0) || (r.haulage?.count) || 1;
function chg(r){ const a = r.air; if (!a) return null; const vol = a.pieces && a.l && a.w && a.h ? a.pieces*a.l*a.w*a.h/6000 : 0; return Math.max(+a.weight||0, vol); }
function cargoSummary(r){
  const k = svcKind(r.service);
  if ((k==='fcl'||k==='customs'||k==='roro') && (r.containers||[]).length) return r.containers.map(c => `${c.count} × ${c.size} ${c.type}`).join(', ') + ` · ${r.commodity}`;
  if (k==='lcl' && r.lcl) return `${r.lcl.packages} pkgs · ${r.lcl.weight} kg · ${r.lcl.cbm} CBM · ${r.commodity}`;
  if (k==='air' && r.air) return `${r.air.pieces} pcs · ${OP.fmt.num(chg(r),1)} kg chargeable · ${r.commodity}`;
  if (k==='haul' && r.haulage) return `${r.haulage.count} × ${r.haulage.truck} · ${r.commodity}`;
  return r.commodity || '—';
}

/* ---------- "Add from rates" drawer (reads OP.data.rates, seeded by the Rates module) ---------- */
function rateModes(r, section){
  const k = svcKind(r.service);
  if (section === 'Ocean Freight') return { mode:['ocean'], load: k === 'lcl' ? 'LCL' : k === 'fcl' ? 'FCL' : null, label:'Ocean freight' };
  if (section === 'Air Freight') return { mode:['air'], load:null, label:'Air freight' };
  if (section === 'Haulage') return { mode:[r.shipmentType === 'Export' ? 'exportHaulage' : 'importHaulage', 'exportHaulage','importHaulage'], load:null, label:'Haulage', loose:true };
  if (section === 'Origin Charges' || section === 'Other Charges') return { mode:['other'], load:null, label: section === 'Origin Charges' ? 'Origin charges' : 'Other charges', loose:true };
  return k === 'fcl' ? { mode:['ocean'], load:'FCL', label:'Ocean FCL' } : k === 'lcl' ? { mode:['ocean'], load:'LCL', label:'Ocean LCL' } : k === 'roro' ? { mode:['ocean'], load:null, label:'Ocean' }
    : k === 'air' ? { mode:['air'], load:null, label:'Air freight' } : k === 'haul' ? { mode:[r.shipmentType === 'Export' ? 'exportHaulage' : 'importHaulage', 'exportHaulage','importHaulage'], load:null, label:'Haulage' }
    : { mode:['other'], load:null, label:'Other charges' };
}
const sizeKey = c => /HC|45/.test(c.size) || /high cube/i.test(c.type||'') ? '40HC' : /^20/.test(c.size) ? '20' : '40';
function linesFromRate(rt, r){
  const k = svcKind(r.service), cur = rt.currency || 'USD', p = rt.prices || {}, src = `${rt.carrier||''} · ${rt.type||''} rate${rt.validTo?` to ${OP.fmt.date(rt.validTo)}`:''}`;
  const base = { margin:'', cur, rateId:rt.id, src };
  const mk = (desc, basis, qty, cost) => ({ ...base, desc, basis, qty, cost, sell:'' });   // Pricing sets margin or sell
  if (rt.mode === 'ocean' && rt.load === 'LCL' || (p.perCbm != null)) { const cbm = +r.lcl?.cbm || 1, amt = (+p.perCbm||0) * cbm; return amt < (+p.min||0) ? [mk(`${rt.carrier} LCL freight (minimum)`, 'Minimum', 1, +p.min)] : [mk(`${rt.carrier} LCL freight`, 'Per CBM', cbm, +p.perCbm||0)]; }
  if (rt.mode === 'air' || p.perKg != null) { const kg = Math.round((chg(r) || 1)*10)/10, amt = (+p.perKg||0)*kg; return amt < (+p.min||0) ? [mk(`${rt.carrier} air freight (minimum)`, 'Minimum', 1, +p.min)] : [mk(`${rt.carrier} air freight`, 'Per kg', kg, +p.perKg||0)]; }
  if (p.amount != null) { const qty = /container/i.test(p.basis||'') ? cCount(r) : 1; return [mk(rt.chargeName || rt.name || rt.charge || rt.desc || `${rt.carrier} ${rt.cls||''} charge`.replace(/\s+/g,' '), p.basis || 'Per shipment', qty, +p.amount)]; }
  const label = /Haulage/i.test(rt.mode) ? 'haulage' : 'ocean freight';
  const ctrs = (r.containers||[]).length ? r.containers : r.haulage ? [{ size:r.haulage.size, type:'', count:r.haulage.count }] : [{ size:'40 FT', type:'Dry', count:1 }];
  const groups = {}; ctrs.forEach(c => { const key = sizeKey(c); groups[key] = (groups[key]||0) + (+c.count||1); });
  return Object.entries(groups).map(([key, n]) => mk(`${rt.carrier} ${label} ${key === '40HC' ? '40HC' : key + 'FT'}`, 'Per container', n, +(p[key] ?? p['40'] ?? p['20'] ?? 0)));
}
function ratesDrawer(r, w, section, done){
  const all = Array.isArray(D.rates) ? D.rates : [];
  const m = rateModes(r, section), oc = code(r.origin), dc = code(r.destination);
  const pool = all.filter(x => m.mode.includes(x.mode) && (!m.load || !x.load || x.load === m.load));
  const ends = [oc, dc].filter(Boolean);
  const onRoute = x => m.loose ? (!ends.length || ends.includes(x.origin?.code) || ends.includes(x.destination?.code)) : (!oc || x.origin?.code === oc || (x.origin?.name && r.origin?.includes(x.origin.name))) && (!dc || x.destination?.code === dc || (x.destination?.name && r.destination?.includes(x.destination.name)));
  const st = { route: pool.some(onRoute), q:'', picked:new Set() };
  const today = OP.fmt.iso(OP.TODAY);
  const body = OP.h(`<div class="qt-rd"></div>`);
  const foot = OP.h(`<div class="row-tight" style="width:100%;justify-content:flex-end"><span class="muted small qt-rd-n" style="margin-right:auto"></span><button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-dark" data-add disabled>Add charges</button></div>`);
  const dr = OP.drawer({ eyebrow:'Add from rates', title:`${m.label} rates`, head:`<div class="muted small">${esc(r.id)} · ${esc(routeOf(r))} · ${esc(cargoSummary(r))}</div>`, body, foot, width:640 });
  function paintRd(){
    if (!all.length) { body.innerHTML = `<div class="empty"><div class="e-ico">${I('rates',24)}</div><h3>No rates loaded yet</h3><p>Upload carrier rates in the Rates module, then come back. You can still add charges by hand.</p><a class="btn btn-outline" href="${OP.link('rates')}">Open Rates</a></div>`; foot.querySelector('[data-add]').disabled = true; return; }
    const s = st.q.toLowerCase();
    const list = pool.filter(x => (!st.route || onRoute(x)) && (!s || [x.carrier, x.origin?.code, x.origin?.name, x.destination?.code, x.destination?.name, x.cls, x.type].join(' ').toLowerCase().includes(s)))
      .sort((a,b) => ((a.validTo < today || a.validFrom > today) - (b.validTo < today || b.validFrom > today)) || (onRoute(b) - onRoute(a)) || String(a.carrier).localeCompare(String(b.carrier)));
    body.innerHTML = `<div class="toolbar"><label class="search">${I('search',16)}<input class="input" id="rd-q" placeholder="Search carrier or port…" value="${esc(st.q)}"></label>
      <label class="check"><input type="checkbox" id="rd-route" ${st.route?'checked':''}> Only ${esc(oc||'origin')} → ${esc(dc||'destination')}</label></div>
      ${pool.length && !st.route && !pool.some(onRoute) ? `<div class="qt-note">${I('info',15)}<span>No ${esc(m.label)} rates on ${esc(oc||'this origin')} → ${esc(dc||'this destination')} yet. Showing every ${esc(m.label)} rate; check the lane before you use one.</span></div><div style="height:12px"></div>` : ''}
      ${!pool.length ? `<div class="empty"><div class="e-ico">${I('rates',24)}</div><h3>No ${esc(m.label)} rates</h3><p>The rate sheet has no rates for this service yet.</p><a class="link" href="${OP.link('rates')}">Open Rates</a></div>`
        : !list.length ? `<div class="empty"><h3>No rates on this route</h3><p>${st.route ? 'Untick the route filter to see every ' + esc(m.label) + ' rate.' : 'Try another search.'}</p></div>`
        : `<div class="qt-rlist">${list.map(x => { const exp = (x.validTo && x.validTo < today) || (x.validFrom && x.validFrom > today), future = x.validFrom && x.validFrom > today, lines = linesFromRate(x, r);
          return `<label class="qt-rate ${exp?'exp':''} ${st.picked.has(x.id)?'on':''}" ${exp?`title="${future?'This rate is not valid yet':'This rate has expired'}"`:''}><input type="checkbox" value="${esc(x.id)}" ${st.picked.has(x.id)?'checked':''} ${exp?'disabled':''}>
            <span class="qt-rate-b"><span class="qt-rate-h"><b>${esc(x.carrier||'—')}</b>${OP.chip(x.type||'Spot', x.type==='Contract'?'blue':'gold')}${x.cls?OP.chip(x.cls,'grey'):''}${future?OP.chip('Starts '+OP.fmt.date(x.validFrom),'grey'):exp?OP.chip('Expired','red'):''}</span>
              <span class="small ink2">${esc(x.origin?.code||'')} ${esc(x.origin?.name||'')} → ${esc(x.destination?.code||'')} ${esc(x.destination?.name||'')} · ${x.transitDays!=null?x.transitDays+'d transit':''}${x.freeDays!=null?` · ${x.freeDays} free days`:''}</span>
              <span class="small">${lines.map(l => `${l.qty} × ${fm(l.cost, l.cur)} <span class="muted">${esc(l.basis.toLowerCase())}</span>`).join(' · ')}</span>
              <span class="xs muted">Valid ${OP.fmt.dateLong(x.validFrom)} – ${OP.fmt.dateLong(x.validTo)}</span></span>
            <span class="qt-rate-t gold strong tnum">${fm(lines.reduce((s2,l)=>s2+l.cost*l.qty,0), x.currency)}</span></label>`; }).join('')}</div>`}`;
    body.querySelector('#rd-q')?.addEventListener('input', OP.debounce(e => { st.q = e.target.value; paintRd(); body.querySelector('#rd-q')?.focus(); const i = body.querySelector('#rd-q'); if (i) i.setSelectionRange(i.value.length,i.value.length); }, 150));
    const rr = body.querySelector('#rd-route'); if (rr) rr.onchange = e => { st.route = e.target.checked; paintRd(); };
    OP.qsa('.qt-rate input', body).forEach(c => c.onchange = () => { c.checked ? st.picked.add(c.value) : st.picked.delete(c.value); c.closest('.qt-rate').classList.toggle('on', c.checked); count(); });
    count();
  }
  const count = () => { const n = st.picked.size; foot.querySelector('.qt-rd-n').textContent = n ? `${n} rate${n===1?'':'s'} selected` : ''; foot.querySelector('[data-add]').disabled = !n; foot.querySelector('[data-add]').textContent = n ? `Add ${n} rate${n===1?'':'s'}` : 'Add charges'; };
  foot.querySelector('[data-x]').onclick = dr.close;
  foot.querySelector('[data-add]').onclick = () => {
    const picked = pool.filter(x => st.picked.has(x.id)); let added = 0;
    picked.forEach(x => { linesFromRate(x, r).forEach(l => { w.charges.push({ ...l, section }); added++; }); if (!w.carrier) w.carrier = x.carrier || ''; if (!w.transit && x.transitDays != null) w.transit = `${x.transitDays} days`; if ((w.freeDays === '' || w.freeDays == null) && x.freeDays != null) w.freeDays = x.freeDays; });
    dr.close(); done(); OP.toast(`Added ${added} charge line${added===1?'':'s'} from rates`);
  };
  paintRd();
}

function guard(perm = 'quotes.create', what = 'change quotes'){ if (OP.can(perm)) return true; OP.toast(no(what), 'error'); return false; }
function done(q, msg){ OP.emit('data', { type:'quote', id:q.id }); OP._renderRail?.(); if (msg) OP.toast(msg); OP.refresh(); }
/* required reason questions on approval decisions ("CRM stage moves: dropdowns" §3): one pill choice, Others needs text */
const AP_Q = {
  sendBack: { key:'sendBack', label:'Why?', opts:['Margin too low','Rates out of date','Charges or VAT missing','Others'] },
  belowFloor: { key:'belowFloor', label:'Why?', opts:['Strategic account','First shipment','Volume commitment','Matching a competitor','Others'] },
};
const qtMqHtml = (mq, name) => `<fieldset class="qt-mq"><legend>${esc(mq.label)} <span class="req">*</span></legend>
    <div class="qt-mq-opts" role="radiogroup">${mq.opts.map(o => `<label class="qt-mq-opt"><input type="radio" name="${name}" value="${esc(o)}"><span>${esc(o)}</span></label>`).join('')}</div>
    <div class="field qt-mq-other" hidden><label for="${name}-t">Tell us more <span class="req">*</span></label><textarea class="textarea" id="${name}-t" rows="3" placeholder="Type the reason"></textarea></div>
  </fieldset>`;
const apWhy = a => a.reason ? (a.reason.pick === 'Others' ? `Others: ${a.reason.text}` : a.reason.pick) : (a.note || '');
function qtMqBind(ov, name, btn){
  const t = ov.querySelector(`#${name}-t`), other = t.closest('.qt-mq-other');
  const val = () => (ov.querySelector(`input[name="${name}"]:checked`) || {}).value;
  const sync = () => { const v = val(); other.hidden = v !== 'Others'; const ok = !!v && (v !== 'Others' || !!t.value.trim()); btn.disabled = !ok; btn.setAttribute('aria-disabled', String(!ok)); };
  ov.querySelector('.qt-mq-opts').addEventListener('change', () => { sync(); if (!other.hidden) t.focus(); });
  t.addEventListener('input', sync); sync();
  return () => { const v = val(); if (!v || (v === 'Others' && !t.value.trim())) return null; return { pick: v, text: v === 'Others' ? t.value.trim() : v }; };
}
function approvalModal(q, approve){
  const t = totals(q), exc = isException(q);
  if (!guard(approvePerm(q), exc ? 'approve this exception. It needs the CEO' : 'approve quotes')) return;
  // HoC sending back a normal quote, or CEO approving a quote below the margin/GP floor: ask the required question instead of free text
  const mq = !approve && !exc ? AP_Q.sendBack : approve && exc ? AP_Q.belowFloor : null;
  let getAns = () => null;
  OP.modal({ title: approve ? (exc ? `Approve exception for ${q.id}?` : `Approve ${q.id}?`) : `Reject ${q.id}?`,
    sub: `Overall margin ${pct(t.margin)} · GP ${fm(t.profit,q.currency)}${q.currency !== 'USD' ? ` (≈ ${fm(t.gpUsd,'USD')})` : ''} on ${fm(t.total,q.currency)}${exc ? ` · exception: ${t.reason || 'margin under 15% or GP under $500'}` : ''}`,
    body: mq ? qtMqHtml(mq, 'qt-apq') : `<div class="field"><label for="ap-n">${approve?'Note':'Reason'} ${approve?'':'<span class="req">*</span>'}</label><textarea class="textarea" id="ap-n" placeholder="${approve?'Optional':'What should change before it is resubmitted?'}"></textarea><span class="err-msg" hidden>Give a reason so the pricing team knows what to change.</span></div>`,
    onOpen(ov){ if (mq) getAns = qtMqBind(ov, 'qt-apq', ov.querySelector('#qt-ap-go')); },
    actions:[{label:'Cancel'},{label: approve ? (exc ? 'Approve exception' : 'Approve quote') : 'Reject quote', kind: approve ? 'dark' : 'danger', id:'qt-ap-go', onClick:(close, root) => {
      let note, reason = null;
      if (mq) { const ans = getAns(); if (!ans) return false; note = ans.text; reason = { key: mq.key, pick: ans.pick, text: ans.text }; }
      else {
        note = root.querySelector('#ap-n').value.trim();
        if (!approve && !note) { const f = root.querySelector('.field'); f.classList.add('err'); f.querySelector('.err-msg').hidden = false; return false; }
      }
      q.approval = { ...q.approval, kind: exc ? 'margin' : 'normal', status: approve ? 'Approved' : 'Rejected', by:meId(), decidedAt:nowIso(), note, reason };
      if (approve) { q.status = 'Ready'; q.approvedSig = sig(q); } else { q.status = 'Draft'; q.approvedSig = null; }
      const why = reason ? apWhy({ reason }) : note;
      hist(q, approve ? `${exc ? 'CEO exception approved' : 'Approved by Head of Commercial'}: ready to send${why ? ` · ${reason ? 'Why? ' : ''}${why}` : ''}` : `Approval rejected: ${reason ? 'Why? ' : ''}${why}`);
      OP.notify({ text:`${userName(meId())} ${approve?(exc?'approved the exception for':'approved'):'rejected'} quote ${q.id}${approve?'. It is ready to send.':'.'}`, href:OP.link('quotes',q.id), module:'quotes' });
      close(); done(q, approve ? `${q.id} approved and ready to send` : `${q.id} sent back to ${userName(q.preparedById)}`);
    }}]});
}
function followUpModal(q){
  if (!guard('quotes.send','set follow-ups')) return;
  OP.modal({ title:`Follow-up for ${q.id}`, sub:`${companyName(q.companyId)} · awaiting the customer's decision`,
    body:`<div class="field"><label for="fu-d">Follow up on</label><input class="input" id="fu-d" type="date" min="${OP.fmt.iso(OP.TODAY)}" value="${q.followUp || addDays(OP.TODAY,2)}"></div>`,
    actions:[{label:'Cancel'},{label:'Save follow-up', kind:'dark', onClick:(close, root) => { const d = root.querySelector('#fu-d').value; if (!d) return false; q.followUp = d; hist(q, `Follow-up set for ${OP.fmt.dateLong(d)}`); close(); done(q, `Follow-up set for ${OP.fmt.dateLong(d)}`); }}]});
}
/* stage-moves doc §3: asked when a quote is sent (it moves the deal to Quote Issued) and on a manual move in CRM */
const QUOTE_TYPES = ['New RFQ', 'Revised quote', 'Re-quote after rate change', 'Others'];
function sendModal(q){
  if (!guard('quotes.send','send quotes')) return;
  if (q.status !== 'Ready') return OP.toast('Only approved quotes can be sent', 'error');
  if (lapsed(q)) return OP.toast('Validity date has passed. Extend it before sending.', 'error');
  const r = OP.rfq(q.rfqId) || {}, deal = OP.deal(q.dealId), cust = companyName(q.companyId);
  const moveDeal = deal && ['prospect','contacted','qualified'].includes(deal.stage);
  OP.modal({ title:`Send ${q.id} to ${cust}?`,
    body:`<div class="stack"><p class="qt-mini">The customer can then accept or decline it from their quote view.${moveDeal ? ` Deal ${esc(deal.id)} moves to Quote Issued.` : ''}</p>
      <fieldset class="crm-mq"><legend>Quote type <span class="req">*</span></legend>
        <div class="crm-mq-opts" role="radiogroup">${QUOTE_TYPES.map(o => `<label class="crm-mq-opt"><input type="radio" name="sd-type" value="${esc(o)}"><span>${esc(o)}</span></label>`).join('')}</div>
        <div class="field crm-mq-other" hidden><label for="sd-type-t">Describe the quote type <span class="req">*</span></label><textarea class="textarea" id="sd-type-t" rows="2" placeholder="Type the answer"></textarea></div></fieldset>
      <div class="field"><label for="sd-note">Note (optional)</label><textarea class="textarea" id="sd-note" placeholder="Anything the team should know about this send"></textarea></div></div>`,
    onOpen(root){
      const go = root.querySelector('#sd-go'), other = root.querySelector('.crm-mq-other'), t = root.querySelector('#sd-type-t');
      const sync = () => { const v = (root.querySelector('input[name=sd-type]:checked') || {}).value; other.hidden = v !== 'Others'; const ok = !!v && (v !== 'Others' || !!t.value.trim()); go.disabled = !ok; go.setAttribute('aria-disabled', String(!ok)); };
      root.querySelector('.crm-mq-opts').addEventListener('change', () => { sync(); if (!other.hidden) t.focus(); }); t.addEventListener('input', sync); sync();
    },
    actions:[{label:'Cancel'},{label:'Send quote', kind:'primary', icon:'send', id:'sd-go', onClick:(close, root) => {
      const pick = (root.querySelector('input[name=sd-type]:checked') || {}).value, typed = root.querySelector('#sd-type-t').value.trim();
      if (!pick || (pick === 'Others' && !typed)) return false;
      const qType = pick === 'Others' ? typed : pick;
      q.quoteType = qType;
      const note = root.querySelector('#sd-note').value.trim();
      q.status = 'Sent'; q.sentAt = nowIso(); q.sentBy = meId(); q.followUp = q.followUp || addDays(OP.TODAY, 2);
      hist(q, `Sent to ${cust}: awaiting customer decision${q.version>1?` (version ${q.version})`:''} · Quote type: ${qType}${note ? ` · ${note}` : ''}`);
      if (r.id && r.status !== 'Cancelled' && r.status !== 'Quoted') { r.status = 'Quoted'; (r.history=r.history||[]).push({ at:nowIso(), by:meId(), text:`Quote ${q.id} sent: status changed to Quoted` }); OP.emit('data', { type:'rfq', id:r.id }); }
      if (deal) {
        deal.quoteIds = deal.quoteIds || []; if (!deal.quoteIds.includes(q.id)) deal.quoteIds.push(q.id);
        if (moveDeal) {
          const from = deal.stage; deal.stage = 'quote';
          /* same record as a manual move in CRM: the quote type is the stage-move answer */
          (deal.stageReasons ||= {}).quote = { q:'Quote type', a:qType, other: pick === 'Others', at:nowIso(), by:meId(), via:q.id };
          const H = OP.data.dealHistory = OP.data.dealHistory || {};
          (H[deal.id] ||= []).unshift({ at:nowIso().slice(0,16), by:meId(), t:`Moved deal from ${({ prospect:'Prospect', contacted:'Contacted', qualified:'Qualified' })[from] || from} to Quote Issued`, tag:'Quote Issued', comment:`Quote ${q.id} sent · Quote type ${qType}` });
          OP.emit('data', { type:'deal', id:deal.id, stage:'quote', from, reason:`Quote ${q.id} sent` });
        }
        else OP.emit('data', { type:'deal', id:deal.id });
      }
      OP.notify({ text:`${q.id} was sent to ${cust} and is awaiting their decision.`, href:OP.link('quotes',q.id), module:'quotes' });
      close(); done(q, `${q.id} sent to ${cust} — awaiting their decision`);
    }}]});
}
function acceptModal(q){
  if (!guard('quotes.respond','record customer decisions')) return;
  if (lapsed(q)) return OP.toast('Validity has lapsed. Extend it before recording acceptance.', 'error');
  const cust = companyName(q.companyId);
  OP.modal({ title:`Record ${q.id} as accepted?`,
    body:`<div class="stack"><p class="qt-mini">${esc(cust)} accepted the quote. It becomes read-only and Operations can create the shipment.</p>
      <div class="field"><label for="ac-note">Note (optional)</label><textarea class="textarea" id="ac-note" placeholder="e.g. Confirmed by email, PO 4471"></textarea></div></div>`,
    actions:[{label:'Cancel'},{label:'Record accepted', kind:'primary', icon:'thumbUp', onClick:(close, root) => {
      const note = root.querySelector('#ac-note').value.trim();
      q.status = 'Accepted'; q.acceptedAt = OP.fmt.iso(OP.TODAY); q.acceptedBy = meId(); q.acceptedVia = 'recorded by sales'; q.customerRef = note || q.customerRef;
      hist(q, `Customer accepted the quote (recorded by ${userName(meId())})${note ? ` · ${note}` : ''}`);
      OP.notify({ text:`${cust} accepted quote ${q.id} (${fm(totals(q).total,q.currency)}). Create the shipment.`, href:OP.link('quotes',q.id), module:'quotes' });
      if (q.dealId) OP.emit('data', { type:'deal', id:q.dealId, quoteAccepted:q.id });
      const msg = shipOnAccept(q);
      close(); done(q, msg);
    }}]});
}
function declineModal(q){
  if (!guard('quotes.respond','record customer decisions')) return;
  OP.modal({ title:`Record ${q.id} as declined`, sub:'Let the commercial team know why, so they can follow up.',
    body:`<div class="stack"><div class="field"><label for="dc-r">Reason <span class="req">*</span></label><select class="select" id="dc-r">${OP.options(DECLINE_REASONS,'','Select a reason')}</select></div>
      <div class="field"><label for="dc-n">Additional note</label><textarea class="textarea" id="dc-n" placeholder="Optional, e.g. Found a lower rate from another forwarder for this lane."></textarea></div></div>`,
    actions:[{label:'Cancel'},{label:'Confirm decline', kind:'danger', id:'dc-go', onClick:(close, root) => {
      const reason = root.querySelector('#dc-r').value; if (!reason) return false;
      q.status = 'Declined'; q.declineReason = reason; q.declineNote = root.querySelector('#dc-n').value.trim(); q.declinedAt = nowIso(); q.declinedVia = 'recorded by sales';
      hist(q, `Customer declined: ${reason}${q.declineNote?` · ${q.declineNote}`:''}`);
      OP.notify({ text:`${companyName(q.companyId)} declined quote ${q.id}: ${reason}.`, href:OP.link('quotes',q.id), module:'quotes' });
      close(); done(q, `${q.id} declined`);
    }}],
    onOpen(root){ const b = root.querySelector('#dc-go'); b.disabled = true; root.querySelector('#dc-r').onchange = e => b.disabled = !e.target.value; }});
}
function extendModal(q){
  if (!canExpire()) return OP.toast(no('extend quote validity'), 'error');
  OP.modal({ title:`Extend validity of ${q.id}`, sub:`Currently valid until ${OP.fmt.dateLong(validUntil(q))}`,
    body:`<div class="field"><label for="ex-d">New valid-until date</label><input class="input" id="ex-d" type="date" min="${OP.fmt.iso(OP.TODAY)}" value="${addDays(OP.TODAY,7)}"><span class="err-msg" hidden>Pick a date from today onwards.</span></div>`,
    actions:[{label:'Cancel'},{label:'Extend validity', kind:'dark', onClick:(close, root) => {
      const d = root.querySelector('#ex-d').value; if (!d || d < OP.fmt.iso(OP.TODAY)) { const f = root.querySelector('.field'); f.classList.add('err'); f.querySelector('.err-msg').hidden = false; return false; }
      q.validUntil = d; q.validDays = Math.max(1, Math.round((OP.fmt.toDate(d) - OP.fmt.toDate(String(q.issued).slice(0,10)))/864e5));
      hist(q, `Validity extended to ${OP.fmt.dateLong(d)}`); close(); done(q, `${q.id} now valid until ${OP.fmt.dateLong(d)}`);
    }}]});
}
function expire(q){
  if (!canExpire()) return OP.toast(no('expire quotes'), 'error');
  OP.confirm({ title:`Mark ${q.id} as expired?`, message:'The customer can no longer accept it. You can duplicate it later as a new draft.', confirmLabel:'Mark expired', danger:true,
    onConfirm: () => { q.status = 'Expired'; hist(q, 'Marked as expired'); done(q, `${q.id} marked as expired`); } });
}
function revise(q){
  if (!guard('quotes.create','revise quotes')) return;
  OP.confirm({ title:`Revise ${q.id}?`, message:`This creates version ${q.version+1}. Version ${q.version} is kept in history and the quote goes back to Draft; it needs approval again before it is sent. The customer can only accept the latest version.`, confirmLabel:`Create version ${q.version+1}`,
    onConfirm: () => {
      q.versions = q.versions || []; q.versions.push({ version:q.version, status:STATUS_CHIP[q.status]?.[0] || q.status, at:nowIso(), sentAt:q.sentAt, total:totals(q).total, currency:q.currency, charges:JSON.parse(JSON.stringify(q.charges)), validUntil:validUntil(q) });
      q.version += 1; q.status = 'Draft'; q.sentAt = null; q.approval = null; q.approvedSig = null; hist(q, `Version ${q.version} started (v${q.version-1} kept in history); needs approval again`);
      OP.emit('data', { type:'quote', id:q.id }); OP.toast(`Version ${q.version} of ${q.id} started`); OP.go('quotes', q.id);
    }});
}
function versionModal(q, v){
  OP.modal({ title:`${q.id} · version ${v.version}`, sub:`${v.status} · saved ${OP.fmt.dateTime(v.at)} · valid until ${OP.fmt.dateLong(v.validUntil)}`, size:'wide',
    body:`<div class="table-wrap"><table class="tbl"><thead><tr><th>Description</th><th>Basis</th><th class="num">Qty</th><th class="num">Unit sell</th><th class="num">Total</th></tr></thead><tbody>${v.charges.map(c => `<tr><td>${esc(c.desc)}</td><td>${esc(c.basis)}</td><td class="num">${c.qty}</td><td class="num">${fm(c.sell, c.cur||v.currency)}</td><td class="num gold strong">${fm(c.sell*c.qty, c.cur||v.currency)}</td></tr>`).join('')}</tbody></table></div>
      <p class="qt-vtot">Total <b class="gold">${fm(v.total, v.currency)}</b></p>`, actions:[{label:'Close'}]});
}
function duplicate(q){
  if (!guard('quotes.create','build quotes')) return;
  const r = OP.rfq(q.rfqId);
  const n = { ...JSON.parse(JSON.stringify(q)), id: nextQuoteId(), status:'Draft', issued: nowIso(), preparedById: meId(), version:1, versions:[], sentAt:null, acceptedAt:null, shipmentId:null,
    declineReason:null, declineNote:null, approval:null, approvedSig:null, belowMargin:false, validUntil: addDays(OP.TODAY, 7), validDays:7, history:[] };
  hist(n, `Duplicated from ${q.id}`);
  n.belowMargin = totals(n).below;
  D.quotes.unshift(n);
  if (r) { r.quoteIds = r.quoteIds || []; r.quoteIds.push(n.id); (r.history=r.history||[]).push({ at:nowIso(), by:meId(), text:`Quote ${n.id} duplicated from ${q.id}` }); }
  const deal = OP.deal(n.dealId); if (deal) { deal.quoteIds = deal.quoteIds || []; deal.quoteIds.push(n.id); }
  OP.emit('data', { type:'quote', id:n.id }); OP._renderRail?.();
  OP.toast(`${n.id} created from ${q.id}`); OP.go('quotes', n.id);
}
/* ---------- shipments are created automatically when a quote is Accepted ---------- */
const shipmentFor = q => (q.shipmentId && OP.shipment(q.shipmentId)) || D.shipments.find(x => x.quoteId === q.id) || null;
function opsOwnerFor(r){
  const ops = D.users.filter(u => u.status === 'Active' && u.role === 'Operations');
  if (!ops.length) return 'u-sa';
  const inBranch = ops.filter(u => u.branch === (r.branch || 'Lagos'));
  const pool = inBranch.length ? inBranch : ops;
  const load = id => D.shipments.filter(x => x.ownerId === id && x.status !== 'Completed' && x.status !== 'Cancelled').length;
  return pool.slice().sort((a,b) => load(a.id) - load(b.id) || a.id.localeCompare(b.id))[0].id;   // least-loaded Ops user
}
function autoShipment(q){
  const existing = shipmentFor(q);
  if (existing) { if (!q.shipmentId) q.shipmentId = existing.id; return { s: existing, created:false }; }
  const r = OP.rfq(q.rfqId) || {}, k = svcKind(r.service||''), deal = OP.deal(q.dealId);
  const mode = k === 'air' ? `Air ${r.shipmentType||'Import'}` : k === 'haul' ? 'Haulage' : k === 'customs' ? 'Customs Clearance' : `Ocean ${r.shipmentType||'Import'}`;
  const svc = { fcl:'FCL', lcl:'LCL', roro:'Ro-Ro', air:'Air Freight', haul:'Haulage', customs:'Customs Clearance' }[k];
  const sz = c => /HC|45/.test(c.size) || /high cube/i.test(c.type||'') ? '40HC' : /^20/.test(c.size) ? '20FT' : '40FT';
  const containers = k === 'lcl' && r.lcl ? `${r.lcl.cbm} CBM` : k === 'air' ? `${OP.fmt.num(chg(r)||0)} kg` : k === 'haul' && r.haulage ? `${r.haulage.count} truck${r.haulage.count===1?'':'s'}` : k === 'roro' && !(r.containers||[]).length ? (r.commodity||'') : (r.containers||[]).map(c => `${c.count} × ${sz(c)}`).join(', ');
  const t = totals(q), usd = n => q.currency === 'USD' ? n : n / rate(q.currency, q);
  const id = nextShipmentId(/air|ocean/i.test(mode) ? mode : `${mode} ${r.shipmentType || 'Import'}`, r.branch);
  q.shipmentId = id;                                     // link first, so a second pass can never create a duplicate
  const s = { id, dealId:q.dealId || null, quoteId:q.id, companyId:q.companyId, customer: deal?.name || companyName(q.companyId), mode, serviceType:svc, route:routeOf(r), status:'Pending',
    ownerId: opsOwnerFor(r), supportingOwnerIds:[], carrier:q.carrier||null, vessel:null, bl:r.bl||null, containers, etd:r.cargoReady||null, eta:null, created:OP.fmt.iso(OP.TODAY),
    sell: Math.round(usd(t.total)), budget: Math.round(usd(t.cost)), currency:'USD', rfqId:r.id || null, autoCreated:true };
  D.shipments.push(s);
  try { OP.ship?.ensure?.(s); } catch (e) {}
  hist(q, `Shipment ${id} created automatically (Pending) and assigned to ${userName(s.ownerId)}`, null);
  if (deal) { deal.shipmentIds = deal.shipmentIds || []; if (!deal.shipmentIds.includes(id)) deal.shipmentIds.push(id); }
  if (r.history) r.history.push({ at:nowIso(), by:null, text:`Shipment ${id} created from ${q.id}` });
  OP.notify({ text:`${id} created from ${q.id} — Pending, assigned to Ops (${userName(s.ownerId)}).`, href:OP.link('shipments',id), module:'shipments' });
  return { s, created:true };
}
function emitShipment(q, s){ OP.emit('data', { type:'shipment', id:s.id }); if (q.dealId) OP.emit('data', { type:'deal', id:q.dealId }); }
let ensuring = false;
function ensureShipments(){
  if (ensuring) return [];
  ensuring = true; const made = [];
  try {
    D.quotes.filter(q => q.status === 'Accepted').sort((a,b) => String(a.id).localeCompare(String(b.id))).forEach(q => {
      if (shipmentFor(q)) { if (!q.shipmentId) q.shipmentId = shipmentFor(q).id; return; }   // re-check right before creating
      const { s, created } = autoShipment(q); if (created) made.push([q, s]);
    });
  } finally { ensuring = false; }
  made.forEach(([q, s]) => { emitShipment(q, s); OP.emit('data', { type:'quote', id:q.id, shipment:s.id }); });
  if (made.length) OP._renderRail?.();
  return made.map(([, s]) => s.id);
}
/* called right after any accept: creates (or finds) the shipment and returns the toast text */
function shipOnAccept(q){
  const { s, created } = autoShipment(q);
  if (created) emitShipment(q, s);
  return `Accepted. Shipment ${s.id} created (Pending).`;
}
OP.quotes = Object.assign(OP.quotes || {}, { ensureShipments });
(async () => { try { await OP.sync?.whenReady; } catch (e) {} ensureShipments(); })();
const ensureSoon = OP.debounce(() => ensureShipments(), 300);
OP.on('data', e => { if (e && (e.type === 'quote' || e.type === 'restore') && !ensuring) ensureSoon(); });

/* ======================================================================
   register
   ====================================================================== */
OP.register('quotes', {
  title:'Quotes', icon:'quote',
  badge: () => isCust() ? (D.quotes.filter(q => q.companyId === OP.me()?.companyId && q.status === 'Sent' && !lapsed(q)).length || null) : (D.quotes.filter(q => q.status === 'Draft' && needsApproval(q) && canApproveQ(q)).length || null),
  render(el, parts){
    const [a, b] = parts;
    if (!a) return master(el, null);
    if (a === 'new') {
      if (!b) { master(el, null); return newQuoteModal(); }
      const r = OP.rfq(b); if (!r) return notFound(el, b, 'RFQ');
      if (!canBuild()) { master(el, null); return OP.toast(no('build quotes'), 'error'); }
      if (r.status === 'Cancelled') { OP.toast(`${r.id} is cancelled. Reopen it before you price it.`, 'error'); return OP.go('rfq', r.id); }
      return master(el, { rfq:r });
    }
    const q = OP.quote(a); if (!q) return notFound(el, a);
    master(el, { q });
  }
});
})();
