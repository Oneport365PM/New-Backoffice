/* ==========================================================================
   Quotes module — build, approve, send and close out quotes
   Routes: #quotes (list) · #quotes--<id> (document) · #quotes--<id>--edit
           #quotes--new--<rfqId> (builder)
   Ported from "OnePort CRM Deals" (quote document, charges, terms, deal strip)
   and the OnePort365 customer portal (quote list, accept / decline, shipment
   on acceptance), plus the RFQ & Quotes UAT cases (margin, currency, validity,
   revisions, expiry, locking, CSV export).
   ========================================================================== */
(function(){
const D = OP.data, esc = OP.esc, I = OP.icon;

const FLOOR = 0.10;                                   // margin floor (markup on cost)
const FX = { USD:1, EUR:0.92, GBP:0.79 };              // per 1 USD; NGN comes from the quote's own rate
const DEFAULT_FX = 1550;
const BASES = ['Per container','Per BL','Per shipment','Per kg','Per CBM','Per unit','Per truck','Per day','Minimum'];
const CURS = ['USD','NGN','EUR','GBP'];
const PRESETS = [['Ocean freight','Per container'],['Air freight','Per kg'],['Terminal handling (THC)','Per container'],['Documentation fee','Per BL'],['Customs clearance','Per BL'],
  ['Haulage to warehouse','Per container'],['Cargo insurance','Per shipment'],['Carbon levy','Per container'],['Pickup at origin','Per shipment'],['NAFDAC permit','Per container'],['Screening & handling','Per shipment'],['Port charges','Per unit']];
const STATUS_CHIP = { Draft:['Draft','grey'], Ready:['Ready to send','lime'], Sent:['Awaiting customer','gold'], Accepted:['Accepted','green'], Declined:['Declined','red'], Expired:['Expired','red'] };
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
const userName = id => OP.user(id)?.name || '—';
const companyName = id => OP.company(id)?.name || '—';
const fm = (n, cur) => OP.fmt.money(Math.round((+n||0)*100)/100, cur, { decimals:2 });
const pct = m => m == null || !isFinite(m) ? '—' : (m*100).toFixed(1) + '%';
const r2 = n => Math.round((+n||0)*100)/100;
const addDays = (d, n) => { const x = new Date(OP.fmt.toDate(d instanceof Date ? d : String(d).slice(0,10))); x.setDate(x.getDate()+n); return OP.fmt.iso(x); };
const no = what => `Your role can't ${what}`;
const dis = (ok, what) => ok ? '' : `disabled title="${esc(no(what))}"`;
const canBuild = () => OP.can('quotes.create');
const canApprove = () => OP.can('quotes.approve');
const routeOf = r => r ? (svcKind(r.service)==='haul' && r.haulage ? `${short(r.haulage.pickup)} → ${short(r.haulage.delivery)}` : `${short(r.origin)} → ${short(r.destination)}`) : '—';

function rate(cur, q){ return cur === 'NGN' ? (+q.fx || DEFAULT_FX) : (FX[cur] || 1); }
function conv(amount, from, q){ return from === q.currency ? amount : amount / rate(from, q) * rate(q.currency, q); }
function totals(q){
  let cost = 0, sell = 0, low = null; const curs = new Set();
  (q.charges||[]).forEach(c => {
    const cur = c.cur || q.currency; curs.add(cur);
    cost += conv((+c.cost||0)*(+c.qty||0), cur, q); sell += conv((+c.sell||0)*(+c.qty||0), cur, q);
    const m = +c.cost > 0 ? (+c.sell / +c.cost - 1) : null;
    if (m != null && (!low || m < low.m)) low = { m, desc:c.desc };
  });
  const discount = +q.discount || 0, total = sell - discount, profit = total - cost;
  const margin = cost > 0 ? profit / cost : null;
  const below = (q.charges||[]).length > 0 && ((margin != null && margin < FLOOR - 1e-9) || (low && low.m < FLOOR - 1e-9));
  return { cost, sell, discount, total, profit, margin, low, below, mixed: [...curs].some(c => c !== q.currency) };
}
const validUntil = q => q.validUntil || addDays(q.issued, q.validDays || 7);
const lapsed = q => ['Draft','Ready','Sent'].includes(q.status) && validUntil(q) < OP.fmt.iso(OP.TODAY);
const needsApproval = q => q.approval && q.approval.status === 'Pending';
function chip(q){
  if (q.status === 'Draft' && needsApproval(q)) return OP.chip('Needs approval','red','alert');
  if (q.status === 'Draft' && q.approval?.status === 'Rejected') return OP.chip('Approval rejected','red');
  const [l,k] = STATUS_CHIP[q.status] || [q.status,'grey']; return OP.chip(l,k);
}
const sig = q => JSON.stringify((q.charges||[]).map(c => [c.desc,c.qty,c.cost,c.sell,c.cur])) + '|' + (q.discount||0) + '|' + q.currency;
const hist = (q, text, by = D.currentUserId) => (q.history = q.history || []).push({ at: nowIso(), by, text });

/* ---------- enrich shared records (runs before OP.boot) ---------- */
D.quotes.forEach(q => {
  q.version = q.version || 1; q.fx = q.fx || DEFAULT_FX; q.discount = q.discount || 0; q.versions = q.versions || [];
  q.freeDays = q.freeDays ?? (q.carrier ? 7 : null);
  q.charges.forEach(c => { c.cur = c.cur || q.currency; });
  if (q.belowMargin && !q.approval) q.approval = { status:'Pending', requestedBy: q.preparedById, at: q.issued };
  if (!q.history) {
    q.history = [{ at:q.issued, by:q.preparedById, text:`Quote created from ${q.rfqId}` }];
    if (q.approval) q.history.push({ at:q.issued, by:q.preparedById, text:`Below the ${FLOOR*100}% margin floor: approval requested` });
    if (['Sent','Accepted','Declined'].includes(q.status)) { q.sentAt = q.sentAt || q.issued; q.history.push({ at:q.issued, by:q.ownerId, text:`Sent to ${OP.contact(OP.rfq(q.rfqId)?.contactId)?.name || 'customer'}` }); }
    if (q.status === 'Ready') q.history.push({ at:q.issued, by:q.preparedById, text:'Marked ready to send' });
    if (q.status === 'Accepted') q.history.push({ at:q.acceptedAt || q.issued, by:q.ownerId, text:'Customer accepted the quote' });
    if (q.status === 'Expired') q.history.push({ at:addDays(q.issued, q.validDays||7), by:null, text:'Quote expired without a response' });
  }
  if (q.status === 'Accepted' && !q.shipmentId) { const s = D.shipments.find(x => x.quoteId === q.id); if (s) q.shipmentId = s.id; }
});

const ui = { q:'', status:'', owner:'', cur:'', view:'internal' };

function nextQuoteId(){
  const t = OP.TODAY, pre = `Q-${String(t.getFullYear()).slice(2)}-${String(t.getMonth()+1).padStart(2,'0')}-`;
  return pre + String(Math.max(0, ...D.quotes.map(q => +String(q.id).slice(-3) || 0)) + 1).padStart(3,'0');
}
function nextShipmentId(){
  const n = Math.max(0, ...D.shipments.map(s => +(/(\d+)$/.exec(s.id)||[])[1] || 0)) + 1;
  return 'ZELO' + String(n).padStart(6,'0');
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
   ====================================================================== */
const STATUS_FILTERS = [['Draft','Draft'],['approval','Needs approval'],['Ready','Ready to send'],['Sent','Awaiting customer'],['Accepted','Accepted'],['Declined','Declined'],['Expired','Expired']];
function matches(q, st){ return st === 'approval' ? q.status === 'Draft' && needsApproval(q) : q.status === st; }
function filtered(){
  const s = ui.q.trim().toLowerCase();
  return D.quotes.filter(q => {
    if (ui.status && !matches(q, ui.status)) return false;
    if (ui.owner && q.preparedById !== ui.owner && q.ownerId !== ui.owner) return false;
    if (ui.cur && q.currency !== ui.cur) return false;
    if (!s) return true;
    const r = OP.rfq(q.rfqId);
    return [q.id, q.rfqId, q.dealId, companyName(q.companyId), r?.service, r?.origin, r?.destination, q.carrier, userName(q.preparedById), userName(q.ownerId)].join(' ').toLowerCase().includes(s);
  }).sort((a,b) => String(b.issued).localeCompare(String(a.issued)));
}
function renderList(el){
  if (!OP.can('quotes.view')) return denied(el);
  const people = D.users.filter(u => D.quotes.some(q => q.preparedById === u.id || q.ownerId === u.id));
  el.innerHTML = `<div class="qt">
    <div class="qt-top"><p class="qt-lead">Quotes priced from RFQs. Below ${FLOOR*100}% margin needs a Sales Manager's approval before it goes to the customer.</p>
      <div class="row-tight qt-acts"><button class="btn btn-outline" id="qt-export">${I('download',17)}Export CSV</button>
      <button class="btn btn-primary" id="qt-new" ${dis(canBuild(),'build quotes')}>${I('plus',17)}New quote</button></div></div>
    <div class="kpis k4" id="qt-kpis"></div>
    <div class="toolbar">
      <label class="search">${I('search',17)}<input class="input" id="qt-q" placeholder="Search quote, RFQ, deal, customer or carrier…" value="${esc(ui.q)}" aria-label="Search quotes"></label>
      <select class="select" id="qt-status" aria-label="Status">${OP.options(STATUS_FILTERS.map(([v,l])=>({value:v,label:l})), ui.status, 'All statuses')}</select>
      <select class="select" id="qt-owner" aria-label="People">${OP.options(people.map(u=>({value:u.id,label:u.name})), ui.owner, 'All owners')}</select>
      <select class="select" id="qt-cur" aria-label="Currency">${OP.options(CURS, ui.cur, 'All currencies')}</select>
    </div>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>Quote</th><th>Customer</th><th>RFQ</th><th>Status</th><th class="num">Total</th><th class="num">Margin</th><th>Valid until</th><th>Prepared by</th><th>Issued</th></tr></thead><tbody id="qt-body"></tbody></table>
      <div class="tbl-foot" id="qt-foot"></div></div></div>`;
  const $ = s => el.querySelector(s);
  $('#qt-q').addEventListener('input', OP.debounce(e => { ui.q = e.target.value; paint(el); }, 120));
  [['#qt-status','status'],['#qt-owner','owner'],['#qt-cur','cur']].forEach(([s,k]) => $(s).onchange = e => { ui[k] = e.target.value; paint(el); });
  $('#qt-new').onclick = newQuoteModal;
  $('#qt-export').onclick = () => exportCsv(filtered());
  paint(el);
}
function paint(el){
  const list = filtered();
  const n = st => D.quotes.filter(q => matches(q, st)).length;
  const sentVal = D.quotes.filter(q => q.status === 'Sent').reduce((s,q) => s + conv(totals(q).total, q.currency, {currency:'USD', fx:q.fx}), 0);
  const won = D.quotes.filter(q => q.status === 'Accepted').length, closed = won + D.quotes.filter(q => q.status === 'Declined').length;
  const k = (st, label, val, meta, icon, cls='') => `<button class="kpi qt-kpi ${ui.status===st?'tint':''}" data-k="${st}" aria-pressed="${ui.status===st}"><div class="k-label">${label}</div><div class="k-value ${cls}">${val}</div><div class="k-meta">${meta}</div><span class="k-ico">${I(icon,17)}</span></button>`;
  el.querySelector('#qt-kpis').innerHTML =
    k('Draft','Drafts', n('Draft'), 'Being priced', 'edit') +
    k('approval','Needs approval', n('approval'), `Below the ${FLOOR*100}% margin floor`, 'alert', n('approval') ? 'red' : '') +
    k('Sent','Awaiting customer', n('Sent'), `${OP.fmt.compact(Math.round(sentVal))} out with customers`, 'send', 'gold') +
    k('Accepted','Accepted', won, closed ? `${Math.round(won/closed*100)}% win rate on decided quotes` : 'No decisions yet', 'thumbUp');
  OP.qsa('.qt-kpi', el).forEach(b => b.onclick = () => { ui.status = ui.status === b.dataset.k ? '' : b.dataset.k; el.querySelector('#qt-status').value = ui.status; paint(el); });
  const body = el.querySelector('#qt-body');
  body.innerHTML = list.length ? list.map(q => { const t = totals(q), r = OP.rfq(q.rfqId), lp = lapsed(q);
    return `<tr class="click ${q.status==='Expired'||lp?'expired':''}" data-id="${q.id}" tabindex="0">
      <td class="nowrap"><div class="t-main">${q.id}</div><div class="t-sub">${q.version>1?`Version ${q.version} · `:''}${esc(r?.service||'')}</div></td>
      <td><div class="strong">${esc(companyName(q.companyId))}</div><div class="t-sub nowrap">${esc(routeOf(r))}</div></td>
      <td class="nowrap"><a class="link" href="${OP.link('rfq',q.rfqId)}">${q.rfqId}</a></td>
      <td>${chip(q)}</td>
      <td class="num nowrap"><span class="gold strong">${fm(t.total, q.currency)}</span></td>
      <td class="num"><span class="${t.below?'red strong':''}">${pct(t.margin)}</span></td>
      <td class="nowrap ${lp?'red strong':''}">${OP.fmt.dateLong(validUntil(q))}${lp?'<div class="t-sub red">Validity lapsed</div>':''}</td>
      <td>${OP.who(q.preparedById)}</td>
      <td class="nowrap">${OP.fmt.date(q.issued)}</td></tr>`; }).join('')
    : `<tr><td colspan="9"><div class="empty"><div class="e-ico">${I('quote',24)}</div><h3>No quotes match</h3><p>Try another search or <button class="link" id="qt-clear">clear the filters</button>.</p></div></td></tr>`;
  OP.qsa('tr[data-id]', body).forEach(tr => { tr.onclick = e => { if (!e.target.closest('a')) OP.go('quotes', tr.dataset.id); }; tr.onkeydown = e => { if (e.key === 'Enter') OP.go('quotes', tr.dataset.id); }; });
  const c = body.querySelector('#qt-clear'); if (c) c.onclick = () => { Object.assign(ui, {q:'',status:'',owner:'',cur:''}); OP.refresh(); };
  el.querySelector('#qt-foot').innerHTML = `<span>Showing <b>${list.length}</b> of ${D.quotes.length} quotes</span><span>Totals in each quote's own currency</span>`;
}
function exportCsv(list){
  if (!list.length) return OP.toast('Nothing to export: no quotes match the filters', 'error');
  const q = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
  const head = ['Quote','Version','Customer','RFQ','Deal','Status','Currency','Total','Cost','Margin %','Valid until','Carrier','Prepared by','Issued'];
  const rows = list.map(x => { const t = totals(x); return [x.id, x.version, companyName(x.companyId), x.rfqId, x.dealId, chip(x).replace(/<[^>]+>/g,''), x.currency, t.total.toFixed(2), t.cost.toFixed(2), t.margin==null?'':(t.margin*100).toFixed(1), validUntil(x), x.carrier||'', userName(x.preparedById), OP.fmt.date(x.issued)].map(q).join(','); });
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

/* ======================================================================
   BUILDER  (#quotes--new--<rfqId>, #quotes--<id>--edit)
   ====================================================================== */
function renderBuilder(el, r, q){
  if (!OP.can('quotes.view')) return denied(el);
  const editing = !!q;
  OP.setCrumbs(editing ? [{label:'Quotes', href:OP.link('quotes')}, {label:q.id, href:OP.link('quotes',q.id)}, {label:'Edit'}] : [{label:'Quotes', href:OP.link('quotes')}, {label:`New quote · ${r.id}`}]);
  if (!canBuild()) { el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('lock',24)}</div><h3>${no('build quotes')}</h3><p>Ask the pricing team or the sales owner to price this RFQ.</p><a class="btn btn-outline" href="${editing?OP.link('quotes',q.id):OP.link('rfq',r.id)}">${I('arrowLeft',16)}Back</a></div></div>`; return; }
  if (editing && !['Draft','Ready'].includes(q.status)) { OP.toast(q.status === 'Sent' ? 'Sent quotes are revised as a new version. Use Revise quote.' : `${q.status} quotes are locked. Duplicate it to start a new one.`, 'error'); return OP.go('quotes', q.id); }
  if (!editing && r.status === 'Cancelled') { el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('alert',24)}</div><h3>${r.id} is cancelled</h3><p>Reopen the RFQ before you price it.</p><a class="btn btn-outline" href="${OP.link('rfq',r.id)}">Open RFQ</a></div></div>`; return; }
  const k = svcKind(r.service), deal = OP.deal(r.dealId);
  const w = editing ? JSON.parse(JSON.stringify(q)) : {
    rfqId:r.id, currency: k === 'customs' ? 'NGN' : 'USD', fx: DEFAULT_FX, charges:[], discount:0, carrier:'', transit:'', freeDays:'', terms: DEFAULT_TERMS, notes:'', version:1 };
  w.validUntil = editing ? validUntil(q) : addDays(OP.TODAY, 7);
  const back = editing ? OP.link('quotes', q.id) : OP.link('rfq', r.id);
  const cargo = cargoSummary(r);
  el.innerHTML = `<div class="qt qt-builder">
    <a class="back" href="${back}">${I('arrowLeft',16)} ${editing?'Back to quote':'Back to RFQ'}</a>
    <div class="page-head"><div><h1>${editing ? `Edit ${q.id}${q.version>1?` · v${q.version}`:''}` : 'Build quote'}</h1><div class="sub">${esc(companyName(r.companyId))} · ${esc(r.service)} · ${esc(routeOf(r))}</div></div></div>
    <div class="qt-bcols">
      <div class="stack">
        <section class="card">
          <div class="card-head"><h3>Booking details</h3><a class="link small" href="${OP.link('rfq',r.id)}">${r.id}</a></div>
          <div class="card-pad"><div class="kv c4">
            ${kv('Customer', esc(companyName(r.companyId)))}${kv('Contact', esc(OP.contact(r.contactId)?.name||'—'))}${kv('Service', esc(r.service))}${kv('Incoterms', esc(r.incoterm))}
            ${kv(k==='haul'?'Pickup':'Origin', esc(r.origin))}${kv(k==='haul'?'Delivery':'Destination', esc(r.destination))}${kv('Cargo', esc(cargo))}${kv('Cargo ready', r.cargoReady?OP.fmt.dateLong(r.cargoReady):'—')}
          </div>${(r.services||[]).length?`<div class="row-tight qt-svcs">${r.services.map(s=>OP.chip(s,'lime')).join('')}</div>`:''}</div>
        </section>
        <section class="card">
          <div class="card-head"><h3>Quote details</h3></div>
          <div class="card-pad"><div class="form-grid qt-g3">
            <div class="field"><label for="qt-cur">Quote currency</label><select class="select" id="qt-cur">${OP.options(CURS, w.currency)}</select></div>
            <div class="field"><label for="qt-fx">Exchange rate (₦ per $1)</label><input class="input" id="qt-fx" type="number" min="1" step="any" value="${esc(w.fx)}"><span class="hint">Used when lines are in another currency.</span><span class="err-msg" hidden></span></div>
            <div class="field" data-f="valid"><label for="qt-valid">Valid until <span class="req">*</span></label><input class="input" id="qt-valid" type="date" min="${OP.fmt.iso(OP.TODAY)}" value="${esc(w.validUntil)}"><span class="hint" id="qt-valid-h"></span><span class="err-msg" hidden></span></div>
            <div class="field"><label for="qt-carrier">Carrier</label><input class="input" id="qt-carrier" placeholder="E.g. Maersk" value="${esc(w.carrier||'')}"></div>
            <div class="field"><label for="qt-transit">Transit time</label><input class="input" id="qt-transit" placeholder="E.g. 21 days" value="${esc(w.transit||'')}"></div>
            <div class="field"><label for="qt-free">Free days</label><input class="input" id="qt-free" type="number" min="0" step="1" placeholder="E.g. 7" value="${esc(w.freeDays??'')}"></div>
          </div></div>
        </section>
        <section class="card">
          <div class="card-head qt-chead"><h3>Charges</h3><div class="row-tight">
            <button class="btn btn-outline btn-sm" id="qt-rates">${I('rates',16)}Add from rates</button>
            <button class="btn btn-dark btn-sm" id="qt-add">${I('plus',16)}Add charge</button></div></div>
          <div class="qt-cwrap"><table class="tbl qt-ctbl"><thead><tr><th>Description</th><th>Basis</th><th class="num">Qty</th><th>Cur</th><th class="num">Unit cost</th><th class="num">Margin %</th><th class="num">Unit sell</th><th class="num">Line total</th><th></th></tr></thead><tbody id="qt-lines"></tbody></table></div>
          <datalist id="qt-presets">${PRESETS.map(p=>`<option value="${esc(p[0])}">`).join('')}</datalist>
          <div class="qt-cfoot"><span class="muted small">Sell = cost × (1 + margin). Change the sell price and the margin is worked out for you. Margin and cost never appear on the customer copy.</span></div>
        </section>
        <section class="card">
          <div class="card-head"><h3>Terms & notes</h3></div>
          <div class="card-pad form-grid">
            <div class="field full"><label for="qt-terms">Quote terms</label><textarea class="textarea" id="qt-terms">${esc(w.terms||'')}</textarea><span class="hint">Shown above the standard OnePort365 terms and conditions.</span></div>
            <div class="field full"><label for="qt-notes">Note to customer</label><textarea class="textarea" id="qt-notes" placeholder="Optional, e.g. Rates exclude duty and VAT.">${esc(w.notes||'')}</textarea></div>
          </div>
        </section>
      </div>
      <aside class="qt-sticky"><section class="card card-pad" id="qt-sum"></section></aside>
    </div></div>`;
  const $ = s => el.querySelector(s);
  const bind = (id, key, num) => $('#'+id).addEventListener('input', e => { w[key] = num ? (e.target.value === '' ? '' : +e.target.value) : e.target.value; paintSum(); paintValid(); });
  bind('qt-fx','fx',1); bind('qt-valid','validUntil'); bind('qt-carrier','carrier'); bind('qt-transit','transit'); bind('qt-free','freeDays',1); bind('qt-terms','terms'); bind('qt-notes','notes');
  $('#qt-cur').onchange = e => { const old = w.currency; w.currency = e.target.value; w.charges.forEach(c => { if (c.cur === old && !c.locked) c.cur = w.currency; }); paintLines(); paintSum(); };
  const paintValid = () => { const d = w.validUntil ? OP.fmt.daysFromToday(w.validUntil) : null; $('#qt-valid-h').textContent = d == null ? '' : d < 0 ? 'In the past' : d === 0 ? 'Expires today' : `${d} day${d===1?'':'s'} from today`; };
  paintValid();

  function paintLines(){
    const tb = $('#qt-lines');
    if (!w.charges.length) { tb.innerHTML = `<tr><td colspan="9"><div class="empty qt-empty"><div class="e-ico">${I('charges',22)}</div><h3>No charges yet</h3><p>Pull prices from the rate sheet or add a charge line by hand.</p></div></td></tr>`; return; }
    tb.innerHTML = w.charges.map((c,i) => { const m = +c.cost > 0 ? (+c.sell/+c.cost - 1) : null, low = m != null && m < FLOOR - 1e-9;
      return `<tr data-i="${i}" class="${low?'qt-lowrow':''}">
        <td><input class="input qt-cell qt-desc" data-k="desc" list="qt-presets" value="${esc(c.desc)}" placeholder="Charge" aria-label="Description, line ${i+1}">${c.src?`<div class="t-sub">${esc(c.src)}</div>`:''}</td>
        <td><select class="select qt-cell qt-basis" data-k="basis" aria-label="Basis, line ${i+1}">${OP.options(BASES.includes(c.basis)?BASES:[c.basis,...BASES], c.basis)}</select></td>
        <td><input class="input qt-cell qt-n qt-qty" data-k="qty" type="number" min="0" step="any" value="${esc(c.qty)}" aria-label="Quantity, line ${i+1}"></td>
        <td><select class="select qt-cell qt-cursel" data-k="cur" aria-label="Currency, line ${i+1}">${OP.options(CURS, c.cur)}</select></td>
        <td><input class="input qt-cell qt-n" data-k="cost" type="number" min="0" step="any" value="${esc(c.cost)}" aria-label="Unit cost, line ${i+1}"></td>
        <td><input class="input qt-cell qt-n qt-m ${low?'qt-low':''}" data-k="margin" type="number" step="any" value="${m==null?'':r2(m*100)}" aria-label="Margin percent, line ${i+1}"></td>
        <td><input class="input qt-cell qt-n" data-k="sell" type="number" min="0" step="any" value="${esc(c.sell)}" aria-label="Unit sell, line ${i+1}"></td>
        <td class="num nowrap strong qt-lt">${fm((+c.sell||0)*(+c.qty||0), c.cur)}</td>
        <td class="actions"><button class="btn btn-ghost btn-icon qt-rm" aria-label="Remove line ${i+1}">${I('trash',16)}</button></td></tr>`; }).join('');
  }
  function onLine(e){
    const tr = e.target.closest('tr[data-i]'); if (!tr) return; const i = +tr.dataset.i, c = w.charges[i], key = e.target.dataset.k; if (!key) return;
    const v = e.target.value;
    if (key === 'desc' || key === 'basis') c[key] = v;
    else if (key === 'cur') { c.cur = v; c.locked = true; }
    else if (key === 'qty') c.qty = v === '' ? '' : +v;
    else if (key === 'cost') { c.cost = v === '' ? '' : +v; const m = +tr.querySelector('[data-k=margin]').value; if (v !== '' && !isNaN(m)) { c.sell = r2(+v * (1 + m/100)); tr.querySelector('[data-k=sell]').value = c.sell; } }
    else if (key === 'margin') { if (v !== '' && +c.cost > 0) { c.sell = r2(+c.cost * (1 + +v/100)); tr.querySelector('[data-k=sell]').value = c.sell; } }
    else if (key === 'sell') { c.sell = v === '' ? '' : +v; if (+c.cost > 0 && v !== '') tr.querySelector('[data-k=margin]').value = r2((+v/+c.cost - 1)*100); }
    if (key === 'desc' && e.type === 'change') { const p = PRESETS.find(p => p[0] === v); if (p && !c.basisTouched) { c.basis = p[1]; tr.querySelector('[data-k=basis]').value = p[1]; } }
    if (key === 'basis') c.basisTouched = true;
    const m = +c.cost > 0 ? (+c.sell/+c.cost - 1) : null, low = m != null && m < FLOOR - 1e-9;
    tr.classList.toggle('qt-lowrow', low); tr.querySelector('[data-k=margin]').classList.toggle('qt-low', low);
    tr.querySelector('.qt-lt').textContent = fm((+c.sell||0)*(+c.qty||0), c.cur);
    tr.querySelectorAll('.field-err').forEach(x => x.classList.remove('field-err')); e.target.classList.remove('qt-bad');
    paintSum();
  }
  $('#qt-lines').addEventListener('input', onLine); $('#qt-lines').addEventListener('change', onLine);
  $('#qt-lines').addEventListener('click', e => { const b = e.target.closest('.qt-rm'); if (!b) return; w.charges.splice(+b.closest('tr').dataset.i, 1); paintLines(); paintSum(); });
  const newLine = (desc='', basis='Per shipment', qty=1) => ({ desc, basis, qty, cost:'', margin:.15, sell:'', cur:w.currency });
  $('#qt-add').onclick = e => {
    const extra = (r.services||[]).filter(s => !w.charges.some(c => c.desc === s));
    OP.menu(e.currentTarget, [
      { label:'Blank charge line', icon:'plus', onClick: () => { w.charges.push(newLine()); paintLines(); paintSum(); focusLast(); } },
      ...(extra.length ? ['-', ...extra.map(s => ({ label:`${s} (requested)`, icon:'check', onClick: () => { const p = PRESETS.find(p => p[0].toLowerCase() === s.toLowerCase()); w.charges.push(newLine(s, p?p[1]:'Per shipment', /container/.test(p?.[1]||'') ? cCount(r) : 1)); paintLines(); paintSum(); focusLast('cost'); } }))] : []),
      '-', ...PRESETS.slice(0,8).map(([d,b]) => ({ label:d, onClick: () => { w.charges.push(newLine(d, b, b==='Per container'?cCount(r):b==='Per kg'?Math.round(chg(r)||1):1)); paintLines(); paintSum(); focusLast('cost'); } })),
    ]);
  };
  const focusLast = (k='desc') => setTimeout(() => OP.qsa(`#qt-lines tr:last-child [data-k=${k}]`, el)[0]?.focus(), 20);
  $('#qt-rates').onclick = () => ratesDrawer(r, w, () => {
    ['carrier','transit','freeDays'].forEach(k2 => { const id = {carrier:'qt-carrier',transit:'qt-transit',freeDays:'qt-free'}[k2]; $('#'+id).value = w[k2] ?? ''; });
    paintLines(); paintSum();
  });

  // summary: skeleton built once (buttons + discount input stay put so a blur-triggered repaint never eats a click)
  $('#qt-sum').innerHTML = `<div class="card-title">Summary</div>
    <div class="qt-sumrows" id="qt-sum-a"></div>
    <div class="qt-sumrows qt-disc"><div><label for="qt-discount">Discount (<span id="qt-dcur">${esc(w.currency)}</span>)</label><input class="input qt-cell qt-n" id="qt-discount" type="number" min="0" step="any" value="${esc(w.discount||'')}" placeholder="0"></div></div>
    <div id="qt-sum-b"></div>
    <div id="qt-errs"></div>
    <div class="qt-sumacts">
      <button class="btn btn-dark" id="qt-ready">Save & mark ready</button>
      <button class="btn btn-outline" id="qt-draft">Save draft</button>
      <a class="btn btn-ghost" href="${back}">Cancel</a>
    </div>`;
  $('#qt-discount').addEventListener('input', e => { w.discount = e.target.value === '' ? 0 : +e.target.value; paintSum(); });
  $('#qt-ready').onclick = () => save(true); $('#qt-draft').onclick = () => save(false);
  function paintSum(){
    const t = totals(w), approved = editing && q.approval?.status === 'Approved' && q.approvedSig === sig(w);
    const meter = Math.max(0, Math.min(1, (t.margin||0) / .4));
    $('#qt-dcur').textContent = w.currency;
    $('#qt-sum-a').innerHTML = `<div><span>Total cost</span><b class="tnum">${fm(t.cost, w.currency)}</b></div><div><span>Total sell</span><b class="tnum">${fm(t.sell, w.currency)}</b></div>`;
    $('#qt-sum-b').innerHTML = `<div class="qt-sumrows">
        <div class="qt-tot"><span>Quote total</span><b class="tnum">${fm(t.total, w.currency)}</b></div>
        <div><span>Profit</span><b class="tnum ${t.profit<0?'red':'green'}">${fm(t.profit, w.currency)}</b></div>
        <div><span>Margin on cost</span><b class="tnum ${t.below?'red':''}">${pct(t.margin)}</b></div>
      </div>
      <div class="qt-meter" aria-hidden="true"><span style="width:${meter*100}%" class="${t.below?'bad':''}"></span><i style="left:${FLOOR/.4*100}%"></i></div>
      <div class="qt-meter-l"><span>0%</span><span>Floor ${FLOOR*100}%</span><span>40%</span></div>
      ${t.mixed ? `<div class="qt-note">${I('info',15)}<span>Lines in other currencies are converted at $1 = ₦${OP.fmt.num(+w.fx||DEFAULT_FX)}${['EUR','GBP'].includes(w.currency)||w.charges.some(c=>c.cur==='EUR'||c.cur==='GBP')?`, $1 = €${FX.EUR} = £${FX.GBP}`:''}.</span></div>` : ''}
      ${!w.charges.length ? '' : t.below ? `<div class="qt-note bad">${I('alert',15)}<span>${approved ? 'Below the floor, already approved for these prices.' : `Below the ${FLOOR*100}% margin floor${t.low && t.low.m < FLOOR ? ` (${esc(t.low.desc||'a line')} at ${pct(t.low.m)})` : ''}. Saving sends it to a Sales Manager for approval.`}</span></div>` : `<div class="qt-note ok">${I('check',15,2.2)}<span>Above the ${FLOOR*100}% margin floor.</span></div>`}`;
    $('#qt-ready').textContent = t.below && !approved ? 'Save & request approval' : 'Save & mark ready';
  }

  function save(ready){
    // validate
    const errs = []; OP.qsa('.qt-bad', el).forEach(x => x.classList.remove('qt-bad')); OP.qsa('.field.err', el).forEach(x => x.classList.remove('err'));
    const mark = (sel, msg) => { const n2 = el.querySelector(sel); n2?.classList.add('qt-bad'); errs.push(msg); };
    if (!w.charges.length) errs.push('Add at least one charge line.');
    w.charges.forEach((c,i) => {
      const row = `#qt-lines tr[data-i="${i}"]`;
      if (!String(c.desc||'').trim()) mark(`${row} [data-k=desc]`, `Line ${i+1}: enter a description.`);
      if (!(+c.qty > 0)) mark(`${row} [data-k=qty]`, `Line ${i+1}: quantity must be more than 0.`);
      if (c.cost === '' || +c.cost < 0) mark(`${row} [data-k=cost]`, `Line ${i+1}: enter a unit cost of 0 or more.`);
      if (!(+c.sell > 0)) mark(`${row} [data-k=sell]`, `Line ${i+1}: unit sell must be more than 0.`);
    });
    if (!w.validUntil || w.validUntil < OP.fmt.iso(OP.TODAY)) { const f = el.querySelector('[data-f=valid]'); f.classList.add('err'); f.querySelector('.err-msg').hidden = false; f.querySelector('.err-msg').textContent = 'Pick a date from today onwards.'; errs.push('Valid-until date cannot be in the past.'); }
    if (!(+w.fx > 0)) { mark('#qt-fx', 'Exchange rate must be more than 0.'); }
    const t = totals(w);
    if (w.discount < 0 || (w.charges.length && w.discount >= t.sell)) { mark('#qt-discount', 'Discount must be 0 or more and less than the total sell.'); }
    if (errs.length) { $('#qt-errs').innerHTML = `<div class="qt-note bad" role="alert">${I('alert',15)}<span>${errs.slice(0,4).map(esc).join('<br>')}${errs.length>4?`<br>and ${errs.length-4} more`:''}</span></div>`; el.querySelector('.qt-bad')?.focus(); return; }
    const charges = w.charges.map(c => ({ desc:String(c.desc).trim(), basis:c.basis, qty:+c.qty, cost:+c.cost, margin: +c.cost>0 ? r2(+c.sell/+c.cost-1) : 0, sell:+c.sell, cur:c.cur || w.currency, ...(c.rateId?{rateId:c.rateId}:{}) }));
    const now = nowIso();
    const issuedDay = editing ? String(q.issued).slice(0,10) : OP.fmt.iso(OP.TODAY);
    const fields = { currency:w.currency, fx:+w.fx, charges, discount:+w.discount||0, carrier:w.carrier||null, transit:w.transit||null, freeDays: w.freeDays===''||w.freeDays==null ? null : +w.freeDays,
      terms:w.terms, notes:w.notes, validUntil:w.validUntil, validDays: Math.max(1, Math.round((OP.fmt.toDate(w.validUntil) - OP.fmt.toDate(issuedDay))/864e5)) };
    let rec = q;
    if (!editing) {
      rec = Object.assign({ id: nextQuoteId(), rfqId:r.id, dealId:r.dealId, companyId:r.companyId, ownerId:r.ownerId, preparedById:D.currentUserId, status:'Draft', issued:now, version:1, versions:[], history:[] }, fields);
      hist(rec, `Quote created from ${r.id}`);
      D.quotes.unshift(rec);
      r.quoteIds = r.quoteIds || []; if (!r.quoteIds.includes(rec.id)) r.quoteIds.push(rec.id);
      if (deal) { deal.quoteIds = deal.quoteIds || []; if (!deal.quoteIds.includes(rec.id)) deal.quoteIds.push(rec.id); }
      if (r.status === 'New') r.status = 'Pricing';
      if (!r.pricingOwnerId) r.pricingOwnerId = D.currentUserId;
      (r.history = r.history || []).push({ at:now, by:D.currentUserId, text:`Quote ${rec.id} prepared` });
    } else {
      const changed = sig(q) !== sig({...q, ...fields});
      Object.assign(rec, fields);
      hist(rec, changed ? 'Charges updated' : 'Quote details updated');
    }
    rec.belowMargin = t.below;
    const approvedStill = rec.approval?.status === 'Approved' && rec.approvedSig === sig(rec);
    if (t.below && !approvedStill) {
      const wasPending = needsApproval(rec);
      rec.approval = { status:'Pending', requestedBy:D.currentUserId, at:now };
      rec.status = 'Draft';
      if (!wasPending || editing) { hist(rec, `Below the ${FLOOR*100}% margin floor (${pct(t.margin)} overall): approval requested`);
        OP.notify({ text:`Quote ${rec.id} for ${companyName(rec.companyId)} is below the ${FLOOR*100}% margin floor and needs approval.`, href:OP.link('quotes',rec.id), module:'quotes' }); }
      OP.toast(ready ? `${rec.id} saved. It needs approval before it can be marked ready.` : `${rec.id} saved as draft. Approval requested.`);
    } else {
      if (!t.below) { rec.approval = null; rec.approvedSig = null; }
      rec.status = ready ? 'Ready' : 'Draft';
      if (ready) hist(rec, 'Marked ready to send');
      OP.toast(ready ? `${rec.id} is ready to send` : `${rec.id} saved as draft`);
    }
    OP.emit('data', { type:'quote', id:rec.id }); OP.emit('data', { type:'rfq', id:r.id }); OP._renderRail?.();
    OP.go('quotes', rec.id);
  }
  paintLines(); paintSum();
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
function rateModes(r){
  const k = svcKind(r.service);
  return k === 'fcl' ? { mode:['ocean'], load:'FCL', label:'Ocean FCL' } : k === 'lcl' ? { mode:['ocean'], load:'LCL', label:'Ocean LCL' } : k === 'roro' ? { mode:['ocean'], load:null, label:'Ocean' }
    : k === 'air' ? { mode:['air'], load:null, label:'Air freight' } : k === 'haul' ? { mode:[r.shipmentType === 'Export' ? 'exportHaulage' : 'importHaulage', 'exportHaulage','importHaulage'], load:null, label:'Haulage' }
    : { mode:['other'], load:null, label:'Other charges' };
}
const sizeKey = c => /HC|45/.test(c.size) || /high cube/i.test(c.type||'') ? '40HC' : /^20/.test(c.size) ? '20' : '40';
function linesFromRate(rt, r){
  const k = svcKind(r.service), cur = rt.currency || 'USD', p = rt.prices || {}, src = `${rt.carrier||''} · ${rt.type||''} rate${rt.validTo?` to ${OP.fmt.date(rt.validTo)}`:''}`;
  const base = { margin:.15, cur, rateId:rt.id, src };
  const mk = (desc, basis, qty, cost) => ({ ...base, desc, basis, qty, cost, sell: r2(cost * 1.15) });
  if (rt.mode === 'ocean' && rt.load === 'LCL' || (p.perCbm != null)) { const cbm = +r.lcl?.cbm || 1, amt = (+p.perCbm||0) * cbm; return amt < (+p.min||0) ? [mk(`${rt.carrier} LCL freight (minimum)`, 'Minimum', 1, +p.min)] : [mk(`${rt.carrier} LCL freight`, 'Per CBM', cbm, +p.perCbm||0)]; }
  if (rt.mode === 'air' || p.perKg != null) { const kg = Math.round((chg(r) || 1)*10)/10, amt = (+p.perKg||0)*kg; return amt < (+p.min||0) ? [mk(`${rt.carrier} air freight (minimum)`, 'Minimum', 1, +p.min)] : [mk(`${rt.carrier} air freight`, 'Per kg', kg, +p.perKg||0)]; }
  if (p.amount != null) { const qty = /container/i.test(p.basis||'') ? cCount(r) : 1; return [mk(rt.chargeName || rt.name || rt.charge || rt.desc || `${rt.carrier} ${rt.cls||''} charge`.replace(/\s+/g,' '), p.basis || 'Per shipment', qty, +p.amount)]; }
  const label = /Haulage/i.test(rt.mode) ? 'haulage' : 'ocean freight';
  const ctrs = (r.containers||[]).length ? r.containers : r.haulage ? [{ size:r.haulage.size, type:'', count:r.haulage.count }] : [{ size:'40 FT', type:'Dry', count:1 }];
  const groups = {}; ctrs.forEach(c => { const key = sizeKey(c); groups[key] = (groups[key]||0) + (+c.count||1); });
  return Object.entries(groups).map(([key, n]) => mk(`${rt.carrier} ${label} ${key === '40HC' ? '40HC' : key + 'FT'}`, 'Per container', n, +(p[key] ?? p['40'] ?? p['20'] ?? 0)));
}
function ratesDrawer(r, w, done){
  const all = Array.isArray(D.rates) ? D.rates : [];
  const m = rateModes(r), oc = code(r.origin), dc = code(r.destination);
  const pool = all.filter(x => m.mode.includes(x.mode) && (!m.load || !x.load || x.load === m.load));
  const onRoute = x => (!oc || x.origin?.code === oc || (x.origin?.name && r.origin?.includes(x.origin.name))) && (!dc || x.destination?.code === dc || (x.destination?.name && r.destination?.includes(x.destination.name)));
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
    picked.forEach(x => { linesFromRate(x, r).forEach(l => { w.charges.push(l); added++; }); if (!w.carrier) w.carrier = x.carrier || ''; if (!w.transit && x.transitDays != null) w.transit = `${x.transitDays} days`; if ((w.freeDays === '' || w.freeDays == null) && x.freeDays != null) w.freeDays = x.freeDays; });
    dr.close(); done(); OP.toast(`Added ${added} charge line${added===1?'':'s'} from rates`);
  };
  paintRd();
}

/* ======================================================================
   DOCUMENT  (#quotes--<id>)
   ====================================================================== */
function renderDoc(el, q){
  if (!OP.can('quotes.view')) return denied(el);
  OP.setCrumbs([{label:'Quotes', href:OP.link('quotes')}, {label:q.id}]);
  document.title = q.id + ' · Quotes · OnePort 365 Backoffice';
  const r = OP.rfq(q.rfqId) || {}, deal = OP.deal(q.dealId), t = totals(q), k = svcKind(r.service||''), lp = lapsed(q);
  const cust = ui.view === 'customer', ship = q.shipmentId && OP.shipment(q.shipmentId);
  const pending = needsApproval(q), approvalOk = !t.below || q.approval?.status === 'Approved';
  const contact = OP.contact(r.contactId);
  // primary + secondary actions per status
  const B = (id, label, kind, icon, ok, why, extra='') => `<button class="btn btn-${kind} btn-sm" id="${id}" ${ok===true?'':`disabled title="${esc(why)}"`} ${extra}>${icon?I(icon,16):''}${label}</button>`;
  let acts = '';
  const c = canBuild();
  if (q.status === 'Draft') acts = `<a class="btn btn-outline btn-sm" ${c?`href="${OP.link('quotes',q.id,'edit')}"`:`aria-disabled="true" title="${esc(no('edit quotes'))}"`}>${I('edit',15)}Edit</a>` + B('qt-mready','Mark ready','primary','check', c && approvalOk ? true : false, !c ? no('build quotes') : pending ? 'Needs approval first' : 'Approval was rejected. Edit the prices and resubmit.');
  if (q.status === 'Ready') acts = `<a class="btn btn-outline btn-sm" ${c?`href="${OP.link('quotes',q.id,'edit')}"`:`aria-disabled="true" title="${esc(no('edit quotes'))}"`}>${I('edit',15)}Edit</a>` + B('qt-send','Send to customer','primary','send', c ? true : false, no('send quotes'));
  if (q.status === 'Sent') acts = B('qt-decl','Record declined','outline','thumbDown', c ? true : false, no('record customer decisions')) + B('qt-acc','Record accepted','primary','thumbUp', c && !lp ? true : false, !c ? no('record customer decisions') : 'Validity has lapsed. Extend it or expire the quote.');
  if (q.status === 'Accepted') acts = ship ? `<a class="btn btn-primary btn-sm" href="${OP.link('shipments',ship.id)}">${I('ship',16)}Open ${ship.id}</a>` : B('qt-ship','Create shipment','primary','ship', c || OP.can('shipments.edit') ? true : false, no('create shipments'));
  if (q.status === 'Declined' || q.status === 'Expired') acts = B('qt-dup2','Duplicate as new draft','primary','copy', c ? true : false, no('build quotes'));
  const lines = q.charges.map(ch => ({ ...ch, cur: ch.cur || q.currency }));
  el.innerHTML = `<div class="qt qt-docpage">
    <a class="back" href="${OP.link('quotes')}">${I('arrowLeft',16)} Back to Quotes</a>
    <div class="qt-dcols">
      <section class="card qt-main">
        <div class="qt-bar">
          <div class="qt-bar-t"><div class="row-tight" style="flex-wrap:wrap"><h2>${q.id}</h2>${q.version>1?OP.chip('v'+q.version,'grey'):''}${chip(q)}</div>
            <div class="muted small">${esc(companyName(q.companyId))} · ${esc(routeOf(r))}</div></div>
          <div class="row-tight qt-bar-a">
            <div class="seg light qt-seg" role="group" aria-label="View"><button class="${cust?'':'on'}" data-v="internal">Internal</button><button class="${cust?'on':''}" data-v="customer">Customer copy</button></div>
            <button class="btn btn-outline btn-sm btn-icon" id="qt-more" aria-label="More actions">${I('moreV',18)}</button>
            ${acts}
          </div>
        </div>
        <div class="qt-doc"><div class="qt-paper">
          ${!cust && pending ? `<div class="qt-call warn">${I('alert',18)}<div><b>Below the ${FLOOR*100}% margin floor.</b> Overall margin ${pct(t.margin)}${t.low?`; lowest line ${esc(t.low.desc)} at ${pct(t.low.m)}`:''}. ${esc(userName(q.approval.requestedBy))} asked for approval ${OP.fmt.dateTime(q.approval.at)}. A Sales Manager must approve it before it can be sent.
              <div class="row-tight" style="margin-top:10px">${B('qt-approve','Approve','dark','check', canApprove() ? true : false, no('approve below-margin quotes'))}${B('qt-reject','Reject','danger-outline','x', canApprove() ? true : false, no('approve below-margin quotes'))}</div></div></div>` : ''}
          ${!cust && q.approval?.status === 'Approved' ? `<div class="qt-call info">${I('shield',18)}<div>Approved below the floor by <b>${esc(userName(q.approval.by))}</b> on ${OP.fmt.dateTime(q.approval.decidedAt)}${q.approval.note?`: “${esc(q.approval.note)}”`:''}.</div></div>` : ''}
          ${!cust && q.approval?.status === 'Rejected' ? `<div class="qt-call bad">${I('x',18)}<div><b>Approval rejected</b> by ${esc(userName(q.approval.by))}: “${esc(q.approval.note)}”. Edit the prices and save to ask again.</div></div>` : ''}
          ${q.status === 'Declined' ? `<div class="qt-call bad">${I('thumbDown',18)}<div><b>Declined${q.declineReason?`: ${esc(q.declineReason)}`:''}.</b> ${esc(q.declineNote||'')}</div></div>` : ''}
          ${lp ? `<div class="qt-call bad">${I('clock',18)}<div><b>Validity ended ${OP.fmt.dateLong(validUntil(q))}.</b> The customer can no longer accept this quote. ${q.status==='Sent'?'Extend the validity or mark it expired.':'Edit it to set a new date.'}
              ${q.status === 'Sent' ? `<div class="row-tight" style="margin-top:10px">${B('qt-extend','Extend validity','dark','calendar', c ? true : false, no('edit quotes'))}${B('qt-expire2','Mark expired','danger-outline','clock', c ? true : false, no('edit quotes'))}</div>` : ''}</div></div>` : ''}
          ${q.status === 'Accepted' ? `<div class="qt-call ok">${I('check',18,2.2)}<div><b>Accepted${q.acceptedAt?` on ${OP.fmt.dateLong(q.acceptedAt)}`:''}.</b> ${ship ? `Shipment <a class="link" href="${OP.link('shipments',ship.id)}">${ship.id}</a> is ${esc(ship.status.toLowerCase())}.` : 'Create the shipment to hand it to Operations.'} This quote is locked.</div></div>` : ''}
          ${deal ? `<div class="qt-deal">${I('link',16)}<span>Linked deal</span><a class="link" href="${OP.link('crm','deal',deal.id)}">${deal.id}</a><span class="muted">· ${esc(deal.name)} · ${({prospect:'Prospect',contacted:'Contacted',qualified:'Qualified',quote:'Quote Issued',closed:'Closed'})[deal.stage]}${deal.outcome?` (${deal.outcome})`:''}</span></div>` : ''}
          <div class="qt-lh">
            <div><div class="qt-brand">OnePort<b>365</b></div><div class="qt-addr">25 Marina Street, Lagos Island<br>Lagos, Nigeria · quotes@oneport365.com</div></div>
            <div class="qt-lh-r"><div class="qt-no">${q.id}${q.version>1?` · v${q.version}`:''}</div>
              <div class="small muted">${q.status==='Draft'||q.status==='Ready'?'Prepared':'Issued'}: ${OP.fmt.dateLong(q.sentAt||q.issued)}</div>
              <div class="qt-valid ${lp?'red':''}">Valid until ${OP.fmt.dateLong(validUntil(q))}</div>
              <div class="small muted">Prepared by ${esc(userName(q.preparedById))}</div></div>
          </div>
          <details class="qt-acc" open><summary><b>Booking details</b><a class="link small" href="${OP.link('rfq',r.id)}">${esc(r.id||'')}</a>${I('chevDown',16)}</summary>
            <div class="kv c4">
              ${kv('Company name', `<b>${esc(companyName(q.companyId))}</b>`)}${kv('Customer name', esc(contact?.name))}${kv('Email address', esc(r.email||contact?.email))}${kv('Service type', esc(`${r.shipmentType||''} ${r.service||''}`.trim()))}
              ${kv(k==='haul'?'Pickup':k==='air'?'Airport of departure':'Port of loading', esc(r.origin))}${kv(k==='haul'?'Delivery':k==='air'?'Airport of destination':'Port of destination', esc(r.destination))}${kv('Incoterms', esc(r.incoterm))}${kv('Total value of goods', esc(r.goodsValue))}
              ${kv('Cargo', esc(cargoSummary(r)))}${kv('Carrier', esc(q.carrier))}${kv('Transit time', esc(q.transit))}${kv('Free days', q.freeDays!=null?`${q.freeDays} days`:'—')}
            </div></details>
          <div class="qt-sect">Charges</div>
          <div class="table-wrap qt-dtw"><table class="tbl qt-dtbl"><thead><tr><th>Description</th><th>Basis</th><th class="num">Qty</th>${cust?'<th class="num">Unit price</th>':'<th class="num">Unit cost</th><th class="num">Margin</th><th class="num">Unit sell</th>'}<th class="num">Total</th></tr></thead>
            <tbody>${lines.map(ch => { const m = +ch.cost>0 ? ch.sell/ch.cost-1 : null; return `<tr><td class="strong">${esc(ch.desc)}</td><td>${esc(ch.basis)}</td><td class="num">${OP.fmt.num(ch.qty, ch.qty%1?1:0)}</td>
              ${cust ? `<td class="num">${fm(ch.sell, ch.cur)}</td>` : `<td class="num">${fm(ch.cost, ch.cur)}</td><td class="num ${m!=null&&m<FLOOR-1e-9?'red strong':''}">${pct(m)}</td><td class="num">${fm(ch.sell, ch.cur)}</td>`}
              <td class="num gold strong">${fm(ch.sell*ch.qty, ch.cur)}</td></tr>`; }).join('')}</tbody></table></div>
          <div class="qt-totals">
            ${t.discount ? `<div><span>Sub total</span><b>${fm(t.sell, q.currency)}</b></div><div><span>Discount</span><b>−${fm(t.discount, q.currency)}</b></div>` : ''}
            <div class="qt-grand"><span>Total</span><b>${fm(t.total, q.currency)}</b></div>
            ${!cust ? `<div class="muted"><span>Cost ${fm(t.cost, q.currency)} · profit ${fm(t.profit, q.currency)}</span><b class="${t.below?'red':'green'}">${pct(t.margin)}</b></div>` : ''}
            ${t.mixed ? `<div class="muted xs"><span>Converted at $1 = ₦${OP.fmt.num(q.fx)}${lines.some(l=>l.cur==='EUR'||l.cur==='GBP')||['EUR','GBP'].includes(q.currency)?` · $1 = €${FX.EUR} = £${FX.GBP}`:''}</span></div>` : ''}
          </div>
          ${q.notes ? `<p class="qt-cnote"><b>Note:</b> ${esc(q.notes)}</p>` : ''}
          <div class="qt-red">${I('alert',18)}<span><b>NOTE:</b> Duty and tax advised are subject to verification and assessment by NCS upon arrival of cargo. 7.5% VAT applies at the time of invoicing. This offer is firm for acceptance until the validity date above, otherwise it is considered invalid. Storage, detention and demurrage charges (if any) are as per receipt.</span></div>
          ${q.terms ? `<div class="qt-sect">Quote terms</div><p class="qt-terms-p">${esc(q.terms)}</p>` : ''}
          <div class="qt-sect">OnePort365 terms and conditions</div>
          <ol class="qt-terms">${TERMS.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
        </div></div>
      </section>
      <aside class="stack qt-side">
        <section class="card card-pad">
          <div class="card-title">Summary</div>
          <div class="qt-sumrows">
            <div class="qt-tot"><span>Quote total</span><b class="tnum">${fm(t.total, q.currency)}</b></div>
            <div><span>Cost</span><b class="tnum">${fm(t.cost, q.currency)}</b></div>
            <div><span>Profit</span><b class="tnum ${t.profit<0?'red':'green'}">${fm(t.profit, q.currency)}</b></div>
            <div><span>Margin on cost</span><b class="tnum ${t.below?'red':''}">${pct(t.margin)}</b></div>
            <div><span>Valid until</span><b class="${lp?'red':''}">${OP.fmt.dateLong(validUntil(q))}</b></div>
          </div>
          <div class="qt-meter" aria-hidden="true"><span style="width:${Math.max(0,Math.min(1,(t.margin||0)/.4))*100}%" class="${t.below?'bad':''}"></span><i style="left:${FLOOR/.4*100}%"></i></div>
          <div class="qt-meter-l"><span>0%</span><span>Floor ${FLOOR*100}%</span><span>40%</span></div>
        </section>
        <section class="card card-pad">
          <div class="card-title">Linked records</div>
          <div class="qt-links">
            <a href="${OP.link('rfq',r.id)}">${I('rfq',16)}<span><small>RFQ</small><b>${esc(r.id||'—')}</b></span>${OP.chip(({New:'New',Pricing:'In pricing',Quoted:'Quoted',Expired:'Expired',Cancelled:'Cancelled'})[r.status]||r.status||'', ({New:'blue',Pricing:'gold',Quoted:'green',Expired:'red'})[r.status]||'grey')}</a>
            ${deal ? `<a href="${OP.link('crm','deal',deal.id)}">${I('crm',16)}<span><small>Deal</small><b>${deal.id}</b></span><span class="gold strong tnum">${OP.fmt.money(deal.amount)}</span></a>` : ''}
            <a href="${OP.link('crm','company',q.companyId)}">${I('building',16)}<span><small>Customer</small><b>${esc(companyName(q.companyId))}</b></span></a>
            ${ship ? `<a href="${OP.link('shipments',ship.id)}">${I('ship',16)}<span><small>Shipment</small><b>${ship.id}</b></span>${OP.chip(ship.status, ship.status==='Active'?'green':'grey')}</a>` : ''}
          </div>
          <div class="qt-people">${OP.who(q.ownerId)}<span class="muted xs">Sales owner</span></div>
          <div class="qt-people">${OP.who(q.preparedById)}<span class="muted xs">Prepared by</span></div>
        </section>
        ${q.versions && q.versions.length ? `<section class="card card-pad"><div class="card-title">Versions</div><div class="qt-vers">
          <div class="qt-ver on"><b>v${q.version}</b><span>Current · ${esc(STATUS_CHIP[q.status]?.[0]||q.status)}</span><b class="tnum">${fm(t.total,q.currency)}</b></div>
          ${[...q.versions].reverse().map((v,i) => `<button class="qt-ver" data-ver="${q.versions.length-1-i}"><b>v${v.version}</b><span>${esc(v.status)} · ${OP.fmt.date(v.at)}</span><b class="tnum">${fm(v.total, v.currency)}</b></button>`).join('')}</div></section>` : ''}
        <section class="card card-pad">
          <div class="card-title">Activity</div>
          <ol class="qt-tl">${[...(q.history||[])].reverse().map(h => `<li><span class="qt-dot"></span><div><div>${esc(h.text)}</div><div class="muted xs">${h.by?esc(userName(h.by))+' · ':''}${OP.fmt.dateTime(h.at)}</div></div></li>`).join('')}</ol>
        </section>
      </aside>
    </div></div>`;
  const $ = s => el.querySelector(s), on = (s, fn) => { const n = $(s); if (n) n.onclick = fn; };
  OP.qsa('.qt-seg button', el).forEach(b => b.onclick = () => { ui.view = b.dataset.v; renderDoc(el, q); });
  on('#qt-mready', () => markReady(q));
  on('#qt-send', () => sendModal(q));
  on('#qt-acc', () => acceptModal(q));
  on('#qt-decl', () => declineModal(q));
  on('#qt-ship', () => shipmentModal(q));
  on('#qt-dup2', () => duplicate(q));
  on('#qt-approve', () => approvalModal(q, true));
  on('#qt-reject', () => approvalModal(q, false));
  on('#qt-extend', () => extendModal(q));
  on('#qt-expire2', () => expire(q));
  OP.qsa('[data-ver]', el).forEach(b => b.onclick = () => versionModal(q, q.versions[+b.dataset.ver]));
  on('#qt-more', e => {
    const items = [];
    if (q.status === 'Sent') items.push({ label:'Revise quote (new version)', icon:'edit', onClick: () => revise(q) }, { label:'Extend validity', icon:'calendar', onClick: () => extendModal(q) });
    if (['Draft','Ready'].includes(q.status)) items.push({ label:'Edit quote', icon:'edit', onClick: () => c ? OP.go('quotes',q.id,'edit') : OP.toast(no('edit quotes'),'error') });
    items.push({ label:'Duplicate as new draft', icon:'copy', onClick: () => duplicate(q) });
    items.push({ label: cust ? 'Show internal view' : 'Show customer copy', icon:'eye', onClick: () => { ui.view = cust ? 'internal' : 'customer'; renderDoc(el, q); } });
    items.push({ label:'Download customer copy', icon:'download', onClick: () => download(q) });
    if (['Draft','Ready','Sent'].includes(q.status)) items.push('-', { label:'Mark as expired', icon:'clock', danger:true, onClick: () => expire(q) });
    OP.menu(e.currentTarget, items);
  });
}

/* ---------- actions ---------- */
function guard(perm = 'quotes.create', what = 'change quotes'){ if (OP.can(perm)) return true; OP.toast(no(what), 'error'); return false; }
function done(q, msg){ OP.emit('data', { type:'quote', id:q.id }); OP._renderRail?.(); if (msg) OP.toast(msg); OP.refresh(); }
function markReady(q){
  if (!guard()) return;
  if (needsApproval(q)) return OP.toast('This quote needs approval before it can be marked ready', 'error');
  if (lapsed(q)) return OP.toast('Validity date has passed. Edit the quote to set a new date.', 'error');
  q.status = 'Ready'; hist(q, 'Marked ready to send'); done(q, `${q.id} is ready to send`);
}
function approvalModal(q, approve){
  if (!guard('quotes.approve','approve below-margin quotes')) return;
  const t = totals(q);
  OP.modal({ title: approve ? `Approve ${q.id}?` : `Reject ${q.id}?`, sub:`Overall margin ${pct(t.margin)} against a ${FLOOR*100}% floor · total ${fm(t.total,q.currency)}`,
    body:`<div class="field"><label for="ap-n">${approve?'Note':'Reason'} ${approve?'':'<span class="req">*</span>'}</label><textarea class="textarea" id="ap-n" placeholder="${approve?'Optional, e.g. Strategic account, volume commitment':'What should change before it is resubmitted?'}"></textarea><span class="err-msg" hidden>Give a reason so the pricing team knows what to change.</span></div>`,
    actions:[{label:'Cancel'},{label: approve ? 'Approve quote' : 'Reject quote', kind: approve ? 'dark' : 'danger', onClick:(close, root) => {
      const note = root.querySelector('#ap-n').value.trim();
      if (!approve && !note) { const f = root.querySelector('.field'); f.classList.add('err'); f.querySelector('.err-msg').hidden = false; return false; }
      q.approval = { ...q.approval, status: approve ? 'Approved' : 'Rejected', by:D.currentUserId, decidedAt:nowIso(), note };
      if (approve) q.approvedSig = sig(q);
      hist(q, approve ? `Approved below the margin floor${note?`: ${note}`:''}` : `Approval rejected: ${note}`);
      OP.notify({ text:`${userName(D.currentUserId)} ${approve?'approved':'rejected'} quote ${q.id} (${pct(t.margin)} margin).`, href:OP.link('quotes',q.id), module:'quotes' });
      close(); done(q, approve ? `${q.id} approved. It can now be marked ready.` : `${q.id} sent back to ${userName(q.preparedById)}`);
    }}]});
}
function sendModal(q){
  if (!guard('quotes.create','send quotes')) return;
  if (lapsed(q)) return OP.toast('Validity date has passed. Edit the quote to set a new date before sending.', 'error');
  const r = OP.rfq(q.rfqId) || {}, ct = OP.contact(r.contactId), t = totals(q), deal = OP.deal(q.dealId);
  const moveDeal = deal && ['prospect','contacted','qualified'].includes(deal.stage);
  OP.modal({ title:`Send ${q.id} to customer`, sub:`${companyName(q.companyId)} · ${fm(t.total,q.currency)} · valid until ${OP.fmt.dateLong(validUntil(q))}`,
    body:`<div class="stack">
      <div class="field"><label for="sd-to">To <span class="req">*</span></label><input class="input" id="sd-to" type="email" value="${esc(r.email || ct?.email || '')}"><span class="err-msg" hidden>Enter a valid email address.</span></div>
      <div class="field"><label for="sd-cc">Cc</label><input class="input" id="sd-cc" value="${esc(OP.user(q.ownerId)?.email||'')}"></div>
      <div class="field"><label for="sd-m">Message</label><textarea class="textarea" id="sd-m">Dear ${esc(ct?.name?.split(' ')[0] || 'customer')},\n\nPlease find our quote ${q.id} for ${esc(routeOf(r))}. It is valid until ${OP.fmt.dateLong(validUntil(q))}.\n\nKind regards,\n${esc(userName(D.currentUserId))}</textarea></div>
      <label class="check"><input type="checkbox" id="sd-portal" checked> Also share in the customer's OnePort365 portal</label>
      ${moveDeal ? `<div class="qt-note">${I('info',15)}<span>Deal ${deal.id} moves from ${deal.stage[0].toUpperCase()+deal.stage.slice(1)} to Quote Issued.</span></div>` : ''}
    </div>`,
    actions:[{label:'Cancel'},{label:'Send quote', kind:'dark', icon:'send', onClick:(close, root) => {
      const to = root.querySelector('#sd-to').value.trim(), f = root.querySelector('#sd-to').closest('.field');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { f.classList.add('err'); f.querySelector('.err-msg').hidden = false; return false; }
      q.status = 'Sent'; q.sentAt = nowIso(); q.sentTo = to; q.portal = root.querySelector('#sd-portal').checked;
      hist(q, `Sent to ${to}${q.portal?' and shared in the customer portal':''}${q.version>1?` (version ${q.version})`:''}`);
      if (r.id && r.status !== 'Cancelled' && r.status !== 'Quoted') { r.status = 'Quoted'; (r.history=r.history||[]).push({ at:nowIso(), by:D.currentUserId, text:`Quote ${q.id} sent: status changed to Quoted` }); OP.emit('data', { type:'rfq', id:r.id }); }
      if (deal) {
        deal.quoteIds = deal.quoteIds || []; if (!deal.quoteIds.includes(q.id)) deal.quoteIds.push(q.id);
        if (moveDeal) { const from = deal.stage; deal.stage = 'quote'; OP.emit('data', { type:'deal', id:deal.id, stage:'quote', from, reason:`Quote ${q.id} sent` }); }
        else OP.emit('data', { type:'deal', id:deal.id });
      }
      close(); done(q, `${q.id} sent to ${to}${moveDeal ? `. ${deal.id} moved to Quote Issued` : ''}`);
    }}]});
}
function acceptModal(q){
  if (!guard('quotes.create','record customer decisions')) return;
  if (lapsed(q)) return OP.toast('Validity has lapsed. Extend it before recording acceptance.', 'error');
  const others = (OP.rfq(q.rfqId)?.quoteIds||[]).map(OP.quote).filter(o => o && o.id !== q.id && ['Draft','Ready','Sent'].includes(o.status));
  OP.modal({ title:`Record ${q.id} as accepted`, sub:'Use this when the customer confirms by email, phone or in the portal.',
    body:`<div class="stack">
      <div class="field"><label for="ac-d">Accepted on</label><input class="input" id="ac-d" type="date" value="${OP.fmt.iso(OP.TODAY)}" max="${OP.fmt.iso(OP.TODAY)}"></div>
      <div class="field"><label for="ac-r">Customer reference</label><input class="input" id="ac-r" placeholder="Optional, e.g. PO number or email subject"></div>
      ${others.length ? `<label class="check"><input type="checkbox" id="ac-x" checked> Expire the other open quote${others.length===1?'':'s'} on this RFQ (${others.map(o=>o.id).join(', ')})</label>` : ''}
      <div class="qt-note">${I('lock',15)}<span>Accepted quotes are locked. Changes need a new quote.</span></div></div>`,
    actions:[{label:'Cancel'},{label:'Record accepted', kind:'dark', icon:'thumbUp', onClick:(close, root) => {
      q.status = 'Accepted'; q.acceptedAt = root.querySelector('#ac-d').value || OP.fmt.iso(OP.TODAY); q.customerRef = root.querySelector('#ac-r').value.trim();
      hist(q, `Customer accepted the quote${q.customerRef?` (ref ${q.customerRef})`:''}`);
      if (root.querySelector('#ac-x')?.checked) others.forEach(o => { o.status = 'Expired'; hist(o, `Expired: ${q.id} was accepted instead`); OP.emit('data', { type:'quote', id:o.id }); });
      OP.notify({ text:`${companyName(q.companyId)} accepted quote ${q.id} (${fm(totals(q).total,q.currency)}). Create the shipment.`, href:OP.link('quotes',q.id), module:'quotes' });
      if (q.dealId) OP.emit('data', { type:'deal', id:q.dealId, quoteAccepted:q.id });
      close(); done(q, `${q.id} accepted. ${userName(q.ownerId)} has been notified.`);
    }}]});
}
function declineModal(q){
  if (!guard('quotes.create','record customer decisions')) return;
  OP.modal({ title:`Record ${q.id} as declined`, sub:'Let the commercial team know why, so they can follow up.',
    body:`<div class="stack"><div class="field"><label for="dc-r">Reason <span class="req">*</span></label><select class="select" id="dc-r">${OP.options(DECLINE_REASONS,'','Select a reason')}</select></div>
      <div class="field"><label for="dc-n">Additional note</label><textarea class="textarea" id="dc-n" placeholder="Optional, e.g. Found a lower rate from another forwarder for this lane."></textarea></div></div>`,
    actions:[{label:'Cancel'},{label:'Confirm decline', kind:'danger', id:'dc-go', onClick:(close, root) => {
      const reason = root.querySelector('#dc-r').value; if (!reason) return false;
      q.status = 'Declined'; q.declineReason = reason; q.declineNote = root.querySelector('#dc-n').value.trim(); q.declinedAt = nowIso();
      hist(q, `Customer declined: ${reason}${q.declineNote?` · ${q.declineNote}`:''}`);
      OP.notify({ text:`${companyName(q.companyId)} declined quote ${q.id}: ${reason}.`, href:OP.link('quotes',q.id), module:'quotes' });
      close(); done(q, `${q.id} declined`);
    }}],
    onOpen(root){ const b = root.querySelector('#dc-go'); b.disabled = true; root.querySelector('#dc-r').onchange = e => b.disabled = !e.target.value; }});
}
function extendModal(q){
  if (!guard('quotes.create','edit quotes')) return;
  OP.modal({ title:`Extend validity of ${q.id}`, sub:`Currently valid until ${OP.fmt.dateLong(validUntil(q))}`,
    body:`<div class="field"><label for="ex-d">New valid-until date</label><input class="input" id="ex-d" type="date" min="${OP.fmt.iso(OP.TODAY)}" value="${addDays(OP.TODAY,7)}"><span class="err-msg" hidden>Pick a date from today onwards.</span></div>`,
    actions:[{label:'Cancel'},{label:'Extend validity', kind:'dark', onClick:(close, root) => {
      const d = root.querySelector('#ex-d').value; if (!d || d < OP.fmt.iso(OP.TODAY)) { const f = root.querySelector('.field'); f.classList.add('err'); f.querySelector('.err-msg').hidden = false; return false; }
      q.validUntil = d; q.validDays = Math.max(1, Math.round((OP.fmt.toDate(d) - OP.fmt.toDate(String(q.issued).slice(0,10)))/864e5));
      hist(q, `Validity extended to ${OP.fmt.dateLong(d)}`); close(); done(q, `${q.id} now valid until ${OP.fmt.dateLong(d)}`);
    }}]});
}
function expire(q){
  if (!guard('quotes.create','edit quotes')) return;
  OP.confirm({ title:`Mark ${q.id} as expired?`, message:'The customer can no longer accept it. You can duplicate it later as a new draft.', confirmLabel:'Mark expired', danger:true,
    onConfirm: () => { q.status = 'Expired'; hist(q, 'Marked as expired'); done(q, `${q.id} marked as expired`); } });
}
function revise(q){
  if (!guard('quotes.create','revise quotes')) return;
  OP.confirm({ title:`Revise ${q.id}?`, message:`This creates version ${q.version+1}. Version ${q.version} is kept in history and the quote goes back to Draft until you send it again. The customer can only accept the latest version.`, confirmLabel:`Create version ${q.version+1}`,
    onConfirm: () => {
      q.versions = q.versions || []; q.versions.push({ version:q.version, status:STATUS_CHIP[q.status]?.[0] || q.status, at:nowIso(), sentAt:q.sentAt, total:totals(q).total, currency:q.currency, charges:JSON.parse(JSON.stringify(q.charges)), validUntil:validUntil(q) });
      q.version += 1; q.status = 'Draft'; q.sentAt = null; hist(q, `Version ${q.version} started (v${q.version-1} kept in history)`);
      OP.emit('data', { type:'quote', id:q.id }); OP.toast(`Version ${q.version} of ${q.id} started`); OP.go('quotes', q.id, 'edit');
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
  const n = { ...JSON.parse(JSON.stringify(q)), id: nextQuoteId(), status:'Draft', issued: nowIso(), preparedById: D.currentUserId, version:1, versions:[], sentAt:null, acceptedAt:null, shipmentId:null,
    declineReason:null, declineNote:null, approval:null, approvedSig:null, belowMargin:false, validUntil: addDays(OP.TODAY, 7), validDays:7, history:[] };
  hist(n, `Duplicated from ${q.id}`);
  const t = totals(n); if (t.below) { n.belowMargin = true; n.approval = { status:'Pending', requestedBy:D.currentUserId, at:nowIso() }; hist(n, `Below the ${FLOOR*100}% margin floor: approval requested`); OP.notify({ text:`Quote ${n.id} is below the ${FLOOR*100}% margin floor and needs approval.`, href:OP.link('quotes',n.id), module:'quotes' }); }
  D.quotes.unshift(n);
  if (r) { r.quoteIds = r.quoteIds || []; r.quoteIds.push(n.id); (r.history=r.history||[]).push({ at:nowIso(), by:D.currentUserId, text:`Quote ${n.id} duplicated from ${q.id}` }); }
  const deal = OP.deal(n.dealId); if (deal) { deal.quoteIds = deal.quoteIds || []; deal.quoteIds.push(n.id); }
  OP.emit('data', { type:'quote', id:n.id }); OP._renderRail?.();
  OP.toast(`${n.id} created from ${q.id}`); OP.go('quotes', n.id, 'edit');
}
function download(q){
  const r = OP.rfq(q.rfqId) || {}, t = totals(q);
  const txt = [`OnePort365 quote ${q.id}${q.version>1?` (v${q.version})`:''}`, `Customer: ${companyName(q.companyId)}`, `Route: ${routeOf(r)} · ${r.service||''}`, `Valid until: ${OP.fmt.dateLong(validUntil(q))}`, '',
    ...q.charges.map(c => `${c.desc} | ${c.basis} | ${c.qty} × ${fm(c.sell, c.cur||q.currency)} = ${fm(c.sell*c.qty, c.cur||q.currency)}`), '', t.discount?`Discount: −${fm(t.discount,q.currency)}`:'', `Total: ${fm(t.total, q.currency)}`, '', q.terms||'', '', ...TERMS.map((x,i)=>`${i+1}. ${x}`)].filter(x => x !== null).join('\n');
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], {type:'text/plain'})); a.download = `${q.id}-customer-copy.txt`; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); } catch(e) {}
  OP.toast(`Customer copy of ${q.id} downloaded (no cost or margin)`);
}
function shipmentModal(q){
  if (!(OP.can('quotes.create') || OP.can('shipments.edit'))) return OP.toast(no('create shipments'), 'error');
  if (q.shipmentId) return OP.go('shipments', q.shipmentId);
  const r = OP.rfq(q.rfqId) || {}, k = svcKind(r.service||''), deal = OP.deal(q.dealId);
  const ops = D.users.filter(u => u.status === 'Active' && u.role === 'Operations');
  const mode = k === 'air' ? `Air ${r.shipmentType||'Import'}` : k === 'haul' ? 'Haulage' : k === 'customs' ? 'Customs Clearance' : `Ocean ${r.shipmentType||'Import'}`;
  const svc = { fcl:'FCL', lcl:'LCL', roro:'Ro-Ro', air:'Air Freight', haul:'Haulage', customs:'Customs Clearance' }[k];
  const sz = c => /HC|45/.test(c.size) || /high cube/i.test(c.type||'') ? '40HC' : /^20/.test(c.size) ? '20FT' : '40FT';
  const containers = k === 'lcl' && r.lcl ? `${r.lcl.cbm} CBM` : k === 'air' ? `${OP.fmt.num(chg(r)||0)} kg` : k === 'haul' && r.haulage ? `${r.haulage.count} truck${r.haulage.count===1?'':'s'}` : k === 'roro' && !(r.containers||[]).length ? (r.commodity||'') : (r.containers||[]).map(c => `${c.count} × ${sz(c)}`).join(', ');
  OP.modal({ title:`Create shipment from ${q.id}`, sub:`${companyName(q.companyId)} · ${mode} · ${routeOf(r)}`,
    body:`<div class="stack">
      <div class="kv c2">${kv('Mode', esc(mode))}${kv('Service', esc(svc))}${kv('Carrier', esc(q.carrier))}${kv('Cargo', esc(containers||'—'))}</div>
      <div class="form-grid">
        <div class="field full"><label for="sh-o">Operations owner <span class="req">*</span></label><select class="select" id="sh-o">${OP.options(ops.map(u=>({value:u.id,label:`${u.name} · ${u.branch}`})), ops.find(u=>u.branch===r.branch)?.id || ops[0]?.id)}</select></div>
        <div class="field"><label for="sh-etd">ETD</label><input class="input" id="sh-etd" type="date" value="${r.cargoReady||''}"></div>
        <div class="field"><label for="sh-eta">ETA</label><input class="input" id="sh-eta" type="date"><span class="err-msg" hidden>ETA must be after ETD.</span></div>
      </div></div>`,
    actions:[{label:'Cancel'},{label:'Create shipment', kind:'dark', icon:'ship', onClick:(close, root) => {
      const etd = root.querySelector('#sh-etd').value || null, eta = root.querySelector('#sh-eta').value || null;
      if (etd && eta && eta < etd) { const f = root.querySelector('#sh-eta').closest('.field'); f.classList.add('err'); f.querySelector('.err-msg').hidden = false; return false; }
      const t = totals(q), usd = n => q.currency === 'USD' ? n : n / rate(q.currency, q);
      const id = nextShipmentId();
      const s = { id, dealId:q.dealId, quoteId:q.id, companyId:q.companyId, customer: deal?.name || companyName(q.companyId), mode, serviceType:svc, route:routeOf(r), status:'Active',
        ownerId: root.querySelector('#sh-o').value, supportingOwnerIds:[], carrier:q.carrier||null, vessel:null, bl:r.bl||null, containers, etd, eta, created:OP.fmt.iso(OP.TODAY),
        sell: Math.round(usd(t.total)), budget: Math.round(usd(t.cost)), currency:'USD', rfqId:r.id };
      D.shipments.push(s);
      q.shipmentId = id; hist(q, `Shipment ${id} created and handed to ${userName(s.ownerId)}`);
      if (deal) { deal.shipmentIds = deal.shipmentIds || []; if (!deal.shipmentIds.includes(id)) deal.shipmentIds.push(id); OP.emit('data', { type:'deal', id:deal.id }); }
      if (r.history) r.history.push({ at:nowIso(), by:D.currentUserId, text:`Shipment ${id} created from ${q.id}` });
      OP.emit('data', { type:'shipment', id }); OP.emit('data', { type:'quote', id:q.id });
      OP.notify({ text:`New shipment ${id} for ${s.customer} (${s.route}) is assigned to ${userName(s.ownerId)}.`, href:OP.link('shipments',id), module:'shipments' });
      close(); OP.toast(`Shipment ${id} created`); OP.go('shipments', id);
    }}]});
}

/* ======================================================================
   register
   ====================================================================== */
OP.register('quotes', {
  title:'Quotes', icon:'quote',
  badge: () => D.quotes.filter(q => q.status === 'Draft' && needsApproval(q)).length || null,
  render(el, parts){
    const [a, b] = parts;
    if (!a) return renderList(el);
    if (a === 'new') {
      const r = b && OP.rfq(b);
      if (!r) { if (!b) { renderList(el); return newQuoteModal(); } return notFound(el, b, 'RFQ'); }
      return renderBuilder(el, r, null);
    }
    const q = OP.quote(a);
    if (!q) return notFound(el, a);
    if (b === 'edit') { const r = OP.rfq(q.rfqId); if (!r) return notFound(el, q.rfqId, 'RFQ'); return renderBuilder(el, r, q); }
    renderDoc(el, q);
  }
});
})();
