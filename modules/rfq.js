/* ==========================================================================
   RFQ module — requests for quote
   Routes: #rfq (list) · #rfq--new · #rfq--new--<dealId> · #rfq--<id> · #rfq--<id>--edit
   Ported from "OnePort CRM Deals" (#rfqs list, Create new RFQ form, RFQ page)
   plus the customer portal RFQ form and the RFQ/Quotes UAT cases.
   ========================================================================== */
(function(){
const D = OP.data, esc = OP.esc, I = OP.icon;

/* ---------- reference lists ---------- */
const SERVICES = ['Ocean Freight FCL','Ocean Freight LCL','Air Freight','Haulage','Customs Clearance','Ocean Freight Ro-Ro'];
const SHIP_TYPES = ['Import','Export'];
const PORTS = ['Apapa (NGAPP), Nigeria','Tin Can (NGTIN), Nigeria','Onne (NGONN), Nigeria','Lekki Deep Sea (NGLKK), Nigeria','Lagos (NGLOS), Nigeria',
  'Aarhus (DKAAR), Denmark','Antwerp (BEANR), Belgium','Rotterdam (NLRTM), Netherlands','Hamburg (DEHAM), Germany','Valencia (ESVLC), Spain','Barcelona (ESBCN), Spain',
  'Abidjan (CIABJ), Côte d\'Ivoire','Lomé (TGLFW), Togo','Shanghai (CNSHA), China','Ningbo (CNNGB), China','Nhava Sheva (INNSA), India','Jebel Ali (AEJEA), UAE',
  'Houston (USHOU), USA','Baltimore (USBAL), USA'];
const AIRPORTS = ['Lagos (LOS), Nigeria','Abuja (ABV), Nigeria','Port Harcourt (PHC), Nigeria','Kano (KAN), Nigeria','London Heathrow (LHR), UK','Aberdeen (ABZ), UK',
  'Amsterdam (AMS), Netherlands','Paris CDG (CDG), France','Frankfurt (FRA), Germany','Dubai (DXB), UAE','Shanghai Pudong (PVG), China','New York JFK (JFK), USA'];
const INCOTERMS = ['EXW','FCA','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP'];
const CLASSES = ['FAK','General cargo','Hazardous (DG)','Reefer','Perishable','Out of gauge'];
const SIZES = ['20 FT','40 FT','40 FT HC','45 FT HC'];
const CTYPES = ['Dry','High cube','Reefer','Open top','Flat rack','Tank'];
const TRUCKS = ['Flatbed (20 FT)','Flatbed (40 FT)','Side lifter','Low bed','Box truck (10 t)','Tipper'];
const CUR = ['USD','NGN','EUR','GBP'];
const EXTRAS = [['Customs clearance','doc'],['Haulage to warehouse','truck'],['Cargo insurance','shield'],['Pickup at origin','truckIn'],['NAFDAC permit','receipt'],['Warehousing','building']];
const DOC_OK = /\.(pdf|jpe?g|png|xlsx?|csv|docx?)$/i;
const STATUS_CHIP = { New:'blue', Pricing:'gold', Quoted:'green', Expired:'red', Cancelled:'grey' };
const STATUS_LABEL = { New:'New', Pricing:'In pricing', Quoted:'Quoted', Expired:'Expired', Cancelled:'Cancelled' };
const PAGE = 10;

const svcKind = s => /LCL/.test(s) ? 'lcl' : /Air/.test(s) ? 'air' : /Haulage/.test(s) ? 'haul' : /Customs/.test(s) ? 'customs' : /Ro-Ro/.test(s) ? 'roro' : 'fcl';
const short = p => String(p||'').replace(/\s*\(.*$/, '').trim() || '—';
const routeShort = r => svcKind(r.service) === 'haul' && r.haulage ? `${short(r.haulage.pickup)} → ${short(r.haulage.delivery)}` : `${short(r.origin)} → ${short(r.destination)}`;
const chip = st => OP.chip(STATUS_LABEL[st] || st, STATUS_CHIP[st] || 'grey');
const nowIso = () => { const n = new Date(); return OP.fmt.iso(OP.TODAY) + 'T' + String(n.getHours()).padStart(2,'0') + ':' + String(n.getMinutes()).padStart(2,'0'); };
const userName = id => OP.user(id)?.name || 'Unassigned';
const companyName = id => OP.company(id)?.name || '—';
const salesUsers = () => D.users.filter(u => u.status === 'Active' && /Sales/.test(u.role));
const pricingUsers = () => D.users.filter(u => u.status === 'Active' && (u.role === 'Pricing' || u.role === 'Sales Manager'));
const canEdit = () => OP.can('rfq.create');
const meId = () => OP.me()?.id || D.currentUserId;
const canAssign = () => OP.can('rfq.create') || OP.can('quotes.create');
const no = (what) => `Your role can't ${what}`;
const dis = (ok, what) => ok ? '' : `disabled title="${esc(no(what))}" aria-disabled="true"`;
const qMoney = (q) => { const t = (q.charges||[]).reduce((s,c)=>s + (c.sell||0)*(c.qty||0), 0) - (q.discount||0); return OP.fmt.money(t, q.currency); };

/* ---------- extra demo RFQs so the list covers every service, RFQ status and quote status ---------- */
(function seedRfqs(){
  const add = rec => {
    if (D.rfqs.some(r => r.id === rec.id)) return; const d = D.deals.find(x => x.id === rec.dealId); if (!d) return;
    D.rfqs.push(Object.assign({ companyId:d.companyId, contactId:d.contactId, ownerId:d.ownerId, pricingOwnerId:'u-ea', incoterm:'FOB', branch:'Lagos', source:'Backoffice', cargoReady:null, goodsValue:null, commodity:'General cargo (FAK)', containers:[], services:[], notes:'', quoteIds:[] }, rec));
    d.rfqIds = d.rfqIds || []; if (!d.rfqIds.includes(rec.id)) d.rfqIds.push(rec.id);
  };
  add({ id:'RFQ-26-11-019', dealId:'OP-2026-029', service:'Ocean Freight LCL', origin:'Antwerp (BEANR), Belgium', destination:'Apapa (NGAPP), Nigeria', status:'Quoted', created:'2026-11-18T10:15',
    goodsValue:'USD 50000', commodity:'Auto parts', lcl:{ cls:'FAK', commodity:'Auto parts', type:'Dry', count:4, packages:4, weight:2400, cbm:45, width:300, length:500, height:300, hs:'8708.99' }, quoteIds:['Q-26-11-021'] });
  add({ id:'RFQ-26-11-020', dealId:'OP-2026-018', service:'Haulage', origin:'Apapa Port, Lagos', destination:'Agbara Industrial Estate, Ogun', status:'New', created:'2026-11-21T13:40', pricingOwnerId:null,
    goodsValue:'NGN 18000000', commodity:'Building materials', incoterm:'DAP', haulage:{ pickup:'Apapa Port, Lagos', delivery:'Agbara Industrial Estate, Ogun', truck:'Flatbed (40 FT)', size:'40 FT', count:2, weight:24, cls:'General cargo' } });
  if (!D.quotes.some(q => q.id === 'Q-26-11-021')) {
    D.quotes.push({ id:'Q-26-11-021', rfqId:'RFQ-26-11-019', dealId:'OP-2026-029', companyId:'c-fastmoves', ownerId:'u-nm', preparedById:'u-ea', status:'Declined', issued:'2026-11-19T11:00', validDays:7, currency:'USD',
      charges:[{ desc:'LCL ocean freight', basis:'Per CBM', qty:45, cost:42, margin:.15, sell:48, cur:'USD' }, { desc:'Documentation fee', basis:'Per BL', qty:1, cost:85, margin:.2, sell:102, cur:'USD' }],
      terms:'Rates valid for cargo loaded within validity. Subject to space and equipment availability. Local charges at destination as per carrier tariff.', carrier:'MSC', transit:'24 days',
      declineReason:'Price too high', declineNote:'Customer went with a cheaper consolidator.' });
    const d = D.deals.find(x => x.id === 'OP-2026-029'); if (d) { d.quoteIds = d.quoteIds || []; d.quoteIds.push('Q-26-11-021'); }
  }
  const r15 = D.rfqs.find(r => r.id === 'RFQ-26-11-015');
  if (r15) { r15.documents = r15.documents || [{ name:'Commercial invoice 1.xlsx', category:'Commercial', size:48200, at:'2026-11-05T11:20', by:'u-ka' }, { name:'Commercial invoice 2.xlsx', category:'Commercial', size:51900, at:'2026-11-05T11:21', by:'u-ka' }]; r15.containers.forEach(c => { c.hs = c.hs || '2915.21'; }); }
  D.rfqs.forEach(r => { r.source = 'Backoffice'; });
})();

/* ---------- enrich shared records (runs before OP.boot) ---------- */
D.rfqs.forEach(r => {
  if (r.status === 'New' && !(r.quoteIds||[]).length && !r.history) r.pricingOwnerId = null; // data.js defaults the owner; a New RFQ has none yet
  r.shipmentType = r.shipmentType || (/Nigeria/.test(r.destination) && !/Nigeria/.test(r.origin) ? 'Import' : /Nigeria/.test(r.origin) && !/Nigeria/.test(r.destination) ? 'Export' : 'Import');
  r.email = r.email || OP.contact(r.contactId)?.email || '';
  r.documents = r.documents || [];
  r.bl = r.bl || '';
  if (svcKind(r.service) === 'air' && !r.air) {
    const kg = (/(\d[\d,]*)\s*kg/i.exec(r.notes||'')||[])[1];
    r.air = { pieces: (/(\d+)\s*cartons/i.exec(r.notes||'')||[])[1]*1 || 1, weight: kg ? +kg.replace(/,/g,'') : 1200, l:0, w:0, h:0 };
  }
  if (!r.history) {
    r.history = [{ at: r.created, by: r.ownerId, text: `${r.id} created from deal ${r.dealId}` }];
    if (r.pricingOwnerId) r.history.push({ at: r.created, by: r.ownerId, text: `Assigned to ${userName(r.pricingOwnerId)} for pricing` });
    (r.quoteIds||[]).forEach(qid => { const q = OP.quote(qid); if (q) r.history.push({ at: q.issued, by: q.preparedById, text: `Quote ${qid} prepared` }); });
    if (r.status === 'Expired') r.history.push({ at: r.created, by: null, text: 'RFQ expired: customer did not confirm cargo dates' });
  }
});

/* ---------- id + lookups ---------- */
function nextId(){
  const t = OP.TODAY, pre = `RFQ-${String(t.getFullYear()).slice(2)}-${String(t.getMonth()+1).padStart(2,'0')}-`;
  const n = Math.max(0, ...D.rfqs.map(r => +String(r.id).slice(-3) || 0)) + 1;
  return pre + String(n).padStart(3,'0');
}
const openDeals = () => D.deals.filter(d => d.stage !== 'closed');
const dealLabel = d => `${d.id} · ${d.name} · ${OP.fmt.money(d.amount, d.currency||'USD')}`;
const stageLabel = s => ({prospect:'Prospect',contacted:'Contacted',qualified:'Qualified',quote:'Quote Issued',closed:'Closed'})[s] || s;

const ui = { q:'', status:'', source:'', page:1, per:10, entry:null };

/* ---------- display helpers (live RFQ screen formats) ---------- */
const RSTAT = { New:['Awaiting Quotes','await'], Pricing:['Quoting','quoting'], Quoted:['Quoted','quoted'], Expired:['Expired','grey'], Cancelled:['Cancelled','grey'] };
const rChip = st => { const [l, c] = RSTAT[st] || [st, 'grey']; return `<span class="rq-st ${c}">${esc(l)}</span>`; };
const latestQuote = r => (r.quoteIds||[]).map(OP.quote).filter(Boolean).sort((a,b) => String(b.issued).localeCompare(String(a.issued)))[0];
const quoteStatus = r => latestQuote(r)?.status || 'Draft';
const QCLS = { Sent:'grey', Draft:'grey', Declined:'red', Ready:'blue', Accepted:'green', Expired:'grey' };
const qChipL = s => `<span class="rq-qs ${QCLS[s]||'grey'}">${esc(s)}</span>`;
const svcShort = s => /^Ocean Freight/.test(s) ? 'Ocean Freight' : s;
const portCode = (r, which) => { if (svcKind(r.service) === 'haul') return '—'; const m = /\(([A-Z0-9]{3,5})\)/.exec(r[which]||''); return m ? m[1] : '—'; };
const portFmt = p => String(p||'').replace(/\),\s*/, ') ') || '—';
const goodsFmt = v => v ? String(v).replace(/,/g,'') : '—';
const sources = () => [...new Set(D.rfqs.map(r => r.source || 'Backoffice'))];

/* ======================================================================
   LIST
   ====================================================================== */
function filtered(){
  const q = ui.q.trim().toLowerCase();
  return D.rfqs.filter(r => {
    if (ui.status && r.status !== ui.status) return false;
    if (ui.source && (r.source || 'Backoffice') !== ui.source) return false;
    if (!q) return true;
    return [r.id, companyName(r.companyId), r.origin, r.destination, portCode(r,'origin'), portCode(r,'destination')].join(' ').toLowerCase().includes(q);
  }).sort((a,b) => String(b.created).localeCompare(String(a.created)));
}

function renderList(el){
  if (!OP.can('rfq.view')) return denied(el);
  el.innerHTML = `<div class="rq">
    <div class="rq-top"><div class="row-tight rq-acts">
      <button class="btn btn-outline" id="rq-export">${I('download',17)}Export CSV</button>
      <button class="btn btn-primary" id="rq-new" ${dis(canEdit(),'create RFQs')}>New RFQ${I('chevDown',17)}</button>
    </div></div>
    <div class="toolbar">
      <label class="search">${I('search',17)}<input class="input" id="rq-q" placeholder="Search RFQ number, company or port..." value="${esc(ui.q)}" aria-label="Search RFQs"></label>
      <select class="select" id="rq-source" aria-label="Source">${OP.options(sources(), ui.source, 'All Sources')}</select>
      <select class="select" id="rq-status" aria-label="Status">${OP.options(Object.keys(RSTAT).map(k=>({value:k,label:RSTAT[k][0]})), ui.status, 'All Statuses')}</select>
    </div>
    <div class="table-wrap"><table class="tbl rq-tbl"><thead><tr><th>RFQ Number</th><th>Customer</th><th>Service Type</th><th>POL</th><th>POD</th><th>Status</th><th>Quote Status</th><th>Source</th><th aria-label="Open"></th></tr></thead><tbody id="rq-body"></tbody></table>
      <div class="tbl-foot rq-foot" id="rq-foot"></div></div>
  </div>`;
  const $ = s => el.querySelector(s);
  $('#rq-q').addEventListener('input', OP.debounce(e => { ui.q = e.target.value; ui.page = 1; paint(el); }, 120));
  $('#rq-source').onchange = e => { ui.source = e.target.value; ui.page = 1; paint(el); };
  $('#rq-status').onchange = e => { ui.status = e.target.value; ui.page = 1; paint(el); };
  $('#rq-new').onclick = () => newRfqModal();
  $('#rq-export').onclick = () => exportCsv(filtered());
  paint(el);
}

function paint(el){
  const list = filtered();
  const pages = Math.max(1, Math.ceil(list.length / ui.per)); ui.page = Math.min(ui.page, pages);
  const rows = list.slice((ui.page-1)*ui.per, ui.page*ui.per);
  const body = el.querySelector('#rq-body');
  body.innerHTML = rows.length ? rows.map(r => `<tr class="click" data-id="${r.id}" tabindex="0">
      <td class="nowrap"><span class="rq-no">${r.id}</span></td>
      <td>${esc(companyName(r.companyId))}</td>
      <td class="nowrap">${esc(svcShort(r.service))}</td>
      <td>${portCode(r,'origin')}</td>
      <td>${portCode(r,'destination')}</td>
      <td>${rChip(r.status)}</td>
      <td>${qChipL(quoteStatus(r))}</td>
      <td>${esc(r.source || 'Backoffice')}</td>
      <td class="rq-chev">${I('chevRight',16)}</td></tr>`).join('')
    : `<tr><td colspan="9"><div class="empty"><p>No RFQs found.</p></div></td></tr>`;
  OP.qsa('tr[data-id]', body).forEach(tr => {
    tr.onclick = () => OP.go('rfq', tr.dataset.id);
    tr.onkeydown = e => { if (e.key === 'Enter') OP.go('rfq', tr.dataset.id); };
  });
  const foot = el.querySelector('#rq-foot');
  foot.innerHTML = `<span class="rq-pp">Showing <select class="select rq-mini" id="rq-per" aria-label="Items per page">${OP.options([10,20,50], ui.per)}</select> items per page</span>
    <span class="rq-pg"><select class="select rq-mini" id="rq-page" aria-label="Page">${OP.options(Array.from({length:pages},(_,i)=>i+1), ui.page)}</select> of ${pages} page${pages===1?'':'s'}
      <button class="rq-pgb" id="rq-prev" ${ui.page===1?'disabled':''} aria-label="Previous page">${I('chevLeft',15)}</button><button class="rq-pgb" id="rq-next" ${ui.page===pages?'disabled':''} aria-label="Next page">${I('chevRight',15)}</button></span>`;
  foot.querySelector('#rq-per').onchange = e => { ui.per = +e.target.value; ui.page = 1; paint(el); };
  foot.querySelector('#rq-page').onchange = e => { ui.page = +e.target.value; paint(el); };
  foot.querySelector('#rq-prev').onclick = () => { ui.page--; paint(el); };
  foot.querySelector('#rq-next').onclick = () => { ui.page++; paint(el); };
}

function exportCsv(list){
  if (!list.length) return OP.toast('Nothing to export: no RFQs match the filters', 'error');
  const cols = ['RFQ Number','Customer','Service Type','POL','POD','Status','Quote Status','Source'];
  const q = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
  const rows = list.map(r => [r.id, companyName(r.companyId), svcShort(r.service), portCode(r,'origin'), portCode(r,'destination'), (RSTAT[r.status]||[r.status])[0], quoteStatus(r), r.source || 'Backoffice'].map(q).join(','));
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([[cols.map(q).join(','), ...rows].join('\n')], {type:'text/csv'})); a.download = `rfqs-${OP.fmt.iso(OP.TODAY)}.csv`; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch(e) {}
  OP.toast(`Exported ${list.length} RFQ${list.length===1?'':'s'} to CSV`);
}

function newRfqModal(){
  if (!canEdit()) return OP.toast(no('create RFQs'), 'error');
  const ds = openDeals().sort((a,b) => (a.stage==='qualified'?0:1) - (b.stage==='qualified'?0:1) || b.created.localeCompare(a.created));
  const qual = ds.filter(d => d.stage === 'qualified'), rest = ds.filter(d => d.stage !== 'qualified');
  const og = (label, list) => list.length ? `<optgroup label="${label}">${list.map(d => `<option value="${d.id}">${esc(dealLabel(d))}</option>`).join('')}</optgroup>` : '';
  OP.modal({ title:'Create new RFQ', sub:'Choose the service and the deal this RFQ is for.',
    body:`<div class="stack rq-modal">
      <div class="field"><label for="nr-svc">Service type <span class="req">*</span></label><select class="select" id="nr-svc">${OP.options(SERVICES, 'Ocean Freight FCL')}</select></div>
      <div class="field"><label for="nr-deal">Deal <span class="req">*</span></label><select class="select" id="nr-deal"><option value="">Select a deal</option>${og('Qualified deals', qual)}${og('Other open deals', rest)}</select>
        <span class="hint">RFQs normally follow a deal moved to Qualified in the CRM. Check the ID, customer and amount before you proceed.</span></div>
      <div id="nr-sum"></div></div>`,
    actions:[{label:'Cancel'},{label:'Proceed', kind:'dark', id:'nr-go', onClick:(close, root) => {
      const id = root.querySelector('#nr-deal').value; if (!id) return false;
      ui.entry = { dealId:id, service: root.querySelector('#nr-svc').value }; close(); OP.go('rfq','new',id);
    }}],
    onOpen(root){
      const go = root.querySelector('#nr-go'); go.disabled = true;
      root.querySelector('#nr-deal').onchange = e => {
        const d = OP.deal(e.target.value); go.disabled = !d;
        root.querySelector('#nr-sum').innerHTML = d ? `<div class="rq-sum">
          <div><span>Deal ID</span><b>${d.id}</b></div><div><span>Customer</span><b>${esc(d.name)}</b></div>
          <div><span>Amount</span><b class="gold tnum">${OP.fmt.money(d.amount)}</b></div><div><span>Stage</span><b>${stageLabel(d.stage)}</b></div>
          <div><span>Contact</span><b>${esc(OP.contact(d.contactId)?.name||'—')}</b></div><div><span>Owner</span><b>${esc(userName(d.ownerId))}</b></div></div>` : '';
      };
    }});
}

function denied(el, what='RFQs'){
  el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('lock',24)}</div><h3>You don't have access to ${what}</h3><p>Your role (${esc(OP.me()?.role||'')}) can't view this module. Ask a Super Admin to update your role in <a class="link" href="${OP.link('users','roles')}">User Management</a>.</p></div></div>`;
}

/* ======================================================================
   FORM (new + edit)
   ====================================================================== */
function renderForm(el, dealId, editRfq){
  if (!OP.can('rfq.view')) return denied(el);
  const editing = !!editRfq;
  if (!canEdit()) {
    el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('lock',24)}</div><h3>${no(editing?'edit RFQs':'create RFQs')}</h3><p>Ask a sales owner or a Sales Manager to ${editing?'update':'log'} this request.</p><a class="btn btn-outline" href="${editing?OP.link('rfq',editRfq.id):OP.link('rfq')}">${I('arrowLeft',16)}Back</a></div></div>`;
    return;
  }
  if (editing && editRfq.status === 'Cancelled') { OP.toast('Cancelled RFQs cannot be edited. Reopen it first.', 'error'); return OP.go('rfq', editRfq.id); }
  let deal = editing ? OP.deal(editRfq.dealId) : dealId ? OP.deal(dealId) : null;
  if (dealId && !deal && !editing) {
    el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('alert',24)}</div><h3>Deal ${esc(dealId)} not found</h3><p>It may have been removed. Pick the deal again.</p><a class="btn btn-dark" href="${OP.link('rfq','new')}">Create RFQ</a></div></div>`; return;
  }
  const entry = !editing && ui.entry && deal && ui.entry.dealId === deal.id ? ui.entry : null;
  const src = editRfq || {};
  // working state for the service-specific parts
  const st = {
    service: src.service || entry?.service || (deal && /Air/i.test(deal.product) ? 'Air Freight' : deal && /Haulage/i.test(deal.product) ? 'Haulage' : deal && /Customs/i.test(deal.product) ? 'Customs Clearance' : 'Ocean Freight FCL'),
    containers: (src.containers && src.containers.length ? src.containers : [{}]).map(c => ({...c})),
    lcl: {...(src.lcl||{})}, air: {...(src.air||{})}, haulage: {...(src.haulage||{})},
    origin: src.origin || '', destination: src.destination || '',
    services: [...(src.services||[])], docs: [...(src.documents||[])],
  };
  const back = editing ? OP.link('rfq', src.id) : entry ? OP.link('rfq') : deal ? OP.link('crm','deal',deal.id) : OP.link('rfq');
  if (editing) OP.setCrumbs([{label:'RFQ', href:OP.link('rfq')}, {label:src.id, href:OP.link('rfq',src.id)}, {label:'Edit'}]);
  else OP.setCrumbs([{label:'RFQ', href:OP.link('rfq')}, {label:'New RFQ'}]);

  const ds = openDeals();
  const f = (name, label, inner, o={}) => `<div class="field ${o.full?'full':''}" data-f="${name}"><label for="rq-${name}">${label}${o.req?' <span class="req">*</span>':''}</label>${inner}${o.hint?`<span class="hint">${o.hint}</span>`:''}<span class="err-msg" hidden></span></div>`;
  const contactsOf = cid => D.contacts.filter(k => k.companyId === cid);

  el.innerHTML = `<div class="rq rq-formpage">
    <a class="back" href="${back}">${I('arrowLeft',16)} ${editing ? 'Back to RFQ' : entry ? 'Back to RFQs' : deal ? 'Back to deal' : 'Back to RFQs'}</a>
    <form class="card rq-form" id="rq-form" novalidate>
      <div class="rq-fh"><h2>${editing ? `Edit ${src.id}` : 'Create new RFQ'}</h2><p>${editing ? 'Update the request details. The pricing team sees the change straight away.' : 'Log a new request for quote'}</p></div>
      <div id="rq-strip"></div>
      <div class="form-grid">
        ${!editing && !dealId ? f('deal','Deal',`<select class="select" id="rq-deal" required><option value="">Select a deal</option>${ds.map(d=>`<option value="${d.id}" ${deal&&deal.id===d.id?'selected':''}>${esc(dealLabel(d))} · ${stageLabel(d.stage)}</option>`).join('')}</select>`,{req:1,full:1,hint:'The RFQ is linked to this deal when you submit it.'}) : ''}
        ${f('service','Service type',`<select class="select" id="rq-service" required>${OP.options(SERVICES, st.service)}</select>`,{req:1})}
        ${f('ship','Shipment type',`<select class="select" id="rq-ship" required>${OP.options(SHIP_TYPES, src.shipmentType||'', 'Select')}</select>`,{req:1})}
        ${f('co','Company name',`<input class="input" id="rq-co" value="${esc(deal?deal.name:'')}" readonly placeholder="Filled in from the deal">`,{req:1, hint: deal ? 'Filled in from the deal.' : ''})}
        ${f('ct','Contact',`<select class="select" id="rq-ct" required></select>`,{req:1})}
        ${f('em','Email',`<input class="input" id="rq-em" type="email" required placeholder="Enter email" value="${esc(src.email||'')}">`,{req:1})}
        ${f('own','Sales owner',`<select class="select" id="rq-own" required>${OP.options(salesUsers().map(u=>({value:u.id,label:u.name})), src.ownerId || deal?.ownerId || '', 'Select')}</select>`,{req:1})}
        ${f('inc','Incoterms',`<select class="select" id="rq-inc" required>${OP.options(INCOTERMS, src.incoterm||'', 'Select')}</select>`,{req:1})}
        ${f('br','Branch',`<select class="select" id="rq-br" required>${OP.options(D.branches, src.branch||'', 'Select')}</select>`,{req:1})}
        ${f('val','Total value of goods',`<div class="rq-unit"><select class="select" id="rq-cur" aria-label="Currency">${OP.options(CUR, (String(src.goodsValue||'').split(' ')[0])||'USD')}</select><input class="input" id="rq-val" type="number" min="0" step="any" required placeholder="Enter value of goods" value="${esc(String(src.goodsValue||'').split(' ').slice(1).join('').replace(/,/g,''))}"></div>`,{req:1})}
        ${f('ready','Cargo ready date',`<input class="input" id="rq-ready" type="date" min="${OP.fmt.iso(OP.TODAY)}" value="${esc(src.cargoReady||'')}">`,{hint:'Optional. Cannot be in the past.'})}
        ${f('bl','B/L number',`<input class="input" id="rq-bl" placeholder="Enter B/L number" value="${esc(src.bl||'')}">`,{hint:'Optional'})}
      </div>
      <h3 class="rq-sh" id="rq-route-h"></h3>
      <div class="form-grid" id="rq-route"></div>
      <h3 class="rq-sh" id="rq-cargo-h"></h3>
      <div id="rq-cargo"></div>
      <h3 class="rq-sh">Documents</h3>
      <p class="rq-sub">Packing list, proforma or commercial invoice. PDF, JPG, PNG, Word or Excel.</p>
      <div class="rq-docs">
        <label class="rq-drop" for="rq-file">${I('upload',18)}<span><b>Upload a document</b><span class="muted small">Click to choose a file</span></span></label>
        <input type="file" id="rq-file" multiple hidden>
        <div id="rq-doclist" class="rq-doclist"></div>
      </div>
      <div class="field" data-f="file"><span class="err-msg" hidden></span></div>
      <h3 class="rq-sh">Additional services</h3>
      <p class="rq-sub">Select any additional services the customer needs</p>
      <div class="rq-extras">${EXTRAS.map(([s,ic]) => `<button type="button" class="rq-extra ${st.services.includes(s)?'on':''}" aria-pressed="${st.services.includes(s)}" data-s="${esc(s)}">${I(ic,16)}${esc(s)}${st.services.includes(s)?I('check',14,2.4):''}</button>`).join('')}</div>
      <div class="form-grid" style="margin-top:18px">${f('notes','Notes',`<textarea class="textarea" id="rq-notes" placeholder="Handling instructions, permits, special requirements…">${esc(src.notes||'')}</textarea>`,{full:1})}</div>
      <div id="rq-err"></div>
      <div class="rq-ff"><a class="btn btn-outline" href="${back}">Cancel</a><button type="submit" class="btn btn-dark">${editing ? 'Save changes' : 'Create RFQ'}</button></div>
    </form></div>`;
  const $ = s => el.querySelector(s);

  function paintDeal(){
    $('#rq-strip').innerHTML = deal ? `<div class="rq-strip">${I('check',16,2.2)}<span>${entry ? 'Linked to deal' : editing ? 'Linked to deal' : 'Generated from deal'} <a class="link" href="${OP.link('crm','deal',deal.id)}">${deal.id}</a> · ${esc(deal.name)} · <b class="tnum">${OP.fmt.money(deal.amount)}</b>.${editing?'':' Company, contact, email and owner are filled in from the deal; complete the rest.'}</span></div>
      ${deal.stage !== 'qualified' && !editing ? `<div class="rq-strip warn">${I('info',16)}<span>This deal is in <b>${stageLabel(deal.stage)}</b>. RFQs normally follow a deal moved to Qualified; you can still raise it.</span></div>` : ''}` : '';
    $('#rq-co').value = deal ? deal.name : '';
    const cs = deal ? contactsOf(deal.companyId) : [];
    const ct = $('#rq-ct'); const sel = src.contactId || deal?.contactId || '';
    ct.innerHTML = OP.options(cs.map(c=>({value:c.id,label:`${c.name} · ${c.title}`})), sel, cs.length ? 'Select' : 'Select a deal first'); ct.disabled = !cs.length;
    if (!editing) { $('#rq-em').value = OP.contact(sel)?.email || ''; if (deal) $('#rq-own').value = salesUsers().some(u=>u.id===deal.ownerId) ? deal.ownerId : ''; }
  }
  paintDeal();
  if ($('#rq-deal')) $('#rq-deal').onchange = e => { deal = OP.deal(e.target.value); paintDeal(); };
  $('#rq-ct').onchange = e => { const c = OP.contact(e.target.value); if (c?.email) $('#rq-em').value = c.email; };

  /* --- service-specific parts --- */
  function readParts(){
    const v = id => $('#'+id)?.value?.trim() ?? '';
    const k = svcKind(st.service);
    if ($('#rq-pol')) { st.origin = v('rq-pol'); st.destination = v('rq-pod'); }
    if (k === 'haul' && $('#rq-pick')) st.haulage = { pickup:v('rq-pick'), delivery:v('rq-drop'), truck:v('rq-truck'), size:v('rq-hsize'), count:v('rq-hcount'), commodity:v('rq-hcom'), weight:v('rq-hwt'), cls:v('rq-hcls') };
    if (k === 'lcl' && $('#rq-lwt')) st.lcl = { cls:v('rq-lcls'), commodity:v('rq-lcom'), packages:v('rq-lpk'), weight:v('rq-lwt'), cbm:v('rq-lcbm'), hs:v('rq-lhs') };
    if (k === 'air' && $('#rq-awt')) st.air = { cls:v('rq-acls'), commodity:v('rq-acom'), pieces:v('rq-apcs'), weight:v('rq-awt'), l:v('rq-al'), w:v('rq-aw'), h:v('rq-ah') };
    if ((k === 'fcl' || k === 'customs' || k === 'roro') && el.querySelector('.rq-ctr')) {
      st.containers = OP.qsa('.rq-ctr', el).map(row => { const g = n => row.querySelector(`[data-c="${n}"]`).value.trim(); return { cls:g('cls'), commodity:g('commodity'), size:g('size'), type:g('type'), count:g('count'), weight:g('weight'), unit:g('unit'), hs:g('hs') }; });
    }
  }
  function paintParts(){
    const k = svcKind(st.service);
    const list = k === 'air' ? AIRPORTS : PORTS;
    const keep = (v) => v && !list.includes(v) ? [v, ...list] : list;
    $('#rq-route-h').textContent = k === 'haul' ? 'Pickup & delivery' : k === 'air' ? 'Airports' : k === 'customs' ? 'Port of clearance' : 'Ports';
    $('#rq-route').innerHTML = k === 'haul'
      ? f('pick','Pickup address',`<input class="input" id="rq-pick" required placeholder="E.g. Apapa Port, Lagos" value="${esc(st.haulage.pickup||'')}">`,{req:1})
        + f('drop','Delivery address',`<input class="input" id="rq-drop" required placeholder="E.g. Plot 4, Agbara Industrial Estate, Ogun" value="${esc(st.haulage.delivery||'')}">`,{req:1})
      : f('pol', k==='air'?'Airport of departure':'Port of loading', `<select class="select" id="rq-pol" required>${OP.options(keep(st.origin), st.origin, 'Select')}</select>`,{req:1})
        + f('pod', k==='air'?'Airport of destination':'Port of destination', `<select class="select" id="rq-pod" required>${OP.options(keep(st.destination), st.destination, 'Select')}</select>`,{req:1});
    $('#rq-cargo-h').textContent = k === 'fcl' || k === 'customs' ? 'Container details' : k === 'roro' ? 'Cargo & units' : k === 'lcl' ? 'Cargo details (LCL)' : k === 'air' ? 'Cargo details (air)' : 'Truck & cargo';
    const cls = (id, v) => `<select class="select" id="${id}" required>${OP.options(CLASSES, v||'', 'Select')}</select>`;
    if (k === 'fcl' || k === 'customs' || k === 'roro') {
      $('#rq-cargo').innerHTML = `<div class="rq-ctrs">${st.containers.map((c,i) => `<div class="rq-ctr" data-i="${i}">
          <div class="rq-ctr-h"><b>Container line ${i+1}</b>${st.containers.length>1?`<button type="button" class="btn btn-ghost btn-xs rq-rm" data-i="${i}" aria-label="Remove container line ${i+1}">${I('trash',14)}Remove</button>`:''}</div>
          <div class="form-grid rq-g3">
            ${cf(i,'cls','Class',`<select class="select" data-c="cls" required>${OP.options(CLASSES, c.cls||'', 'Select')}</select>`,1)}
            ${cf(i,'commodity','Commodity description',`<input class="input" data-c="commodity" required placeholder="E.g. Rice" value="${esc(c.commodity||'')}">`,1)}
            ${cf(i,'size',k==='roro'?'Unit size':'Container size',`<select class="select" data-c="size" required>${OP.options(k==='roro'?['Car','SUV','Truck','Heavy plant',...SIZES]:SIZES, c.size||'', 'Select')}</select>`,1)}
            ${cf(i,'type','Container type',`<select class="select" data-c="type" required>${OP.options(k==='roro'?['Self-propelled','Non-runner',...CTYPES]:CTYPES, c.type||'', 'Select')}</select>`,1)}
            ${cf(i,'count',k==='roro'?'Unit count':'Container count',`<input class="input" data-c="count" type="number" min="1" step="1" required placeholder="E.g. 2" value="${esc(c.count??'')}">`,1)}
            ${cf(i,'weight','Weight per line',`<div class="rq-unit"><select class="select" data-c="unit" aria-label="Weight unit">${OP.options(['TON','KG'], c.unit||'TON')}</select><input class="input" data-c="weight" type="number" min="0" step="any" required placeholder="Enter weight" value="${esc(c.weight??'')}"></div>`,1)}
            ${cf(i,'hs','HS code',`<input class="input" data-c="hs" placeholder="E.g. 1006.30" value="${esc(c.hs||'')}">`,0,'Optional')}
          </div></div>`).join('')}</div>
        <button type="button" class="btn btn-outline btn-sm" id="rq-addc">${I('plus',15)}Add another container line</button>
        <p class="rq-sub" style="margin-top:8px">Use one line per container size and type.</p>`;
      OP.qsa('.rq-rm', el).forEach(b => b.onclick = () => { readParts(); st.containers.splice(+b.dataset.i,1); paintParts(); });
      $('#rq-addc').onclick = () => { readParts(); const last = st.containers[st.containers.length-1]||{}; st.containers.push({cls:last.cls, commodity:last.commodity, unit:last.unit}); paintParts(); };
    } else if (k === 'lcl') {
      const l = st.lcl;
      $('#rq-cargo').innerHTML = `<div class="form-grid">
        ${f('lcls','Class',cls('rq-lcls',l.cls),{req:1})}
        ${f('lcom','Commodity description',`<input class="input" id="rq-lcom" required placeholder="E.g. Auto spare parts" value="${esc(l.commodity||'')}">`,{req:1})}
        ${f('lpk','Number of packages',`<input class="input" id="rq-lpk" type="number" min="1" step="1" required placeholder="E.g. 12" value="${esc(l.packages??'')}">`,{req:1})}
        ${f('lwt','Gross weight (kg)',`<input class="input" id="rq-lwt" type="number" min="0" step="any" required placeholder="E.g. 2400" value="${esc(l.weight??'')}">`,{req:1})}
        ${f('lcbm','Volume (CBM)',`<input class="input" id="rq-lcbm" type="number" min="0" step="any" required placeholder="E.g. 6.5" value="${esc(l.cbm??'')}">`,{req:1})}
        ${f('lhs','HS code',`<input class="input" id="rq-lhs" placeholder="E.g. 8708.99" value="${esc(l.hs||'')}">`,{hint:'Optional'})}
      </div>`;
    } else if (k === 'air') {
      const a = st.air;
      $('#rq-cargo').innerHTML = `<div class="form-grid">
        ${f('acls','Class',cls('rq-acls',a.cls),{req:1})}
        ${f('acom','Commodity description',`<input class="input" id="rq-acom" required placeholder="E.g. Valve assemblies" value="${esc(a.commodity||'')}">`,{req:1})}
        ${f('apcs','Number of pieces',`<input class="input" id="rq-apcs" type="number" min="1" step="1" required placeholder="E.g. 14" value="${esc(a.pieces??'')}">`,{req:1})}
        ${f('awt','Gross weight (kg)',`<input class="input" id="rq-awt" type="number" min="0" step="any" required placeholder="E.g. 410" value="${esc(a.weight??'')}">`,{req:1})}
        ${f('adim','Dimensions per piece (cm)',`<div class="rq-dims"><input class="input" id="rq-al" type="number" min="0" step="any" placeholder="L" aria-label="Length (cm)" value="${esc(a.l||'')}"><span>×</span><input class="input" id="rq-aw" type="number" min="0" step="any" placeholder="W" aria-label="Width (cm)" value="${esc(a.w||'')}"><span>×</span><input class="input" id="rq-ah" type="number" min="0" step="any" placeholder="H" aria-label="Height (cm)" value="${esc(a.h||'')}"></div>`,{hint:'Optional. Used to work out volumetric weight (L×W×H ÷ 6000).'})}
        <div class="field"><label>Chargeable weight</label><div class="rq-calc" id="rq-chg">—</div></div>
      </div>`;
      const calc = () => { readParts(); const c = chargeable(st.air); $('#rq-chg').innerHTML = c ? `<b class="tnum">${OP.fmt.num(c.chargeable,1)} kg</b><span class="muted small"> · gross ${OP.fmt.num(c.gross,1)} kg, volumetric ${OP.fmt.num(c.vol,1)} kg</span>` : '<span class="muted">Enter pieces and weight</span>'; };
      ['rq-apcs','rq-awt','rq-al','rq-aw','rq-ah'].forEach(id => $('#'+id).addEventListener('input', calc)); calc();
    } else {
      const h = st.haulage;
      $('#rq-cargo').innerHTML = `<div class="form-grid">
        ${f('htruck','Truck type',`<select class="select" id="rq-truck" required>${OP.options(TRUCKS, h.truck||'', 'Select')}</select>`,{req:1})}
        ${f('hsize','Container size',`<select class="select" id="rq-hsize" required>${OP.options([...SIZES,'Loose cargo'], h.size||'', 'Select')}</select>`,{req:1})}
        ${f('hcount','Number of trucks / containers',`<input class="input" id="rq-hcount" type="number" min="1" step="1" required placeholder="E.g. 3" value="${esc(h.count??'')}">`,{req:1})}
        ${f('hwt','Weight per truck (t)',`<input class="input" id="rq-hwt" type="number" min="0" step="any" required placeholder="E.g. 24" value="${esc(h.weight??'')}">`,{req:1})}
        ${f('hcls','Class',cls('rq-hcls',h.cls),{req:1})}
        ${f('hcom','Commodity description',`<input class="input" id="rq-hcom" required placeholder="E.g. Cement" value="${esc(h.commodity||'')}">`,{req:1})}
      </div>`;
    }
  }
  const cf = (i, n, label, inner, req, hint) => `<div class="field" data-f="c${i}-${n}"><label>${label}${req?' <span class="req">*</span>':''}</label>${inner}${hint?`<span class="hint">${hint}</span>`:''}<span class="err-msg" hidden></span></div>`;
  paintParts();
  $('#rq-service').onchange = e => { readParts(); st.service = e.target.value; paintParts(); };

  /* --- documents --- */
  function paintDocs(){
    $('#rq-doclist').innerHTML = st.docs.map((d,i) => `<div class="rq-doc">${I('paperclip',15)}<span class="rq-doc-n">${esc(d.name)}</span><span class="muted small">${d.size?Math.max(1,Math.round(d.size/1024))+' KB':''}</span><button type="button" class="btn btn-ghost btn-xs" data-i="${i}" aria-label="Remove ${esc(d.name)}">${I('x',14)}</button></div>`).join('');
    OP.qsa('[data-i]', $('#rq-doclist')).forEach(b => b.onclick = () => { st.docs.splice(+b.dataset.i,1); paintDocs(); });
  }
  paintDocs();
  $('#rq-file').onchange = e => {
    const files = Array.from(e.target.files||[]); const bad = files.filter(x => !DOC_OK.test(x.name));
    files.filter(x => DOC_OK.test(x.name)).forEach(x => st.docs.push({ name:x.name, size:x.size, at:nowIso(), by:meId() }));
    setErr('file', bad.length ? `${bad.map(b=>b.name).join(', ')} ${bad.length===1?'is':'are'} not allowed. Upload PDF, JPG, PNG, Word or Excel files.` : '');
    e.target.value = ''; paintDocs();
  };
  OP.qsa('.rq-extra', el).forEach(b => b.onclick = () => {
    const s = b.dataset.s, on = !st.services.includes(s);
    st.services = on ? [...st.services, s] : st.services.filter(x => x !== s);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    b.innerHTML = I(EXTRAS.find(x=>x[0]===s)[1],16) + esc(s) + (on ? I('check',14,2.4) : '');
  });

  function setErr(name, msg){
    const fe = el.querySelector(`[data-f="${name}"]`); if (!fe) return;
    fe.classList.toggle('err', !!msg); const m = fe.querySelector('.err-msg'); m.hidden = !msg; m.textContent = msg || '';
  }

  $('#rq-form').addEventListener('submit', e => {
    e.preventDefault(); readParts();
    OP.qsa('.field.err', el).forEach(x => { x.classList.remove('err'); const m = x.querySelector('.err-msg'); if (m) m.hidden = true; });
    const v = id => ($('#'+id)?.value || '').trim();
    const miss = []; const bad = (name, label, msg) => { miss.push([name, label]); setErr(name, msg); };
    const reqd = [['deal','Deal','rq-deal'],['ship','Shipment type','rq-ship'],['ct','Contact','rq-ct'],['em','Email','rq-em'],['own','Sales owner','rq-own'],['inc','Incoterms','rq-inc'],['br','Branch','rq-br'],['val','Total value of goods','rq-val']];
    reqd.forEach(([n,l,id]) => { if ($('#'+id) && !v(id)) bad(n, l, `Enter the ${l.toLowerCase()}.`); });
    if (!deal) { if (!miss.some(m=>m[0]==='deal')) bad('deal','Deal','Select the deal this RFQ is for.'); }
    if (v('rq-em') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('rq-em'))) bad('em','Email','Enter a valid email address, e.g. name@company.com.');
    if (v('rq-val') && !(+v('rq-val') > 0)) bad('val','Total value of goods','Value of goods must be more than 0.');
    if (v('rq-ready') && v('rq-ready') < OP.fmt.iso(OP.TODAY)) bad('ready','Cargo ready date','Cargo ready date cannot be in the past.');
    const k = svcKind(st.service);
    if (k === 'haul') {
      if (!st.haulage.pickup) bad('pick','Pickup address','Enter the pickup address.');
      if (!st.haulage.delivery) bad('drop','Delivery address','Enter the delivery address.');
      if (st.haulage.pickup && st.haulage.pickup.toLowerCase() === (st.haulage.delivery||'').toLowerCase()) bad('drop','Delivery address','Delivery address must differ from the pickup address.');
      [['htruck','Truck type','truck'],['hsize','Container size','size'],['hcls','Class','cls'],['hcom','Commodity description','commodity']].forEach(([n,l,key]) => { if (!st.haulage[key]) bad(n,l,`Enter the ${l.toLowerCase()}.`); });
      if (!(+st.haulage.count >= 1) || !Number.isInteger(+st.haulage.count)) bad('hcount','Number of trucks','Enter a whole number of 1 or more.');
      if (!(+st.haulage.weight > 0)) bad('hwt','Weight per truck','Weight must be more than 0.');
    } else {
      const lp = k === 'air' ? 'airport of departure' : 'port of loading';
      if (!st.origin) bad('pol', k==='air'?'Airport of departure':'Port of loading', `Select the ${lp}.`);
      if (!st.destination) bad('pod', k==='air'?'Airport of destination':'Port of destination', `Select the ${k==='air'?'airport of destination':'port of destination'}.`);
      if (k !== 'customs' && st.origin && st.origin === st.destination) bad('pod','Port of destination','Must differ from the ' + lp + '.');
    }
    if (k === 'fcl' || k === 'customs' || k === 'roro') {
      st.containers.forEach((c,i) => {
        [['cls','Class'],['commodity','Commodity'],['size','Size'],['type','Type']].forEach(([n,l]) => { if (!c[n]) bad(`c${i}-${n}`, `${l} (line ${i+1})`, `Enter the ${l.toLowerCase()}.`); });
        if (!(+c.count >= 1) || !Number.isInteger(+c.count)) bad(`c${i}-count`, `Count (line ${i+1})`, c.count === '' ? 'Enter the count.' : 'Count must be a whole number of 1 or more.');
        if (!(+c.weight > 0)) bad(`c${i}-weight`, `Weight (line ${i+1})`, c.weight === '' ? 'Enter the weight.' : 'Weight must be more than 0.');
      });
    } else if (k === 'lcl') {
      const l = st.lcl;
      if (!l.cls) bad('lcls','Class','Select the class.'); if (!l.commodity) bad('lcom','Commodity description','Enter the commodity.');
      if (!(+l.packages >= 1) || !Number.isInteger(+l.packages)) bad('lpk','Number of packages','Enter a whole number of 1 or more.');
      if (!(+l.weight > 0)) bad('lwt','Gross weight','Weight must be more than 0.');
      if (!(+l.cbm > 0)) bad('lcbm','Volume (CBM)','Volume must be more than 0.');
    } else if (k === 'air') {
      const a = st.air;
      if (!a.cls) bad('acls','Class','Select the class.'); if (!a.commodity) bad('acom','Commodity description','Enter the commodity.');
      if (!(+a.pieces >= 1) || !Number.isInteger(+a.pieces)) bad('apcs','Number of pieces','Enter a whole number of 1 or more.');
      if (!(+a.weight > 0)) bad('awt','Gross weight','Weight must be more than 0.');
      if ([a.l,a.w,a.h].some(x => x !== '' && x != null && !(+x > 0))) bad('adim','Dimensions','Dimensions must be more than 0.');
    }
    if (miss.length) {
      $('#rq-err').innerHTML = `<div class="rq-errbox" role="alert">${I('alert',16)}<span>Fill in ${miss.length===1?'this field':`these ${miss.length} fields`} to ${editing?'save':'create'} the RFQ: ${miss.map(m=>esc(m[1])).join(', ')}.</span></div>`;
      const first = el.querySelector('.field.err'); first?.scrollIntoView({block:'center'}); first?.querySelector('input,select,textarea')?.focus({preventScroll:true});
      return;
    }
    $('#rq-err').innerHTML = '';
    // build record
    const toT = c => Math.round((+c.weight) * (c.unit === 'KG' ? .001 : 1) * 100) / 100;
    let containers = [], commodity = 'General cargo (FAK)';
    if (k === 'fcl' || k === 'customs' || k === 'roro') { containers = st.containers.map(c => ({ cls:c.cls, commodity:c.commodity, size:c.size, type:c.type, count:+c.count, weight:toT(c), hs:c.hs||'' })); commodity = [...new Set(containers.map(c=>c.commodity))].join(', '); }
    if (k === 'lcl') commodity = st.lcl.commodity; if (k === 'air') commodity = st.air.commodity; if (k === 'haul') commodity = st.haulage.commodity;
    const rec = {
      dealId: deal.id, companyId: deal.companyId, contactId: v('rq-ct'), email: v('rq-em'), ownerId: v('rq-own'),
      service: st.service, shipmentType: v('rq-ship'), incoterm: v('rq-inc'), branch: v('rq-br'), goodsValue: `${v('rq-cur')} ${(+v('rq-val')).toLocaleString('en-US')}`,
      cargoReady: v('rq-ready') || null, bl: v('rq-bl'), commodity, containers,
      origin: k === 'haul' ? st.haulage.pickup : st.origin, destination: k === 'haul' ? st.haulage.delivery : st.destination,
      lcl: k === 'lcl' ? { cls:st.lcl.cls, commodity:st.lcl.commodity, packages:+st.lcl.packages, weight:+st.lcl.weight, cbm:+st.lcl.cbm, hs:st.lcl.hs } : null,
      air: k === 'air' ? { cls:st.air.cls, commodity:st.air.commodity, pieces:+st.air.pieces, weight:+st.air.weight, l:+st.air.l||0, w:+st.air.w||0, h:+st.air.h||0 } : null,
      haulage: k === 'haul' ? { pickup:st.haulage.pickup, delivery:st.haulage.delivery, truck:st.haulage.truck, size:st.haulage.size, count:+st.haulage.count, weight:+st.haulage.weight, cls:st.haulage.cls } : null,
      services: st.services, notes: v('rq-notes'), documents: st.docs,
    };
    if (editing) {
      Object.assign(src, rec);
      src.history.push({ at: nowIso(), by: meId(), text: 'RFQ details updated' });
      OP.emit('data', { type:'rfq', id:src.id });
      OP.toast(`${src.id} updated`);
      return OP.go('rfq', src.id);
    }
    const id = nextId();
    const r = Object.assign({ id, status:'New', created: nowIso(), pricingOwnerId:null, source:'Backoffice', quoteIds:[],
      history:[{ at: nowIso(), by: meId(), text: entry || !dealId ? `${id} created in the RFQ module and linked to deal ${deal.id}` : `${id} generated from deal ${deal.id}` }] }, rec);
    D.rfqs.unshift(r);
    deal.rfqIds = deal.rfqIds || []; if (!deal.rfqIds.includes(id)) deal.rfqIds.push(id);
    ui.entry = null;
    OP.emit('data', { type:'rfq', id }); OP.emit('data', { type:'deal', id: deal.id });
    OP.notify({ text: `New RFQ ${id} from ${deal.name} needs a pricing owner.`, href: OP.link('rfq', id), module:'rfq' });
    OP._renderRail?.();
    OP.toast(`${id} created and linked to ${deal.id}`);
    OP.go('rfq', id);
  });
}

function chargeable(a){
  const pcs = +a.pieces || 0, gross = +a.weight || 0; if (!gross) return null;
  const vol = pcs && +a.l && +a.w && +a.h ? pcs * a.l * a.w * a.h / 6000 : 0;
  return { gross, vol, chargeable: Math.max(gross, vol) };
}

/* ======================================================================
   DETAIL
   ====================================================================== */
function renderDetail(el, r){
  if (!OP.can('rfq.view')) return denied(el);
  OP.setCrumbs([{label:'RFQ', href:OP.link('rfq')}, {label:r.id}]);
  document.title = r.id + ' · RFQ · OnePort 365 Backoffice';
  const k = svcKind(r.service);
  const f = (label, val) => `<div><div class="rq-k">${esc(label)}</div><div class="rq-v">${val == null || val === '' ? '—' : val}</div></div>`;
  const cells = [
    f('Service type', esc(r.service)), f('Company name', esc(companyName(r.companyId))), f('Contact', esc(OP.contact(r.contactId)?.name)),
    f('Port of loading', esc(portFmt(r.origin))), f('Port of destination', esc(portFmt(r.destination))), f('Total value of goods', esc(goodsFmt(r.goodsValue))),
    f('BL number', esc(r.bl)), f('Branch', esc(r.branch)), f('Source', esc(r.source || 'Backoffice')),
  ];
  if (k !== 'lcl') cells.push(f('Incoterms', esc(r.incoterm)));
  cells.push(f('Owner', esc(userName(r.ownerId))), f('Quote status', qChipL(quoteStatus(r))));
  const docs = r.documents || [];
  if (docs.length) docs.forEach((d, i) => {
    const cat = d.category || (/packing/i.test(d.name) ? 'Packing list' : /proforma/i.test(d.name) ? 'Proforma' : /commercial|invoice/i.test(d.name) ? 'Commercial' : 'Document');
    const ext = (/\.([a-z0-9]+)$/i.exec(d.name)||[])[1] || '';
    cells.push(`<div><div class="rq-k">${esc(cat)}</div><div class="rq-file"><span class="rq-fic">${I('doc',16)}</span><span class="rq-ft"><b>${esc(cat)}</b><small>${esc(ext.toUpperCase())}</small></span><button class="rq-fdl" data-doc="${i}" aria-label="Download ${esc(d.name)}">${I('download',16)}</button></div></div>`);
  });
  else cells.push(f('Documents', ''));
  cells.push(f('Notes', esc(r.notes)));
  const grid = items => `<div class="rq-f3">${items.join('')}</div>`;
  const panel = body => `<details class="rq-acc" open><summary>Container Details${I('chevDown',16)}</summary><div class="rq-acc-b">${body}</div></details>`;
  const kg = n => n == null || n === '' ? '' : OP.fmt.num(Math.round(+n));
  const cm = n => +n ? `${OP.fmt.num(+n)} cm` : '';
  const vol = (l, w, h) => +l && +w && +h ? (l*w*h/6000).toFixed(2) : '';
  let panels;
  if (k === 'lcl') {
    const l = r.lcl || {};
    panels = panel(grid([f('Class', esc(l.cls)), f('Commodity description', esc(l.commodity || r.commodity)), f('Container type', esc(l.type)),
      f('Count', l.count ?? l.packages), f('Weight (kg)', kg(l.weight)), f('Width', cm(l.width)), f('Length', cm(l.length)), f('Height', cm(l.height)),
      f('Volumetric weight', vol(l.length, l.width, l.height)), f('HS code', esc(l.hs))]));
  } else if (k === 'air') {
    const a = r.air || {};
    panels = panel(grid([f('Class', esc(a.cls || 'FAK')), f('Commodity description', esc(a.commodity || r.commodity)), f('Count', a.pieces), f('Weight (kg)', kg(a.weight)),
      f('Width', cm(a.w)), f('Length', cm(a.l)), f('Height', cm(a.h)), f('Volumetric weight', +a.pieces ? vol(a.l*a.pieces, a.w, a.h) : '')]));
  } else if (k === 'haul') {
    const h = r.haulage || {};
    panels = panel(grid([f('Class', esc(h.cls)), f('Commodity description', esc(r.commodity)), f('Container size', esc(h.size)), f('Container type', esc(h.truck)), f('Count', h.count), f('Weight (kg)', h.weight ? kg(h.weight*1000) : '')]));
  } else {
    panels = (r.containers.length ? r.containers : [{}]).map(c => panel(grid([f('Class', esc(c.cls)), f('Commodity description', esc(c.commodity)), f('Container size', esc(c.size)),
      f('Container type', esc(c.type)), f('Count', c.count), f('Weight (kg)', c.weight != null ? kg(c.weight*1000) : ''), ...(c.hs ? [f('HS code', esc(c.hs))] : [])]))).join('');
  }
  el.innerHTML = `<div class="rq rq-detail">
    <a class="rq-goback" href="${OP.link('rfq')}">${I('chevLeft',14)} Go Back</a>
    <section class="card rq-card">
      <div class="rq-hd">
        <div><div class="rq-title"><h2>${r.id}</h2>${rChip(r.status)}</div><div class="rq-subt">Request Details</div></div>
        <a class="btn btn-outline btn-xs" href="${OP.link('rfq',r.id,'edit')}">${I('edit',13)}Edit RFQ</a>
      </div>
      <div class="rq-bd">
        ${grid(cells)}
        <p class="rq-h">Container Details</p>
        ${panels}
      </div>
    </section></div>`;
  OP.qsa('[data-doc]', el).forEach(b => b.onclick = () => OP.toast(`Downloading ${r.documents[+b.dataset.doc].name}`));
}

/* ======================================================================
   register
   ====================================================================== */
OP.register('rfq', {
  title:'RFQ', icon:'rfq',
  render(el, parts){
    const [a, b] = parts;
    if (!a) return renderList(el);
    if (a === 'new') return renderForm(el, b || null, null);
    const r = OP.rfq(a);
    if (!r) {
      OP.setCrumbs([{label:'RFQ', href:OP.link('rfq')}, {label:a}]);
      el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('rfq',24)}</div><h3>RFQ ${esc(a)} not found</h3><p>It may have been removed or the link is wrong.</p><a class="btn btn-dark" href="${OP.link('rfq')}">Back to RFQs</a></div></div>`;
      return;
    }
    if (b === 'edit') return renderForm(el, null, r);
    renderDetail(el, r);
  }
});
})();
