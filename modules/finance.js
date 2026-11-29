/* ==========================================================================
   Expense & Payables (ProPay) — module key: expenses, prefix: ex-
   Routes:
     #expenses                  register (payables / receivables)
     #expenses--<shipmentId>    shipment cost page (cost overview, payable/receivable lines)
   Data added: OP.data.payables, OP.data.receivables, OP.data.fxNGNperUSD
   ========================================================================== */
(function(){
const D = OP.data;
const FX = D.fxNGNperUSD = D.fxNGNperUSD || 1550;           // ₦ per US$1 (prototype rate)
const STATUSES = ['Awaiting approval','Approved','Part paid','Paid','Rejected'];
const ST_CHIP = { 'Awaiting approval':'gold', 'Approved':'green', 'Part paid':'blue', 'Paid':'lime', 'Rejected':'red' };
const RC_CHIP = { 'Outstanding':'gold', 'Overdue':'red', 'Part received':'blue', 'Received':'lime' };
const FINANCE_ROLES = ['Finance','Super Admin'];

/* ---------- vendors (Nigerian freight supply chain) ---------- */
const VENDORS = [
  ['MSC Nigeria Ltd','Shipping line'],['Maersk Nigeria Ltd','Shipping line'],['Hapag-Lloyd Nigeria','Shipping line'],['CMA CGM Nigeria','Shipping line'],['Grimaldi Agency Nigeria','Shipping line'],
  ['APM Terminals Apapa','Terminal'],['ENL Consortium','Terminal'],['PTML Terminal (Tin Can)','Terminal'],['Five Star Logistics Terminal','Terminal'],
  ['KLM Cargo','Airline'],['Air France Cargo','Airline'],['NAHCO Aviance','Ground handler'],['SAHCO','Ground handler'],
  ['Mainland Haulage Ltd','Haulage'],['Truckit Haulage','Haulage'],['Trans-Sahel Haulage','Haulage'],
  ['Eko Clearing & Forwarding','Customs agent'],['Primeline Customs Agency','Customs agent'],['Seme Border Clearing Services','Customs agent'],
  ['NAFDAC','Regulator'],['Standards Organisation of Nigeria (SON)','Regulator'],['NAQS (Agric Quarantine)','Regulator'],['NEPC','Regulator'],['Nigeria Customs Service','Regulator'],
  ['AXA Mansard Insurance','Insurance'],
].map(([name,type]) => ({ name, type }));
D.payableVendors = VENDORS;
const vendorType = n => (VENDORS.find(v => v.name === n) || {}).type || 'Other vendor';
const CATEGORIES = ['Ocean freight','Air freight','Ro-Ro freight','Haulage','Terminal handling','Storage','Demurrage','Customs clearance','Documentation','Ground handling','Regulatory permit','Insurance','Other'];

/* ---------- seed: payment requests (payables) ---------- */
const pay = (amount, kind, at, by, ref) => ({ amount, kind, at, by, ref: ref || null });
const cm = (by, text, at, replyTo) => ({ id: OP.uid('c'), by, role: (OP.user(by)||{}).role || 'Operations', text, at, replyTo: replyTo ?? null });
const PO = (id, shipmentId, vendor, category, currency, amount, budget, sell, status, raisedBy, raisedAt, x={}) => ({
  id, shipmentId, vendor, vendorType: vendorType(vendor), category, currency, amount, budget, sell, status, raisedBy, raisedAt,
  qty: x.qty || 1, purpose: x.purpose || '', attachment: x.attachment ?? null,
  approvedBy: x.approvedBy || null, approvedAt: x.approvedAt || null, rejectedBy: x.rejectedBy || null, rejectedAt: x.rejectedAt || null, rejectReason: x.rejectReason || null,
  payments: x.payments || [], comments: x.comments || [], history: [] });
D.payables = [
  // ZILOS26070001 — Unilever, Shanghai → Lagos (over budget)
  PO('PO-26-10-031','ZILOS26070001','MSC Nigeria Ltd','Ocean freight','USD',15200,15200,17024,'Paid','u-sa','2026-10-28',{qty:4, purpose:'Ocean freight Shanghai to Apapa, 4 × 40HC.', attachment:'msc-freight-invoice-031.pdf', approvedBy:'u-fa', approvedAt:'2026-10-29', payments:[pay(15200,'Full','2026-11-03','u-to','GTB-TRF-883120')]}),
  PO('PO-26-11-044','ZILOS26070001','APM Terminals Apapa','Terminal handling','NGN',1240000,1085000,1302000,'Awaiting approval','u-sa','2026-11-26',{qty:4, purpose:'Terminal handling plus 4 days storage after the berthing delay at Apapa.', attachment:'apmt-invoice-44871.pdf',
    comments:[cm('u-sa','APMT added 4 days storage: the vessel waited at anchorage for a berth. Invoice attached.','2026-11-26T10:14'), cm('u-mi','Checked with the terminal desk. The storage is valid and no waiver is available.','2026-11-26T11:02',0)]}),
  PO('PO-26-11-046','ZILOS26070001','Eko Clearing & Forwarding','Customs clearance','NGN',697500,697500,871875,'Approved','u-mi','2026-11-24',{purpose:'Customs clearance and PAAR processing for the Unilever import.', attachment:'eko-clearing-046.pdf', approvedBy:'u-fa', approvedAt:'2026-11-25'}),
  PO('PO-26-11-047','ZILOS26070001','Mainland Haulage Ltd','Haulage','NGN',3720000,3720000,4278000,'Part paid','u-sa','2026-11-20',{qty:4, purpose:'4 trucks from Apapa to the Unilever Agbara warehouse.', attachment:'mainland-haulage-047.pdf', approvedBy:'u-to', approvedAt:'2026-11-21', payments:[pay(1860000,'Partial','2026-11-24','u-fa','ZEN-TRF-551902')]}),
  PO('PO-26-11-052','ZILOS26070001','Standards Organisation of Nigeria (SON)','Regulatory permit','NGN',310000,280000,322000,'Awaiting approval','u-mi','2026-11-27',{purpose:'SONCAP certificate for the packaging materials.', attachment:'soncap-fee-notice.pdf',
    comments:[cm('u-mi','SON raised the SONCAP fee this month. The new fee schedule is attached.','2026-11-27T15:40')]}),
  // ZILOS26070002 — Dangote, Hamburg → Lagos (within budget)
  PO('PO-26-11-033','ZILOS26070002','Hapag-Lloyd Nigeria','Ocean freight','USD',8400,8400,9240,'Approved','u-mi','2026-11-11',{qty:2, purpose:'Ocean freight Hamburg to Apapa, 2 × 40FT.', attachment:'hlag-freight-033.pdf', approvedBy:'u-fa', approvedAt:'2026-11-12'}),
  PO('PO-26-11-049','ZILOS26070002','ENL Consortium','Terminal handling','NGN',155000,155000,186000,'Awaiting approval','u-ce','2026-11-27',{qty:2, purpose:'Terminal handling at ENL, 2 × 40FT.', attachment:'enl-thc-049.pdf'}),
  PO('PO-26-11-038','ZILOS26070002','Eko Clearing & Forwarding','Documentation','NGN',131750,131750,158100,'Paid','u-mi','2026-11-15',{purpose:'Form M and documentation for the plant spare parts.', approvedBy:'u-to', approvedAt:'2026-11-16', payments:[pay(131750,'Full','2026-11-18','u-to','GTB-TRF-889004')]}),
  // ZILOS26090001 — Coscharis, Ro-Ro (over budget, one rejected + resubmitted)
  PO('PO-26-11-028','ZILOS26090001','Grimaldi Agency Nigeria','Ro-Ro freight','USD',17400,17400,19140,'Paid','u-ce','2026-11-07',{qty:12, purpose:'Ro-Ro freight Baltimore to Lagos, 12 vehicles.', attachment:'grimaldi-028.pdf', approvedBy:'u-fa', approvedAt:'2026-11-08', payments:[pay(17400,'Full','2026-11-10','u-fa','ACC-SWIFT-20931')]}),
  PO('PO-26-11-041','ZILOS26090001','PTML Terminal (Tin Can)','Terminal handling','NGN',2232000,2232000,2566800,'Approved','u-ce','2026-11-25',{qty:12, purpose:'Port charges for 12 units at PTML.', attachment:'ptml-port-041.pdf', approvedBy:'u-fa', approvedAt:'2026-11-26'}),
  PO('PO-26-11-042','ZILOS26090001','Primeline Customs Agency','Customs clearance','NGN',930000,620000,713000,'Rejected','u-sa','2026-11-25',{purpose:'Clearance plus per-vehicle inspection fee.', attachment:'primeline-042.pdf', rejectedBy:'u-to', rejectedAt:'2026-11-26',
    rejectReason:'Duplicates the clearance fee in the agency retainer. Resubmit only the inspection portion.',
    comments:[cm('u-sa','The agent charged a per-vehicle inspection on top of the clearance fee.','2026-11-25T09:30'), cm('u-to','Rejected: duplicates the clearance fee in the agency retainer. Resubmit only the inspection portion.','2026-11-26T14:05',0)]}),
  PO('PO-26-11-053','ZILOS26090001','Primeline Customs Agency','Customs clearance','NGN',620000,620000,713000,'Awaiting approval','u-sa','2026-11-27',{purpose:'Resubmitted: vehicle inspection and clearance for 12 units at the retainer rate.', attachment:'primeline-053.pdf',
    comments:[cm('u-sa','Resubmitted at the agreed retainer rate.','2026-11-27T10:12')]}),
  // ZEPHC26080001 — NLNG, air export
  PO('PO-26-11-050','ZEPHC26080001','KLM Cargo','Air freight','USD',3720,3720,4241,'Approved','u-ao','2026-11-26',{qty:1200, purpose:'Air freight Port Harcourt to Aberdeen, 1,200 kg chargeable.', attachment:'klm-awb-050.pdf', approvedBy:'u-fa', approvedAt:'2026-11-27'}),
  PO('PO-26-11-054','ZEPHC26080001','NAHCO Aviance','Ground handling','NGN',279000,279000,334800,'Awaiting approval','u-ao','2026-11-28',{purpose:'Screening and export handling at PHC.', attachment:'nahco-054.pdf'}),
  // ZELOS26080001 — House of Adire, air export
  PO('PO-26-11-035','ZELOS26080001','Air France Cargo','Air freight','USD',4420,4500,5525,'Paid','u-ao','2026-11-14',{qty:340, purpose:'Air freight Lagos to Paris, 340 kg.', attachment:'af-cargo-035.pdf', approvedBy:'u-fa', approvedAt:'2026-11-15', payments:[pay(4420,'Full','2026-11-20','u-fa','ACC-SWIFT-21007')]}),
  PO('PO-26-11-043','ZELOS26080001','SAHCO','Ground handling','NGN',465000,387500,418500,'Approved','u-ao','2026-11-25',{purpose:'Handling plus a second X-ray screening after a manifest weight mismatch.', attachment:'sahco-043.pdf', approvedBy:'u-to', approvedAt:'2026-11-26',
    comments:[cm('u-ao','SAHCO ran a second X-ray after the manifest weight did not match the scale. The re-screen fee is on the invoice.','2026-11-25T12:20')]}),
  PO('PO-26-11-036','ZELOS26080001','NEPC','Regulatory permit','NGN',77500,77500,93000,'Paid','u-ao','2026-11-14',{purpose:'NXP export registration.', approvedBy:'u-fa', approvedAt:'2026-11-15', payments:[pay(77500,'Full','2026-11-17','u-fa','REMITA-55019922')]}),
  // ZILOS26070003 — completed
  PO('PO-26-08-011','ZILOS26070003','MSC Nigeria Ltd','Ocean freight','USD',15200,15200,17024,'Paid','u-sa','2026-07-28',{qty:4, purpose:'Ocean freight Shanghai to Apapa, 4 × 40HC.', approvedBy:'u-fa', approvedAt:'2026-07-29', payments:[pay(15200,'Full','2026-08-05','u-fa','GTB-TRF-771022')]}),
  PO('PO-26-09-014','ZILOS26070003','APM Terminals Apapa','Terminal handling','NGN',1085000,1085000,1302000,'Paid','u-sa','2026-09-09',{qty:4, approvedBy:'u-fa', approvedAt:'2026-09-10', payments:[pay(1085000,'Full','2026-09-15','u-to','GTB-TRF-772310')]}),
  PO('PO-26-09-015','ZILOS26070003','Eko Clearing & Forwarding','Customs clearance','NGN',697500,697500,871875,'Paid','u-mi','2026-09-10',{approvedBy:'u-fa', approvedAt:'2026-09-11', payments:[pay(697500,'Full','2026-09-16','u-to','GTB-TRF-772388')]}),
  PO('PO-26-09-016','ZILOS26070003','Mainland Haulage Ltd','Haulage','NGN',3720000,3720000,4278000,'Paid','u-sa','2026-09-12',{qty:4, approvedBy:'u-to', approvedAt:'2026-09-13', payments:[pay(3720000,'Full','2026-09-20','u-fa','ZEN-TRF-540010')]}),
  // ZELOS26090001 — Valency Agro, air export
  PO('PO-26-11-055','ZELOS26090001','KLM Cargo','Air freight','USD',16400,16800,19680,'Awaiting approval','u-td','2026-11-28',{qty:2050, purpose:'Air freight Lagos to Amsterdam, 2,050 kg.', attachment:'klm-awb-055.pdf'}),
  PO('PO-26-11-051','ZELOS26090001','NAHCO Aviance','Storage','NGN',1240000,1085000,1240000,'Awaiting approval','u-td','2026-11-27',{purpose:'Export handling plus 2 days cool-room storage.', attachment:'nahco-051.pdf',
    comments:[cm('u-td','Cool-room storage for 2 days: the cargo arrived before the booked flight and could not wait in the open shed.','2026-11-27T16:45')]}),
  PO('PO-26-11-048','ZELOS26090001','NAQS (Agric Quarantine)','Regulatory permit','NGN',155000,155000,186000,'Approved','u-ao','2026-11-26',{purpose:'Phytosanitary certificate.', approvedBy:'u-to', approvedAt:'2026-11-27'}),
  // ZELOS26100001 — Fast track export, Apapa → Rotterdam
  PO('PO-26-11-024','ZELOS26100001','Maersk Nigeria Ltd','Ocean freight','USD',22000,22000,25520,'Approved','u-mi','2026-11-18',{qty:4, purpose:'Ocean freight Apapa to Rotterdam, 4 × 40FT.', attachment:'maersk-024.pdf', approvedBy:'u-fa', approvedAt:'2026-11-19'}),
  PO('PO-26-11-029','ZELOS26100001','APM Terminals Apapa','Terminal handling','NGN',2480000,2325000,2790000,'Part paid','u-td','2026-11-19',{qty:4, purpose:'Export THC at APMT, 4 × 40FT.', attachment:'apmt-export-029.pdf', approvedBy:'u-fa', approvedAt:'2026-11-20', payments:[pay(1240000,'Partial','2026-11-25','u-fa','GTB-TRF-889771')],
    comments:[cm('u-td','Export THC went up on 1 Nov under the new APMT tariff.','2026-11-19T11:00'), cm('u-fa','Approved above budget: the APMT tariff change applies to all November gate-ins. Pricing to update the rate sheet.','2026-11-20T09:15',0)]}),
  PO('PO-26-11-030','ZELOS26100001','Truckit Haulage','Haulage','NGN',2790000,2790000,3348000,'Paid','u-mi','2026-11-19',{qty:4, purpose:'Empty pickup and export haulage to Apapa.', approvedBy:'u-to', approvedAt:'2026-11-20', payments:[pay(2790000,'Full','2026-11-23','u-to','ZEN-TRF-552118')]}),
  PO('PO-26-11-056','ZELOS26100001','NAQS (Agric Quarantine)','Regulatory permit','NGN',248000,248000,297600,'Awaiting approval','u-td','2026-11-28',{purpose:'Phytosanitary inspection for sesame, 4 containers.'}),
  // ZELOS26100002 — Lafarge, Lomé → Cotonou haulage (over budget)
  PO('PO-26-11-037','ZELOS26100002','Trans-Sahel Haulage','Haulage','USD',42000,42000,45000,'Part paid','u-ce','2026-11-20',{qty:6, purpose:'6 trucks Lomé to Cotonou, break bulk.', attachment:'transsahel-037.pdf', approvedBy:'u-fa', approvedAt:'2026-11-21', payments:[pay(21000,'Partial','2026-11-24','u-fa','ACC-SWIFT-21110')]}),
  PO('PO-26-11-057','ZELOS26100002','Seme Border Clearing Services','Customs clearance','NGN',6200000,5580000,6200000,'Awaiting approval','u-ce','2026-11-28',{purpose:'Transit bond and border clearance at Seme and Kraké.', attachment:'seme-border-057.pdf',
    comments:[cm('u-ce','Benin customs reassessed the transit bond at Seme. The border receipt is attached.','2026-11-28T08:20')]}),
  PO('PO-26-11-045','ZELOS26100002','AXA Mansard Insurance','Insurance','NGN',3255000,3255000,3580500,'Approved','u-ao','2026-11-24',{purpose:'Goods-in-transit cover for 6 trucks.', attachment:'axa-git-045.pdf', approvedBy:'u-to', approvedAt:'2026-11-25'}),
  // ZELOS26100003 — cancelled
  PO('PO-26-10-027','ZELOS26100003','CMA CGM Nigeria','Documentation','NGN',155000,155000,186000,'Rejected','u-sa','2026-10-26',{purpose:'Booking and documentation fee.', rejectedBy:'u-fa', rejectedAt:'2026-10-28', rejectReason:'Shipment cancelled before the booking was confirmed. No charge is due.'}),
];
// history (audit trail) derived from the seed
D.payables.forEach(p => {
  p.history.push({ at:p.raisedAt, by:p.raisedBy, text:'Raised by Operations' });
  if (p.approvedAt) p.history.push({ at:p.approvedAt, by:p.approvedBy, text:'Approved' });
  if (p.rejectedAt) p.history.push({ at:p.rejectedAt, by:p.rejectedBy, text:`Rejected: ${p.rejectReason}` });
  p.payments.forEach(x => p.history.push({ at:x.at, by:x.by, text:`${x.kind === 'Full' ? 'Paid in full' : 'Partial payment'} · ${OP.fmt.money(x.amount, p.currency)}` }));
});

/* ---------- seed: receivables (customer invoices) ---------- */
const RV = (id, shipmentId, amount, issuedAt, dueAt, receipts=[]) => { const s = OP.shipment(shipmentId); return { id, shipmentId, companyId:s.companyId, customer:s.customer, currency:s.currency, amount, issuedAt, dueAt, receipts, attachment:id.toLowerCase()+'.pdf' }; };
D.receivables = [
  RV('INV-26-11-101','ZILOS26070001',21402,'2026-11-03','2026-12-03',[pay(10000,'Partial','2026-11-20','u-fa','UNL-PAY-77120')]),
  RV('INV-26-11-104','ZILOS26070002',9342,'2026-11-11','2026-12-11'),
  RV('INV-26-11-097','ZILOS26090001',20796,'2026-11-07','2026-12-07',[pay(20796,'Full','2026-11-25','u-to','COS-TRF-11902')]),
  RV('INV-26-11-112','ZEPHC26080001',4457,'2026-11-27','2027-01-11'),
  RV('INV-26-11-095','ZELOS26080001',6400,'2026-11-14','2026-11-14',[pay(6400,'Full','2026-11-14','u-fa','ADR-TRF-0091')]),
  RV('INV-26-08-061','ZILOS26070003',21402,'2026-08-02','2026-09-01',[pay(21402,'Full','2026-08-29','u-fa','UNL-PAY-70011')]),
  RV('INV-26-11-099','ZELOS26090001',22500,'2026-11-10','2026-11-25'),
  RV('INV-26-10-090','ZELOS26100001',30000,'2026-10-20','2026-10-20',[pay(30000,'Full','2026-10-22','u-to','FTE-TRF-3310')]),
  RV('INV-26-10-088','ZELOS26100002',25500,'2026-10-10','2026-10-10',[pay(25500,'Full','2026-10-14','u-fa','LAF-TRF-88123')]),
  RV('INV-26-11-118','ZELOS26100002',25500,'2026-11-26','2026-12-26'),
];

D.notifications = D.notifications || [];
D.notifications.splice(1, 0, { id:'n-ex1', text:'PO-26-11-057 (Seme Border Clearing) is ₦620,000 over budget and needs approval.', href:'#expenses--ZELOS26100002', at:'2026-11-28T08:21', unread:true });

/* ---------- helpers ---------- */
const esc = OP.esc, money = OP.fmt.money;
const toUSD = (n, cur) => cur === 'NGN' ? n / FX : n;
const fromUSD = (n, cur) => cur === 'NGN' ? n * FX : n;
const paidOf = p => (p.payments||p.receipts).reduce((s,x) => s + x.amount, 0);
const outstanding = p => Math.max(0, p.amount - paidOf(p));
const isOver = p => p.budget != null && p.amount > p.budget;
const overBy = p => p.amount - p.budget;
const hasFinanceNote = p => p.comments.some(c => FINANCE_ROLES.includes(c.role));
const needsNote = p => isOver(p) && ['Approved','Part paid','Paid'].includes(p.status) && !hasFinanceNote(p);
const byId = id => D.payables.find(p => p.id === id);
const rcById = id => D.receivables.find(r => r.id === id);
const shipPayables = id => D.payables.filter(p => p.shipmentId === id);
const userName = id => (OP.user(id)||{}).name || '—';
const nowStamp = () => { const d = new Date(); return OP.fmt.iso(OP.TODAY) + 'T' + String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0'); };
const dLong = d => d ? OP.fmt.dateLong(String(d).slice(0,10)) : '—';
const dTime = d => { if (!d) return '—'; const [day, t] = String(d).split('T'); return OP.fmt.dateLong(day).replace(/, \d{4}$/, '') + (t ? ', ' + t.slice(0,5) : ''); };
const doaLevel = p => { const ngn = p.currency === 'NGN' ? p.amount : p.amount * FX; return ngn <= 500000 ? 'Ops lead (≤ ₦500k)' : ngn <= 2000000 ? 'Commercial manager (₦500k–₦2M)' : 'Finance director (> ₦2M)'; };
const statusChip = s => `<span class="chip chip-${ST_CHIP[s]||'grey'}">${esc(s)}</span>`;
const rcStatus = r => { const paid = paidOf(r); if (paid >= r.amount) return 'Received'; if (OP.fmt.daysFromToday(r.dueAt) < 0) return 'Overdue'; return paid > 0 ? 'Part received' : 'Outstanding'; };
const budgetChip = p => {
  if (p.budget == null) return '<span class="muted">—</span>';
  return isOver(p) ? `<span class="chip chip-red">${OP.icon('alert',12)}Exceeds by ${money(overBy(p), p.currency)}</span>` : `<span class="chip chip-green">${OP.icon('check',12)}Within budget</span>`;
};
const can = perm => OP.can(perm);
const gate = (perm, msg) => can(perm) ? '' : `disabled aria-disabled="true" title="${esc(msg)}"`;
const NO = { approve:"Your role can't approve or reject payables", pay:"Your role can't record payments", request:"Your role can't raise payment requests" };

function shipTotals(id){
  const s = OP.shipment(id) || {};
  const live = shipPayables(id).filter(p => p.status !== 'Rejected');
  const actual = live.reduce((t,p) => t + toUSD(p.amount, p.currency), 0);
  const paid = live.reduce((t,p) => t + toUSD(paidOf(p), p.currency), 0);
  const pending = live.filter(p => p.status === 'Awaiting approval');
  return { sell: s.sell || 0, budget: s.budget || 0, actual, paid, pending: pending.length, pendingValue: pending.reduce((t,p)=>t+toUSD(p.amount,p.currency),0), lines: live.length };
}
const shipOver = id => { const t = shipTotals(id); return t.budget > 0 && t.actual > t.budget; };

/* ---------- module state ---------- */
const st = { view:'payables', tab:'pending', q:'', ship:'', cat:'', budget:'', sort:null, dir:-1, rtab:'open', currency:'USD', sub:'payable', sq:'', sstatus:'' };
let drawerCtx = null;   // { id, kind:'payable'|'receivable', root, close }
let lastShip = null;

function changed(type, id){
  OP.emit('data', { type, id });
  OP._renderRail?.();
  rerender();
  if (drawerCtx) renderDrawer();
}
function rerender(){
  if (OP.current?.mod !== 'expenses') return;
  const el = OP.qs('#content'); const y = window.scrollY;
  render(el, OP.current.parts);
  window.scrollTo(0, y);
}

/* ---------- cost chart (inline SVG, token colours) ---------- */
function costChart(sellUSD, budgetUSD, actualUSD, opts={}){
  const cur = st.currency, f = n => { const v = Math.round(fromUSD(n, cur)); return Math.abs(v) >= 1e7 ? (v < 0 ? '-' : '') + OP.fmt.compact(Math.abs(v), cur) : money(v, cur); };
  const hasBudget = budgetUSD != null && budgetUSD > 0;
  const max = Math.max(sellUSD||0, budgetUSD||0, actualUSD||0) || 1;
  const pos = v => Math.max(0, Math.round(v / max * 1000) / 10);
  const H = 40, GAP = 14;
  const rows = [['sell','Sell price', sellUSD]].concat(hasBudget ? [['budget','Budgeted cost', budgetUSD]] : []).concat([['actual','Actual cost', actualUSD]]);
  const over = hasBudget && actualUSD > budgetUSD;
  const svgH = rows.length * (H + GAP) - GAP;
  const bars = rows.map(([k, label, v], i) => {
    const y = i * (H + GAP);
    let rect;
    if (k === 'actual' && over) rect = `<rect class="ex-b-actual" x="0" y="${y}" width="${Math.min(100,pos(budgetUSD)+1)}%" height="${H}" rx="8"><title>${label} ${f(v)}</title></rect><rect class="ex-b-over" x="${pos(budgetUSD)}%" y="${y}" width="${pos(v)-pos(budgetUSD)}%" height="${H}"><title>Over budget by ${f(v-budgetUSD)}</title></rect>`;
    else rect = `<rect class="ex-b-${k}" x="0" y="${y}" width="${Math.max(0.6,pos(v))}%" height="${H}" rx="8"><title>${label} ${f(v)}</title></rect>`;
    return rect + `<text class="ex-bt ex-bt-${k}" x="12" y="${y + H/2 + 4.5}">${label}</text>`;
  }).join('');
  const thr = hasBudget ? `<line class="ex-thr" x1="${pos(budgetUSD)}%" x2="${pos(budgetUSD)}%" y1="0" y2="${svgH}"/>` : '';
  const thrLabel = hasBudget ? `<div class="ex-thr-label" style="left:${Math.min(88, Math.max(12, pos(budgetUSD)))}%">Variance threshold</div>` : '';
  let stats = `<div class="ex-stat"><span class="ex-key"><i class="ex-k-sell"></i>Sell price</span><strong>${f(sellUSD)}</strong></div>`
    + (hasBudget ? `<div class="ex-stat"><span class="ex-key"><i class="ex-k-budget"></i>Budgeted cost</span><strong>${f(budgetUSD)}</strong></div>` : '')
    + `<div class="ex-stat"><span class="ex-key"><i class="ex-k-actual"></i>Actual cost</span><strong>${f(actualUSD)}</strong></div>`;
  if (hasBudget) {
    const margin = sellUSD - actualUSD, variance = actualUSD - budgetUSD;
    stats += `<div class="ex-stat"><span class="ex-key">Margin</span><strong class="${margin<0?'red':''}">${sellUSD ? Math.round(margin/sellUSD*100) : 0}%</strong><small>${f(margin)} of sell price</small></div>`
      + `<div class="ex-stat"><span class="ex-key">Variance</span><strong class="${variance>0?'red':''}">${variance>0?'+':variance<0?'−':''}${Math.abs(Math.round(variance/budgetUSD*100))}%</strong><small>${f(Math.abs(variance))} ${variance>0?'over budget':variance<0?'under budget':'on budget'}</small></div>`;
  }
  const picker = `<select class="select ex-cur" data-ex-cur aria-label="Chart currency">${OP.options(['USD','NGN'], cur)}</select>`;
  return `<div class="ex-chart ${opts.compact?'compact':''}">
    <div class="ex-chart-top">${opts.title?`<div><h3>${esc(opts.title)}</h3>${opts.sub?`<p class="muted small" style="margin:2px 0 0">${esc(opts.sub)}</p>`:''}</div>`:'<span></span>'}${picker}</div>
    <div class="ex-plot">${thrLabel}<svg class="ex-svg" width="100%" height="${svgH}" role="img" aria-label="Sell ${f(sellUSD)}, budget ${hasBudget?f(budgetUSD):'none'}, actual ${f(actualUSD)}">${bars}${thr}</svg></div>
    <div class="ex-stats">${stats}</div>
    ${opts.note ? `<p class="muted xs" style="margin:12px 0 0">${opts.note}</p>` : ''}
  </div>`;
}
function bindCur(root){ OP.qsa('[data-ex-cur]', root).forEach(s => s.onchange = () => { st.currency = s.value; rerender(); if (drawerCtx) renderDrawer(); }); }

/* ==========================================================================
   REGISTER
   ========================================================================== */
const TABS = [['pending','Pending approval', p => p.status === 'Awaiting approval'], ['approved','Approved', p => p.status === 'Approved' || p.status === 'Part paid'], ['paid','Paid', p => p.status === 'Paid'], ['rejected','Rejected', p => p.status === 'Rejected'], ['all','All', () => true]];
const RTABS = [['open','Outstanding', r => rcStatus(r) !== 'Received'], ['overdue','Overdue', r => rcStatus(r) === 'Overdue'], ['received','Received', r => rcStatus(r) === 'Received'], ['all','All', () => true]];

function filteredPayables(){
  const tab = TABS.find(t => t[0] === st.tab) || TABS[0];
  const q = st.q.trim().toLowerCase();
  let rows = D.payables.filter(p => tab[2](p)
    && (!st.ship || p.shipmentId === st.ship) && (!st.cat || p.category === st.cat)
    && (!st.budget || (st.budget === 'over' ? isOver(p) : !isOver(p)))
    && (!q || [p.id, p.vendor, p.category, p.shipmentId, OP.shipment(p.shipmentId)?.customer, userName(p.raisedBy)].join(' ').toLowerCase().includes(q)));
  if (st.sort === 'amount') rows.sort((a,b) => (toUSD(a.amount,a.currency) - toUSD(b.amount,b.currency)) * st.dir);
  else rows.sort((a,b) => (b.raisedAt + b.id).localeCompare(a.raisedAt + a.id));
  return rows;
}
function filteredReceivables(){
  const tab = RTABS.find(t => t[0] === st.rtab) || RTABS[0];
  const q = st.q.trim().toLowerCase();
  return D.receivables.filter(r => tab[2](r) && (!st.ship || r.shipmentId === st.ship) && (!q || [r.id, r.customer, r.shipmentId].join(' ').toLowerCase().includes(q)))
    .sort((a,b) => b.issuedAt.localeCompare(a.issuedAt));
}

function kpis(){
  const pend = D.payables.filter(p => p.status === 'Awaiting approval');
  const pendOver = pend.filter(isOver).length;
  const appr = D.payables.filter(p => p.status === 'Approved' || p.status === 'Part paid');
  const apprOut = appr.reduce((t,p) => t + toUSD(outstanding(p), p.currency), 0);
  const month = OP.fmt.iso(OP.TODAY).slice(0,7);
  const payNov = D.payables.flatMap(p => p.payments.filter(x => x.at.startsWith(month)).map(x => toUSD(x.amount, p.currency)));
  const overShips = D.shipments.filter(s => s.status !== 'Cancelled' && shipOver(s.id));
  const k = (key, label, value, meta, ico, cls='') => `<button class="kpi ex-kpi ${key===st._kpi?'tint':''}" data-kpi="${key}"><div class="k-label">${label}</div><div class="k-value ${cls}">${value}</div><div class="k-meta">${meta}</div><span class="k-ico">${OP.icon(ico,18)}</span></button>`;
  return `<div class="kpis k4">
    ${k('pending','Pending approval', pend.length, `${OP.fmt.compact(pend.reduce((t,p)=>t+toUSD(p.amount,p.currency),0))} · ${pendOver} over budget`, 'clock')}
    ${k('approved','Approved, unpaid', OP.fmt.compact(apprOut), `${appr.length} requests to pay`, 'wallet', 'gold')}
    ${k('paid','Paid this month', OP.fmt.compact(payNov.reduce((a,b)=>a+b,0)), `${payNov.length} payments in Nov 2026`, 'bank')}
    ${k('over','Over-budget shipments', overShips.length, overShips.length ? overShips.map(s=>s.id).join(', ') : 'All shipments within budget', 'alert', overShips.length?'red':'')}
  </div>`;
}

function renderRegister(el){
  OP.setCrumbs([{ label:'Expense & Payables' }]);
  const shipOpts = D.shipments.map(s => ({ value:s.id, label:`${s.id} · ${s.customer}` }));
  const isP = st.view === 'payables';
  el.innerHTML = `<div class="ex">
    <div class="ex-top">
      <p class="muted small ex-lead">Payment requests and customer invoices for every shipment. Amounts in US$ equivalents use ₦${OP.fmt.num(FX)} = $1.</p>
      <div class="row">
        <button class="btn btn-outline" id="ex-export">${OP.icon('download',18)}Export CSV</button>
        <button class="btn btn-primary" id="ex-raise" ${gate('expenses.request', NO.request)}>${OP.icon('plus',18)}Raise payment request</button>
      </div>
    </div>
    ${kpis()}
    <div class="tabs-card"><div class="tabs" id="ex-tabs"></div></div>
    <div class="toolbar">
      <div class="seg" role="tablist" aria-label="Ledger"><button class="${isP?'on':''}" data-view="payables">Payables</button><button class="${!isP?'on':''}" data-view="receivables">Receivables</button></div>
      <label class="search">${OP.icon('search',18)}<input class="input" id="ex-q" placeholder="${isP?'Search PO #, vendor or shipment…':'Search invoice #, customer or shipment…'}" value="${esc(st.q)}" aria-label="Search"></label>
      <select class="select" id="ex-ship" aria-label="Shipment">${OP.options(shipOpts, st.ship, 'All shipments')}</select>
      ${isP ? `<select class="select" id="ex-cat" aria-label="Category">${OP.options(CATEGORIES, st.cat, 'All categories')}</select>
      <select class="select" id="ex-budget" aria-label="Budget check">${OP.options([{value:'over',label:'Over budget'},{value:'within',label:'Within budget'}], st.budget, 'Any budget check')}</select>` : ''}
    </div>
    <div class="table-wrap"><table class="tbl ex-tbl" id="ex-table"></table><div class="tbl-foot" id="ex-foot"></div></div>
  </div>`;
  OP.qs('#ex-export', el).onclick = exportCsv;
  OP.qs('#ex-raise', el).onclick = () => openRaise();
  OP.qsa('[data-view]', el).forEach(b => b.onclick = () => { st.view = b.dataset.view; st._kpi = null; rerender(); });
  OP.qsa('[data-kpi]', el).forEach(b => b.onclick = () => {
    const k = b.dataset.kpi; st.view = 'payables'; st._kpi = k;
    if (k === 'over') { st.tab = 'all'; st.budget = ''; st.ship = ''; const first = D.shipments.find(s => s.status !== 'Cancelled' && shipOver(s.id)); if (first) return OP.go('expenses', first.id); }
    else st.tab = k;
    rerender();
  });
  const q = OP.qs('#ex-q', el);
  q.oninput = () => { st.q = q.value; drawTable(el); };
  OP.qs('#ex-ship', el).onchange = e => { st.ship = e.target.value; drawTable(el); };
  if (isP) { OP.qs('#ex-cat', el).onchange = e => { st.cat = e.target.value; drawTable(el); }; OP.qs('#ex-budget', el).onchange = e => { st.budget = e.target.value; drawTable(el); }; }
  drawTable(el);
}

function drawTable(el){
  const isP = st.view === 'payables';
  const tabsEl = OP.qs('#ex-tabs', el), tbl = OP.qs('#ex-table', el), foot = OP.qs('#ex-foot', el);
  if (isP) {
    tabsEl.innerHTML = TABS.map(([k,l,f]) => `<button class="tab ${st.tab===k?'on':''}" data-tab="${k}">${l} <span class="count">(${D.payables.filter(f).length})</span></button>`).join('');
    OP.qsa('[data-tab]', tabsEl).forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st._kpi = null; drawTable(el); OP.qsa('.ex-kpi', el).forEach(k => k.classList.toggle('tint', false)); });
    const rows = filteredPayables();
    tbl.innerHTML = payablesHead(true) + `<tbody>${rows.map(p => payableRow(p, true)).join('')}</tbody>`;
    if (!rows.length) tbl.querySelector('tbody').innerHTML = `<tr><td colspan="11"><div class="empty"><div class="e-ico">${OP.icon('receipt',24)}</div><h3>No payables here</h3><p>No records match your search or filters.</p></div></td></tr>`;
    foot.innerHTML = `<span>Showing ${rows.length} of ${D.payables.length} payment requests</span><span>${OP.icon('alert',13)} Over-budget requests need a written reason before approval</span>`;
    bindPayableRows(tbl);
    const sortTh = OP.qs('[data-sort]', tbl); if (sortTh) sortTh.onclick = () => { st.dir = st.sort === 'amount' ? -st.dir : -1; st.sort = 'amount'; drawTable(el); };
  } else {
    tabsEl.innerHTML = RTABS.map(([k,l,f]) => `<button class="tab ${st.rtab===k?'on':''}" data-rtab="${k}">${l} <span class="count">(${D.receivables.filter(f).length})</span></button>`).join('');
    OP.qsa('[data-rtab]', tabsEl).forEach(b => b.onclick = () => { st.rtab = b.dataset.rtab; drawTable(el); });
    const rows = filteredReceivables();
    tbl.innerHTML = receivablesHead(true) + `<tbody>${rows.map(r => receivableRow(r, true)).join('')}</tbody>`;
    if (!rows.length) tbl.querySelector('tbody').innerHTML = `<tr><td colspan="9"><div class="empty"><div class="e-ico">${OP.icon('receipt',24)}</div><h3>No invoices here</h3><p>No records match your search or filters.</p></div></td></tr>`;
    const out = D.receivables.reduce((t,r) => t + outstanding(r), 0);
    foot.innerHTML = `<span>Showing ${rows.length} of ${D.receivables.length} customer invoices</span><span>Outstanding across all customers: <b class="gold">${money(out,'USD')}</b></span>`;
    bindReceivableRows(tbl);
  }
}

/* ---------- table rows (shared by register + shipment page) ---------- */
function payablesHead(full){
  const arrow = st.sort === 'amount' ? (st.dir === 1 ? ' ▲' : ' ▼') : '';
  return `<thead><tr><th>PO #</th><th>Vendor</th><th>Category</th>${full?'<th>Shipment #</th>':''}<th class="num ex-sort" data-sort="amount" tabindex="0" aria-sort="${st.sort?(st.dir===1?'ascending':'descending'):'none'}">Amount${arrow}</th><th>Budget check</th>${full?'<th class="num">Sell price</th>':''}<th>Status</th><th>By</th><th><span class="ex-sr">Comments and attachment</span></th><th class="actions">Action</th></tr></thead>`;
}
function payableRow(p, full){
  const s = OP.shipment(p.shipmentId);
  const n = p.comments.length, attn = needsNote(p);
  let act = '';
  if (p.status === 'Awaiting approval') act = `<button class="btn btn-xs btn-danger-outline ex-xbtn" data-reject="${p.id}" ${gate('expenses.approve', NO.approve)} aria-label="Reject ${p.id}" title="Reject">${OP.icon('x',14)}</button><button class="btn btn-xs btn-dark" data-approve="${p.id}" ${gate('expenses.approve', NO.approve)} aria-label="Approve ${p.id}">${OP.icon('check',13)}Approve</button>`;
  else if ((p.status === 'Approved' || p.status === 'Part paid') && outstanding(p) > 0) act = `<button class="btn btn-xs btn-primary" data-pay="${p.id}" ${gate('expenses.pay', NO.pay)}>Record payment</button>`;
  return `<tr class="click ${p.status==='Rejected'?'ex-dim':''}" data-open="${p.id}">
    <td><div class="t-main nowrap">${esc(p.id)}</div><div class="t-sub">${dLong(p.raisedAt)}</div></td>
    <td><div class="strong ex-vendor">${esc(p.vendor)}</div><div class="t-sub">${esc(p.vendorType)}</div></td>
    <td><span class="chip chip-grey chip-sq">${esc(p.category)}</span></td>
    ${full ? `<td><a class="link nowrap" href="${OP.link('expenses', p.shipmentId)}" data-stop>${esc(p.shipmentId)}</a><div class="t-sub ex-ellip">${esc(s?.customer||'')}</div></td>` : ''}
    <td class="num"><div class="strong nowrap">${money(p.amount, p.currency)}</div><div class="t-sub nowrap">${p.budget!=null?'Budget '+money(p.budget, p.currency):'No budget line'}</div>${p.status==='Part paid'?`<div class="t-sub nowrap blue-t">${money(outstanding(p), p.currency)} due</div>`:''}</td>
    <td>${budgetChip(p)}</td>
    ${full ? `<td class="num nowrap">${money(p.sell, p.currency)}</td>` : ''}
    <td>${statusChip(p.status)}</td>
    <td>${OP.avatar(p.raisedBy)}</td>
    <td class="nowrap"><button class="ex-ico-btn ${attn?'attn':''}" data-comments="${p.id}" aria-label="Comments on ${p.id} (${n})" title="${attn?'Over budget — add a finance note':'Add or view comments'}">${OP.icon('message',16)}${n?`<span class="ex-count">${n}</span>`:''}</button>${p.attachment?`<span class="ex-clip" title="${esc(p.attachment)}" aria-label="Attachment: ${esc(p.attachment)}">${OP.icon('paperclip',16)}</span>`:''}</td>
    <td class="actions"><div class="ex-acts">${act}<button class="btn btn-xs btn-outline" data-more="${p.id}">View more</button></div></td>
  </tr>`;
}
function bindPayableRows(root){
  OP.qsa('tr[data-open]', root).forEach(tr => tr.onclick = e => {
    if (e.target.closest('[data-stop]')) return;
    const b = e.target.closest('button');
    if (b) {
      e.stopPropagation();
      if (b.disabled) return;
      if (b.dataset.approve) return approveFlow(byId(b.dataset.approve));
      if (b.dataset.reject) return rejectFlow(byId(b.dataset.reject));
      if (b.dataset.pay) return payModal(byId(b.dataset.pay));
      if (b.dataset.comments) return openThread(byId(b.dataset.comments));
      if (b.dataset.more) return openDrawer(b.dataset.more, 'payable');
      return;
    }
    openDrawer(tr.dataset.open, 'payable');
  });
}
function receivablesHead(full){ return `<thead><tr><th>Invoice #</th><th>Customer</th>${full?'<th>Shipment #</th>':''}<th class="num">Amount</th><th class="num">Received</th><th>Issued</th><th>Due</th><th>Status</th><th class="actions">Action</th></tr></thead>`; }
function receivableRow(r, full){
  const s = rcStatus(r), due = OP.fmt.daysFromToday(r.dueAt);
  return `<tr class="click ${s==='Overdue'?'expired':''}" data-ropen="${r.id}">
    <td><div class="t-main nowrap">${esc(r.id)}</div><div class="t-sub">${OP.icon('paperclip',11)} ${esc(r.attachment)}</div></td>
    <td><a class="link" href="${OP.link('crm','company',r.companyId)}" data-stop>${esc(r.customer)}</a></td>
    ${full ? `<td><a class="link nowrap" href="${OP.link('expenses', r.shipmentId)}" data-stop>${esc(r.shipmentId)}</a></td>` : ''}
    <td class="num strong nowrap">${money(r.amount, r.currency)}</td>
    <td class="num nowrap">${money(paidOf(r), r.currency)}</td>
    <td class="nowrap">${OP.fmt.date(r.issuedAt)}</td>
    <td class="nowrap ${s==='Overdue'?'red strong':''}">${OP.fmt.date(r.dueAt)}<div class="t-sub">${s==='Received'?'Settled':due<0?`${-due}d overdue`:due===0?'Due today':`in ${due}d`}</div></td>
    <td><span class="chip chip-${RC_CHIP[s]}">${s}</span></td>
    <td class="actions"><div class="ex-acts">${s!=='Received'?`<button class="btn btn-xs btn-primary" data-receipt="${r.id}" ${gate('expenses.pay', NO.pay)}>Record receipt</button>`:''}<button class="btn btn-xs btn-outline" data-rmore="${r.id}">View more</button></div></td>
  </tr>`;
}
function bindReceivableRows(root){
  OP.qsa('tr[data-ropen]', root).forEach(tr => tr.onclick = e => {
    if (e.target.closest('[data-stop]')) return;
    const b = e.target.closest('button');
    if (b) { e.stopPropagation(); if (b.disabled) return; if (b.dataset.receipt) return payModal(rcById(b.dataset.receipt)); if (b.dataset.rmore) return openDrawer(b.dataset.rmore, 'receivable'); return; }
    openDrawer(tr.dataset.ropen, 'receivable');
  });
}

/* ==========================================================================
   SHIPMENT COST PAGE  (#expenses--<shipmentId>)
   ========================================================================== */
function renderShipment(el, id){
  const s = OP.shipment(id);
  OP.setCrumbs([{ label:'Expense & Payables', href:OP.link('expenses') }, { label:id }]);
  const t = shipTotals(id);
  const lines = shipPayables(id), recs = D.receivables.filter(r => r.shipmentId === id);
  const util = t.budget ? t.actual / t.budget * 100 : 0;
  const statusKind = { Active:'green', Completed:'grey', Cancelled:'red' }[s.status] || 'grey';
  // budget lines by category
  const cats = {};
  lines.filter(p => p.status !== 'Rejected').forEach(p => { const c = cats[p.category] ||= { budget:0, actual:0, n:0 }; c.budget += toUSD(p.budget||0, p.currency); c.actual += toUSD(p.amount, p.currency); c.n++; });
  const cur = st.currency, f = n => money(Math.round(fromUSD(n, cur)), cur);
  const catRows = Object.entries(cats).sort((a,b) => b[1].actual - a[1].actual).map(([k,c]) => { const v = c.actual - c.budget; return `<tr><td>${esc(k)}</td><td class="num">${f(c.budget)}</td><td class="num">${f(c.actual)}</td><td class="num ${v>0?'red strong':v<0?'green':''}">${v>0?'+':v<0?'−':''}${f(Math.abs(v))}</td></tr>`; }).join('');
  const sub = st.sub;
  el.innerHTML = `<div class="ex">
    <a class="back" href="${OP.link('expenses')}">${OP.icon('arrowLeft',16)}Back to Expense & Payables</a>
    <section class="card card-pad ex-hero">
      <div class="ex-hero-top">
        <div class="row-tight" style="gap:12px;flex-wrap:wrap"><h2 class="ex-h">${esc(id)}</h2><span class="chip chip-${statusKind}">${esc(s.status)}</span>${shipOver(id)?`<span class="chip chip-red">${OP.icon('alert',12)}Over budget</span>`:t.lines?`<span class="chip chip-green">${OP.icon('check',12)}Within budget</span>`:''}</div>
        <div class="row">
          <a class="btn btn-outline" href="${OP.link('shipments', id)}">${OP.icon('ship',18)}Open shipment</a>
          <button class="btn btn-primary" id="ex-raise" ${gate('expenses.request', NO.request)} ${s.status==='Cancelled'?'disabled title="This shipment is cancelled"':''}>${OP.icon('plus',18)}Raise payment request</button>
        </div>
      </div>
      <div class="kv c4">
        <div><div class="k">Customer</div><div class="v"><a class="link" href="${OP.link('crm','company',s.companyId)}">${esc(s.customer)}</a></div></div>
        <div><div class="k">Route</div><div class="v">${esc(s.route)}</div></div>
        <div><div class="k">Mode / service</div><div class="v">${esc(s.mode)} · ${esc(s.serviceType)}</div></div>
        <div><div class="k">Carrier</div><div class="v">${esc(s.carrier||'—')}${s.vessel?' · '+esc(s.vessel):''}</div></div>
        <div><div class="k">${s.mode.startsWith('Air')?'Air waybill':'Bill of lading'}</div><div class="v">${esc(s.bl||'—')}</div></div>
        <div><div class="k">Load</div><div class="v">${esc(s.containers||'—')}</div></div>
        <div><div class="k">ETD / ETA</div><div class="v">${OP.fmt.date(s.etd)} → ${OP.fmt.date(s.eta)}</div></div>
        <div><div class="k">Shipment owner</div><div class="v">${OP.who(s.ownerId)}</div></div>
      </div>
    </section>
    <div class="ex-cost-grid">
      <section class="card card-pad">${costChart(t.sell, t.budget, t.actual, { title:'Cost overview', sub:'Payables on this shipment against the accepted quote.', note:`Actual cost includes every request that is not rejected (${t.lines} lines). Paid to date: ${f(t.paid)}.` })}</section>
      <section class="card ex-side">
        <div class="ex-side-stats">
          <div><div class="k">Budget utilised</div><div class="v ${util>100?'red':util>85?'gold':''}">${Math.round(util)}%</div><div class="ex-meter" role="img" aria-label="Budget utilised ${Math.round(util)}%"><span style="width:${Math.min(100,util)}%" class="${util>100?'over':util>85?'risk':''}"></span><i style="left:85%" title="Margin threshold 85%"></i></div><div class="xs muted">Margin at risk above 85%</div></div>
          <div><div class="k">Open requests</div><div class="v">${t.pending}</div><div class="xs muted">${f(t.pendingValue)} awaiting approval</div></div>
        </div>
        <div class="ex-side-head">Budget lines</div>
        ${catRows ? `<div class="ex-mini-wrap"><table class="ex-mini"><thead><tr><th>Category</th><th class="num">Budget</th><th class="num">Actual</th><th class="num">Variance</th></tr></thead><tbody>${catRows}</tbody></table></div>` : '<p class="muted small" style="padding:0 18px 18px">No cost lines yet.</p>'}
      </section>
    </div>
    <div class="tabs-card"><div class="tabs">
      <button class="tab ${sub==='payable'?'on':''}" data-sub="payable">${OP.icon('wallet',16)}Payable <span class="count">(${lines.length})</span>${t.pending?`<span class="ex-tab-badge">${t.pending}</span>`:''}</button>
      <button class="tab ${sub==='receivable'?'on':''}" data-sub="receivable">${OP.icon('receipt',16)}Receivable <span class="count">(${recs.length})</span></button>
    </div></div>
    ${sub==='payable' ? `<div class="toolbar">
      <label class="search">${OP.icon('search',18)}<input class="input" id="ex-sq" placeholder="Search PO number, vendor or category…" value="${esc(st.sq)}" aria-label="Search payables"></label>
      <select class="select" id="ex-sst" aria-label="Status">${OP.options(STATUSES, st.sstatus, 'All statuses')}</select>
    </div>` : `<p class="muted small" style="margin:-6px 0 14px">Customer invoices raised against this shipment's accepted quote${s.quoteId?` (<a class="link" href="${OP.link('quotes', s.quoteId)}">${esc(s.quoteId)}</a>)`:''}.</p>`}
    <div class="table-wrap"><table class="tbl ex-tbl" id="ex-stbl"></table></div>
  </div>`;
  bindCur(el);
  OP.qs('#ex-raise', el).onclick = () => openRaise(id);
  OP.qsa('[data-sub]', el).forEach(b => b.onclick = () => { st.sub = b.dataset.sub; rerender(); });
  const draw = () => {
    const tb = OP.qs('#ex-stbl', el);
    if (st.sub === 'payable') {
      const q = st.sq.trim().toLowerCase();
      let rows = lines.filter(p => (!st.sstatus || p.status === st.sstatus) && (!q || [p.id,p.vendor,p.category].join(' ').toLowerCase().includes(q)));
      if (st.sort === 'amount') rows.sort((a,b) => (toUSD(a.amount,a.currency)-toUSD(b.amount,b.currency))*st.dir);
      tb.innerHTML = payablesHead(false) + `<tbody>${rows.map(p => payableRow(p, false)).join('') || `<tr><td colspan="9"><div class="empty"><div class="e-ico">${OP.icon('wallet',24)}</div><h3>No payables on this shipment yet</h3><p>${lines.length?'No records match your search or filters.':'Operations raises payment requests here as vendor invoices arrive.'}</p></div></td></tr>`}</tbody>`;
      bindPayableRows(tb);
      const th = OP.qs('[data-sort]', tb); if (th) th.onclick = () => { st.dir = st.sort === 'amount' ? -st.dir : -1; st.sort = 'amount'; draw(); };
    } else {
      tb.innerHTML = receivablesHead(false) + `<tbody>${recs.map(r => receivableRow(r, false)).join('') || `<tr><td colspan="8"><div class="empty"><div class="e-ico">${OP.icon('receipt',24)}</div><h3>No receivables on this shipment yet</h3></div></td></tr>`}</tbody>`;
      bindReceivableRows(tb);
    }
  };
  if (st.sub === 'payable') { const q = OP.qs('#ex-sq', el); q.oninput = () => { st.sq = q.value; draw(); }; OP.qs('#ex-sst', el).onchange = e => { st.sstatus = e.target.value; draw(); }; }
  draw();
}

/* ==========================================================================
   DRAWER — request / invoice details
   ========================================================================== */
function openDrawer(id, kind){
  const rec = kind === 'receivable' ? rcById(id) : byId(id); if (!rec) return;
  const foot = document.createElement('div'); foot.className = 'ex-dfoot';
  const d = OP.drawer({ eyebrow: kind === 'receivable' ? 'Customer invoice' : 'Payment request', title: id, width: 600, body: '<div class="ex-dbody"></div>', foot,
    onClose: () => { drawerCtx = null; } });
  drawerCtx = { id, kind, root: d.root, close: d.close };
  // following a link inside the drawer closes it
  d.root.addEventListener('click', e => { if (e.target.closest('a[href^="#"]')) d.close(); });
  renderDrawer();
  setTimeout(() => OP.qs('.op-x', d.root)?.focus(), 20);
}
function field(label, value, cls=''){ return `<div class="${cls}"><div class="k">${label}</div><div class="v">${value}</div></div>`; }

function approvalBanner(p){
  const nC = p.comments.length;
  if (p.status === 'Awaiting approval' && isOver(p)) return `<div class="ex-banner bad">${OP.icon('alert',18)}<div><b>Over budget by ${money(overBy(p), p.currency)} (${Math.round(overBy(p)/p.budget*100)}%)</b><span>${nC ? `Operations left ${nC} comment${nC>1?'s':''} explaining the overrun. Read them before you approve.` : 'No justification yet. Ask Operations for one before you approve.'}</span></div></div>`;
  if (p.status === 'Awaiting approval') return `<div class="ex-banner ok">${OP.icon('check',18)}<div><b>Within budget</b><span>No comment needed. Approve when the invoice checks out. Approver level: ${doaLevel(p)}.</span></div></div>`;
  if (p.status === 'Rejected') return `<div class="ex-banner bad">${OP.icon('x',18)}<div><b>Rejected by ${esc(userName(p.rejectedBy))} on ${dLong(p.rejectedAt)}</b><span>${esc(p.rejectReason||'')}</span></div></div>`;
  return `<div class="ex-banner ${needsNote(p)?'warn':'done'}">${OP.icon(needsNote(p)?'alert':'shield',18)}<div><b>Approved by ${esc(userName(p.approvedBy))} on ${dLong(p.approvedAt)}</b><span>${needsNote(p) ? `Approved ${money(overBy(p), p.currency)} over budget. Add a comment with the reason.` : p.status === 'Paid' ? 'Fully paid.' : `${money(outstanding(p), p.currency)} left to pay.`}</span></div></div>`;
}

function renderDrawer(){
  if (!drawerCtx) return;
  const { id, kind, root } = drawerCtx;
  const body = OP.qs('.ex-dbody', root), foot = OP.qs('.ex-dfoot', root);
  if (kind === 'receivable') return renderRcDrawer(rcById(id), body, foot);
  const p = byId(id), s = OP.shipment(p.shipmentId);
  const paid = paidOf(p), due = outstanding(p);
  const payStatus = due === 0 ? 'Paid' : paid > 0 ? 'Part paid' : 'Unpaid';
  const canPayNow = (p.status === 'Approved' || p.status === 'Part paid') && due > 0;
  const ext = p.attachment ? p.attachment.split('.').pop().toUpperCase() : '';
  OP.qs('.op-drawer-head h3', root).innerHTML = `${esc(p.id)} ${statusChip(p.status)}`;
  body.innerHTML = `
    ${approvalBanner(p)}
    <section class="card card-pad ex-dsec">${costChart(toUSD(p.sell,p.currency), p.budget!=null?toUSD(p.budget,p.currency):null, toUSD(p.amount,p.currency), { compact:true })}</section>
    <section class="card card-pad ex-dsec">
      <div class="kv">
        ${field('Vendor', esc(p.vendor) + `<div class="xs muted">${esc(p.vendorType)}</div>`)}
        ${field('Category', esc(p.category))}
        ${field('Amount', `<span class="ex-money">${money(p.amount, p.currency)}</span>${p.currency==='USD'?'':`<div class="xs muted">≈ ${money(Math.round(toUSD(p.amount,'NGN')),'USD')}</div>`}`)}
        ${field('Shipment #', `<a class="link" href="${OP.link('expenses', p.shipmentId)}">${esc(p.shipmentId)}</a><div class="xs muted">${esc(s?.customer||'')}</div>`)}
        ${field('Quantity', OP.fmt.num(p.qty))}
        ${field('Raised by', esc(userName(p.raisedBy)))}
        ${field('Date submitted', dLong(p.raisedAt))}
        ${field('Date approved', p.approvedAt ? dLong(p.approvedAt) : '<span class="muted">Pending</span>')}
        ${field('Approved by', p.approvedBy ? esc(userName(p.approvedBy)) : '<span class="muted">Pending</span>')}
        ${field('Budget', p.budget!=null ? money(p.budget, p.currency) : '—')}
        ${field('Budget check', budgetChip(p))}
        ${field('Approval level', esc(doaLevel(p)))}
        ${field('Payment status', `<span class="chip chip-${{Paid:'lime','Part paid':'blue',Unpaid:'gold'}[payStatus]}">${payStatus}</span>`)}
        ${field('Amount paid', money(paid, p.currency))}
        ${field('Outstanding', `<b>${money(due, p.currency)}</b>`)}
        ${field('Purpose', esc(p.purpose || '—'), 'ex-wide')}
        ${field('Attachment', p.attachment ? `<div class="ex-file">${OP.icon('doc',20)}<div class="ex-file-nm"><b title="${esc(p.attachment)}">${esc(p.attachment)}</b><span class="xs muted">${ext}</span></div><button class="btn btn-icon btn-ghost" data-dl="${esc(p.attachment)}" aria-label="Download ${esc(p.attachment)}">${OP.icon('download',18)}</button></div>` : '<span class="muted">No attachment</span>', 'ex-wide')}
      </div>
    </section>
    <section class="card card-pad ex-dsec">
      <h4 class="ex-h4">Payments</h4>
      ${p.payments.length ? `<ul class="ex-pays">${p.payments.map(x => `<li><div><b>${money(x.amount, p.currency)}</b> <span class="chip chip-${x.kind==='Full'?'lime':'blue'}">${x.kind}</span><div class="xs muted">${dLong(x.at)} · ${esc(userName(x.by))}</div></div><span class="xs muted">${x.ref?'Ref '+esc(x.ref):'No reference'}</span></li>`).join('')}</ul>` : '<p class="muted small" style="margin:0 0 12px">No payments recorded yet.</p>'}
      ${canPayNow ? `<div class="ex-payform-host"></div>` : `<p class="ex-note">${due === 0 ? 'Fully settled.' : p.status === 'Rejected' ? 'Rejected. No payment can be recorded.' : 'Payments can be recorded once approved.'}</p>`}
    </section>
    <section class="card card-pad ex-dsec">
      <div class="row" style="justify-content:space-between;margin-bottom:10px"><h4 class="ex-h4" style="margin:0">Comments</h4><button class="link" data-thread>${p.comments.length > 2 ? 'View all ' + p.comments.length : 'Open thread'}</button></div>
      ${needsNote(p) ? `<div class="ex-callout">${OP.icon('alert',16)}Approved ${money(overBy(p), p.currency)} over budget. Add a comment with the reason.</div>` : ''}
      ${commentsHtml(p, 2)}
      <form class="ex-composer" data-cform>
        <textarea class="textarea" rows="2" aria-label="Add a comment" placeholder="${needsNote(p) ? 'Why was this approved above budget?' : 'Add a comment…'}"></textarea>
        <button class="btn btn-outline btn-sm" type="submit">Post</button>
      </form>
    </section>
    <section class="card card-pad ex-dsec">
      <h4 class="ex-h4">History</h4>
      <ol class="ex-hist">${p.history.slice().sort((a,b)=>String(a.at).localeCompare(String(b.at))).map(h => `<li><span class="dot"></span><div><div>${esc(h.text)}</div><div class="xs muted">${dTime(h.at)} · ${esc(userName(h.by))}</div></div></li>`).join('')}</ol>
    </section>`;
  bindCur(body);
  OP.qsa('[data-dl]', body).forEach(b => b.onclick = () => OP.toast(`${b.dataset.dl} is a sample file — downloads aren't part of the prototype`));
  OP.qs('[data-thread]', body).onclick = () => openThread(p);
  OP.qs('[data-cform]', body).onsubmit = e => { e.preventDefault(); const ta = e.target.querySelector('textarea'); if (addComment(p, ta.value)) { OP.toast('Comment added'); changed('payable', p.id); } else ta.focus(); };
  const host = OP.qs('.ex-payform-host', body);
  if (host) mountPayForm(host, p, null);
  // footer: approve / reject
  if (p.status === 'Awaiting approval') {
    foot.parentElement.style.display = '';
    foot.innerHTML = `<button class="btn btn-danger-outline" data-dreject ${gate('expenses.approve', NO.approve)}>${OP.icon('x',16)}Reject</button><button class="btn btn-dark" data-dapprove ${gate('expenses.approve', NO.approve)}>${OP.icon('check',16)}Approve${isOver(p)?' above budget':''}</button>`;
    foot.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;width:100%';
    OP.qs('[data-dreject]', foot).onclick = () => rejectFlow(p);
    OP.qs('[data-dapprove]', foot).onclick = () => approveFlow(p);
  } else { foot.innerHTML = ''; foot.parentElement.style.display = 'none'; }
}

function renderRcDrawer(r, body, foot){
  const s = rcStatus(r), due = outstanding(r);
  OP.qs('.op-drawer-head h3', drawerCtx.root).innerHTML = `${esc(r.id)} <span class="chip chip-${RC_CHIP[s]}">${s}</span>`;
  body.innerHTML = `
    <section class="card card-pad ex-dsec"><div class="kv">
      ${field('Customer', `<a class="link" href="${OP.link('crm','company',r.companyId)}">${esc(r.customer)}</a>`)}
      ${field('Shipment #', `<a class="link" href="${OP.link('expenses', r.shipmentId)}">${esc(r.shipmentId)}</a>`)}
      ${field('Credit terms', esc(OP.company(r.companyId)?.creditTerms || '—'))}
      ${field('Amount', `<span class="ex-money">${money(r.amount, r.currency)}</span>`)}
      ${field('Received', money(paidOf(r), r.currency))}
      ${field('Outstanding', `<b>${money(due, r.currency)}</b>`)}
      ${field('Issued', dLong(r.issuedAt))}
      ${field('Due', `<span class="${s==='Overdue'?'red strong':''}">${dLong(r.dueAt)}</span>`)}
      ${field('Attachment', `<span class="row-tight">${OP.icon('doc',16)}${esc(r.attachment)}</span>`)}
    </div></section>
    <section class="card card-pad ex-dsec"><h4 class="ex-h4">Receipts</h4>
      ${r.receipts.length ? `<ul class="ex-pays">${r.receipts.map(x => `<li><div><b>${money(x.amount, r.currency)}</b> <span class="chip chip-${x.kind==='Full'?'lime':'blue'}">${x.kind}</span><div class="xs muted">${dLong(x.at)} · ${esc(userName(x.by))}</div></div><span class="xs muted">${x.ref?'Ref '+esc(x.ref):''}</span></li>`).join('')}</ul>` : '<p class="muted small" style="margin:0 0 12px">No receipts recorded yet.</p>'}
      ${due > 0 ? '<div class="ex-payform-host"></div>' : '<p class="ex-note">Fully settled.</p>'}
    </section>`;
  const host = OP.qs('.ex-payform-host', body); if (host) mountPayForm(host, r, null);
  foot.innerHTML = ''; foot.parentElement.style.display = 'none';
}

/* ---------- comments ---------- */
function commentsHtml(p, limit){
  if (!p.comments.length) return '<p class="muted small" style="margin:0 0 10px">No comments yet.</p>';
  const list = limit ? p.comments.slice(-limit) : p.comments;
  return `<ul class="ex-comments">${list.map(c => { const idx = p.comments.indexOf(c), par = c.replyTo != null ? p.comments[c.replyTo] : null; return `<li class="${par?'reply':''}">
    <div class="ex-c-head">${OP.avatar(c.by)}<b>${esc(userName(c.by))}</b><span class="chip chip-grey ex-role">${esc(c.role)}</span><span class="xs muted">${dTime(c.at)}</span></div>
    ${par ? `<p class="ex-quote">↳ ${esc(userName(par.by))}: ${esc(par.text.slice(0,60))}${par.text.length>60?'…':''}</p>` : ''}
    <p class="ex-c-text">${esc(c.text)}</p>
    ${limit ? '' : `<button class="link xs" data-reply="${idx}">Reply</button>`}</li>`; }).join('')}</ul>`;
}
function addComment(p, text, replyTo){
  text = String(text||'').trim(); if (!text) return false;
  const me = OP.me();
  p.comments.push({ id: OP.uid('c'), by: me.id, role: me.role, text, at: nowStamp(), replyTo: replyTo ?? null });
  return true;
}
function openThread(p){
  let replyTo = null;
  const m = OP.modal({ title:`Comments · ${p.id}`, sub:`${p.vendor} · ${p.status}`, size:'wide', body:'<div class="ex-thread"></div>' });
  const draw = () => {
    const host = OP.qs('.ex-thread', m.root), rp = replyTo != null ? p.comments[replyTo] : null;
    host.innerHTML = `${isOver(p) ? `<div class="ex-callout">${OP.icon('alert',16)}Exceeds budget by ${money(overBy(p), p.currency)}. Finance can respond here even after approval.</div>` : ''}
      ${commentsHtml(p, 0)}
      <form class="ex-tform">
        ${rp ? `<p class="small" style="margin:0 0 6px">Replying to <b>${esc(userName(rp.by))}</b> <button type="button" class="link" data-cancel>Cancel</button></p>` : ''}
        <div class="field"><label for="ex-tta">${rp ? 'Your reply' : 'Add a comment'}</label><textarea class="textarea" id="ex-tta" rows="3" placeholder="Write a comment…"></textarea></div>
        <div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn btn-outline" data-close>Close</button><button type="submit" class="btn btn-dark">${rp ? 'Post reply' : 'Post comment'}</button></div>
      </form>`;
    OP.qsa('[data-reply]', host).forEach(b => b.onclick = () => { replyTo = +b.dataset.reply; draw(); OP.qs('textarea', host).focus(); });
    OP.qs('[data-cancel]', host)?.addEventListener('click', () => { replyTo = null; draw(); });
    OP.qs('[data-close]', host).onclick = m.close;
    OP.qs('form', host).onsubmit = e => {
      e.preventDefault(); const ta = OP.qs('textarea', host);
      if (!addComment(p, ta.value, replyTo)) { ta.closest('.field').classList.add('err'); ta.focus(); return; }
      OP.toast(replyTo != null ? 'Reply posted' : 'Comment added'); replyTo = null; draw(); changed('payable', p.id);
    };
  };
  draw();
  setTimeout(() => OP.qs('textarea', m.root)?.focus(), 40);
}

/* ---------- approve / reject ---------- */
function approveFlow(p){
  if (!can('expenses.approve')) return OP.toast(NO.approve, 'error');
  const doApprove = (note) => {
    const me = OP.me();
    p.status = 'Approved'; p.approvedBy = me.id; p.approvedAt = OP.fmt.iso(OP.TODAY);
    p.history.push({ at: nowStamp(), by: me.id, text: isOver(p) ? `Approved ${money(overBy(p), p.currency)} above budget` : 'Approved' });
    if (note) addComment(p, note);
    OP.notify({ text:`${p.id} (${p.vendor}, ${money(p.amount, p.currency)}) approved by ${me.name}. Ready to pay.`, href: OP.link('expenses', p.shipmentId) });
    OP.toast(`${p.id} approved — ready to pay`);
    changed('payable', p.id);
  };
  if (!isOver(p)) return doApprove(null);
  const opsNotes = p.comments.filter(c => !FINANCE_ROLES.includes(c.role));
  OP.modal({ title:'Approve above budget?', sub:`${p.id} · ${p.vendor} · ${money(p.amount, p.currency)}`, body:`
    <div class="ex-banner bad" style="margin-bottom:14px">${OP.icon('alert',18)}<div><b>Exceeds budget by ${money(overBy(p), p.currency)}</b><span>Budget ${money(p.budget, p.currency)} · approver level ${esc(doaLevel(p))}</span></div></div>
    ${opsNotes.length ? `<div class="label" style="margin-bottom:6px">Justification from Operations</div><ul class="ex-comments" style="margin-bottom:14px">${opsNotes.map(c => `<li><div class="ex-c-head">${OP.avatar(c.by)}<b>${esc(userName(c.by))}</b><span class="xs muted">${dTime(c.at)}</span></div><p class="ex-c-text">${esc(c.text)}</p></li>`).join('')}</ul>` : '<p class="small red" style="margin:0 0 14px">Operations has not explained this overrun.</p>'}
    <div class="field"><label for="ex-anote">Approval note</label><textarea class="textarea" id="ex-anote" placeholder="Why is this approved above budget?"></textarea><span class="hint">Saved as a Finance comment for audit. Without a note the request stays flagged until someone adds one.</span></div>`,
    actions:[{ label:'Cancel' }, { label:'Approve above budget', kind:'dark', icon:'check', onClick:(close, root) => { const note = OP.qs('#ex-anote', root).value; close(); doApprove(note); } }] });
}
function rejectFlow(p){
  if (!can('expenses.approve')) return OP.toast(NO.approve, 'error');
  OP.modal({ title:'Reject this request', sub:`${p.id} · ${p.vendor} · ${money(p.amount, p.currency)}`, body:`
    <div class="field"><label for="ex-rreason">Reason for rejection <span class="req">*</span></label><textarea class="textarea" id="ex-rreason" required placeholder="Explain why this request is being rejected…"></textarea><span class="err-msg" hidden>A reason is required before this request can be rejected.</span></div>`,
    actions:[{ label:'Cancel' }, { label:'Reject request', kind:'danger', onClick:(close, root) => {
      const ta = OP.qs('#ex-rreason', root), reason = ta.value.trim();
      if (!reason) { ta.closest('.field').classList.add('err'); OP.qs('.err-msg', root).hidden = false; ta.focus(); return false; }
      const me = OP.me();
      p.status = 'Rejected'; p.rejectedBy = me.id; p.rejectedAt = OP.fmt.iso(OP.TODAY); p.rejectReason = reason;
      p.history.push({ at: nowStamp(), by: me.id, text:`Rejected: ${reason}` });
      addComment(p, `Rejected: ${reason}`);
      close();
      OP.notify({ text:`${p.id} (${p.vendor}) was rejected by ${me.name}: ${reason}`, href: OP.link('expenses', p.shipmentId) });
      OP.toast(`${p.id} rejected`);
      changed('payable', p.id);
    } }] });
}

/* ---------- record payment / receipt ---------- */
function mountPayForm(host, rec, onDone){
  const isRc = !!rec.receipts, due = outstanding(rec), cur = rec.currency, sym = OP.curSymbol(cur);
  const allowed = can('expenses.pay');
  host.innerHTML = `<form class="ex-payform" novalidate>
    <div class="seg light ex-kind" role="radiogroup" aria-label="Payment type"><button type="button" class="on" data-kind="Full" role="radio" aria-checked="true">Full payment</button><button type="button" data-kind="Partial" role="radio" aria-checked="false">Partial payment</button></div>
    <div class="form-grid">
      <div class="field"><label for="ex-pamt-${rec.id}">Amount (${sym}) <span class="req">*</span></label><input class="input" type="number" min="1" step="any" id="ex-pamt-${rec.id}" value="${due}" readonly></div>
      <div class="field"><label for="ex-pdate-${rec.id}">Date <span class="req">*</span></label><input class="input" type="date" id="ex-pdate-${rec.id}" value="${OP.fmt.iso(OP.TODAY)}" required></div>
      <div class="field full"><label for="ex-pref-${rec.id}">Bank reference</label><input class="input" id="ex-pref-${rec.id}" placeholder="e.g. GTB-TRF-889120"></div>
    </div>
    <p class="hint small muted ex-phelp">Clears the full outstanding balance of ${money(due, cur)}.</p>
    <button type="submit" class="btn btn-primary ex-block" ${allowed?'':`disabled title="${NO.pay}"`}>${isRc ? 'Record receipt' : 'Record payment'}</button>
  </form>`;
  const f = OP.qs('form', host), amt = OP.qs('input[type=number]', f), help = OP.qs('.ex-phelp', f);
  let kind = 'Full';
  OP.qsa('[data-kind]', f).forEach(b => b.onclick = () => {
    kind = b.dataset.kind;
    OP.qsa('[data-kind]', f).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    amt.closest('.field').classList.remove('err'); help.classList.remove('red');
    if (kind === 'Full') { amt.value = due; amt.readOnly = true; help.textContent = `Clears the full outstanding balance of ${money(due, cur)}.`; }
    else { amt.value = ''; amt.readOnly = false; help.textContent = `Enter the amount ${isRc?'received':'paid'} — up to ${money(due - 1, cur)}.`; amt.focus(); }
  });
  f.onsubmit = e => {
    e.preventDefault();
    if (!can('expenses.pay')) return OP.toast(NO.pay, 'error');
    const a = Number(amt.value), date = OP.qs('input[type=date]', f).value, ref = OP.qs('[id^=ex-pref]', f).value.trim();
    if (!a || a <= 0 || a > due) { amt.closest('.field').classList.add('err'); help.textContent = `Enter an amount between ${sym}1 and ${money(due, cur)}.`; help.classList.add('red'); amt.focus(); return; }
    if (!date) { OP.qs('input[type=date]', f).closest('.field').classList.add('err'); return; }
    const me = OP.me(), k = a >= due ? 'Full' : 'Partial';
    if (isRc) {
      rec.receipts.push({ amount:a, kind:k, at:date, by:me.id, ref });
      OP.toast(`Receipt of ${money(a, cur)} recorded`);
      onDone?.(); changed('receivable', rec.id);
    } else {
      rec.payments.push({ amount:a, kind:k, at:date, by:me.id, ref });
      rec.status = outstanding(rec) === 0 ? 'Paid' : 'Part paid';
      rec.history.push({ at: nowStamp(), by: me.id, text:`${k === 'Full' ? 'Paid in full' : 'Partial payment'} · ${money(a, cur)}` });
      OP.toast(`Payment of ${money(a, cur)} recorded`);
      onDone?.(); changed('payable', rec.id);
    }
  };
}
function payModal(rec){
  if (!can('expenses.pay')) return OP.toast(NO.pay, 'error');
  const isRc = !!rec.receipts, due = outstanding(rec), paid = paidOf(rec);
  const m = OP.modal({ title: isRc ? 'Record a receipt' : 'Record a payment', sub: `${rec.id} · ${isRc ? rec.customer : rec.vendor} · ${paid > 0 ? money(due, rec.currency) + ' remaining of ' + money(rec.amount, rec.currency) : money(rec.amount, rec.currency)}`,
    body: `${!isRc && needsNote(rec) ? `<div class="ex-callout">${OP.icon('alert',16)}Approved ${money(overBy(rec), rec.currency)} over budget with no finance note yet.</div>` : ''}<div class="ex-pm-host"></div>` });
  mountPayForm(OP.qs('.ex-pm-host', m.root), rec, () => m.close());
}

/* ---------- raise payment request (Operations) ---------- */
function openRaise(shipmentId){
  if (!can('expenses.request')) return OP.toast(NO.request, 'error');
  const ships = D.shipments.filter(s => s.status === 'Active');
  const m = OP.modal({ title:'Raise payment request', sub:'Finance approves it before anyone pays the vendor.', size:'wide', sticky:true, body:`
    <form class="form-grid ex-raise" novalidate>
      <div class="field"><label for="ex-r-ship">Shipment <span class="req">*</span></label><select class="select" id="ex-r-ship" name="shipmentId" required>${OP.options(ships.map(s=>({value:s.id,label:`${s.id} · ${s.customer}`})), shipmentId || '', 'Select shipment')}</select><span class="hint">A payable can't exist without a shipment.</span></div>
      <div class="field"><label for="ex-r-vendor">Vendor <span class="req">*</span></label><input class="input" id="ex-r-vendor" name="vendor" list="ex-vendors" required placeholder="Select or type a vendor"><datalist id="ex-vendors">${VENDORS.map(v=>`<option value="${esc(v.name)}">${esc(v.type)}</option>`).join('')}</datalist><span class="hint" id="ex-r-vtype">&nbsp;</span></div>
      <div class="field"><label for="ex-r-cat">Category <span class="req">*</span></label><select class="select" id="ex-r-cat" name="category" required>${OP.options(CATEGORIES, '', 'Select category')}</select></div>
      <div class="field"><label for="ex-r-qty">Quantity</label><input class="input" type="number" min="1" id="ex-r-qty" name="qty" value="1"></div>
      <div class="field"><label for="ex-r-cur">Currency</label><select class="select" id="ex-r-cur" name="currency">${OP.options(['NGN','USD'], 'NGN')}</select></div>
      <div class="field"><label for="ex-r-amt">Invoice amount <span class="req">*</span></label><input class="input" type="number" min="1" step="any" id="ex-r-amt" name="amount" required placeholder="0"></div>
      <div class="field"><label for="ex-r-bud">Budgeted amount <span class="req">*</span></label><input class="input" type="number" min="0" step="any" id="ex-r-bud" name="budget" required placeholder="From the cost of job"><span class="hint">Budget line for this cost on the shipment.</span></div>
      <div class="field"><label for="ex-r-sell">Sell price</label><input class="input" type="number" min="0" step="any" id="ex-r-sell" name="sell" placeholder="What the customer is charged"></div>
      <div class="full ex-r-check" id="ex-r-check"></div>
      <div class="field full"><label for="ex-r-purpose">Purpose <span class="req">*</span></label><textarea class="textarea" id="ex-r-purpose" name="purpose" required placeholder="What is this payment for?"></textarea></div>
      <div class="field full" id="ex-r-justf" hidden><label for="ex-r-just">Why is this over budget? <span class="req">*</span></label><textarea class="textarea" id="ex-r-just" name="justification" placeholder="Explain the overrun for the approver, e.g. storage after a berthing delay."></textarea><span class="hint">Over-budget requests need a justification. It is posted as the first comment.</span></div>
      <div class="field full"><label for="ex-r-file">Vendor invoice</label><input class="input ex-file-in" type="file" id="ex-r-file" accept=".pdf,.png,.jpg,.jpeg"><span class="hint">PDF or image. Stays on this device in the prototype.</span></div>
    </form>`,
    actions:[{ label:'Cancel' }, { label:'Submit for approval', kind:'dark', icon:'send', onClick:(close, root) => submit(root, close) }] });
  const root = m.root, $ = s => OP.qs(s, root);
  const check = () => {
    const amt = Number($('#ex-r-amt').value), bud = $('#ex-r-bud').value === '' ? null : Number($('#ex-r-bud').value), cur = $('#ex-r-cur').value;
    const over = amt > 0 && bud != null && amt > bud;
    $('#ex-r-justf').hidden = !over; $('#ex-r-just').required = over;
    $('#ex-r-check').innerHTML = amt > 0 && bud != null ? (over ? `<div class="ex-banner bad">${OP.icon('alert',18)}<div><b>Exceeds budget by ${money(amt - bud, cur)}</b><span>Finance will see your justification before approving. Approver level: ${doaLevel({amount:amt,currency:cur})}.</span></div></div>` : `<div class="ex-banner ok">${OP.icon('check',18)}<div><b>Within budget</b><span>No justification needed. Approver level: ${doaLevel({amount:amt,currency:cur})}.</span></div></div>`) : '';
  };
  ['#ex-r-amt','#ex-r-bud','#ex-r-cur'].forEach(s => $(s).addEventListener('input', check));
  $('#ex-r-vendor').addEventListener('input', e => { const t = VENDORS.find(v => v.name === e.target.value); $('#ex-r-vtype').textContent = t ? t.type : e.target.value ? 'New vendor' : ' '; });
  function submit(root, close){
    check();
    if (!OP.validate(root)) return false;
    const fd = OP.formData(root), me = OP.me();
    const yymm = OP.fmt.iso(OP.TODAY).slice(2,7).replace('-','-');
    const n = D.payables.filter(p => p.id.startsWith('PO-' + yymm)).reduce((mx,p) => Math.max(mx, +p.id.slice(-3)), 0) + 1;
    const file = $('#ex-r-file').files?.[0]?.name || null;
    const p = { id:`PO-${yymm}-${String(n).padStart(3,'0')}`, shipmentId: fd.shipmentId, vendor: fd.vendor, vendorType: vendorType(fd.vendor), category: fd.category, currency: fd.currency,
      amount: Number(fd.amount), budget: Number(fd.budget), sell: fd.sell === '' ? Number(fd.amount) : Number(fd.sell), status:'Awaiting approval', raisedBy: me.id, raisedAt: OP.fmt.iso(OP.TODAY),
      qty: Number(fd.qty) || 1, purpose: fd.purpose, attachment: file, approvedBy:null, approvedAt:null, rejectedBy:null, rejectedAt:null, rejectReason:null, payments:[], comments:[], history:[{ at: nowStamp(), by: me.id, text:'Raised by ' + me.role }] };
    if (isOver(p)) addComment(p, fd.justification);
    D.payables.unshift(p);
    close();
    OP.notify({ text:`${p.id} (${p.vendor}, ${money(p.amount, p.currency)}) needs approval${isOver(p) ? ` — ${money(overBy(p), p.currency)} over budget` : ''}.`, href: OP.link('expenses', p.shipmentId) });
    OP.toast(`${p.id} sent to Finance for approval`);
    st.tab = 'pending';
    changed('payable', p.id);
  }
}

/* ---------- CSV export ---------- */
function exportCsv(){
  const isP = st.view === 'payables';
  const rows = isP ? [['PO #','Vendor','Vendor type','Category','Shipment #','Customer','Currency','Amount','Budget','Sell price','Status','Paid','Outstanding','Raised by','Raised on']]
    .concat(filteredPayables().map(p => [p.id,p.vendor,p.vendorType,p.category,p.shipmentId,OP.shipment(p.shipmentId)?.customer,p.currency,p.amount,p.budget,p.sell,p.status,paidOf(p),outstanding(p),userName(p.raisedBy),p.raisedAt]))
    : [['Invoice #','Customer','Shipment #','Currency','Amount','Received','Issued','Due','Status']].concat(filteredReceivables().map(r => [r.id,r.customer,r.shipmentId,r.currency,r.amount,paidOf(r),r.issuedAt,r.dueAt,rcStatus(r)]));
  const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(',')).join('\n');
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type:'text/csv' })); a.download = `${isP?'payables':'receivables'}-${OP.fmt.iso(OP.TODAY)}.csv`;
    document.body.append(a); a.click(); a.remove();
    OP.toast(`Exported ${rows.length - 1} ${isP ? 'payment requests' : 'invoices'}`);
  } catch(e) { OP.toast('Export is not available in this browser', 'error'); }
}

/* ---------- register module ---------- */
function render(el, parts){
  const id = parts && parts[0];
  if (id && OP.shipment(id)) {
    if (lastShip !== id) { st.sq = ''; st.sstatus = ''; st.sub = 'payable'; lastShip = id; }
    return renderShipment(el, id);
  }
  lastShip = null;
  renderRegister(el);
}
OP.register('expenses', {
  title: 'Expense & Payables', icon: 'money',
  badge: () => D.payables.filter(p => p.status === 'Awaiting approval').length || null,
  render,
});
OP.on('user', () => OP._renderRail?.());
})();
