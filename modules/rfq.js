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
  add({ id:'RFQ-26-11-019', dealId:'OP-2611-0029', service:'Ocean Freight LCL', origin:'Antwerp (BEANR), Belgium', destination:'Apapa (NGAPP), Nigeria', status:'Quoted', created:'2026-11-18T10:15',
    goodsValue:'USD 50000', commodity:'Auto parts', lcl:{ cls:'FAK', commodity:'Auto parts', type:'Dry', count:4, packages:4, weight:2400, cbm:45, width:300, length:500, height:300, hs:'8708.99' }, quoteIds:['Q-26-11-021'] });
  add({ id:'RFQ-26-11-020', dealId:'OP-2611-0018', service:'Haulage', origin:'Apapa Port, Lagos', destination:'Agbara Industrial Estate, Ogun', status:'New', created:'2026-11-21T13:40', pricingOwnerId:null,
    goodsValue:'NGN 18000000', commodity:'Building materials', incoterm:'DAP', haulage:{ pickup:'Apapa Port, Lagos', delivery:'Agbara Industrial Estate, Ogun', truck:'Flatbed (40 FT)', size:'40 FT', count:2, weight:24, cls:'General cargo' } });
  if (!D.quotes.some(q => q.id === 'Q-26-11-021')) {
    D.quotes.push({ id:'Q-26-11-021', rfqId:'RFQ-26-11-019', dealId:'OP-2611-0029', companyId:'c-fastmoves', ownerId:'u-nm', preparedById:'u-ea', status:'Declined', issued:'2026-11-19T11:00', validDays:7, currency:'USD',
      charges:[{ desc:'LCL ocean freight', basis:'Per CBM', qty:45, cost:42, margin:.15, sell:49.41, cur:'USD' }, { desc:'Documentation fee', basis:'Per BL', qty:1, cost:85, margin:.2, sell:106.25, cur:'USD' }],
      terms:'Rates valid for cargo loaded within validity. Subject to space and equipment availability. Local charges at destination as per carrier tariff.', carrier:'MSC', transit:'24 days',
      declineReason:'Price too high', declineNote:'Customer went with a cheaper consolidator.' });
    const d = D.deals.find(x => x.id === 'OP-2611-0029'); if (d) { d.quoteIds = d.quoteIds || []; d.quoteIds.push('Q-26-11-021'); }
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

const ui = { q:'', status:'', source:'', page:1, per:10, entry:null, draft:null, saved:null };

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
      <button class="btn btn-primary" id="rq-new" ${dis(canEdit(),'create RFQs')}>${I('plus',17)}New RFQ</button>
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

const SVC_LABEL = { 'Ocean Freight FCL':'Ocean Freight (FCL)', 'Ocean Freight LCL':'Ocean Freight (LCL)', 'Air Freight':'Air Freight', 'Haulage':'Haulage', 'Customs Clearance':'Customs Brokerage', 'Ocean Freight Ro-Ro':'Ocean Freight (Ro-Ro)' };
/* New RFQ: step 1 (deal) and step 2 (services) are modals; step 3 is the form page. The old per-service menu is gone. */
function newRfqModal(){
  if (!canEdit()) return OP.toast(no('create RFQs'), 'error');
  ui.draft = null; openRfqStep1();
}

/* ======================================================================
   NEW RFQ · STEP 1 (modal) the deal it's for · STEP 2 (modal) the service combination
   · STEP 3 (page) the RFQ form, pre-filled from those choices.
   The combination picker is the one Ops use at activation (OP.ship): mode, route,
   cargo, services → the workbook classifier gives the Tier 1 product and Tier 2 combination.
   ====================================================================== */
const STEP1_STAGES = ['qualified'];        // may later add 'prospect' and 'contacted'
const STAGE_NAME = { prospect:'Prospect', contacted:'Contacted', qualified:'Qualified', quote:'Quote Issued' };
const comboOf = v => {
  const S = OP.ship || {};
  if (!S.workbookCode || !S.COMBOS || !(v.F || v.H || v.C)) return null;
  const id = S.workbookCode({ mode:v.mode, route:v.route, car: v.mode === 'ocean' && !!v.car, F:v.F, H:v.H, C:v.C });
  const c = S.COMBOS[id]; return c ? { id, tier1:c.tier1_product, tier2:c.tier2_service_combination } : null;
};
const comboServices = v => [v.F ? (v.mode === 'air' ? 'Air Freight' : v.car ? 'Ocean Freight (Ro-Ro)' : v.load === 'lcl' ? 'Ocean Freight (LCL)' : 'Ocean Freight (FCL)') : '', v.H ? 'Haulage' : '', v.C ? 'Customs Brokerage' : ''].filter(Boolean).join(' + ');
const dealAmt = d => d.amount ? OP.fmt.money(Math.round(d.amount), d.currency || 'USD') : 'Not specified';
const dealRfqCount = d => D.rfqs.filter(r => r.dealId === d.id || (d.rfqIds || []).includes(r.id)).length;
function step1Deals(preId){
  const list = D.deals.filter(d => STEP1_STAGES.includes(d.stage) && !d.outcome);
  const pre = preId && OP.deal(preId);
  if (pre && !list.includes(pre)) list.unshift(pre);
  return list.sort((a, b) => String(b.created).localeCompare(String(a.created)));
}
/* Step 1 (modal): which deal is this RFQ for? A searchable "Select Deal" dropdown of Qualified deals. */
function openRfqStep1(preId){
  if (!canEdit()) return OP.toast(no('create RFQs'), 'error');
  const all = step1Deals(preId);
  if (!ui.draft || (preId && ui.draft.dealId !== preId)) ui.draft = { dealId: preId || '', v: { mode:'ocean', load:'fcl', route:'import', car:false, F:false, H:false, C:false }, confirmed:false };
  const dr = ui.draft, cust = d => OP.company(d.companyId)?.name || d.name || '—';
  const lbl = d => `${d.id} · ${cust(d)}`;
  let open = false, q = '';
  OP.modal({ title:'Create New RFQ', size:'rq-nm', sticky:true,
    body: `<div class="rq-dd-w"><div class="rq-of rq-dd ${dr.dealId ? 'has' : ''}" id="rq-dd" tabindex="0" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-label="Select Deal">
        <label class="rq-fl">Select Deal<span class="req">*</span></label><span class="rq-dd-v" id="rq-dd-v"></span><span class="rq-dd-c">${I('chevDown',18)}</span></div>
        <div class="rq-dd-p" id="rq-dd-p" hidden><label class="rq-dd-s">${I('search',18)}<input id="rq-dd-q" placeholder="Search by reference or customer..." aria-label="Search deals" autocomplete="off"></label>
          <div class="rq-dd-l" id="rq-dd-l" role="listbox"></div></div>
        ${all.length ? '' : `<p class="rq-dd-none">No deals are in Qualified yet. A deal must reach Qualified in CRM before an RFQ can be raised.</p>`}</div>`,
    actions:[{ label:'Cancel' }, { label:'Continue', kind:'primary', id:'rq-nm-go', onClick:(close) => {
      if (!dr.dealId) return OP.toast('Select the deal this RFQ is for', 'error'), false;
      close(); openRfqStep2();
    } }],
    onOpen(root){
      const $ = s => root.querySelector(s), box = $('#rq-dd'), panel = $('#rq-dd-p');
      const paintV = () => { const d = dr.dealId && OP.deal(dr.dealId); $('#rq-dd-v').textContent = d ? lbl(d) : 'Select'; box.classList.toggle('has', !!d); const go = $('#rq-nm-go'); go.disabled = !d; go.setAttribute('aria-disabled', String(!d)); };
      const paintL = () => {
        const s = q.trim().toLowerCase(), list = all.filter(d => !s || lbl(d).toLowerCase().includes(s) || (OP.contact(d.contactId)?.name || '').toLowerCase().includes(s));
        $('#rq-dd-l').innerHTML = list.length ? list.map(d => `<button type="button" class="rq-dd-o ${d.id === dr.dealId ? 'on' : ''}" role="option" aria-selected="${d.id === dr.dealId}" data-id="${esc(d.id)}"><span class="rq-dd-on">${esc(lbl(d))}</span><span class="rq-dd-amt ${d.amount ? '' : 'muted'}">${esc(dealAmt(d))}</span></button>`).join('')
          : `<div class="rq-dd-e">${all.length ? `No deal matches "${esc(q)}".` : 'No deals in Qualified.'}</div>`;
      };
      const setOpen = v => { open = v; panel.hidden = !v; box.classList.toggle('open', v); box.setAttribute('aria-expanded', String(v)); if (v) { paintL(); setTimeout(() => $('#rq-dd-q').focus(), 0); } };
      box.onclick = () => setOpen(!open);
      box.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } };
      $('#rq-dd-q').addEventListener('input', e => { q = e.target.value; paintL(); });
      $('#rq-dd-q').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); box.focus(); } if (e.key === 'ArrowDown') { e.preventDefault(); $('#rq-dd-l .rq-dd-o')?.focus(); } });
      $('#rq-dd-l').onclick = e => { const o = e.target.closest('.rq-dd-o'); if (!o) return; dr.dealId = o.dataset.id; setOpen(false); paintV(); box.focus(); };
      $('#rq-dd-l').onkeydown = e => { const o = e.target.closest('.rq-dd-o'); if (!o) return; if (e.key === 'ArrowDown') { e.preventDefault(); o.nextElementSibling?.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); (o.previousElementSibling || $('#rq-dd-q')).focus(); } };
      root.addEventListener('mousedown', e => { if (open && !e.target.closest('.rq-dd-w')) setOpen(false); });
      paintV();
      if (!dr.dealId && all.length) setOpen(true);
    } });
}
/* Step 2 (modal): the service combination. Mode, route, cargo and services → the workbook gives Tier 1 and Tier 2. */
function openRfqStep2(){
  const dr = ui.draft, d = dr && OP.deal(dr.dealId), editR = dr && dr.editId && OP.rfq(dr.editId);
  if (!d && !editR) return openRfqStep1();
  /* editing: work on a copy, so closing the modal leaves the RFQ as it was */
  const v = editR ? { ...dr.v } : dr.v, cust = d ? (OP.company(d.companyId)?.name || d.name || '—') : companyName(editR.companyId);
  OP.modal({ size:'rq-nm rq-nm2', sticky:true,
    title: editR ? `Change services · ${editR.id}` : 'Create New RFQ',
    body: `<div class="rq-nm-deal">${d ? `<span class="rq-s1-rk">Deal</span><b>${esc(d.id)} · ${esc(cust)}</b><span class="rq-nm-sep">·</span><span class="rq-s1-rk">Deal amount</span><b class="${d.amount ? 'rq-nm-amt' : 'muted'}">${esc(dealAmt(d))}</b>` : `<span class="rq-s1-rk">Company</span><b>${esc(cust)}</b>`}</div><div id="rq-nm-svc"></div>`,
    actions:[editR ? { label:'Cancel' } : { label:'Back', icon:'arrowLeft', onClick:(close) => { close(); openRfqStep1(); } },
      { label:'Continue', kind:'primary', id:'rq-nm-go2', onClick:(close) => {
        if (!comboOf(v)) return OP.toast('Select at least one service: Freight, Haulage or Customs & docs', 'error'), false;
        if (editR) { dr.v = v; dr.confirmed = true; close(); return OP.refresh(); }
        dr.confirmed = true; close();
        const cur = OP.current || {};
        if (cur.mod === 'rfq' && (cur.parts || [])[0] === 'new' && (cur.parts || [])[1] === dr.dealId) OP.refresh(); else OP.go('rfq', 'new', dr.dealId);
      } }],
    onOpen(root){
      const box = root.querySelector('#rq-nm-svc');
      const chip = (row, val, label, on) => `<button type="button" class="sh-cc-chip ${on ? 'on' : ''}" data-row="${row}" data-val="${val}" aria-pressed="${on}">${label}</button>`;
      const paint = () => {
        const c = comboOf(v);
        box.innerHTML = `<div class="rq-s1-svc">
            <div class="sh-cc-pick rq-s1-pick">
              <div class="sh-cc-row"><span>Mode</span>${chip('mode','fcl','Ocean FCL', v.mode === 'ocean' && v.load !== 'lcl')}${chip('mode','lcl','Ocean LCL', v.mode === 'ocean' && v.load === 'lcl')}${chip('mode','air','Air', v.mode === 'air')}</div>
              <div class="sh-cc-row"><span>Route</span>${chip('route','import','Import into Nigeria', v.route === 'import')}${chip('route','export','Export out of Nigeria', v.route === 'export')}${chip('route','cross','Cross-trade (neither end Nigeria)', v.route === 'cross')}</div>
              <div class="sh-cc-row"><span>Cargo type</span>${chip('cargo','general','General cargo', !v.car && !v.dg)}${chip('cargo','dg','Dangerous goods', !!v.dg)}${v.mode === 'ocean' ? chip('cargo','auto','Automobile', !!v.car) : ''}</div>
              <div class="sh-cc-row"><span>Services we provide</span>${chip('F','1','Freight', v.F)}${chip('H','1','Haulage', v.H)}${chip('C','1','Customs &amp; docs', v.C)}</div>
            </div>
            <div class="rq-s1-res ${c ? '' : 'none'}" aria-live="polite">
              ${c ? `<span class="rq-s1-rk">Product (Tier 1)</span><b class="rq-s1-t1">${esc(c.tier1)}</b>
                <span class="rq-s1-rk">Service combination (Tier 2)</span><b class="rq-s1-t2">${esc(c.tier2)}</b>
                <span class="rq-s1-svcs">${esc(comboServices(v))}</span>`
              : `<span class="rq-s1-rk">Product (Tier 1)</span><span class="rq-s1-none">Select at least one service to see the product.</span>`}
            </div></div>`;
        const go = root.querySelector('#rq-nm-go2'); go.disabled = !c; go.setAttribute('aria-disabled', String(!c));
      };
      box.onclick = e => {
        const b = e.target.closest('.sh-cc-chip'); if (!b) return;
        const { row, val } = b.dataset;
        if (row === 'mode') { if (val === 'air') v.mode = 'air'; else { v.mode = 'ocean'; v.load = val; } }
        else if (row === 'route') v[row] = val; else if (row === 'cargo') { v.car = val === 'auto'; v.dg = val === 'dg'; } else v[row] = !v[row];
        if (v.mode === 'air' && v.car) v.car = false;   // no Automobile by air
        /* Dangerous goods classifies like General cargo for the product (Tier 1/2); it's kept for reporting */
        paint();
      };
      paint();
    } });
}
function stepsBar(n){
  const s = (i, label) => `<span class="rq-step ${i === n ? 'on' : i < n ? 'done' : ''}"><span class="rq-step-n">${i < n ? I('check', 12, 2.6) : i}</span>${label}</span>`;
  return `<div class="rq-steps" aria-label="Step ${n} of 3">${s(1, 'Deal')}<span class="rq-step-l"></span>${s(2, 'Services')}<span class="rq-step-l"></span>${s(3, 'RFQ details')}</div>`;
}

/* Service Summary card: used on the form (with Change) and on the RFQ details page */
const svcIco = t => /Air/.test(t) ? 'plane' : /Ocean/.test(t) ? 'ship' : /Haulage/.test(t) ? 'truck' : 'doc';
function svcCard(o){
  const v = o.v, cmb = o.cmb, deal = o.deal;
  const routeTxt = v.route === 'import' ? ['Abroad', 'Nigeria'] : v.route === 'export' ? ['Nigeria', 'Abroad'] : ['Abroad', 'Abroad'];
  const tile = (k, x) => `<div class="rq-sx-tile"><span>${k}</span><b>${esc(x || '—')}</b></div>`;
  const svcs = comboServices(v);
  return `<section class="rq-sx" aria-label="Service summary">
      <div class="rq-sx-hero">
        <div class="rq-sx-top"><span class="rq-sx-eye">Service Summary</span>${o.change ? `<button type="button" class="rq-sx-chg" id="rq-s2-back">${I('edit',13)}Change</button>` : ''}</div>
        <div class="rq-sx-t1">${esc(cmb ? cmb.tier1 : '—')}</div>
        <div class="rq-sx-route"><span>${routeTxt[0]}</span><i class="rq-sx-line"><em>${I(v.mode === 'air' ? 'plane' : 'ship', 14)}</em></i><span>${routeTxt[1]}</span></div>
      </div>
      <div class="rq-sx-body">
        <div class="rq-sx-lbl">Services</div>
        <div class="rq-sx-svcs">${svcs ? svcs.split(' + ').map(t => `<span class="rq-sx-svc">${I(svcIco(t), 14)}${esc(t)}</span>`).join('') : '—'}</div>
        <div class="rq-sx-grid">${tile('Shipment type', o.shipmentType)}${tile('Cargo type', o.cls)}</div>
      </div>
      ${deal ? `<div class="rq-sx-deal"><span class="rq-sx-deal-ic">${I('building', 15)}</span><div><span>${esc(companyName(deal.companyId))}</span><b class="${deal.amount ? '' : 'none'}">${esc(dealAmt(deal))}</b></div>
        <a class="rq-dx-id" href="${OP.link('crm', 'deal', deal.id)}">${I('link', 13)}${esc(deal.id)}</a></div>`
      : o.companyId ? `<div class="rq-sx-deal"><span class="rq-sx-deal-ic">${I('building', 15)}</span><div><span>${esc(companyName(o.companyId))}</span><b class="none">No deal linked</b></div></div>` : ''}
    </section>`;
}
/* the step 2 choices for a saved RFQ: what Sales picked, or worked out from the RFQ's fields for older ones */
function deriveV(r){
  if (r.combo) return { mode: r.combo.mode || 'ocean', load: r.combo.load || (svcKind(r.service || '') === 'lcl' ? 'lcl' : 'fcl'), route: r.combo.route || 'import', car: !!r.combo.car, dg: !!r.combo.dg || /dangerous|hazard/i.test(r.cargoType || ''), F: !!r.combo.F, H: !!r.combo.H, C: !!r.combo.C };
  const k = svcKind(r.service || ''), svcs = (r.services || r.additionalServices || []).join(' ');
  const cls = r.cargoType || r.containers?.[0]?.cls || r.lcl?.cls || r.air?.cls || '';
  return { mode: k === 'air' ? 'air' : 'ocean', load: k === 'lcl' ? 'lcl' : 'fcl', route: r.shipmentType === 'Export' ? 'export' : r.shipmentType === 'Import' ? 'import' : 'cross',
    car: k === 'roro', dg: /dangerous|hazard/i.test(cls), F: k !== 'haul' && k !== 'customs', H: k === 'haul' || /haulage/i.test(svcs) || !!(r.haulage && r.haulage.where), C: k === 'customs' || /customs/i.test(svcs) };
}
const cargoLabel = (r, v) => r.cargoType || (v.mode === 'ocean' && v.car ? 'Automobile' : v.dg ? 'Dangerous goods' : 'General cargo');
/* success modal after saving (shown once the RFQ's page has opened) */
function savedModal(r, created){
  const deal = r.dealId && OP.deal(r.dealId), co = companyName(r.companyId);
  OP.modal({ title: created ? 'RFQ created' : 'RFQ updated', size:'rq-okm',
    body: `<div class="rq-ok"><span class="rq-ok-ic">${I('check', 30, 2.6)}</span>
      <p>${created ? `<b>${esc(r.id)}</b> has been created for ${esc(co)}${deal ? ` and linked to deal <b>${esc(deal.id)}</b>` : ''}. Pricing has been notified and can start preparing a quote.`
        : `Your changes to <b>${esc(r.id)}</b> have been saved. Pricing will see the updated details.`}</p></div>`,
    actions: created ? [{ label:'Create another RFQ', onClick:(c) => { c(); ui.draft = null; openRfqStep1(); } }, { label:'View RFQ', kind:'primary' }]
      : [{ label:'Back to RFQs', onClick:(c) => { c(); OP.go('rfq'); } }, { label:'View RFQ', kind:'primary' }] });
}

function denied(el, what='RFQs'){
  el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('lock',24)}</div><h3>You don't have access to ${what}</h3><p>Your role (${esc(OP.me()?.role||'')}) can't view this module.</p></div></div>`;
}

/* ======================================================================
   FORM — "Create new RFQ" / "Edit RFQ" (live field set, outlined fields)
   ====================================================================== */
function renderForm(el, dealId, editRfq){
  if (!OP.can('rfq.view')) return denied(el);
  const editing = !!editRfq;
  if (!canEdit()) {
    el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('lock',24)}</div><h3>${no(editing?'edit RFQs':'create RFQs')}</h3><p>Ask a sales owner to ${editing?'update':'log'} this request.</p><a class="btn btn-outline" href="${editing?OP.link('rfq',editRfq.id):OP.link('rfq')}">${I('arrowLeft',16)}Back</a></div></div>`;
    return;
  }
  const src = editRfq || {};
  const dealArg = dealId ? OP.deal(dealId) : null;
  if (dealId && !dealArg && !editing) {
    el.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${I('alert',24)}</div><h3>Deal ${esc(dealId)} not found</h3><p>It may have been removed.</p><a class="btn btn-dark" href="${OP.link('rfq','new')}">Create RFQ</a></div></div>`; return;
  }
  const prefDeal = editing ? OP.deal(src.dealId) : dealArg;
  const goodsParts = String(src.goodsValue||'').split(' ');
  /* step 2 of a new RFQ: the deal and service combination come from step 1 */
  let draft = !editing && ui.draft && ui.draft.confirmed && prefDeal && ui.draft.dealId === prefDeal.id ? ui.draft : null;
  /* editing: same form; the service combination comes from what was picked (or is worked out for older RFQs) and Change reopens step 2 */
  if (editing) { if (!(ui.draft && ui.draft.editId === src.id && ui.draft.confirmed)) ui.draft = { dealId: src.dealId || '', v: deriveV(src), confirmed: true, editId: src.id, service: src.service }; draft = ui.draft; }
  const cmb = draft ? comboOf(draft.v) : null, dv = draft ? draft.v : null;
  const svcChoices = !dv ? SERVICES : dv.F ? (dv.mode === 'air' ? ['Air Freight'] : dv.car ? ['Ocean Freight Ro-Ro'] : dv.load === 'lcl' ? ['Ocean Freight LCL'] : ['Ocean Freight FCL']) : dv.C ? ['Customs Clearance'] : ['Haulage'];
  const svc0 = dv ? (svcChoices.includes(draft.service) ? draft.service : svcChoices[0])
    : src.service || ui.entry?.service || (prefDeal && /Air/i.test(prefDeal.product) ? 'Air Freight' : prefDeal && /Haulage/i.test(prefDeal.product) ? 'Haulage' : prefDeal && /Customs/i.test(prefDeal.product) ? 'Customs Clearance' : 'Ocean Freight FCL');
  ui.entry = null;
  const hsrc = src.haulage && svcKind(src.service||'') !== 'haul' ? src.haulage : null;
  const st = {
    service: svc0, shipmentType: src.shipmentType || '', companyId: src.companyId || prefDeal?.companyId || '', contactId: src.contactId || prefDeal?.contactId || '',
    origin: src.origin || '', destination: src.destination || '', ownerId: src.ownerId || prefDeal?.ownerId || '', currency: src.currency || (goodsParts.length > 1 ? goodsParts[0] : 'USD'),
    value: src.goodsValue ? goodsParts.slice(1).join('').replace(/,/g,'') : '', bl: src.bl || '', incoterm: src.incoterm || '', branch: src.branch || '', notes: src.notes || '',
    sameSize: src.sameSize !== false, weightUnit: src.weightUnit || 'KG',
    containers: (src.containers && src.containers.length ? src.containers : [{}]).map(c => ({ ...c, weight: c.weight != null && c.weight !== '' ? (src.weightUnit === 'TON' ? +c.weight : Math.round(+c.weight*1000)) : '' })),
    cls: src.containers?.[0]?.cls || src.lcl?.cls || src.air?.cls || src.haulage?.cls || '', commodity: src.containers?.[0]?.commodity || src.lcl?.commodity || src.air?.commodity || (src.commodity && !/General cargo \(FAK\)/.test(src.commodity) ? src.commodity : ''),
    hs: src.hsCode || src.containers?.[0]?.hs || src.lcl?.hs || '',
    lcl: { ...(src.lcl||{}) }, air: { ...(src.air||{}) }, haul: svcKind(src.service||'') === 'haul' ? { ...(src.haulage||{}) } : {},
    docs: [...(src.documents||[])],
    addHaulage: !!hsrc || (src.services||[]).some(s => /haulage/i.test(s)), addCustoms: (src.services||[]).some(s => /customs/i.test(s)),
    tracker: !!(src.haulage && src.haulage.tracker), escort: !!(src.haulage && src.haulage.escort), tbl: !!(src.haulage && src.haulage.tbl),
    where: hsrc?.where || 'both', originPickup: hsrc?.originPickup || '', destinationAddress: hsrc?.destinationAddress || '',
  };
  if (dv) {
    /* step 3 infers these from the deal and the step 2 picker, so they aren't fields any more */
    st.shipmentType = dv.route === 'import' ? 'Import' : dv.route === 'export' ? 'Export' : 'Cross-trade';
    if (prefDeal && !editing) { st.companyId = prefDeal.companyId; st.contactId = prefDeal.contactId || st.contactId; st.ownerId = prefDeal.ownerId || st.ownerId; }
    if (editing && !st.companyId && prefDeal) st.companyId = prefDeal.companyId;
    st.branch = 'Lagos';                       // always Lagos
    st.cls = dv.mode === 'ocean' && dv.car ? 'Automobile' : dv.dg ? 'Dangerous goods' : 'General cargo';   // cargo type from step 2
    const k0 = svcKind(st.service);
    st.addHaulage = !!dv.H && k0 !== 'haul';
    st.addCustoms = !!dv.C && k0 !== 'customs';
    if (st.addHaulage && !(editing && hsrc && hsrc.where)) st.where = dv.route === 'export' ? 'origin' : dv.route === 'import' ? 'destination' : 'both';
  }
  if (editing) OP.setCrumbs([{label:'RFQ', href:OP.link('rfq')}, {label:src.id, href:OP.link('rfq',src.id)}, {label:'Edit'}]);
  else OP.setCrumbs([{label:'RFQ', href:OP.link('rfq')}, {label:'New RFQ'}]);
  const back = editing ? OP.link('rfq', src.id) : prefDeal && dealId ? OP.link('crm','deal',prefDeal.id) : OP.link('rfq');

  /* outlined field with the label on the border */
  const F = (key, label, inner, o={}) => `<div class="rq-of-w ${o.full?'rq-full':''}" data-f="${key}"><div class="rq-of ${o.ro?'ro':''} ${o.dis?'dis':''} ${o.area?'area':''}"><label class="rq-fl" for="${o.for||'rq-'+key}">${label}${o.req?'<span class="req">*</span>':''}</label>${inner}</div><span class="rq-err" hidden></span></div>`;
  const sel = (id, list, v, ph='Select', extra='') => `<select id="${id}" ${extra}>${OP.options(list, v, ph)}</select><span class="rq-chev">${I('chevDown',16)}</span>`;
  const txt = (id, v, ph, type='text', extra='') => `<input id="${id}" type="${type}" placeholder="${esc(ph)}" value="${esc(v??'')}" ${extra}>`;
  const ro = (v) => `<span class="rq-ro">${esc(v || 'Set by the lane above')}</span>`;
  const up = (id, label) => { const d = st.docs.find(x => x.category === label); return `<label class="rq-up" for="${id}"><span id="${id}-n">${esc(d ? d.name : 'Upload ' + label)}</span>${I('upload',15)}</label><input type="file" id="${id}" hidden accept=".pdf,.jpg,.jpeg,.png,.xls,.xlsx,.csv,.doc,.docx">`; };
  const companies = D.companies.slice().sort((a,b) => a.name.localeCompare(b.name));

  const sumRow = (k, v, sub) => `<div class="rq-as-r"><span>${k}</span><b>${esc(v || '—')}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  const aside = draft ? `<aside class="rq-aside" aria-label="RFQ summary">${svcCard({ v: dv, cmb, deal: prefDeal, companyId: st.companyId, shipmentType: st.shipmentType, cls: st.cls, change: true })}</aside>` : '';
  const sec = (key, title, sub, body) => `<section class="rq-sec" data-sec="${key}"><div class="rq-sec-h"><span class="rq-sec-n"><em></em>${I('check', 14, 2.6)}</span><div><h3>${title}</h3><p>${sub}</p></div></div>${body}</section>`;
  el.innerHTML = `<div class="rq rq-formpage ${draft ? 'rq-fp3' : ''}">
    <form class="card rq-form2 ${draft ? 'rq-fx' : ''}" id="rq-form" novalidate>
      ${draft ? `<div class="rq-f3-head"><div><h2>${editing ? `Edit ${esc(src.id)}` : 'Create new RFQ'}</h2><p>${editing ? 'Update the shipment details for this RFQ.' : 'Fill in the shipment details so Pricing can quote.'}</p></div>
        <div class="rq-prog" aria-live="polite"><span id="rq-prog-t">Required fields</span><i><b id="rq-prog-b"></b></i></div></div>
        ${sec('route', 'Route &amp; value', 'Where the cargo moves and what it is worth.', '<div class="rq-sec-b" id="rq-main"></div>')}
        ${sec('cargo', `<span id="rq-cargo-h">Container Information</span>`, 'What is being shipped and how it is packed.', '<div class="rq-sec-b" id="rq-cargo"></div>')}
        ${sec('haul', 'Haulage', 'Trucking at origin, destination or both.', '<div class="rq-sec-b" id="rq-extras"></div>')}
        ${sec('docs', 'Documents <span class="rq-sh-opt">(Optional)</span>', 'Attach them now or add them later.', '<div class="rq-sec-b"><div class="rq-g2" id="rq-docs"></div></div>')}
        ${sec('notes', 'Notes <span class="rq-sh-opt">(Optional)</span>', 'Anything Pricing should know.', `<div class="rq-sec-b">${F('notes','Notes', `<textarea id="rq-notes" placeholder="Add a comment or update">${esc(st.notes)}</textarea>`, {full:1, area:1})}</div>`)}` : ''}
      <h2 class="rq-ftitle" ${draft ? 'hidden' : ''}>${editing ? 'Edit RFQ' : 'Create new RFQ'}</h2>
      ${draft ? '' : `<p class="rq-fsub">${editing ? `Update ${src.id}` : 'Log a new request for quote'}</p>
      <div class="rq-g2" id="rq-main"></div>
      <h3 class="rq-sh2" id="rq-cargo-h">Container Details</h3>
      <div class="rq-g2" id="rq-cargo"></div>
      <div id="rq-extras"></div>`}
      <div class="rq-foot2">${draft && !editing ? `<button type="button" class="btn btn-ghost btn-sm rq-s2-prev" id="rq-s2-prev">${I('arrowLeft',14)}Back</button>` : ''}<a class="btn btn-outline btn-sm" href="${back}">Cancel</a><button type="submit" class="btn btn-primary btn-sm" id="rq-save">${editing ? 'Save changes' : 'Save'}</button></div>
    </form>${aside}</div>`;
  const $ = s => el.querySelector(s);
  /* Change / Back reopen the services modal (step 2), keeping the deal and the choices */
  if (draft) { $('#rq-s2-back').onclick = () => openRfqStep2(); const pv = $('#rq-s2-prev'); if (pv) pv.onclick = () => openRfqStep2(); }

  function paintMain(){
    const k = svcKind(st.service), cs = D.contacts.filter(c => c.companyId === st.companyId), pl = k === 'air' ? AIRPORTS : PORTS;
    const keep = v => v && !pl.includes(v) ? [v, ...pl] : pl;
    const coName = OP.company(st.companyId)?.name || '';
    if (draft) {
      /* Nigeria end of the lane only offers Nigerian ports; the other end, and both ends of a cross-trade, only foreign ones */
      const ng = pl.filter(x => /Nigeria$/.test(x)), abroad = pl.filter(x => !/Nigeria$/.test(x));
      let polL = dv.route === 'export' ? ng : abroad, podL = dv.route === 'import' ? ng : abroad;
      if (editing) { if (st.origin && !polL.includes(st.origin)) polL = [st.origin, ...polL]; if (st.destination && !podL.includes(st.destination)) podL = [st.destination, ...podL]; }
      if (st.origin && !polL.includes(st.origin)) st.origin = ''; if (st.destination && !podL.includes(st.destination)) st.destination = '';
      const ends = k === 'haul'
          ? F('pol','Pickup Address', txt('rq-pol', st.haul.pickup || '', 'Enter pickup address'), {req:1}) + F('pod','Delivery Address', txt('rq-pod', st.haul.delivery || '', 'Enter delivery address'), {req:1})
          : F('pol', k === 'air' ? 'Airport of Departure' : 'Port of Loading', sel('rq-pol', polL, st.origin), {req:1}) + F('pod', k === 'air' ? 'Airport of Destination' : 'Port of Destination', sel('rq-pod', podL, st.destination), {req:1});
      const [a1, a2] = ends.split(/(?=<div class="rq-of-w)/).filter(Boolean);
      $('#rq-main').innerHTML = `<div class="rq-route">${a1}<span class="rq-route-arr" aria-hidden="true">${I(k === 'air' ? 'plane' : k === 'haul' ? 'truck' : 'ship', 15)}</span>${a2}</div>
        <div class="rq-g3">${F('inc','Incoterms', sel('rq-inc', INCOTERMS, st.incoterm), {req:1})}
        ${F('val','Total Value of Goods', `<span class="rq-pre"><select id="rq-cur" aria-label="Currency">${OP.options(CUR, st.currency)}</select></span><input id="rq-val" type="number" min="0" step="any" placeholder="0.00" value="${esc(st.value)}">`, {req:1})}
        ${k === 'air' ? F('bl','AWB Number', txt('rq-bl', st.bl, 'Optional')) : F('bl','B/L Number', txt('rq-bl', st.bl, 'Optional'))}</div>`;
      ['#rq-pol','#rq-pod'].forEach(q => { const n = $(q); if (n && n.tagName === 'SELECT') n.addEventListener('change', () => { readAll(); paintExtras(); validateLive(); }); });
      return;
    }
    $('#rq-main').innerHTML =
      (svcChoices.length > 1 ? F('service','Service Type', sel('rq-service', svcChoices.map(s => ({value:s, label:SVC_LABEL[s]||s})), st.service, null), {full:1})
        : F('service','Service Type', ro(SVC_LABEL[st.service] || st.service), {full:1, ro:1}))
      + (dv && dv.route !== 'cross' ? F('ship','Shipment Type', ro(st.shipmentType), {ro:1}) : F('ship','Shipment Type', sel('rq-ship', SHIP_TYPES, st.shipmentType), {req:1}))
      + (draft ? F('co','Company Name', ro(coName), {ro:1})
        : F('co','Company Name', `<input id="rq-co" list="rq-co-list" placeholder="Search Companies" value="${esc(coName)}" autocomplete="off"><span class="rq-chev">${I('chevDown',16)}</span><datalist id="rq-co-list">${companies.map(c => `<option value="${esc(c.name)}">`).join('')}</datalist>`, {req:1}))
      + F('ct','Contact', sel('rq-ct', cs.map(c => ({value:c.id, label:c.name})), st.contactId, st.companyId ? 'Select' : 'Select a company first', st.companyId ? '' : 'disabled'), {req:1, dis:!st.companyId})
      + (k === 'haul'
        ? F('pol','Pickup Address', txt('rq-pol', st.haul.pickup || '', 'Enter Pickup Address'), {req:1}) + F('pod','Delivery Address', txt('rq-pod', st.haul.delivery || '', 'Enter Delivery Address'), {req:1})
        : F('pol', k === 'air' ? 'Airport of Departure' : 'Port of Loading', sel('rq-pol', keep(st.origin), st.origin), {req:1}) + F('pod', k === 'air' ? 'Airport of Destination' : 'Port of Destination', sel('rq-pod', keep(st.destination), st.destination), {req:1}))
      + F('own','Owner', sel('rq-own', salesUsers().map(u => ({value:u.id, label:u.name})), st.ownerId), {req:1})
      + F('val','Total Value of Goods', `<span class="rq-pre"><select id="rq-cur" aria-label="Currency">${OP.options(CUR, st.currency)}</select></span><input id="rq-val" type="number" min="0" step="any" placeholder="Enter Value of Goods" value="${esc(st.value)}">`, {req:1})
      + F('bl','B/L Number', txt('rq-bl', st.bl, 'Enter B/L Number'))
      + F('inc','Incoterms', sel('rq-inc', INCOTERMS, st.incoterm), {req:1})
      + F('br','Branch', sel('rq-br', D.branches, st.branch), {req:1});
    const svcSel = $('#rq-service'); if (svcSel) svcSel.onchange = e => { readAll(); st.service = e.target.value; if (draft) draft.service = st.service; if (svcKind(st.service) === 'haul') st.addHaulage = false; paintAll(); };
    if (draft) return;
    $('#rq-co').addEventListener('change', e => { const c = D.companies.find(x => x.name.toLowerCase() === e.target.value.trim().toLowerCase()); readAll(); st.companyId = c ? c.id : ''; st.contactId = ''; paintMain(); validateLive(); });
  }
  function paintCargo(){
    const k = svcKind(st.service);
    const wpre = (id, v) => `<span class="rq-pre"><select id="${id}-u" aria-label="Weight unit">${OP.options(['KG','TON'], st.weightUnit)}</select></span><input id="${id}" type="number" min="0" step="any" placeholder="Enter Container Weight" value="${esc(v??'')}">`;
    const docs = F('pl','Packing List', up('rq-pl','Packing List')) + F('pi','Proforma Invoice', up('rq-pi','Proforma Invoice'));
    const notes = F('notes','Notes', `<textarea id="rq-notes" placeholder="Add a Comment or Update">${esc(st.notes)}</textarea>`, {full:1, area:1});
    const hs = F('hs','HS Code (Optional)', txt('rq-hs', st.hs, 'E.g. 1006.30'));
    const head = draft ? F('com','Commodity Description', txt('rq-com', st.commodity, 'E.g. Rice'), {req:1})
      : F('cls','Class', sel('rq-cls', CLASSES, st.cls), {req:1}) + F('com','Commodity Description', txt('rq-com', st.commodity, 'E.g. Rice'), {req:1});
    let html;
    const seg = (attr, opts, cur) => `<div class="rq-seg" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" data-${attr}="${v}" aria-checked="${cur === v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    if (draft) {
      const comRow = `<div class="rq-g-com">${F('com','Commodity Description', txt('rq-com', st.commodity, 'E.g. Rice'), {req:1})}${F('hs','HS Code (Optional)', txt('rq-hs', st.hs, 'E.g. 1006.30'))}</div>`;
      const num = (key, label, v, ph, int) => F(key, label, txt('rq-' + key, v, ph, 'number', int ? 'min="1" step="1"' : 'min="0" step="any"'), {req:1});
      const wpre2 = (id, v) => wpre(id, v).replace('Enter Container Weight', '0');
      if (k === 'lcl') {
        const l = st.lcl; $('#rq-cargo-h').textContent = 'Cargo Information';
        const vw = +l.length && +l.width && +l.height ? (l.length*l.width*l.height/6000).toFixed(2) : '';
        html = comRow + `<div class="rq-g3">${F('ltype','Container Type', sel('rq-ltype', CTYPES, l.type), {req:1})}${num('lcnt','Container Count', l.count ?? l.packages ?? '', '0', 1)}${F('lwt','Container Weight', wpre2('rq-lwt', l.weight), {req:1})}</div>
          <div class="rq-sub">Dimensions per piece</div>
          <div class="rq-g4">${num('ll','Length (cm)', l.length, '0')}${num('lw','Width (cm)', l.width, '0')}${num('lh','Height (cm)', l.height, '0')}${F('lvw','Volumetric Weight', `<span class="rq-ro" id="rq-lvw">${vw || 'Auto'}</span>`, {ro:1})}</div>`;
      } else if (k === 'air') {
        const a = st.air; $('#rq-cargo-h').textContent = 'Cargo Information';
        html = comRow + `<div class="rq-g2">${num('apcs','Number of Pieces', a.pieces, '0', 1)}${F('awt','Gross Weight', wpre2('rq-awt', a.weight), {req:1})}</div>
          <div class="rq-sub">Dimensions per piece <span class="rq-sh-opt">(Optional)</span></div>
          <div class="rq-g4">${F('al','Length (cm)', txt('rq-al', a.l || '', '0', 'number', 'min="0" step="any"'))}${F('aw','Width (cm)', txt('rq-aw', a.w || '', '0', 'number', 'min="0" step="any"'))}${F('ah','Height (cm)', txt('rq-ah', a.h || '', '0', 'number', 'min="0" step="any"'))}${F('achg','Chargeable Weight', `<span class="rq-ro" id="rq-achg">Auto</span>`, {ro:1})}</div>`;
      } else if (k === 'haul') {
        const h = st.haul; $('#rq-cargo-h').textContent = 'Truck Information';
        html = comRow + `<div class="rq-g4">${F('htruck','Truck Type', sel('rq-htruck', TRUCKS, h.truck), {req:1})}${F('hsize','Container Size', sel('rq-hsize', [...SIZES,'Loose cargo'], h.size), {req:1})}${num('hcnt','Truck Count', h.count, '0', 1)}${F('hwt','Weight per Truck', wpre2('rq-hwt', h.weight != null && h.weight !== '' ? (st.weightUnit === 'TON' ? h.weight : h.weight*1000) : ''), {req:1})}</div>
          <div class="rq-sub">Add-ons</div><div class="rq-g3 rq-yn-in">${ynQs()}</div>`;
      } else {
        const c0 = st.containers[0] || {}, roro = k === 'roro';
        $('#rq-cargo-h').textContent = roro ? 'Vehicle Information' : 'Container Information';
        const ctrSize = roro ? ['Car','SUV','Truck','Heavy plant',...SIZES] : SIZES, ctrType = roro ? ['Self-propelled','Non-runner',...CTYPES] : CTYPES;
        const row = (p, c, i) => `<div class="rq-g4">${num(p + 'cnt','Container Count', c.count, '0', 1).replace(`id="rq-${p}cnt"`, `id="rq-${p}cnt"`)}${F(p + 'size','Container Size', sel(`rq-${p}size`, ctrSize, c.size), {req:1})}${F(p + 'type','Container Type', sel(`rq-${p}type`, ctrType, c.type), {req:1})}${F(p + 'wt','Container Weight', i ? `<span class="rq-pre rq-unit-ro">${esc(st.weightUnit)}</span><input id="rq-${p}wt" type="number" min="0" step="any" placeholder="0" value="${esc(c.weight??'')}">` : wpre2('rq-wt', c.weight), {req:1})}</div>`;
        html = comRow + `<div class="rq-same-row"><span>Is each container of the same size and type?</span>${seg('same', [['yes','Yes'],['no','No']], st.sameSize ? 'yes' : 'no')}</div>`
          + (st.sameSize ? row('', c0, 0) : `<div class="rq-ctrs">${st.containers.map((c, i) => `<div class="rq-ctr2" data-i="${i}"><div class="rq-ctr2-h"><b>Container ${i + 1}</b>${i ? `<button type="button" class="btn btn-ghost btn-xs" data-rm="${i}">${I('trash',13)}Remove</button>` : ''}</div>${row(i ? `c${i}-` : '', c, i)}</div>`).join('')}
            <button type="button" class="btn btn-outline btn-sm" id="rq-addc">${I('plus',15)}Add another container</button></div>`);
      }
      $('#rq-docs').innerHTML = [['rq-pl','pl','Packing List'],['rq-pi','pi','Proforma Invoice']].map(([id, key, cat]) => { const d = st.docs.find(x => x.category === cat);
        return `<div class="rq-of-w" data-f="${key}"><label class="rq-drop ${d ? 'has' : ''}" for="${id}"><span class="rq-drop-ic">${I(d ? 'check' : 'upload', 16)}</span><span class="rq-drop-t"><b>${cat}</b><small id="${id}-n">${esc(d ? d.name : 'PDF, JPG, PNG, Word or Excel')}</small></span></label><input type="file" id="${id}" hidden accept=".pdf,.jpg,.jpeg,.png,.xls,.xlsx,.csv,.doc,.docx"><span class="rq-err" hidden></span></div>`; }).join('');
    } else if (k === 'lcl') {
      const l = st.lcl; $('#rq-cargo-h').textContent = 'Container Details';
      const vw = +l.length && +l.width && +l.height ? (l.length*l.width*l.height/6000).toFixed(2) : '';
      html = head + F('ltype','Container Type', sel('rq-ltype', CTYPES, l.type), {req:1}) + F('lcnt','Container Count', txt('rq-lcnt', l.count ?? l.packages ?? '', 'Enter Container Count', 'number', 'min="1" step="1"'), {req:1})
        + F('lwt','Container Weight', wpre('rq-lwt', l.weight), {req:1}) + F('lw','Width (cm)', txt('rq-lw', l.width, 'Enter Width', 'number', 'min="0" step="any"'), {req:1})
        + F('ll','Length (cm)', txt('rq-ll', l.length, 'Enter Length', 'number', 'min="0" step="any"'), {req:1}) + F('lh','Height (cm)', txt('rq-lh', l.height, 'Enter Height', 'number', 'min="0" step="any"'), {req:1})
        + F('lvw','Volumetric Weight', `<span class="rq-ro" id="rq-lvw">${vw || 'Calculated from the dimensions'}</span>`, {ro:1}) + hs + docs + notes;
    } else if (k === 'air') {
      const a = st.air; $('#rq-cargo-h').textContent = 'Cargo Details';
      html = head + F('apcs','Number of Pieces', txt('rq-apcs', a.pieces, 'Enter Number of Pieces', 'number', 'min="1" step="1"'), {req:1}) + F('awt','Gross Weight', wpre('rq-awt', a.weight), {req:1})
        + F('aw','Width (cm)', txt('rq-aw', a.w || '', 'Enter Width', 'number', 'min="0" step="any"')) + F('al','Length (cm)', txt('rq-al', a.l || '', 'Enter Length', 'number', 'min="0" step="any"'))
        + F('ah','Height (cm)', txt('rq-ah', a.h || '', 'Enter Height', 'number', 'min="0" step="any"')) + F('achg','Chargeable Weight', `<span class="rq-ro" id="rq-achg">Calculated from weight and dimensions</span>`, {ro:1}) + hs + docs + notes;
    } else if (k === 'haul') {
      const h = st.haul; $('#rq-cargo-h').textContent = 'Truck Details';
      html = head + F('htruck','Truck Type', sel('rq-htruck', TRUCKS, h.truck), {req:1}) + F('hsize','Container Size', sel('rq-hsize', [...SIZES,'Loose cargo'], h.size), {req:1})
        + F('hcnt','Truck Count', txt('rq-hcnt', h.count, 'Enter Truck Count', 'number', 'min="1" step="1"'), {req:1}) + F('hwt','Weight per Truck', wpre('rq-hwt', h.weight != null && h.weight !== '' ? (st.weightUnit === 'TON' ? h.weight : h.weight*1000) : ''), {req:1}) + hs + docs + notes;
    } else {
      $('#rq-cargo-h').textContent = 'Container Details';
      const c0 = st.containers[0] || {};
      const ctrSize = k === 'roro' ? ['Car','SUV','Truck','Heavy plant',...SIZES] : SIZES, ctrType = k === 'roro' ? ['Self-propelled','Non-runner',...CTYPES] : CTYPES;
      html = head + F('cnt','Container Count', txt('rq-cnt', c0.count, 'Enter Container Count', 'number', 'min="1" step="1"'), {req:1}) + F('wt','Container Weight', wpre('rq-wt', c0.weight), {req:1})
        + F('size','Container Size', sel('rq-size', ctrSize, c0.size), {req:1}) + F('type','Container Type', sel('rq-type', ctrType, c0.type), {req:1})
        + hs + docs
        + `<div class="rq-same ${draft ? 'rq-same-top' : ''}"><span>Is each container of the same size and type?</span><label><input type="checkbox" name="rq-same" value="yes" ${st.sameSize?'checked':''}> Yes</label><label><input type="checkbox" name="rq-same" value="no" ${st.sameSize?'':'checked'}> No</label></div>`
        + (st.sameSize ? '' : `<div class="rq-full rq-more">${st.containers.slice(1).map((c,i) => `<div class="rq-ctr2" data-i="${i+1}"><div class="rq-ctr2-h"><b>Container ${i+2}</b><button type="button" class="btn btn-ghost btn-xs" data-rm="${i+1}">${I('trash',13)}Remove</button></div><div class="rq-g2">
            ${F(`c${i+1}-cnt`,'Container Count', txt(`rq-c${i+1}-cnt`, c.count, 'Enter Container Count', 'number', 'min="1" step="1"'), {req:1})}${F(`c${i+1}-wt`,'Container Weight', `<span class="rq-pre rq-unit-ro">${esc(st.weightUnit)}</span><input id="rq-c${i+1}-wt" type="number" min="0" step="any" placeholder="Enter Container Weight" value="${esc(c.weight??'')}">`, {req:1})}
            ${F(`c${i+1}-size`,'Container Size', sel(`rq-c${i+1}-size`, ctrSize, c.size), {req:1})}${F(`c${i+1}-type`,'Container Type', sel(`rq-c${i+1}-type`, ctrType, c.type), {req:1})}</div></div>`).join('')}
            <button type="button" class="btn btn-outline btn-sm" id="rq-addc">${I('plus',15)}Add another container</button></div>`)
        + notes;
    }
    $('#rq-cargo').innerHTML = html; bindYn();
    OP.qsa('[data-same]', el).forEach(b => b.onclick = () => { readAll(); st.sameSize = b.dataset.same === 'yes'; if (!st.sameSize && st.containers.length < 2) st.containers.push({}); paintCargo(); validateLive(); });
    OP.qsa('input[name=rq-same]', el).forEach(c => c.onchange = () => { readAll(); st.sameSize = c.value === 'yes' ? true : false; if (!st.sameSize && st.containers.length < 2) st.containers.push({}); paintCargo(); validateLive(); });
    OP.qsa('[data-rm]', el).forEach(b => b.onclick = () => { readAll(); st.containers.splice(+b.dataset.rm, 1); if (st.containers.length < 2) st.sameSize = true; paintCargo(); validateLive(); });
    const addc = $('#rq-addc'); if (addc) addc.onclick = () => { readAll(); st.containers.push({}); paintCargo(); validateLive(); };
    [['rq-pl','Packing List'],['rq-pi','Proforma Invoice']].forEach(([id, cat]) => { const inp = $('#'+id); if (!inp) return; inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      if (!DOC_OK.test(f.name)) { setErr(id === 'rq-pl' ? 'pl' : 'pi', `${f.name} is not allowed. Upload PDF, JPG, PNG, Word or Excel.`); inp.value = ''; return; }
      setErr(id === 'rq-pl' ? 'pl' : 'pi', '');
      st.docs = st.docs.filter(d => d.category !== cat); st.docs.push({ name:f.name, size:f.size, category:cat, at:nowIso(), by:meId() });
      $('#'+id+'-n').textContent = f.name;
      const lab = inp.previousElementSibling; if (lab && lab.classList.contains('rq-drop')) { lab.classList.add('has'); lab.querySelector('.rq-drop-ic').innerHTML = I('check', 16); }
    }; });
    const calc = () => {
      readAll();
      if (k === 'lcl') { const l = st.lcl; $('#rq-lvw').textContent = +l.length && +l.width && +l.height ? (l.length*l.width*l.height/6000).toFixed(2) : (draft ? 'Auto' : 'Calculated from the dimensions'); }
      if (k === 'air') { const a = st.air, g = +a.weight * (st.weightUnit === 'TON' ? 1000 : 1), v = +a.pieces && +a.l && +a.w && +a.h ? a.pieces*a.l*a.w*a.h/6000 : 0; $('#rq-achg').textContent = g ? `${OP.fmt.num(Math.max(g, v), 1)} kg` : (draft ? 'Auto' : 'Calculated from weight and dimensions'); }
    };
    OP.qsa('#rq-cargo input', el).forEach(i => i.addEventListener('input', calc)); if (k === 'lcl' || k === 'air') calc();
  }
  /* haulage: does the customer want a tracker or an escort on the trucks? */
  function ynQs(){
    /* two side-by-side tiles, each with a Yes / No switch */
    const tile = (key, icon, title, q, on) => `<div class="rq-ynt ${on ? 'on' : ''}" data-yn="${key}">
        <span class="rq-ynt-ic">${I(icon, 17)}</span><div class="rq-ynt-t"><b>${title}</b><small>${q}</small></div>
        <div class="rq-seg" role="radiogroup" aria-label="${esc(q)}"><button type="button" role="radio" aria-checked="${on}" class="${on ? 'on' : ''}" data-v="yes">Yes</button><button type="button" role="radio" aria-checked="${!on}" class="${on ? '' : 'on'}" data-v="no">No</button></div></div>`;
    return tile('tracker', 'pin', 'Tracker', 'Do you need a tracker on the truck?', st.tracker) + tile('escort', 'shield', 'Escort', 'Do you need an escort?', st.escort) + tile('tbl', 'doc', 'TBL', 'Do you require TBL?', st.tbl);
  }
  function bindYn(){
    OP.qsa('.rq-ynt', el).forEach(t => t.onclick = e => { const b = e.target.closest('.rq-seg button'); if (!b) return;
      const key = t.dataset.yn, on = b.dataset.v === 'yes'; st[key] = on; t.classList.toggle('on', on);
      t.querySelectorAll('.rq-seg button').forEach(x => { const sel = x === b; x.classList.toggle('on', sel); x.setAttribute('aria-checked', String(sel)); }); });
  }
  function paintExtras(){
    const k = svcKind(st.service);
    const tile = (key, label, icon, on) => `<button type="button" class="rq-tile ${on?'on':''}" data-x="${key}" aria-pressed="${on}">${I(icon,16)}${label}</button>`;
    const box = (lbl, v) => `<label class="rq-chk"><input type="checkbox" name="rq-where" value="${v}" ${st.where===v?'checked':''}> ${lbl}</label>`;
    const portO = st.origin ? String(st.origin).replace(/\),\s*/, ') ') : '', portD = st.destination ? String(st.destination).replace(/\),\s*/, ') ') : '';
    /* from step 1 the add-ons are fixed by the service combination; only where haulage happens is asked here */
    const fixed = !!draft;
    if (draft) {
      const show = st.addHaulage && k !== 'haul';
      el.querySelector('[data-sec="haul"]').hidden = !show;
      $('#rq-extras').innerHTML = !show ? '' : `<div class="rq-same-row"><span>Where is haulage required?</span><div class="rq-seg" role="radiogroup">${[['origin','Origin'],['destination','Destination'],['both','Both']].map(([v, l]) => `<button type="button" role="radio" data-where="${v}" aria-checked="${st.where === v}" class="${st.where === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        ${st.where !== 'destination' ? `<div class="rq-sub">At origin</div><div class="rq-route">${F('opick','Pickup Address', txt('rq-opick', st.originPickup, 'Enter pickup address'), {req:1})}<span class="rq-route-arr" aria-hidden="true">${I('truck', 15)}</span>${F('oport','Port of Loading', ro(portO), {ro:1})}</div>` : ''}
        ${st.where !== 'origin' ? `<div class="rq-sub">At destination</div><div class="rq-route">${F('dpick','Port of Destination', ro(portD), {ro:1})}<span class="rq-route-arr" aria-hidden="true">${I('truck', 15)}</span>${F('dadd','Delivery Address', txt('rq-dadd', st.destinationAddress, 'Enter delivery address'), {req:1})}</div>` : ''}
        <div class="rq-sub">Add-ons</div><div class="rq-g3">${ynQs()}</div>`;
      bindYn();
      OP.qsa('[data-where]', el).forEach(b => b.onclick = () => { readAll(); st.where = b.dataset.where; paintExtras(); validateLive(); });
      numberSecs();
      return;
    }
    $('#rq-extras').innerHTML = (fixed ? (st.addHaulage && k !== 'haul' ? `<h3 class="rq-sh2">Haulage</h3>` : '')
      : `<h3 class="rq-sh2" style="margin-bottom:2px">Additional Services</h3><p class="rq-fsub" style="margin-bottom:12px">Select any additional services you require</p>
      <div class="rq-g2">${k === 'haul' ? '' : tile('haul','Add Haulage','truck',st.addHaulage)}${k === 'customs' ? '' : tile('cust','Add Customs Brokerage','doc',st.addCustoms)}</div>`) + `
      ${st.addHaulage && k !== 'haul' ? `<div class="rq-where"><span>Where is haulage required?</span><div class="row-tight">${box('Origin only','origin')}${box('Destination only','destination')}${box('Both','both')}</div></div>
        ${st.where !== 'destination' ? `<h4 class="rq-h4b">Haulage at Origin</h4><div class="rq-g2">${F('opick','Pickup Address', txt('rq-opick', st.originPickup, 'Enter Pickup Address'), {req:1})}${F('oport','Destination Port', ro(portO), {ro:1})}</div>` : ''}
        ${st.where !== 'origin' ? `<h4 class="rq-h4b">Haulage at Destination</h4><div class="rq-g2">${F('dpick','Pickup Address', ro(portD), {ro:1})}${F('dadd','Destination Address', txt('rq-dadd', st.destinationAddress, 'Enter Destination Address'), {req:1})}</div>` : ''}
        ${draft ? `<div class="rq-g3 rq-yn-w">${ynQs()}</div>` : ''}` : ''}`;
    bindYn();
    OP.qsa('[data-x]', el).forEach(b => b.onclick = () => { readAll(); if (b.dataset.x === 'haul') st.addHaulage = !st.addHaulage; else st.addCustoms = !st.addCustoms; paintExtras(); validateLive(); });
    OP.qsa('input[name=rq-where]', el).forEach(c => c.onchange = () => { readAll(); st.where = c.value; paintExtras(); validateLive(); });
  }
  function paintAll(){ paintMain(); paintCargo(); paintExtras(); if (draft) numberSecs(); validateLive(); }

  function readAll(){
    const v = id => { const n = el.querySelector('#'+id); return n ? String(n.value).trim() : undefined; };
    const set = (obj, key, id) => { const x = v(id); if (x !== undefined) obj[key] = x; };
    const k = svcKind(st.service);
    set(st,'shipmentType','rq-ship'); set(st,'contactId','rq-ct'); set(st,'ownerId','rq-own'); set(st,'currency','rq-cur'); set(st,'value','rq-val'); set(st,'bl','rq-bl'); set(st,'incoterm','rq-inc'); set(st,'branch','rq-br');
    set(st,'notes','rq-notes'); set(st,'cls','rq-cls'); set(st,'commodity','rq-com'); set(st,'hs','rq-hs'); set(st,'originPickup','rq-opick'); set(st,'destinationAddress','rq-dadd');
    ['rq-wt-u','rq-lwt-u','rq-awt-u','rq-hwt-u'].forEach(id => set(st,'weightUnit',id));
    if (k === 'haul') { set(st.haul,'pickup','rq-pol'); set(st.haul,'delivery','rq-pod'); set(st.haul,'truck','rq-htruck'); set(st.haul,'size','rq-hsize'); set(st.haul,'count','rq-hcnt'); set(st.haul,'weightIn','rq-hwt'); }
    else { set(st,'origin','rq-pol'); set(st,'destination','rq-pod'); }
    if (k === 'lcl') { set(st.lcl,'type','rq-ltype'); set(st.lcl,'count','rq-lcnt'); set(st.lcl,'weight','rq-lwt'); set(st.lcl,'width','rq-lw'); set(st.lcl,'length','rq-ll'); set(st.lcl,'height','rq-lh'); }
    if (k === 'air') { set(st.air,'pieces','rq-apcs'); set(st.air,'weight','rq-awt'); set(st.air,'w','rq-aw'); set(st.air,'l','rq-al'); set(st.air,'h','rq-ah'); }
    if (k === 'fcl' || k === 'customs' || k === 'roro') {
      const c0 = st.containers[0] = st.containers[0] || {};
      set(c0,'count','rq-cnt'); set(c0,'weight','rq-wt'); set(c0,'size','rq-size'); set(c0,'type','rq-type');
      st.containers.slice(1).forEach((c,i) => { set(c,'count',`rq-c${i+1}-cnt`); set(c,'weight',`rq-c${i+1}-wt`); set(c,'size',`rq-c${i+1}-size`); set(c,'type',`rq-c${i+1}-type`); });
    }
  }
  function problems(){
    readAll();
    const k = svcKind(st.service), P = [];
    const need = (key, label, ok, msg) => { if (!ok) P.push([key, label, msg || `Enter the ${label.toLowerCase()}.`]); };
    const int1 = x => +x >= 1 && Number.isInteger(+x), pos = x => +x > 0;
    need('ship','Shipment Type', st.shipmentType, 'Select the shipment type.');
    need('co','Company Name', st.companyId, 'Search and pick a company from the list.');
    need('ct','Contact', st.contactId, 'Select the contact.');
    if (k === 'haul') { need('pol','Pickup Address', st.haul.pickup); need('pod','Delivery Address', st.haul.delivery); if (st.haul.pickup && st.haul.pickup.toLowerCase() === String(st.haul.delivery||'').toLowerCase()) P.push(['pod','Delivery Address','Must differ from the pickup address.']); }
    else { need('pol', k==='air'?'Airport of Departure':'Port of Loading', st.origin, 'Select a port.'); need('pod', k==='air'?'Airport of Destination':'Port of Destination', st.destination, 'Select a port.'); if (k !== 'customs' && st.origin && st.origin === st.destination) P.push(['pod','Port of Destination','Must differ from the port of loading.']); }
    need('own','Owner', st.ownerId, 'Select the owner.');
    need('val','Total Value of Goods', pos(st.value), st.value === '' ? 'Enter the value of goods.' : 'Value must be more than 0.');
    need('inc','Incoterms', st.incoterm, 'Select the incoterm.'); need('br','Branch', st.branch, 'Select the branch.');
    need('cls','Class', st.cls, 'Select the class.'); need('com','Commodity Description', st.commodity);
    if (k === 'lcl') { const l = st.lcl; need('ltype','Container Type', l.type, 'Select the container type.'); need('lcnt','Container Count', int1(l.count), 'Enter a whole number of 1 or more.'); need('lwt','Container Weight', pos(l.weight), 'Weight must be more than 0.'); ['lw','ll','lh'].forEach((x,i) => need(x, ['Width','Length','Height'][i], pos(l[['width','length','height'][i]]), 'Must be more than 0.')); }
    else if (k === 'air') { const a = st.air; need('apcs','Number of Pieces', int1(a.pieces), 'Enter a whole number of 1 or more.'); need('awt','Gross Weight', pos(a.weight), 'Weight must be more than 0.'); }
    else if (k === 'haul') { const h = st.haul; need('htruck','Truck Type', h.truck, 'Select the truck type.'); need('hsize','Container Size', h.size, 'Select the size.'); need('hcnt','Truck Count', int1(h.count), 'Enter a whole number of 1 or more.'); need('hwt','Weight per Truck', pos(h.weightIn), 'Weight must be more than 0.'); }
    else st.containers.forEach((c,i) => { const p = i ? `c${i}-` : ''; need(p+'cnt','Container Count', int1(c.count), 'Enter a whole number of 1 or more.'); need(p+'wt','Container Weight', pos(c.weight), 'Weight must be more than 0.'); need(p+'size','Container Size', c.size, 'Select the size.'); need(p+'type','Container Type', c.type, 'Select the type.'); });
    if (st.addHaulage && k !== 'haul') { if (st.where !== 'destination') need('opick','Pickup Address', st.originPickup); if (st.where !== 'origin') need('dadd','Destination Address', st.destinationAddress); }
    return P;
  }
  function setErr(key, msg){ const w = el.querySelector(`[data-f="${key}"]`); if (!w) return; w.querySelector('.rq-of')?.classList.toggle('bad', !!msg); const m = w.querySelector('.rq-err'); if (m) { m.hidden = !msg; m.textContent = msg || ''; } }
  /* number the visible sections 1, 2, 3… */
  function numberSecs(){ let n = 0; OP.qsa('.rq-sec', el).forEach(x => { if (!x.hidden) x.querySelector('.rq-sec-n em').textContent = ++n; }); }
  function progress(P){
    if (!draft) return;
    const req = OP.qsa('#rq-form .rq-fl .req', el).length, bad = new Set(P.map(p => p[0]));
    const done = Math.max(0, req - OP.qsa('#rq-form [data-f]', el).filter(w => bad.has(w.dataset.f) && w.querySelector('.rq-fl .req')).length);
    const t = $('#rq-prog-t'), b = $('#rq-prog-b'); if (t) t.textContent = `${done} of ${req} required fields`; if (b) b.style.width = (req ? done / req * 100 : 0) + '%';
    OP.qsa('.rq-sec', el).forEach(x => { const hasReq = !!x.querySelector('.rq-fl .req'); x.classList.toggle('done', hasReq && ![...bad].some(key => x.querySelector(`[data-f="${key}"]`))); });
  }
  function validateLive(){ const P0 = problems(); progress(P0); const ok = !P0.length; const b = $('#rq-save'); b.classList.toggle('rq-off', !ok); b.setAttribute('aria-disabled', String(!ok)); b.title = ok ? '' : 'Fill in the required fields'; OP.qsa('.rq-of.bad', el).forEach(x => { const key = x.parentElement.dataset.f; if (!problems().some(p => p[0] === key)) setErr(key, ''); }); }
  const formEl = $('#rq-form'); formEl.addEventListener('input', OP.debounce(() => { if (formEl.isConnected) validateLive(); }, 120)); formEl.addEventListener('change', () => setTimeout(() => { if (formEl.isConnected) validateLive(); }, 0));
  paintAll();

  $('#rq-form').addEventListener('submit', e => {
    e.preventDefault();
    const P = problems();
    OP.qsa('.rq-of.bad', el).forEach(x => setErr(x.parentElement.dataset.f, ''));
    if (P.length) { P.forEach(([key,,msg]) => setErr(key, msg)); const first = el.querySelector('.rq-of.bad'); first?.scrollIntoView({block:'center'}); first?.querySelector('input,select,textarea')?.focus({preventScroll:true}); OP.toast(`Fill in ${P.length === 1 ? 'the highlighted field' : `the ${P.length} highlighted fields`} to save`, 'error'); return; }
    const k = svcKind(st.service), toT = w => Math.round((+w) * (st.weightUnit === 'TON' ? 1 : .001) * 1000) / 1000, toKg = w => +w * (st.weightUnit === 'TON' ? 1000 : 1);
    const deal = draft ? prefDeal : prefDeal && prefDeal.companyId === st.companyId ? prefDeal
      : D.deals.filter(d => d.companyId === st.companyId && d.stage !== 'closed').sort((a,b) => (a.stage==='qualified'?0:1)-(b.stage==='qualified'?0:1) || String(b.created).localeCompare(String(a.created)))[0] || null;
    const contact = OP.contact(st.contactId);
    const additionalServices = [...(st.addHaulage && k !== 'haul' ? ['Haulage'] : []), ...(st.addCustoms && k !== 'customs' ? ['Customs Brokerage'] : [])];
    const rec = {
      dealId: deal ? deal.id : null, companyId: st.companyId, contactId: st.contactId, email: contact?.email || '', ownerId: st.ownerId,
      service: st.service, shipmentType: st.shipmentType, incoterm: st.incoterm, branch: st.branch, currency: st.currency, goodsValue: `${st.currency} ${+st.value}`,
      bl: st.bl, notes: st.notes, hsCode: st.hs, weightUnit: st.weightUnit, sameSize: st.sameSize, additionalServices, services: additionalServices,
      commodity: st.commodity, documents: st.docs,
      packingList: st.docs.find(d => d.category === 'Packing List')?.name || null, proformaInvoice: st.docs.find(d => d.category === 'Proforma Invoice')?.name || null,
      containers: (k === 'fcl' || k === 'customs' || k === 'roro') ? (st.sameSize ? st.containers.slice(0,1) : st.containers).map((c,i) => ({ cls:st.cls, commodity:st.commodity, size:c.size, type:c.type, count:+c.count, weight:toT(c.weight), hs: i === 0 ? st.hs : '' })) : [],
      origin: k === 'haul' ? st.haul.pickup : st.origin, destination: k === 'haul' ? st.haul.delivery : st.destination,
      lcl: k === 'lcl' ? { cls:st.cls, commodity:st.commodity, type:st.lcl.type, count:+st.lcl.count, packages:+st.lcl.count, weight:toKg(st.lcl.weight), width:+st.lcl.width, length:+st.lcl.length, height:+st.lcl.height, cbm: Math.round(st.lcl.width*st.lcl.length*st.lcl.height/1e6*100)/100, hs:st.hs } : null,
      air: k === 'air' ? { cls:st.cls, commodity:st.commodity, pieces:+st.air.pieces, weight:toKg(st.air.weight), l:+st.air.l||0, w:+st.air.w||0, h:+st.air.h||0 } : null,
      haulage: k === 'haul' ? { pickup:st.haul.pickup, delivery:st.haul.delivery, truck:st.haul.truck, size:st.haul.size, count:+st.haul.count, weight:toT(st.haul.weightIn), cls:st.cls, ...(draft ? { tracker:st.tracker, escort:st.escort, tbl:st.tbl } : {}) }
        : st.addHaulage ? { where:st.where, originPickup: st.where !== 'destination' ? st.originPickup : '', destinationAddress: st.where !== 'origin' ? st.destinationAddress : '', ...(draft ? { tracker:st.tracker, escort:st.escort, tbl:st.tbl } : {}) } : null,
      ...(k === 'air' && st.bl ? { awb: st.bl } : {}),
      source: 'Backoffice',
      /* the service combination Sales picked in step 1 (workbook id, Tier 1 product, Tier 2 name and the choices) */
      ...(cmb ? { serviceId: cmb.id, tier1Product: cmb.tier1, serviceCombination: cmb.tier2, cargoType: st.cls, combo: { id: cmb.id, mode: dv.mode, load: dv.mode === 'ocean' ? (dv.load || 'fcl') : null, route: dv.route, car: !!dv.car, dg: !!dv.dg, F: !!dv.F, H: !!dv.H, C: !!dv.C } } : {}),
    };
    if (editing) {
      Object.assign(src, rec);
      (src.history = src.history || []).push({ at: nowIso(), by: meId(), text: 'RFQ details updated' });
      ui.draft = null;
      OP.emit('data', { type:'rfq', id:src.id });
      ui.saved = { id: src.id, created: false };
      return OP.go('rfq', src.id);
    }
    const id = nextId();
    const r = Object.assign({ id, status:'New', created: nowIso(), pricingOwnerId:null, cargoReady:null, quoteIds:[],
      history:[{ at: nowIso(), by: meId(), text: (deal ? `${id} created and linked to deal ${deal.id}` : `${id} created`) + (cmb ? ` · ${cmb.tier1} · ${cmb.tier2}` : '') }] }, rec);
    ui.draft = null;
    D.rfqs.unshift(r);
    if (deal) { deal.rfqIds = deal.rfqIds || []; if (!deal.rfqIds.includes(id)) deal.rfqIds.push(id); OP.emit('data', { type:'deal', id: deal.id }); }
    OP.emit('data', { type:'rfq', id });
    OP.notify({ text: `New RFQ ${id} from ${companyName(st.companyId)} is waiting for pricing.`, href: OP.link('rfq', id), module:'rfq' });
    ui.saved = { id, created: true };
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
  const k = svcKind(r.service), v = deriveV(r), cmb = r.serviceId && r.tier1Product ? { id: r.serviceId, tier1: r.tier1Product, tier2: r.serviceCombination } : comboOf(v);
  const deal = r.dealId && OP.deal(r.dealId), ct = OP.contact(r.contactId), cls = cargoLabel(r, v);
  const dash = x => x == null || x === '' ? '<span class="muted">—</span>' : x;
  const kv = (label, val, wide) => `<div class="rq-kv ${wide ? 'wide' : ''}"><span>${esc(label)}</span><b>${dash(val)}</b></div>`;
  const kg = n => n == null || n === '' ? '' : OP.fmt.num(Math.round(+n)) + ' kg';
  const cm = n => +n ? `${OP.fmt.num(+n)} cm` : '';
  const vol = (l, w, h) => +l && +w && +h ? (l*w*h/6000).toFixed(2) : '';
  const block = (icon, title, body, extra) => `<section class="rq-db"><div class="rq-db-h"><span class="rq-db-ic">${I(icon, 16)}</span><h3>${title}</h3>${extra || ''}</div><div class="rq-db-b">${body}</div></section>`;
  const yn = x => x == null ? '' : `<span class="rq-yn-chip ${x ? 'yes' : ''}">${x ? 'Yes' : 'No'}</span>`;

  /* cargo, by service */
  let cargoTitle = 'Container Information', cargo;
  const head = `<div class="rq-kvg">${kv('Cargo type', esc(cls))}${kv('Commodity', esc(r.commodity || r.containers?.[0]?.commodity || r.lcl?.commodity || r.air?.commodity))}${kv('HS code', esc(r.hsCode || r.containers?.[0]?.hs || r.lcl?.hs))}</div>`;
  if (k === 'lcl') {
    const l = r.lcl || {}; cargoTitle = 'Cargo Information';
    cargo = head + `<div class="rq-kvg">${kv('Container type', esc(l.type))}${kv('Count', l.count ?? l.packages)}${kv('Weight', kg(l.weight))}${kv('Dimensions (L × W × H)', +l.length ? `${OP.fmt.num(+l.length)} × ${OP.fmt.num(+l.width)} × ${OP.fmt.num(+l.height)} cm` : '')}${kv('Volumetric weight', vol(l.length, l.width, l.height))}</div>`;
  } else if (k === 'air') {
    const a = r.air || {}, c = chargeable(a); cargoTitle = 'Cargo Information';
    cargo = head + `<div class="rq-kvg">${kv('Pieces', a.pieces)}${kv('Gross weight', kg(a.weight))}${kv('Dimensions (L × W × H)', +a.l ? `${cm(a.l)} × ${cm(a.w)} × ${cm(a.h)}` : '')}${kv('Chargeable weight', c ? kg(c.chargeable) : '')}</div>`;
  } else if (k === 'haul') {
    const h = r.haulage || {}; cargoTitle = 'Truck Information';
    cargo = head + `<div class="rq-kvg">${kv('Truck type', esc(h.truck))}${kv('Container size', esc(h.size))}${kv('Truck count', h.count)}${kv('Weight per truck', h.weight ? kg(h.weight*1000) : '')}</div>`;
  } else {
    const list = r.containers && r.containers.length ? r.containers : [];
    if (k === 'roro') cargoTitle = 'Vehicle Information';
    cargo = head + (list.length ? `<div class="rq-tbl-w"><table class="rq-tbl"><thead><tr><th>#</th><th>Count</th><th>Size</th><th>Type</th><th class="num">Weight</th></tr></thead><tbody>
      ${list.map((c, i) => `<tr><td class="muted">${i + 1}</td><td><b>${c.count ?? '—'}</b></td><td>${esc(c.size || '—')}</td><td>${esc(c.type || '—')}</td><td class="num">${c.weight != null ? kg(c.weight*1000) : '—'}</td></tr>`).join('')}</tbody></table></div>` : `<p class="rq-empty">No containers recorded.</p>`);
  }
  /* haulage */
  const h = r.haulage || {}, hasHaul = k === 'haul' || !!h.where || v.H;
  const whereL = { origin:'Origin only', destination:'Destination only', both:'Origin and destination' }[h.where] || (k === 'haul' ? 'Door to door' : '');
  const haul = !hasHaul ? '' : block('truck', 'Haulage', `<div class="rq-kvg">${kv('Where', esc(whereL))}
      ${k === 'haul' ? kv('Pickup address', esc(h.pickup)) + kv('Delivery address', esc(h.delivery)) : (h.where !== 'destination' ? kv('Pickup address (origin)', esc(h.originPickup)) : '') + (h.where !== 'origin' ? kv('Delivery address (destination)', esc(h.destinationAddress)) : '')}</div>
      ${h.tracker != null || h.escort != null || h.tbl != null ? `<div class="rq-addons">${[['Tracker', h.tracker, 'pin'], ['Escort', h.escort, 'shield'], ['TBL', h.tbl, 'doc']].filter(x => x[1] != null).map(([t, x, ic]) => `<div class="rq-addon ${x ? 'on' : ''}">${I(ic, 15)}<span>${t}</span>${yn(x)}</div>`).join('')}</div>` : ''}`);
  /* documents */
  const docs = r.documents || [];
  const docsHtml = docs.length ? `<div class="rq-docs-l">${docs.map((d, i) => { const cat = d.category || (/packing/i.test(d.name) ? 'Packing list' : /proforma/i.test(d.name) ? 'Proforma invoice' : 'Document'); const ext = ((/\.([a-z0-9]+)$/i.exec(d.name) || [])[1] || '').toUpperCase();
      return `<div class="rq-doc"><span class="rq-doc-ic">${I('doc', 16)}</span><span class="rq-doc-t"><b>${esc(cat)}</b><small>${esc(d.name)}${ext ? ` · ${ext}` : ''}</small></span><button class="rq-fdl" data-doc="${i}" aria-label="Download ${esc(d.name)}">${I('download', 16)}</button></div>`; }).join('')}</div>`
    : `<p class="rq-empty">No documents attached yet.</p>`;
  /* activity and quotes */
  const hist = (r.history || []).slice().reverse();
  const quotes = (r.quoteIds || []).map(id => OP.quote(id)).filter(Boolean);
  const isAir = k === 'air';

  el.innerHTML = `<div class="rq rq-dtl">
    <a class="rq-goback" href="${OP.link('rfq')}">${I('arrowLeft',14)} Back to RFQs</a>
    <header class="card rq-dh">
      <div class="rq-dh-l"><div class="rq-dh-t"><h1>${esc(r.id)}</h1>${rChip(r.status)}${qChipL(quoteStatus(r))}</div>
        <div class="rq-dh-m"><span>${I('building', 14)}${esc(companyName(r.companyId))}</span><span>${I('calendar', 14)}Created ${esc(OP.fmt.date(r.created))}</span><span>${I('user', 14)}${esc(userName(r.ownerId))}</span><span>${I('rfq', 14)}${esc(r.source || 'Backoffice')}</span></div></div>
      ${canEdit() ? `<a class="btn btn-primary btn-sm" href="${OP.link('rfq', r.id, 'edit')}">${I('edit', 14)}Edit RFQ</a>` : ''}
    </header>
    <div class="rq-dgrid">
      <div class="rq-dmain card">
        ${block('globe', 'Route &amp; value', `<div class="rq-droute"><div><span>${isAir ? 'Airport of departure' : k === 'haul' ? 'Pickup' : 'Port of loading'}</span><b>${dash(esc(portFmt(r.origin)))}</b></div>
            <span class="rq-route-arr">${I(isAir ? 'plane' : k === 'haul' ? 'truck' : 'ship', 15)}</span>
            <div><span>${isAir ? 'Airport of destination' : k === 'haul' ? 'Delivery' : 'Port of destination'}</span><b>${dash(esc(portFmt(r.destination)))}</b></div></div>
          <div class="rq-kvg">${kv('Shipment type', esc(r.shipmentType))}${kv('Incoterms', esc(r.incoterm))}${kv('Total value of goods', esc((() => { const [c, n] = String(r.goodsValue || '').split(' '); return n && isFinite(+n) ? `${c} ${OP.fmt.num(+n)}` : goodsFmt(r.goodsValue); })()))}${kv(isAir ? 'AWB number' : 'B/L number', esc(r.awb || r.bl))}</div>`)}
        ${block(k === 'air' || k === 'lcl' ? 'box' : k === 'haul' ? 'truck' : 'container', cargoTitle, cargo)}
        ${haul}
        ${block('users', 'Customer &amp; team', `<div class="rq-kvg">${kv('Company', esc(companyName(r.companyId)))}${kv('Contact', ct ? `${esc(ct.name)}${ct.email ? `<small>${esc(ct.email)}</small>` : ''}` : '')}${kv('Sales owner', esc(userName(r.ownerId)))}${kv('Pricing owner', r.pricingOwnerId ? esc(userName(r.pricingOwnerId)) : '')}${kv('Branch', esc(r.branch))}</div>`)}
        ${block('paperclip', 'Documents', docsHtml)}
        ${block('message', 'Notes', r.notes ? `<p class="rq-note">${esc(r.notes)}</p>` : `<p class="rq-empty">No notes.</p>`)}
      </div>
      <aside class="rq-daside">
        ${svcCard({ v, cmb, deal, companyId: r.companyId, shipmentType: r.shipmentType, cls })}
        ${quotes.length ? `<section class="card rq-dcard"><h3>Quotes</h3>${quotes.map(q => `<a class="rq-qrow" href="${OP.link('quotes', q.id)}"><span>${I('quote', 15)}<b>${esc(q.id)}</b></span><span class="muted">${esc(q.status || '')}</span></a>`).join('')}</section>` : ''}
        <section class="card rq-dcard"><h3>Activity</h3>${hist.length ? `<ol class="rq-act">${hist.map(x => `<li><span class="rq-act-dot"></span><div><b>${esc(x.text)}</b><small>${esc(OP.fmt.dateTime(x.at))}${x.by ? ' · ' + esc(userName(x.by)) : ''}</small></div></li>`).join('')}</ol>` : `<p class="rq-empty">No activity yet.</p>`}</section>
      </aside>
    </div></div>`;
  OP.qsa('[data-doc]', el).forEach(b => b.onclick = () => OP.toast(`Downloading ${r.documents[+b.dataset.doc].name}`));
  if (ui.saved && ui.saved.id === r.id) { const sv = ui.saved; ui.saved = null; setTimeout(() => savedModal(r, sv.created), 0); }
}

/* ======================================================================
   register
   ====================================================================== */
/* other modules (CRM's Create RFQ) open the new-RFQ modals in place */
OP.newRfq = dealId => {
  if (!canEdit()) return OP.toast(no('create RFQs'), 'error');
  if (!dealId) { ui.draft = null; return openRfqStep1(); }
  if (!ui.draft || ui.draft.dealId !== dealId || ui.draft.confirmed) ui.draft = { dealId, v: { mode:'ocean', route:'import', car:false, F:false, H:false, C:false }, confirmed:false };
  openRfqStep2();
};
OP.register('rfq', {
  title:'RFQ', icon:'rfq',
  render(el, parts){
    const [a, b] = parts;
    if (!a) return renderList(el);
    /* new RFQs go through step 1 until a deal and service combination are confirmed */
    if (a === 'new') {
      if (ui.draft && ui.draft.confirmed && ui.draft.dealId && (!b || b === ui.draft.dealId)) return renderForm(el, ui.draft.dealId, null);
      /* a direct link: show the RFQ list with step 1 open (or step 2 when the deal is in the link) */
      renderList(el);
      if (b && !OP.deal(b)) { OP.toast(`Deal ${b} not found`, 'error'); return; }
      setTimeout(() => { if (b) { if (!ui.draft || ui.draft.dealId !== b) ui.draft = { dealId: b, v: { mode:'ocean', route:'import', car:false, F:false, H:false, C:false }, confirmed:false }; openRfqStep2(); } else openRfqStep1(); }, 0);
      return;
    }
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
