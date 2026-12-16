/* ==========================================================================
   CRM module — pipeline board/list, deal page, companies, contacts,
   activity log and Finance customer reviews (qualified-stage gate).
   Ported from "OnePort CRM Deals" + "Pipeline & Deals" prototypes.
   Routes: #crm  #crm--deal--<id>  #crm--companies  #crm--company--<id>
           #crm--contacts   (#crm--activity redirects to #crm)
   Customer Profiles (Finance review) is rendered by the Finance module via
   OP.crm.renderCustomerProfiles(el, parts) on #finance--customers[--review--<dealId>|--docs--<companyId>].
   Old CRM finance routes redirect there.
   ========================================================================== */
(function () {
const D = OP.data, E = OP.esc;

/* ======================= constants ======================= */
const STAGES = [
  { key: 'prospect', label: 'Prospect' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'quote', label: 'Quote Issued' },
  { key: 'closed', label: 'Closed' },
];
const stageLabel = k => (STAGES.find(s => s.key === k) || {}).label || k;
const CLASSES = ['SME', 'Growth', 'Enterprise'];
/* OnePort products = the Service Workbook's Tier 1 products */
const PRODUCTS = ['OneExport', 'OneImport', 'FreightSaver', 'VAAS', 'Auto Import'];
const ACT_PRODUCTS = [...PRODUCTS, 'Other'];
const MEETING_TYPES = ['Call', 'In-Person Meeting', 'Email', 'TBD'];
const ACT_STATUS = { scheduled: ['Scheduled', 'blue'], completed: ['Completed', 'green'], cancelled: ['Cancelled', 'grey'] };
const MANAGER_ROLES = ['Sales Manager', 'Super Admin'];
const SOURCES = ['Referral', 'Win-back', 'Outreach', 'Inbound'];

/* Payment terms (checklist section A) */
const TERMS = {   /* payment term Sales picks for the deal (keys kept for stored reviews) */
  new: { t: 'Full Payment', d: 'Full payment before service starts' },
  adv: { t: 'Advance Payment', d: 'Minimum 90% paid upfront before service' },
  credit: { t: 'Credit Deal', d: 'Service first, invoice paid within an agreed credit period' },
};
/* Payment basis Sales requests (CRM stage moves v3 §2) = the customer tiers in Appendix A.
   Each maps to the document set Finance needs (kept on the review as r.terms). */
const BASIS = [
  ['trial', 'Trial', 'Pays at booking (proforma).'],
  ['basic', 'Basic', 'Pays on arrival, before documents release.'],
  ['prime', 'Prime', 'Pays within 7 days of document release.'],
  ['fsf', 'FreightSaver Finance', 'Pays later through a financing partner.'],
];
const BASIS_DOCS = { trial: 'new', basic: 'adv', prime: 'credit', fsf: 'new' };
const OLD_TERMS_BASIS = { new: 'trial', adv: 'basic', credit: 'prime' };
const basisName = v => (BASIS.find(b => b[0] === v) || [])[1] || '';
const basisOf = r => r ? (r.basis || OLD_TERMS_BASIS[r.terms] || null) : null;
const CLS_LABEL = { new: 'New customer · Cash Before Service', adv: 'Existing Advance Payment customer · min. 90% upfront', credit: 'Credit customer · approved credit terms' };
const KYC_SECTIONS = [
  { t: 'Customer classification', h: 'A. Customer classification', hint: 'Tick one', q: [{ id: 'cls', one: 1, opts: [
    { v: 'new', b: 'New customer:', t: 'Cash Before Service (full payment before service)' },
    { v: 'adv', b: 'Existing Advance Payment customer:', t: 'minimum 90% paid upfront before service' },
    { v: 'credit', b: 'Credit customer:', t: 'credit assessment completed and formal approval obtained from Internal Control or written approval from the CEO' },
  ] }] },
  { t: 'Onboarding requirements', h: 'B. Onboarding requirements', hint: 'Tick all', q: [{ id: 'onb', all: 1, opts: [
    { v: 'framework', t: 'Proposed payment terms align with the approved payment framework' },
    { v: 'wc', t: 'Finance has reviewed working capital and cash-flow impact' },
    { v: 'dd', t: 'Internal Control has completed customer due diligence and credit assessment (credit customers only)', creditOnly: 1 },
    { v: 'deviation', t: 'Any deviation from standard terms identified and escalated for CEO approval' },
    { v: 'documented', t: 'Payment terms documented, approved and shared with all relevant stakeholders' },
  ] }] },
  { t: 'Clearance', h: 'C. Clearance', q: [{ id: 'clr', all: 1, opts: [{ v: 'clear', t: 'All applicable boxes above are ticked. Service may proceed.' }] }] },
];
const KYC_Q = KYC_SECTIONS.flatMap(s => s.q);
const FIN_STEPS = [1, 2];
const DOCS = {
  new: [{ id: 'cac', t: 'Certificate of Incorporation (CAC)' }, { id: 'tax', t: 'Tax Clearance Certificate' }, { id: 'addr', t: 'Proof of Business Address' }],
  adv: [{ id: 'app', t: 'Completed Credit Application Form' }, { id: 'cac', t: 'Certificate of Incorporation (CAC)' }, { id: 'tax', t: 'Tax Clearance Certificate' }, { id: 'addr', t: 'Proof of Business Address' }],
  credit: [{ id: 'app', t: 'Completed and signed Credit Application Form' }, { id: 'cac', t: 'Certificate of Incorporation (CAC)' }, { id: 'tax', t: 'Tax Clearance Certificate' },
    { id: 'addr', t: 'Proof of Business Address' }, { id: 'ins', t: 'Insurance Certificate' }, { id: 'trade', t: 'Trade Transaction Records' }],
};
const FINANCE_MAIL = 'finance@oneport365.com';

/* ======================= seed data (added at load) ======================= */
const PROFILE = {
  'c-manuchar': { rc: 'RC 905512', tin: '10394471-0001', address: 'Plot 7, Block J, Isolo Industrial Estate, Lagos', web: 'manuchar.example', email: 'info@manuchar.example' },
  'c-chevron': { rc: 'RC 6135', tin: '00218765-0001', address: '2 Chevron Drive, Lekki Peninsula, Lagos', web: 'chevron.example', email: 'logistics@chevron.example' },
  'c-fasttrack': { rc: 'RC 1482093', tin: '22841937-0001', address: '14 Creek Road, Apapa, Lagos', web: 'fasttrackexport.example', email: 'hello@fasttrackexport.example' },
  'c-fuad': { rc: 'RC 1690221', tin: '24410098-0001', address: '22 Oba Akran Avenue, Ikeja, Lagos', email: 'procurement@fuadplc.example' },
  'c-ugwu': { rc: 'BN 3301872', address: '5 Ogui Road, Enugu', email: 'orders@ugwu.example' },
  'c-brians': { rc: 'RC 1820554', address: '41 Wharf Road, Apapa, Lagos', email: 'ops@brianslogistics.example' },
  'c-unilever': { rc: 'RC 113', tin: '00011782-0001', address: '1 Billingsway Road, Oregun, Lagos', web: 'unilever.example' },
  'c-dangote': { rc: 'RC 71242', address: 'Union Marble House, 1 Alfred Rewane Road, Ikoyi, Lagos', web: 'dangote.example' },
};
D.companies.forEach(c => Object.assign(c, PROFILE[c.id] || {}));
/* lead source: seed only where missing (deterministic from the deal id) */
D.deals.forEach(d => { if (!d.source) { let h = 0; for (const ch of d.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; d.source = SOURCES[h % SOURCES.length]; } });

const doc = (name, size) => ({ name, size, type: 'application/pdf' });
const MANUCHAR_DOCS = { app: doc('Manuchar_credit_application_signed.pdf', 412000), cac: doc('Manuchar_CAC_certificate.pdf', 238000), tax: doc('Manuchar_TCC_2026.pdf', 190000), addr: doc('Manuchar_utility_bill_Oct2026.pdf', 321000) };
const CHEVRON_DOCS = { app: doc('Chevron_credit_application_signed.pdf', 524000), cac: doc('Chevron_Nigeria_CAC.pdf', 301000), tax: doc('Chevron_TCC_2026.pdf', 214000),
  addr: doc('Chevron_Lekki_office_lease.pdf', 876000), ins: doc('Chevron_marine_cargo_insurance.pdf', 398000), trade: doc('Chevron_trade_records_2025-2026.pdf', 1460000) };
const FUAD_DOCS = { cac: doc('Fuad_plc_CAC.pdf', 255000), tax: doc('Fuad_plc_TCC_2026.pdf', 176000), addr: doc('Fuad_plc_tenancy_agreement.pdf', 640000) };
const UGWU_DOCS = { app: doc('Ugwu_credit_application.pdf', 301000), cac: doc('Ugwu_business_name_cert.pdf', 188000), tax: doc('Ugwu_TCC_2026.pdf', 166000), addr: doc('Ugwu_utility_bill_Nov2026.pdf', 284000) };
const FT_DOCS = { app: doc('FastTrack_credit_application.pdf', 350000), cac: doc('FastTrack_CAC.pdf', 220000), tax: doc('FastTrack_TCC_2025.pdf', 171000), addr: doc('FastTrack_utility_bill.pdf', 298000) };
const BRIAN_DOCS = { cac: doc('Brians_logistics_CAC.pdf', 205000), tax: doc('Brians_logistics_TCC.pdf', 158000), addr: doc('Brians_logistics_lease.pdf', 512000) };
const kycDone = (cls) => ({ cls: [cls], onb: ['framework', 'wc', ...(cls === 'credit' ? ['dd'] : []), 'deviation', 'documented'], clr: ['clear'] });

D.financeReviews = D.financeReviews || {
  'OP-2611-0016': { status: 'cleared', a: kycDone('adv'), sentBy: 'u-ka', sentAt: '2026-11-04T11:40', from: 'Contacted', terms: 'adv', termsNote: '90% upfront, balance on delivery', docs: MANUCHAR_DOCS,
    reviewedBy: 'u-fa', reviewedAt: '2026-11-04T16:05', finComment: 'Advance terms confirmed. Collect the 90% before the NAFDAC permit is filed.', openedBy: 'u-fa', openedAt: '2026-11-04T13:10', used: true, mailedTo: FINANCE_MAIL },
  'OP-2611-0017': { status: 'cleared', a: kycDone('adv'), sentBy: 'u-ka', sentAt: '2026-11-04T10:20', from: 'Prospect', terms: 'adv', docs: MANUCHAR_DOCS,
    reviewedBy: 'u-fa', reviewedAt: '2026-11-04T14:55', openedBy: 'u-fa', openedAt: '2026-11-04T12:30', used: true, mailedTo: FINANCE_MAIL },
  'OP-2610-0011': { status: 'pending', sentBy: 'u-go', sentAt: '2026-11-11T09:05', from: 'Contacted', terms: 'credit', termsNote: '30 days from invoice', docs: CHEVRON_DOCS, mailedTo: FINANCE_MAIL,
    note: 'Customer procurement policy only allows 30-day credit. Needs Internal Control credit assessment.', openedBy: 'u-to', openedAt: '2026-11-12T10:20' },
  'OP-2611-0018': { status: 'pending', sentBy: 'u-ku', sentAt: '2026-11-27T15:40', from: 'Prospect', terms: 'new', docs: BRIAN_DOCS, mailedTo: FINANCE_MAIL, note: 'First haulage job for this customer. Happy to pay upfront.' },
  'OP-2611-0028': { status: 'cleared', a: kycDone('new'), sentBy: 'u-ft', sentAt: '2026-11-27T14:10', from: 'Contacted', terms: 'new', docs: FUAD_DOCS, mailedTo: FINANCE_MAIL,
    reviewedBy: 'u-fa', reviewedAt: '2026-11-28T09:00', openedBy: 'u-fa', openedAt: '2026-11-28T08:40', used: false, finComment: 'Cash Before Service. Invoice in full before the booking is confirmed.' },
  'OP-2611-0026': { status: 'cleared', a: kycDone('adv'), sentBy: 'u-ku', sentAt: '2026-11-21T10:00', from: 'Contacted', terms: 'adv', docs: UGWU_DOCS, mailedTo: FINANCE_MAIL,
    reviewedBy: 'u-to', reviewedAt: '2026-11-22T12:30', openedBy: 'u-to', openedAt: '2026-11-22T11:05', used: false },
  'OP-2611-0019': { status: 'returned', sentBy: 'u-se', sentAt: '2026-11-07T09:30', from: 'Contacted', terms: 'adv', docs: FT_DOCS, mailedTo: FINANCE_MAIL,
    openedBy: 'u-fa', openedAt: '2026-11-07T13:00', reviewedBy: 'u-fa', reviewedAt: '2026-11-07T15:20', comment: 'The tax clearance certificate is from 2025. Upload the 2026 TCC and send again.' },
};
let REV = D.financeReviews;

D.dealHistory = D.dealHistory || {
  'OP-2610-0011': [
    { t: 'Finance opened the customer profile for review', by: 'u-to', at: '2026-11-12T10:20', tag: 'Under review' },
    { t: 'Customer profile emailed to Finance for review', by: 'u-go', at: '2026-11-11T09:05', tag: 'Finance review', comment: 'Requested: Credit terms · 30 days from invoice' },
    { t: 'Moved deal from Prospect to Contacted', by: 'u-go', at: '2026-10-09T10:00', tag: 'Contacted' },
  ],
  'OP-2611-0016': [
    { t: 'RFQ-26-11-015 generated from this deal', by: 'u-ka', at: '2026-11-05T11:20', tag: 'RFQ', tagCls: 'link', comment: 'Ocean Freight FCL · Aarhus → Apapa' },
    { t: 'Moved deal from Contacted to Qualified', by: 'u-ka', at: '2026-11-04T16:10', tag: 'Qualified' },
    { t: 'Finance cleared the payment terms checklist', by: 'u-fa', at: '2026-11-04T16:05', tag: 'Cleared', tagCls: 'won', comment: 'Existing Advance Payment customer: minimum 90% upfront. Sales notified: ready to move to Qualified.' },
    { t: 'Customer profile emailed to Finance for review', by: 'u-ka', at: '2026-11-04T11:40', tag: 'Finance review' },
    { t: 'Moved deal from Prospect to Contacted', by: 'u-ka', at: '2026-11-03T12:30', tag: 'Contacted' },
  ],
  'OP-2611-0017': [
    { t: 'Moved deal from Qualified to Quote Issued', by: 'u-ka', at: '2026-11-06T10:12', tag: 'Quote Issued', comment: 'Quote sent to Ekene. Valid for 7 days.' },
    { t: 'Moved deal from Prospect to Qualified', by: 'u-ka', at: '2026-11-04T15:00', tag: 'Qualified' },
    { t: 'Finance cleared the payment terms checklist', by: 'u-fa', at: '2026-11-04T14:55', tag: 'Cleared', tagCls: 'won', comment: 'Existing Advance Payment customer: minimum 90% upfront. Sales notified: ready to move to Qualified.' },
    { t: 'Customer profile emailed to Finance for review', by: 'u-ka', at: '2026-11-04T10:20', tag: 'Finance review' },
  ],
  'OP-2611-0028': [
    { t: 'Finance cleared the payment terms checklist', by: 'u-fa', at: '2026-11-28T09:00', tag: 'Cleared', tagCls: 'won', comment: 'Cash Before Service. Invoice in full before the booking is confirmed.' },
    { t: 'Finance opened the customer profile for review', by: 'u-fa', at: '2026-11-28T08:40', tag: 'Under review' },
    { t: 'Customer profile emailed to Finance for review', by: 'u-ft', at: '2026-11-27T14:10', tag: 'Finance review', comment: 'Classification: New customer · Cash Before Service · 3 documents' },
    { t: 'Moved deal from Prospect to Contacted', by: 'u-ft', at: '2026-11-27T11:00', tag: 'Contacted' },
  ],
  'OP-2611-0019': [
    { t: 'Finance disqualified the customer', by: 'u-fa', at: '2026-11-07T15:20', tag: 'Disqualified', tagCls: 'bad', comment: 'The tax clearance certificate is from 2025. Upload the 2026 TCC and send again.' },
    { t: 'Customer profile emailed to Finance for review', by: 'u-se', at: '2026-11-07T09:30', tag: 'Finance review' },
  ],
};
let HIST = D.dealHistory;
/* Core may restore OP.data from a snapshot; re-point at the live objects (no other derived caches are kept). */
OP.on('data', e => { if (e && e.type === 'restore') { REV = D.financeReviews = D.financeReviews || {}; HIST = D.dealHistory = D.dealHistory || {}; D.activities = D.activities || []; } });
D.deals.filter(x => x.stage === 'closed' && !HIST[x.id]).forEach(x => {
  HIST[x.id] = [{ t: `Deal marked ${x.outcome === 'won' ? 'Won' : 'Lost'}`, by: x.ownerId, at: (x.closedAt || x.created) + 'T10:00', tag: x.outcome === 'won' ? 'Won' : 'Lost', tagCls: x.outcome === 'won' ? 'won' : 'bad',
    comment: x.outcome === 'lost' ? [x.lostReason, x.lostNote].filter(Boolean).join(' · ') : undefined }];
});

const A = (id, dealId, meetingType, status, date, time, subject, description, extra = {}) => {
  const d = dealId && D.deals.find(x => x.id === dealId);
  return { id, dealId: dealId || null, companyId: d ? d.companyId : extra.companyId, ownerId: d ? d.ownerId : extra.ownerId, meetingType, status, date, time: time || '',
    subject, description, product: extra.product || (d && d.product) || '', note: extra.note || '', duration: extra.duration || '', location: extra.location || '', priority: extra.priority || 'medium' };
};
D.activities = D.activities || [
  A('act-1', 'OP-2611-0016', 'Call', 'completed', '2026-11-03', '10:00', 'Call with Ekene Abiaziem', 'Discussed the Aarhus → Apapa chemical import and the NAFDAC permit timeline.', { duration: 25, note: 'Customer wants the permit cleared before the vessel sails.' }),
  A('act-2', 'OP-2611-0016', 'In-Person Meeting', 'scheduled', '2026-12-02', '11:30', 'Meeting with Ekene Abiaziem', 'Walk through the draft quote and the advance payment schedule.', { location: 'Manuchar office, Isolo', priority: 'high' }),
  A('act-3', 'OP-2611-0028', 'Email', 'completed', '2026-11-27', '', 'Email to Fuad Bello', 'Received the last three supplier invoices and confirmed 2 × 40 HC a month from Ningbo.'),
  A('act-4', 'OP-2611-0028', 'Call', 'scheduled', '2026-11-30', '14:00', 'Call with Fuad Bello', 'Confirm cargo ready date and payment before booking.', { duration: 20 }),
  A('act-5', 'OP-2610-0011', 'In-Person Meeting', 'completed', '2026-10-20', '10:00', 'Meeting with Daniel Ekong', 'Site visit at Onne to inspect the breakbulk lots and lifting points.', { location: 'Onne port, Rivers', note: 'Needs a heavy-lift survey before quoting.' }),
  A('act-6', 'OP-2610-0011', 'Call', 'scheduled', '2026-12-01', '09:00', 'Call with Daniel Ekong', 'Update on the credit assessment with Finance.', { priority: 'high', duration: 15 }),
  A('act-7', 'OP-2611-0019', 'Email', 'completed', '2026-11-07', '', 'Email to Grace Kelmo', 'Asked for the 2026 tax clearance certificate Finance needs.'),
  A('act-8', 'OP-2611-0029', 'Call', 'scheduled', '2026-11-29', '10:30', 'Call with Tobi Ajayi', 'Qualify volumes and lanes for the new ocean freight enquiry.', { duration: 30 }),
  A('act-9', 'OP-2611-0024', 'TBD', 'scheduled', '2026-12-03', '', 'Note — Mufc', 'Waiting on the customer to share haulage destinations.'),
  A('act-10', 'OP-2611-0022', 'Call', 'completed', '2026-11-25', '16:30', 'Call with Kimberly Eze', 'Customer confirmed they went with a cheaper NVOCC.', { note: 'Asked to stay in touch for Q1 shipments.' }),
  A('act-11', 'OP-2611-0021', 'Email', 'completed', '2026-11-24', '', 'Email to Bill Ahmed', 'Sent the signed haulage order and the first truck schedule.'),
  A('act-12', 'OP-2611-0020', 'Call', 'completed', '2026-11-18', '11:15', 'Call with Brian Okafor', 'Walked through the customs clearance quote line by line.', { duration: 15 }),
  A('act-13', 'OP-2609-0007', 'Call', 'cancelled', '2026-11-10', '15:00', 'Call with Kunle Adebayo', 'Follow-up on the Antwerp quote.', { note: 'No answer. Try again next week.' }),
  A('act-14', 'OP-2611-0027', 'In-Person Meeting', 'completed', '2026-11-26', '13:00', 'Meeting with Nnenna Ugwu', 'Agreed the London → Lagos air freight scope: 14 cartons, 410 kg.', { location: 'Customer showroom, Enugu' }),
  A('act-15', 'OP-2607-0001', 'In-Person Meeting', 'completed', '2026-11-12', '10:00', 'Meeting with Adaeze Nwankwo', 'Quarterly business review. Discussed adding a second lane from Ningbo.', { location: 'Unilever, Oregun' }),
  A('act-16', null, 'Call', 'scheduled', '2026-12-04', '09:30', 'Call with Chinedu Okafor', 'Introduce air freight for urgent plant spares.', { companyId: 'c-dangote', ownerId: 'u-ka', product: 'Air freight' }),
  A('act-17', 'OP-2610-0014', 'Call', 'cancelled', '2026-11-02', '12:00', 'Call with Sani Musa', 'Rate follow-up for the Jebel Ali sesame programme.', { note: 'RFQ expired. Customer paused the programme.' }),
];

/* ======================= helpers ======================= */
const pad = n => String(n).padStart(2, '0');
const nowIso = () => { const n = new Date(); return OP.fmt.iso(OP.TODAY) + 'T' + pad(n.getHours()) + ':' + pad(n.getMinutes()); };
const money = n => OP.fmt.money(Math.round(n || 0), 'USD');
const amtHtml = n => n ? money(n) : '<span class="muted">Not specified</span>';
const uname = id => (OP.user(id) || {}).name || 'OnePort365 system';
const coOf = x => OP.company(x.companyId) || {};
const ctOf = x => OP.contact(x.contactId) || {};
const when = (at, by) => `${by ? E(uname(by)) + ' · ' : ''}${OP.fmt.dateTime(at)}`;
const fileSize = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const isOpen = x => x.stage !== 'closed';
const stageName = x => x.stage === 'closed' ? (x.outcome === 'won' ? 'Won' : 'Lost') : stageLabel(x.stage);
const hist = id => (HIST[id] = HIST[id] || []);
function addHistory(id, ev) { hist(id).unshift(Object.assign({ at: nowIso(), by: D.currentUserId }, ev)); }
const readyForQ = id => { const r = REV[id]; return !!r && r.status === 'cleared' && !r.used; };
const LATER = ['qualified', 'quote', 'won'];
/* Finance gate: only a forward move from Prospect/Contacted to Qualified or beyond, and only if Finance has never cleared this deal */
const isBack = (x, target) => { const o = STAGES.map(s => s.key); return o.indexOf(target) > -1 && o.indexOf(target) < o.indexOf(x.stage); };
function needsKyc(x, target) {
  if ((REV[x.id] || {}).status === 'cleared') return false;   /* Finance approval is final for the deal */
  if (isBack(x, target)) return false;                         /* moving back is always allowed (§6) */
  if (target === 'qualified') return (x.stage !== 'qualified') && !readyForQ(x.id);
  return LATER.includes(target) && (REV[x.id] || {}).status !== 'cleared' && ['prospect', 'contacted'].includes(x.stage);
}
const has = (a, id, v) => ((a || {})[id] || []).includes(v);
const isCredit = a => has(a, 'cls', 'credit');
/* Finance-level classification (Section A): the customer's tier */
const TIERS = [['trial', 'Trial', 'First booking.'], ['basic', 'Basic', '3 months of on-time payment.'], ['prime', 'Prime', '6 months of on-time payment and a Finance credit check.'], ['fsf', 'FreightSaver Finance', 'Pays later through a financing partner.']];
const tierName = v => (TIERS.find(t => t[0] === v) || [])[1] || '';
const ctypeOf = (x, r) => (r && r.customerType ? r.customerType : customerType(x).key) === 'existing' ? 'Existing customer' : 'New customer';
const clsLine = (x, r) => [ctypeOf(x, r), r && r.a && r.a.tier ? `${tierName(r.a.tier)} tier` : (basisOf(r) ? `${basisName(basisOf(r))} requested` : '')].filter(Boolean).join(' · ');
const optText = o => o.b ? `<b>${E(o.b)}</b> ${E(o.t)}` : E(o.t).replace('(credit customers only)', '<i>(credit customers only)</i>');
const canEdit = () => OP.can('crm.edit');
const canFin = () => OP.can('crm.finance');
const inFinance = () => ((OP.me && OP.me()) || {}).dept === 'Finance';   /* Finance review tab + list: Finance department only */
const canReassign = x => canEdit() && (x.ownerId === D.currentUserId || MANAGER_ROLES.includes((OP.me() || {}).role));
function gate(ok, why) { return ok ? '' : ` aria-disabled="true" title="${E(why)}" data-why="${E(why)}"`; }
const salesUsers = () => D.users.filter(u => u.status === 'Active' && (/Sales/.test(u.role) || D.deals.some(d => d.ownerId === u.id)));
const dealOwners = () => D.users.filter(u => D.deals.some(d => d.ownerId === u.id));
const emitDeal = id => OP.emit('data', { type: 'deal', id });
OP.on('data', () => { if (OP._renderRail) OP._renderRail(); });
const CP_HOME = '#crm--finance';
const cpLink = (...p) => OP.link('crm', 'finance', ...p);
const pendingCount = () => Object.entries(REV).filter(([id, r]) => r.status === 'pending' && OP.deal(id)).length;

/* chips */
const clsChip = c => `<span class="crm-cls crm-cls-${E(c)}">${E(c)}</span>`;
function reviewPill(id) {
  const r = REV[id], x = OP.deal(id);
  if (!r || !x || !isOpen(x)) return '';
  if (r.status === 'pending') return '<span class="crm-pill crm-pill-warn">Requested</span>';
  if (r.status === 'returned') return '<span class="crm-pill crm-pill-bad">Disqualified</span>';
  if (r.status === 'info') return '<span class="crm-pill crm-pill-warn">More info</span>';
  if (readyForQ(id)) return `<span class="crm-pill crm-pill-ok">${OP.icon('check', 12, 2.4)} Cleared</span>`;
  return '';
}
function stageChip(x) {
  if (x.outcome === 'won') return OP.chip('Won', 'green', 'check');
  if (x.outcome === 'lost') return OP.chip('Lost', 'red', 'x');
  return OP.chip(stageLabel(x.stage), 'grey');
}
const RFQ_KIND = { New: 'blue', Pricing: 'gold', Quoted: 'dark', Expired: 'red', Cancelled: 'grey' };
const Q_KIND = { Draft: 'grey', Ready: 'green', Sent: 'blue', Accepted: 'lime', Declined: 'red', Expired: 'red' };
const SH_KIND = { Active: 'blue', Completed: 'green', Cancelled: 'grey' };
function finChip(st) {
  const k = { Approved: 'green', 'Pending review': 'gold', Declined: 'red', 'Not reviewed': 'grey' }[st] || 'grey';
  return OP.chip(st || 'Not reviewed', k);
}
function revStatusChip(r) {
  if (r.status === 'cleared') return OP.chip('Cleared', 'green', 'check');
  if (r.status === 'returned') return OP.chip('Disqualified', 'red');
  if (r.status === 'info') return OP.chip('Need more info', 'gold', 'alert');
  return OP.chip(r.openedAt ? 'Under review' : 'Awaiting review', 'gold');
}

/* linked records (RFQ → quote → shipment) */
function dealRfqs(x) { const ids = new Set(x.rfqIds || []); (D.rfqs || []).forEach(r => { if (r.dealId === x.id) ids.add(r.id); }); return [...ids].map(OP.rfq).filter(Boolean); }
function dealQuotes(x) { const ids = new Set(x.quoteIds || []); (D.quotes || []).forEach(q => { if (q.dealId === x.id) ids.add(q.id); }); dealRfqs(x).forEach(r => (r.quoteIds || []).forEach(i => ids.add(i))); return [...ids].map(OP.quote).filter(Boolean); }
function dealShipments(x) { const ids = new Set(x.shipmentIds || []); (D.shipments || []).forEach(s => { if (s.dealId === x.id) ids.add(s.id); }); return [...ids].map(OP.shipment).filter(Boolean); }
const qTotal = q => D.quoteTotal ? D.quoteTotal(q) : 0;

/* customer documents across all deals of a company (latest upload of each document wins) */
function companyDocs(companyId) {
  const out = {}; let cls = null, last = '';
  const deals = [];
  Object.entries(REV).forEach(([id, r]) => {
    const x = OP.deal(id); if (!x || x.companyId !== companyId || !r.docs) return;
    deals.push(id);
    if (r.sentAt >= last) { last = r.sentAt; cls = r.terms; }
    const titles = DOCS[r.terms] || [];
    Object.entries(r.docs).forEach(([did, f]) => {
      if (!f) return;
      const src = f.onFile ? { dealId: f.dealId, at: f.at, by: f.by } : { dealId: id, at: r.sentAt, by: r.sentBy };
      const prev = out[did];
      const t = (titles.find(o => o.id === did) || {}).t || (prev && prev.t) || did;
      if (!prev || src.at > prev.at) out[did] = Object.assign({}, f, { onFile: false, did, t }, src);
    });
  });
  return { docs: Object.values(out), cls, last, deals };
}

/* ======================= stage moves ======================= */
function applyStage(x, target, comment) {
  const before = stageName(x);
  if (target === 'won' || target === 'lost') {
    x.stage = 'closed'; x.outcome = target; x.closedAt = OP.fmt.iso(OP.TODAY);
    if ((REV[x.id] || {}).status === 'pending') REV[x.id].status = 'withdrawn';
    addHistory(x.id, { t: `Deal marked ${target === 'won' ? 'Won' : 'Lost'}`, tag: target === 'won' ? 'Won' : 'Lost', tagCls: target === 'won' ? 'won' : 'bad', comment });
  } else {
    x.stage = target; delete x.outcome; delete x.lostReason; delete x.lostNote; delete x.closedAt;
    if (target === 'qualified' && readyForQ(x.id)) REV[x.id].used = true;
    addHistory(x.id, { t: `Moved deal from ${before} to ${stageLabel(target)}`, tag: stageLabel(target), comment });
  }
  x.readyForQualified = readyForQ(x.id);
  emitDeal(x.id);
}
const fromTo = (x, toLabel) => `<div class="crm-fromto"><span class="crm-ft-lbl">From</span>${stageChip(x)}${OP.icon('arrowRight', 16)}<span class="crm-ft-lbl">To</span>${OP.chip(toLabel, toLabel === 'Lost' ? 'red' : toLabel === 'Won' ? 'green' : 'dark')}</div>`;
/* Stage-move questions (CRM stage moves: dropdowns, v3 8 Dec 2026). Pick one option; Others opens a text box that
   must be filled in; the Move button stays disabled until a reason is picked. The answer is saved in the deal history. */
const MOVE_Q = {
  'prospect>contacted': { q: 'How did we make contact?', opts: ['Call answered', 'Email / WhatsApp reply', 'Meeting held', 'Customer contacted us', 'Referral', 'Others'] },
  back: { q: 'Why is this deal moving back?', opts: ['Requirements changed', 'Details incomplete', 'Moved by mistake', 'Others'], other: 'Tell us why' },
  '>quote': { q: 'Quote type', opts: ['New RFQ', 'Revised quote', 'Re-quote after rate change', 'Others'], other: 'Describe the quote type' },
};
/* Confirm every stage change before committing it. onConfirm(comment) applies it. Cancel changes nothing. */
function confirmStage(x, target, onConfirm, preComment = '') {
  /* moving back a stage (§6), including reopening a closed deal: always allowed, with a reason */
  if (isBack(x, target)) return reasonMove(x, target, MOVE_Q.back, onConfirm, preComment);
  /* Quote Issued needs an RFQ on the deal (§3): without one the modal offers Request RFQ instead of moving */
  if (target === 'quote' && x.stage !== 'quote') {
    if (!dealRfqs(x).length) return noRfqModal(x);
    return reasonMove(x, target, MOVE_Q['>quote'], onConfirm, preComment);
  }
  const mq = MOVE_Q[`${x.stage}>${target}`];
  if (mq) return reasonMove(x, target, mq, onConfirm, preComment);
  const ok = target === 'qualified' && REV[x.id] && REV[x.id].status === 'cleared' ? REV[x.id] : null;
  OP.modal({
    title: `Move ${x.id} to ${stageLabel(target)}?`, sub: x.name,
    body: `${fromTo(x, stageLabel(target))}
      ${ok ? `<div class="crm-callout crm-callout-ok" style="margin-top:14px">${OP.icon('check', 16)}<span><b>Finance approved:</b> ${E(clsLine(x, ok))}</span></div>` : ''}
      <div class="field" style="margin-top:16px"><label for="cs-c">Comment (optional)</label><textarea class="textarea" id="cs-c" placeholder="Why is this deal moving?">${E(preComment)}</textarea></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Move deal', kind: 'primary', id: 'cs-go', onClick: (close, r) => {
      const cm = r.querySelector('#cs-c').value.trim() || undefined;
      close(); onConfirm(cm);
    } }],
  });
}
/* one-choice pill question: Others opens a required text box; done(ok) reports whether an answer is complete */
const mqHtml = (mq, name, otherLabel = 'Tell us more') => `<fieldset class="crm-mq"><legend>${E(mq.q)} <span class="req">*</span></legend>
    <div class="crm-mq-opts" role="radiogroup">${mq.opts.map(o => `<label class="crm-mq-opt"><input type="radio" name="${name}" value="${E(o)}"><span>${E(o)}</span></label>`).join('')}</div>
    <div class="field crm-mq-other" hidden><label for="${name}-t">${E(otherLabel)} <span class="req">*</span></label><textarea class="textarea" id="${name}-t" rows="3" placeholder="Type the answer"></textarea></div>
  </fieldset>`;
document.addEventListener('change', e => {
  const i = e.target; if (!i || !i.dataset || i.dataset.desc == null) return;
  const g = i.closest('.crm-mq-opts'), d = g && g.nextElementSibling;
  if (d && d.classList.contains('crm-mq-desc')) d.textContent = i.dataset.desc;
});
function mqBind(ov, name, btn) {
  const other = ov.querySelector(`#${name}-t`).closest('.crm-mq-other'), t = ov.querySelector(`#${name}-t`);
  const val = () => (ov.querySelector(`input[name="${name}"]:checked`) || {}).value;
  const sync = () => { const v = val(); other.hidden = v !== 'Others'; const ok = !!v && (v !== 'Others' || !!t.value.trim()); btn.disabled = !ok; btn.setAttribute('aria-disabled', String(!ok)); };
  ov.querySelector(`input[name="${name}"]`).closest('.crm-mq-opts').addEventListener('change', () => { sync(); if (!other.hidden) t.focus(); });
  t.addEventListener('input', sync); sync();
  return () => { const v = val(); if (!v || (v === 'Others' && !t.value.trim())) return null; return { pick: v, a: v === 'Others' ? t.value.trim() : v, other: v === 'Others' }; };
}
function noRfqModal(x) {
  const can = OP.can('rfq.create');
  OP.modal({
    title: `Move ${x.id} to ${stageLabel('quote')}?`, sub: x.name,
    body: `${fromTo(x, stageLabel('quote'))}
      <div class="crm-callout" style="margin-top:14px">${OP.icon('alert', 16)}<span><b>No RFQ yet.</b> This deal can move to ${stageLabel('quote')} once an RFQ is created for it.</span></div>
      ${can ? '' : `<p class="crm-hint">Your role can't create RFQs. Ask someone who can.</p>`}`,
    actions: [{ label: 'Cancel' }, ...(can ? [{ label: 'Request RFQ', kind: 'primary', icon: 'rfq', onClick: (close) => { close(); ACT.createRfq({ id: x.id }); } }] : [])],
  });
}
function reasonMove(x, target, mq, onConfirm, preComment) {
  let get = () => null;
  OP.modal({
    title: `Move ${x.id} to ${stageLabel(target)}?`, sub: x.name,
    body: `${fromTo(x, stageLabel(target))}${mqHtml(mq, 'crm-mq', mq.other || 'Tell us how')}`,
    onOpen(ov) { get = mqBind(ov, 'crm-mq', ov.querySelector('#cs-go')); },
    actions: [{ label: 'Cancel' }, { label: 'Move deal', kind: 'primary', id: 'cs-go', onClick: (close) => {
      const ans = get(); if (!ans) return false;
      (x.stageReasons ||= {})[target] = { q: mq.q, a: ans.a, other: ans.other, at: nowIso(), by: D.currentUserId };
      close(); onConfirm([`${mq.q} ${ans.a}`, preComment].filter(Boolean).join(' · '));
    } }],
  });
}
function moveDeal(id, target) {
  const x = OP.deal(id);
  if (!x || (target === x.stage && target !== 'closed') || (target === 'closed' && x.stage === 'closed')) return;
  if (!canEdit()) return OP.toast("Your role can't move deals", 'error');
  if (target === 'closed') return closeDealModal(id);
  if ((REV[x.id] || {}).status === 'returned' && LATER.includes(target) && !isBack(x, target)) return OP.toast(`Finance disqualified the customer on ${x.id}. This deal can't move to ${stageLabel(target)}.`, 'error');
  if (needsKyc(x, target)) {
    if ((REV[x.id] || {}).status === 'pending') return OP.toast(`${x.id} is with Finance. It can move to ${stageLabel(target)} once Finance clears it.`, 'error');
    return sendFinanceModal(id, { stage: target });
  }
  confirmStage(x, target, cm => { applyStage(x, target, cm); OP.toast(`${x.id} moved to ${stageLabel(target)}`); OP.refresh(); });
}


/* OP IDs are OP-{YYMM}-{0000}. Deals saved before the format change (OP-YYYY-NNN) are renamed once,
   everywhere they appear in the data. Seed deals keep the numbers already in the source; any others get
   the next running numbers in creation order, with YYMM from the month they were created. */
const OP_NO = /^OP-\d{4}-(\d{4})$/;
function maxOpNo() { return Math.max(0, ...D.deals.map(d => { const m = OP_NO.exec(d.id); return m ? +m[1] : 0; })); }
const OLD_OP_MAP = { 'OP-2026-001':'OP-2607-0001','OP-2026-002':'OP-2607-0002','OP-2026-003':'OP-2608-0003','OP-2026-004':'OP-2608-0004','OP-2026-005':'OP-2608-0005',
  'OP-2026-006':'OP-2609-0006','OP-2026-007':'OP-2609-0007','OP-2026-008':'OP-2609-0008','OP-2026-009':'OP-2609-0009','OP-2026-010':'OP-2610-0010','OP-2026-011':'OP-2610-0011',
  'OP-2026-012':'OP-2610-0012','OP-2026-013':'OP-2610-0013','OP-2026-014':'OP-2610-0014','OP-2026-015':'OP-2611-0015','OP-2026-016':'OP-2611-0016','OP-2026-017':'OP-2611-0017',
  'OP-2026-018':'OP-2611-0018','OP-2026-019':'OP-2611-0019','OP-2026-020':'OP-2611-0020','OP-2026-021':'OP-2611-0021','OP-2026-022':'OP-2611-0022','OP-2026-023':'OP-2611-0023',
  'OP-2026-024':'OP-2611-0024','OP-2026-025':'OP-2611-0025','OP-2026-026':'OP-2611-0026','OP-2026-027':'OP-2611-0027','OP-2026-028':'OP-2611-0028','OP-2026-029':'OP-2611-0029',
  'OP-2026-030':'OP-2611-0030','OP-2026-031':'OP-2611-0031' };
function migrateOpIds() {
  const OLD = /\bOP-\d{4}-\d{3}\b/g;
  const keys = Object.keys(OP.data).filter(k => typeof OP.data[k] !== 'function');
  const json = {}; keys.forEach(k => { try { json[k] = JSON.stringify(OP.data[k]); } catch (e) {} });
  const found = new Set(); keys.forEach(k => { const j = json[k]; if (j) (j.match(OLD) || []).forEach(s => found.add(s)); });
  if (!found.size) return;
  const map = {};
  found.forEach(s => { if (OLD_OP_MAP[s]) map[s] = OLD_OP_MAP[s]; });
  let n = Math.max(maxOpNo(), ...Object.values(map).map(v => +v.slice(-4)));
  D.deals.filter(d => found.has(d.id) && !map[d.id]).sort((a, b) => String(a.created).localeCompare(String(b.created)) || a.id.localeCompare(b.id)).forEach(d => {
    const c = String(d.created || '').match(/^(\d{2})(\d{2})-(\d{2})/); const yymm = c ? c[2] + c[3] : d.id.slice(5, 7) + '01';
    map[d.id] = `OP-${yymm}-${String(++n).padStart(4, '0')}`;
  });
  const patch = {};
  keys.forEach(k => {
    const j = json[k]; if (!j || !OLD.test(j)) return; OLD.lastIndex = 0;
    let v = JSON.parse(j.replace(OLD, s => map[s] || s));
    if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object' && 'id' in v[0]) {
      /* a renamed saved record and its seed twin now share an id: keep the saved (renamed) one */
      const before = OP.data[k].map(r => r && r.id);
      const renamed = new Set(before.map((id, i) => found.has(id) ? i : -1).filter(i => i >= 0));
      const keep = new Map(); v.forEach((r, i) => { const id = r && r.id; if (!keep.has(id) || renamed.has(i)) keep.set(id, i); });
      v = v.filter((r, i) => keep.get(r && r.id) === i);
    }
    patch[k] = v;
  });
  OP._applyData(patch);
  OP.queueSave && OP.queueSave();
  if (OP.current && OP.current.mod === 'crm' && !document.querySelector('.op-overlay,.op-drawer-wrap')) OP.refresh();
}
setTimeout(migrateOpIds, 0);
try { OP.sync && OP.sync.whenReady && OP.sync.whenReady.then(() => setTimeout(migrateOpIds, 0)); } catch (e) {}

/* Older deals carry service words ("Ocean freight", "Haulage"…) as their product. Convert them to the
   workbook product: from the deal's shipment, else its RFQ's service combination, else a fixed mapping. */
const OLD_PRODUCT = { 'air freight': 'VAAS', 'ro-ro': 'Auto Import', 'freightsaver': 'FreightSaver', 'ocean freight': 'OneImport', 'customs clearance': 'OneImport',
  'haulage': 'VAAS', 'haulage contract': 'VAAS', 'reefer haulage': 'VAAS', 'project cargo': 'VAAS' };
function productFor(x) {
  const S = OP.ship; if (!S) return null;
  const sh = (D.shipments || []).find(s => s.dealId === x.id && s.status !== 'Cancelled');
  if (sh && S.productOf(sh).tier1 && S.productOf(sh).tier1 !== '—') return S.productOf(sh).tier1;
  const r = (D.rfqs || []).find(q => q.dealId === x.id || (x.rfqIds || []).includes(q.id));
  if (r && S.rfqCombinationOf && S.COMBOS) { const c = S.rfqCombinationOf(r, { mode: /air/i.test(r.service || '') ? 'Air Import' : 'Ocean Import' }); if (c && S.COMBOS[c.id]) return S.COMBOS[c.id].tier1_product; }
  const k = String(x.product || '').toLowerCase().replace(/\s*\(.*\)$/, '');
  return OLD_PRODUCT[k] || 'VAAS';
}
function migrateProducts() {
  let n = 0;
  /* clearances made before customer tiers existed default to Trial */
  Object.values(REV).forEach(r => { if (r && r.status === 'cleared' && r.a && !r.a.tier) { r.a.tier = 'trial'; n++; } });
  D.deals.forEach(x => { if (!PRODUCTS.includes(x.product)) { const p = productFor(x); if (p) { x.product = p; n++; } } });
  (D.activities || []).forEach(a => { if (a.product && !ACT_PRODUCTS.includes(a.product)) { const d = a.dealId && OP.deal(a.dealId); a.product = d && PRODUCTS.includes(d.product) ? d.product : (OLD_PRODUCT[String(a.product).toLowerCase()] || 'Other'); n++; } });
  if (n) { OP.queueSave && OP.queueSave(); if (OP.current && OP.current.mod === 'crm' && !document.querySelector('.op-overlay,.op-drawer-wrap')) OP.refresh(); }
}
setTimeout(migrateProducts, 0);
try { OP.sync && OP.sync.whenReady && OP.sync.whenReady.then(() => setTimeout(migrateProducts, 0)); } catch (e) {}

/* ======================= demo scenarios: deal histories =======================
   One-time load (D.crmSeed) of a full, consistent history for every sample deal, so the
   deal page shows the real back-and-forth: Finance loops (more info → resend → decision),
   disqualified customers, forward and backward pipeline moves, reopened deals, owner
   changes, quote sends, wins and losses. Each stage-move answer uses the CRM stage-moves
   doc options. Downstream records (RFQ, quote, shipment, survey) come in phase 2. */
const SCN_V = 'scenarios-v3';
function loadScenarios() {
  if (D.crmSeed === SCN_V) return;
  const H = D.dealHistory = D.dealHistory || {}; HIST = H;
  const R = D.financeReviews = D.financeReviews || {}; REV = R;
  const T = (day, plus, hm) => { const d = new Date(day + 'T00:00'); d.setDate(d.getDate() + plus); return OP.fmt.iso(d) + 'T' + hm; };
  const SL = { prospect: 'Prospect', contacted: 'Contacted', qualified: 'Qualified', quote: 'Quote Issued' };
  const FA = 'u-fa', TO = 'u-to';
  /* event builders: [dayOffset, 'HH:MM', who, event] */
  const mv = (f, t, q, a) => ({ t: `Moved deal from ${SL[f]} to ${SL[t]}`, tag: SL[t], comment: `${q} ${a}` });
  const contact = a => mv('prospect', 'contacted', 'How did we make contact?', a);
  const back = (f, t, a) => mv(f, t, 'Why is this deal moving back?', a);
  const toQual = () => ({ t: 'Moved deal from Contacted to Qualified', tag: 'Qualified' });
  const toQuote = a => mv('qualified', 'quote', 'Quote type', a);
  const sentQ = (qid, a) => ({ t: 'Moved deal from Qualified to Quote Issued', tag: 'Quote Issued', comment: `Quote ${qid} sent · Quote type ${a}` });
  const sent = (basis, docs, ct = 'New customer') => ({ t: 'Sent to Finance for review', tag: 'Finance review', comment: `${ct} (detected) · Payment basis requested: ${basis} · ${docs} documents` });
  const resent = (basis, docs) => ({ t: 'Sent to Finance for review', tag: 'Finance review', comment: `Resent with what Finance asked for · Payment basis requested: ${basis} · ${docs} documents` });
  const opened = () => ({ t: 'Finance opened the customer profile for review', tag: 'Under review' });
  const info = w => ({ t: 'Finance needs more information', tag: 'More info', comment: `What's missing? ${w}` });
  const ok = tier => ({ t: `Finance approved: ${tier} tier`, tag: 'Cleared', tagCls: 'won', comment: 'Sales notified: ready to confirm Qualified.' });
  const dq = w => ({ t: 'Finance disqualified the customer', tag: 'Disqualified', tagCls: 'bad', comment: `Why? ${w}` });
  const won = (from, a) => ({ t: 'Deal marked Won', tag: 'Won', tagCls: 'won', comment: `Why did we win? ${a}`, _from: from });
  const lost = a => ({ t: 'Deal marked Lost', tag: 'Lost', tagCls: 'bad', comment: `Why did we lose this deal? ${a}` });
  const reopen = (t, a) => ({ t: `Moved deal from Won to ${SL[t]}`, tag: SL[t], comment: `Why is this deal moving back? ${a}` });
  const owner = (f, t) => ({ t: `Owner changed from ${uname(f)} to ${uname(t)}`, tag: 'Owner' });
  /* review records the histories need (only added when missing, so live reviews are kept) */
  const rev = (id, o) => { if (!R[id]) R[id] = Object.assign({ mailedTo: FINANCE_MAIL, docs: {}, from: 'Contacted', target: 'qualified' }, o); };
  const S = {
    /* ---- Prospect ---- */
    'OP-2611-0029': [],                                                                     /* brand-new lead */
    'OP-2611-0024': [[1, '10:15', 'u-mo', contact('Call answered')], [2, '09:40', 'u-mo', back('contacted', 'prospect', 'Moved by mistake')]],
    'OP-2611-0025': [[0, '15:20', 'u-mo', owner('u-mo', 'u-nm')]],
    'OP-2611-0018': [[3, '10:05', 'u-ku', contact('Email / WhatsApp reply')], [22, '15:40', 'u-ku', sent('Trial', 3)],
      [23, '09:30', 'u-ku', back('contacted', 'prospect', 'Details incomplete')]],
    'OP-2610-0014': [[1, '11:00', 'u-se', contact('Meeting held')], [2, '10:20', 'u-se', sent('Basic', 4)], [2, '14:05', FA, opened()], [3, '09:15', FA, ok('Basic')],
      [3, '11:40', 'u-se', toQual()], [5, '16:30', 'u-se', toQuote('New RFQ')], [12, '10:00', 'u-se', back('quote', 'qualified', 'Requirements changed')],
      [13, '09:45', 'u-se', back('qualified', 'contacted', 'Requirements changed')], [14, '12:10', 'u-se', back('contacted', 'prospect', 'Requirements changed')]],
    /* ---- Contacted ---- */
    'OP-2611-0031': [[0, '11:30', 'u-ft', contact('Customer contacted us')]],
    'OP-2611-0028': [[0, '09:20', 'u-ft', contact('Referral')], [0, '14:10', 'u-ft', sent('Trial', 3)], [1, '08:40', FA, opened()], [1, '09:00', FA, ok('Trial')]],
    'OP-2611-0026': [[0, '10:00', 'u-ku', contact('Call answered')], [1, '10:00', 'u-ku', sent('Basic', 4)], [1, '15:30', TO, opened()],
      [1, '16:10', TO, info('Company documents (CAC / TIN)')], [2, '09:20', 'u-ku', resent('Basic', 4)], [2, '11:05', TO, opened()], [2, '12:30', TO, ok('Basic')]],
    'OP-2611-0019': [[0, '13:00', 'u-se', contact('Email / WhatsApp reply')], [1, '09:30', 'u-se', sent('Basic', 4, 'Existing customer')], [1, '13:00', FA, opened()],
      [1, '15:20', FA, info('Company documents (CAC / TIN). The tax clearance certificate is from 2025. Upload the 2026 TCC.')],
      [3, '10:10', 'u-se', resent('Basic', 4)], [3, '14:45', FA, opened()], [4, '11:30', FA, dq('Outstanding balance')]],
    'OP-2610-0011': [[2, '09:00', 'u-go', contact('Meeting held')], [33, '09:05', 'u-go', sent('Prime', 5)], [34, '10:20', TO, opened()],
      [34, '12:00', TO, info('Shipment details. Confirm the monthly volume and the Houston consignee.')], [36, '10:40', 'u-go', resent('Prime', 5)]],
    /* ---- Qualified ---- */
    'OP-2611-0030': [[0, '08:30', 'u-ft', contact('Referral')], [0, '09:10', 'u-ft', sent('Trial', 3)], [0, '10:00', FA, opened()], [0, '10:20', FA, ok('Trial')], [0, '11:00', 'u-ft', toQual()]],
    'OP-2611-0027': [[0, '09:30', 'u-ku', contact('Call answered')], [0, '11:00', 'u-ku', sent('Basic', 4)], [0, '14:30', TO, opened()], [0, '15:00', TO, ok('Basic')],
      [1, '09:10', 'u-ku', toQual()], [1, '16:00', 'u-ku', toQuote('New RFQ')], [2, '10:30', 'u-ku', back('quote', 'qualified', 'Details incomplete')]],
    'OP-2611-0023': [[1, '10:00', 'u-ku', contact('Email / WhatsApp reply')], [2, '09:00', 'u-ku', sent('Prime', 5)], [2, '13:10', FA, opened()],
      [3, '10:00', FA, info('Shipment details')], [4, '09:30', 'u-ku', resent('Prime', 5)], [4, '15:00', FA, ok('Prime')], [5, '09:00', 'u-ku', toQual()]],
    'OP-2611-0016': [[0, '12:30', 'u-ka', contact('Customer contacted us')], [1, '11:40', 'u-ka', sent('Basic', 4, 'Existing customer')], [1, '13:10', FA, opened()], [1, '16:05', FA, ok('Basic')], [1, '16:10', 'u-ka', toQual()]],
    'OP-2609-0009': [[1, '10:00', 'u-mo', contact('Meeting held')], [3, '14:00', 'u-mo', sent('FreightSaver Finance', 3)], [4, '09:30', TO, opened()], [4, '11:00', TO, ok('FreightSaver Finance')],
      [5, '10:00', 'u-mo', toQual()], [30, '09:00', 'u-ka', owner('u-mo', 'u-go')]],
    /* ---- Quote Issued ---- */
    'OP-2611-0020': [[0, '10:30', 'u-ku', contact('Call answered')], [1, '09:00', 'u-ku', sent('Basic', 4)], [1, '13:00', FA, opened()], [1, '15:30', FA, ok('Basic')],
      [2, '09:00', 'u-ku', toQual()], [5, '11:00', 'u-ku', sentQ('Q-26-11-020', 'New RFQ')]],
    'OP-2609-0007': [[1, '09:00', 'u-aj', contact('Referral')], [2, '10:00', 'u-aj', sent('Basic', 4, 'Existing customer')], [2, '15:00', TO, opened()], [3, '09:30', TO, ok('Basic')],
      [3, '11:00', 'u-aj', toQual()], [8, '10:00', 'u-aj', toQuote('New RFQ')], [20, '09:30', 'u-aj', back('quote', 'qualified', 'Requirements changed')],
      [27, '14:00', 'u-aj', toQuote('Re-quote after rate change')]],
    'OP-2611-0017': [[0, '09:00', 'u-ka', contact('Customer contacted us')], [0, '10:20', 'u-ka', sent('Basic', 4, 'Existing customer')], [0, '12:30', FA, opened()], [0, '14:55', FA, ok('Basic')],
      [1, '09:30', 'u-ka', toQual()], [4, '10:00', 'u-ka', toQuote('Revised quote')]],
    /* ---- Won ---- */
    'OP-2607-0001': [[1, '10:00', 'u-ka', contact('Meeting held')], [2, '09:00', 'u-ka', sent('Basic', 4, 'Existing customer')], [2, '14:00', FA, opened()], [2, '16:00', FA, ok('Basic')],
      [3, '09:00', 'u-ka', toQual()], [6, '11:00', 'u-ka', toQuote('New RFQ')], [9, '15:00', 'u-ka', won('quote', 'Existing relationship')]],
    'OP-2607-0002': [[0, '11:00', 'u-ka', contact('Call answered')], [1, '10:00', 'u-ka', sent('Prime', 5, 'Existing customer')], [1, '15:00', TO, opened()], [2, '10:00', TO, ok('Prime')],
      [2, '12:00', 'u-ka', toQual()], [5, '10:00', 'u-ka', toQuote('New RFQ')], [7, '16:00', 'u-ka', won('quote', 'Payment terms')]],
    'OP-2608-0003': [[1, '09:30', 'u-go', contact('Referral')], [2, '11:00', 'u-go', sent('Basic', 4)], [3, '09:00', FA, opened()], [3, '10:30', FA, info('Shipment details')],
      [4, '09:00', 'u-go', resent('Basic', 4)], [4, '14:00', FA, ok('Basic')], [5, '09:00', 'u-go', toQual()], [8, '10:00', 'u-go', toQuote('New RFQ')], [12, '11:00', 'u-go', won('quote', 'Transit time')]],
    'OP-2608-0005': [[0, '15:00', 'u-aj', contact('Customer contacted us')], [1, '10:00', 'u-aj', sent('Trial', 3)], [1, '14:00', TO, opened()], [1, '16:00', TO, ok('Trial')],
      [2, '09:00', 'u-aj', toQual()], [4, '11:00', 'u-aj', toQuote('New RFQ')], [6, '10:00', 'u-aj', won('quote', 'Price')]],
    'OP-2609-0006': [[1, '10:00', 'u-mo', contact('Meeting held')], [2, '09:00', 'u-mo', sent('Basic', 4)], [2, '13:00', FA, opened()], [2, '15:00', FA, ok('Basic')],
      [3, '09:00', 'u-mo', toQual()], [5, '10:00', 'u-mo', toQuote('New RFQ')], [7, '15:00', 'u-mo', back('quote', 'qualified', 'Details incomplete')],
      [8, '10:00', 'u-mo', toQuote('Revised quote')], [10, '12:00', 'u-mo', won('quote', 'Service scope')]],
    'OP-2609-0008': [[0, '12:00', 'u-nm', contact('Email / WhatsApp reply')], [1, '10:00', 'u-nm', sent('Trial', 3)], [1, '15:00', FA, opened()], [2, '09:00', FA, ok('Trial')],
      [2, '11:00', 'u-nm', toQual()], [4, '10:00', 'u-nm', toQuote('New RFQ')], [6, '14:00', 'u-nm', won('quote', 'Price')]],
    'OP-2610-0012': [[0, '14:00', 'u-nm', contact('Call answered')], [1, '09:00', 'u-nm', sent('Basic', 4)], [1, '12:00', TO, opened()], [1, '14:30', TO, ok('Basic')],
      [2, '09:30', 'u-nm', toQual()], [3, '11:00', 'u-nm', toQuote('New RFQ')], [5, '15:00', 'u-nm', won('quote', 'Transit time')]],
    'OP-2610-0010': [[1, '09:00', 'u-mo', contact('Referral')], [2, '10:00', 'u-mo', sent('Prime', 5, 'Existing customer')], [3, '09:00', FA, opened()], [3, '13:00', FA, ok('Prime')],
      [4, '09:00', 'u-mo', toQual()], [6, '10:00', 'u-mo', toQuote('New RFQ')], [9, '16:00', 'u-mo', won('quote', 'Existing relationship')]],
    'OP-2610-0013': [[0, '15:00', 'u-aj', contact('Customer contacted us')], [1, '09:00', 'u-aj', sent('Basic', 4, 'Existing customer')], [1, '11:00', TO, opened()], [1, '12:30', TO, ok('Basic')],
      [1, '15:00', 'u-aj', toQual()], [3, '10:00', 'u-aj', toQuote('New RFQ')], [5, '11:00', 'u-aj', won('quote', 'Price')],
      [5, '11:20', 'u-aj', reopen('quote', 'Moved by mistake')], [6, '10:00', 'u-aj', won('quote', 'Payment terms')]],
    'OP-2611-0015': [[0, '11:00', 'u-ku', contact('Call answered')], [0, '15:00', 'u-ku', sent('Trial', 3)], [1, '09:30', FA, opened()], [1, '10:00', FA, ok('Trial')],
      [1, '11:00', 'u-ku', toQual()], [2, '10:00', 'u-ku', toQuote('New RFQ')], [4, '14:00', 'u-ku', won('quote', 'Others: Same-week delivery we could guarantee')]],
    'OP-2611-0021': [[0, '14:00', 'u-ku', contact('Referral')], [1, '09:00', 'u-ku', sent('Trial', 3)], [1, '11:00', TO, opened()], [1, '12:00', TO, ok('Trial')],
      [1, '14:00', 'u-ku', toQual()], [2, '10:00', 'u-ku', toQuote('New RFQ')], [3, '15:00', 'u-ku', won('quote', 'Price')]],
    /* ---- Lost ---- */
    'OP-2608-0004': [[1, '10:00', 'u-ku', contact('Call answered')], [2, '09:00', 'u-ku', sent('Prime', 5)], [2, '14:00', FA, opened()], [3, '10:00', FA, info('Company documents (CAC / TIN)')],
      [6, '09:00', 'u-ku', resent('Prime', 5)], [6, '15:00', FA, opened()], [7, '11:00', FA, dq('Poor credit history')], [8, '10:00', 'u-ku', lost('Failed qualification')]],
    'OP-2611-0022': [[0, '16:00', 'u-ku', contact('Email / WhatsApp reply')], [1, '10:00', 'u-ku', sent('Trial', 3)], [1, '15:00', FA, opened()], [2, '09:00', FA, ok('Trial')],
      [2, '11:00', 'u-ku', toQual()], [4, '10:00', 'u-ku', toQuote('New RFQ')], [7, '12:00', 'u-ku', lost('Lost to a competitor')]],
  };
  Object.entries(S).forEach(([id, list]) => {
    const x = OP.deal(id); if (!x) return;
    const evs = list.map(([d, hm, by, e]) => Object.assign({ at: T(x.created, d, hm), by }, e));
    evs.forEach(e => { delete e._from; });
    H[id] = evs.sort((a, b) => b.at.localeCompare(a.at));
    /* keep the review and deal fields in step with the story */
    const fin = evs.filter(e => /^Finance (approved|disqualified|needs)/.test(e.t) || e.t === 'Sent to Finance for review');
    if (fin.length) {
      const last = fin[0], sentE = evs.filter(e => e.t === 'Sent to Finance for review').pop();
      const basis = ((sentE && sentE.comment.match(/Payment basis requested: ([^·]+)/)) || [])[1];
      const bkey = (BASIS.find(b => b[1] === (basis || '').trim()) || [])[0] || 'trial';
      const status = /approved/.test(last.t) ? 'cleared' : /disqualified/.test(last.t) ? 'returned' : /needs/.test(last.t) ? 'info' : 'pending';
      const openedE = evs.filter(e => e.tag === 'Under review')[0];
      rev(id, { status, basis: bkey, terms: BASIS_DOCS[bkey], sentBy: sentE.by, sentAt: sentE.at, reviewedBy: last.by, reviewedAt: last.at,
        openedBy: openedE && openedE.by, openedAt: openedE && openedE.at, used: x.stage !== 'contacted' && x.stage !== 'prospect',
        a: status === 'cleared' ? Object.assign(kycDone(BASIS_DOCS[bkey]), { tier: (TIERS.find(t => last.t.includes(t[1] + ' tier')) || ['trial'])[0] }) : undefined,
        comment: status === 'returned' ? last.comment.replace(/^Why\? /, '') : undefined, infoNeeded: status === 'info' ? last.comment.replace(/^What's missing\? /, '') : undefined });
      const r = R[id];
      /* reviews that already existed follow the story too: the tier Finance approved */
      if (status === 'cleared' && r.status === 'cleared') { const tr = (TIERS.find(t => last.t.includes(t[1] + ' tier')) || [])[0]; if (tr) r.a = Object.assign({}, r.a || kycDone(BASIS_DOCS[bkey]), { tier: tr }); r.basis = r.basis || bkey; }
      if (id === 'OP-2611-0019') Object.assign(r, { comment: 'Outstanding balance' });
      if (id === 'OP-2610-0011') Object.assign(r, { status: 'pending', basis: 'prime', infoNeeded: undefined });
      if (id === 'OP-2611-0018') Object.assign(r, { basis: 'trial' });
      if (!r.basis) r.basis = bkey;
    }
    const lostE = evs.find(e => e.tag === 'Lost');
    if (lostE && x.outcome === 'lost') { x.lostReason = lostE.comment.replace(/^Why did we lose this deal\? /, ''); x.lostNote = x.lostReason; }
  });
  D.crmSeed = SCN_V;
  OP.queueSave && OP.queueSave();
  if (OP.current && OP.current.mod === 'crm' && !document.querySelector('.op-overlay,.op-drawer-wrap')) OP.refresh();
}
/* only once the shared data has arrived: loading earlier gets overwritten by the stored history */
try { OP.sync && OP.sync.whenReady && OP.sync.whenReady.then(() => setTimeout(loadScenarios, 0)); } catch (e) {}
/* ======================= module ======================= */
const ui = { view: 'board', q: '', owner: '', status: '', date: '', sort: null, fq: '', fst: '', fpage: 1, fper: 10, ftab: 'pending', coQ: '', coCls: '', coFin: '', ctQ: '', acQ: '', acOwner: '', acStatus: '', acType: '' };
try { const v = localStorage.getItem('crm-view'); if (v === 'list' || v === 'board') ui.view = v; } catch (e) {}

OP.register('crm', {
  title: 'CRM', icon: 'crm',
  render(el, parts) {
    const [a, b, c] = parts;
    const root = OP.h('<div class="crm-root"></div>');
    el.append(root);
    bindRoot(root);
    if (a === 'deal') return OP.deal(b) ? dealPage(root, OP.deal(b)) : notFound(root, 'Deal not found', `No deal with ID ${b || ''}.`);
    if (a === 'companies') return companiesPage(root);
    if (a === 'company') return OP.company(b) ? companyPage(root, OP.company(b)) : notFound(root, 'Company not found', 'It may have been removed.');
    if (a === 'contacts') return contactsPage(root);
    if (a === 'activity') { location.replace('#crm'); return; } /* Activity tab removed; activity stays on deal & company pages */
    if (a === 'finance') {   /* Sales → Finance qualification: customer profile reviews live in CRM (original flow) */
      if (b === 'review') return REV[c] && OP.deal(c) ? reviewPage(root, OP.deal(c)) : notFound(root, 'Review not found', 'This deal has not been sent to Finance.', CP_HOME, 'Back to customer reviews');
      if (b === 'docs') return OP.company(c) ? docsPage(root, OP.company(c)) : notFound(root, 'Customer not found', '', CP_HOME, 'Back to customer reviews');
      if (!inFinance()) { location.replace('#crm'); return; }   /* the review list is Finance-only; a single review stays reachable from its deal */
      return financePage(root);
    }
    return pipelinePage(root);
  },
});

function notFound(root, t, p, href = '#crm', back = 'Back to pipeline') {
  root.innerHTML = `<a class="back" href="${href}">${OP.icon('arrowLeft', 16)} ${back}</a><div class="card"><div class="empty"><div class="e-ico">${OP.icon('search', 22)}</div><h3>${E(t)}</h3><p>${E(p)}</p></div></div>`;
}

/* delegated actions */
const ACT = {};
function renderCustomerProfiles(el, parts = []) {   /* old #finance--customers links → CRM Finance review */
  location.replace('#' + ['crm', 'finance', ...parts].join('--'));
}
OP.crm = Object.assign(OP.crm || {}, { renderCustomerProfiles, pendingReviewCount: () => pendingCount() });

function bindRoot(root) {
  root.addEventListener('click', e => {
    const dis = e.target.closest('[aria-disabled="true"]');
    if (dis && root.contains(dis)) { e.preventDefault(); e.stopPropagation(); OP.toast(dis.dataset.why || "Your role can't do this", 'error'); return; }
    const act = e.target.closest('[data-act]');
    if (act && root.contains(act)) { e.preventDefault(); e.stopPropagation(); const fn = ACT[act.dataset.act]; if (fn) fn(act.dataset, act); return; }
    if (e.target.closest('a,button,input,select,textarea,label')) return;
    const go = e.target.closest('[data-href]');
    if (go && root.contains(go)) OP.go(go.dataset.href);
  });
  root.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const go = e.target.closest('[data-href]');
    if (go && e.target === go) OP.go(go.dataset.href);
  });
}

/* bullseye icon for the Pipeline tab (added locally; core untouched) */
if (!OP.icons.target) OP.icons.target = '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2"/>';
function tabsHtml(active) {
  const n = pendingCount();
  const t = [['deals', 'Pipeline', '#crm', 'target'], ['companies', 'Companies', '#crm--companies', 'building'], ['contacts', 'Contacts', '#crm--contacts', 'user'], ...(inFinance() ? [['finance', 'Finance review', '#crm--finance', 'money']] : [])];   /* Finance review tab: Finance department only */
  return `<nav class="tabs crm-tabs" aria-label="CRM sections">${t.map(([k, l, h, ic]) => `<a class="tab ${k === active ? 'on' : ''}" href="${h}" ${k === active ? 'aria-current="page"' : ''}>${OP.icon(ic, 17)}${l}${k === 'finance' && n ? ` <span class="count-badge crm-tab-badge">${n}</span>` : ''}</a>`).join('')}</nav>`;
}

/* ======================= PIPELINE ======================= */
function filtered() {
  const q = ui.q.trim().toLowerCase();
  return D.deals.filter(x => {
    if (ui.owner && x.ownerId !== ui.owner) return false;
    if (ui.status === 'open' && !isOpen(x)) return false;
    if (ui.status === 'won' && x.outcome !== 'won') return false;
    if (ui.status === 'lost' && x.outcome !== 'lost') return false;
    if (['prospect', 'contacted', 'qualified', 'quote'].includes(ui.status) && x.stage !== ui.status) return false;
    if (ui.date && -OP.fmt.daysFromToday(x.created) > +ui.date) return false;
    if (q) {
      const hay = [x.id, x.name, uname(x.ownerId), ctOf(x).name, x.product, ...dealRfqs(x).map(r => r.id), ...dealQuotes(x).map(r => r.id)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
function pipelinePage(root) {
  const open = D.deals.filter(isOpen), won = D.deals.filter(x => x.outcome === 'won');
  const owners = dealOwners();
  root.innerHTML = `
    ${tabsHtml('deals')}
    <div class="kpis">
      <div class="kpi tint"><div class="k-label">Active pipeline (USD)</div><div class="k-value">${money(open.reduce((a, x) => a + (x.amount || 0), 0))}</div><div class="k-meta">${open.length} deal${open.length === 1 ? '' : 's'} in progress</div><span class="k-ico">${OP.icon('chart', 17)}</span></div>
      <div class="kpi"><div class="k-label">Deals won (USD)</div><div class="k-value gold">${money(won.reduce((a, x) => a + (x.amount || 0), 0))}</div><div class="k-meta">${won.length} deal${won.length === 1 ? '' : 's'} won</div><span class="k-ico">${OP.icon('trophy', 17)}</span></div>
      <div class="kpi"><div class="k-label">Total deals</div><div class="k-value">${D.deals.length}</div><div class="k-meta">All-time deals</div><span class="k-ico">${OP.icon('layers', 17)}</span></div>
    </div>
    <div class="toolbar crm-toolbar">
      <label class="search">${OP.icon('search', 18)}<input class="input" id="crm-q" placeholder="Search deals..." value="${E(ui.q)}" aria-label="Search deals, deal ID, RFQ or quote number"></label>
      <select class="select" id="crm-f-owner" aria-label="Owner">${OP.options(owners.map(u => ({ value: u.id, label: u.name })), ui.owner, 'All Owners')}</select>
      <select class="select" id="crm-f-status" aria-label="Status">${OP.options([{ value: 'open', label: 'Open deals' }, ...STAGES.slice(0, 4).map(s => ({ value: s.key, label: s.label })), { value: 'won', label: 'Won' }, { value: 'lost', label: 'Lost' }], ui.status, 'All Statuses')}</select>
      <select class="select" id="crm-f-date" aria-label="Date created">${OP.options([{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }], ui.date, 'Date created')}</select>
      <div class="seg" role="group" aria-label="View"><button type="button" data-act="view" data-v="board" class="${ui.view === 'board' ? 'on' : ''}" aria-pressed="${ui.view === 'board'}">Board</button><button type="button" data-act="view" data-v="list" class="${ui.view === 'list' ? 'on' : ''}" aria-pressed="${ui.view === 'list'}">List</button></div>
      <button class="btn btn-primary" data-act="newDeal"${gate(canEdit(), "Your role can't create deals")}>${OP.icon('plus', 18, 2.2)} New deal</button>
    </div>
    <div class="crm-count" id="crm-count"></div>
    <div id="crm-results"></div>`;
  const q = root.querySelector('#crm-q');
  q.addEventListener('input', OP.debounce(() => { ui.q = q.value; paintResults(root); }, 120));
  [['#crm-f-owner', 'owner'], ['#crm-f-status', 'status'], ['#crm-f-date', 'date']].forEach(([s, k]) => root.querySelector(s).addEventListener('change', e => { ui[k] = e.target.value; paintResults(root); }));
  paintResults(root);
}
ACT.view = d => { ui.view = d.v; try { localStorage.setItem('crm-view', d.v); } catch (e) {} OP.refresh(); };
ACT.newDeal = () => newDealModal();
ACT.sort = d => { ui.sort = ui.sort && ui.sort.k === d.k ? { k: d.k, dir: -ui.sort.dir } : { k: d.k, dir: d.k === 'name' ? 1 : -1 }; const r = OP.qs('.crm-root'); if (r) paintResults(r); };
ACT.viewLog = d => activityLogDrawer(d.id);

function paintResults(root) {
  const list = filtered();
  root.querySelector('#crm-count').innerHTML = `Showing <b>${list.length}</b> of ${D.deals.length} deals`;
  const box = root.querySelector('#crm-results');
  box.innerHTML = ui.view === 'board' ? boardHtml(list) : listHtml(list);
  if (ui.view === 'board') bindBoard(box);
}
function boardHtml(list) {
  return `<div class="crm-board-wrap"><div class="crm-board">${STAGES.map((s, i) => {
    const items = list.filter(x => x.stage === s.key);
    const meta = s.key === 'closed'
      ? `${items.filter(x => x.outcome === 'won').length} won · ${items.filter(x => x.outcome === 'lost').length} lost`
      : `${items.length} · ${money(items.reduce((a, x) => a + (x.amount || 0), 0))}`;
    return `<section class="crm-col" data-stage="${s.key}" aria-label="${s.label}">
      <header class="crm-col-h"><div class="crm-col-t"><span class="stage-no ${s.key === 'closed' ? 'dark' : ''}">${i + 1}</span>${s.label}</div><div class="crm-col-m tnum">${meta}</div></header>
      <div class="crm-col-body">${items.map(cardHtml).join('') || '<div class="crm-col-empty">No deals here</div>'}</div>
    </section>`;
  }).join('')}</div></div>`;
}
function cardHtml(x) {
  const pill = x.outcome === 'won' ? `<span class="crm-pill crm-pill-ok">${OP.icon('check', 12, 2.4)} Won</span>`
    : x.outcome === 'lost' ? `<span class="crm-pill crm-pill-bad">${OP.icon('x', 12, 2.4)} Lost</span>` : reviewPill(x.id);
  const note = x.outcome === 'lost' ? (x.lostNote || x.lostReason) : '';
  return `<article class="crm-card" tabindex="0" ${canEdit() ? 'draggable="true"' : ''} data-id="${x.id}" data-href="${OP.link('crm', 'deal', x.id)}" aria-label="${E(x.name)}, ${money(x.amount)}">
    <div class="crm-card-top">
      <div class="crm-card-id tnum">${x.id}</div>
      <div class="crm-card-r1"><span class="crm-card-nm">${E(x.name)}</span><span class="crm-card-amt tnum">${x.amount ? money(x.amount) : '—'}</span></div>
      <div class="crm-card-r2">${OP.who(x.ownerId)}${clsChip(x.cls)}</div>
    </div>
    <div class="crm-card-bot"><span class="crm-card-date">Created ${OP.fmt.date(x.created)}</span>${pill}${note ? `<div class="crm-card-note">${E(note)}</div>` : ''}</div>
  </article>`;
}
function bindBoard(box) {
  OP.qsa('.crm-card[draggable]', box).forEach(c => {
    c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('crm-dragging'); });
    c.addEventListener('dragend', () => { c.classList.remove('crm-dragging'); OP.qsa('.crm-col.crm-over').forEach(x => x.classList.remove('crm-over')); });
    touchDrag(c);
  });
  OP.qsa('.crm-col', box).forEach(col => {
    col.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; col.classList.add('crm-over'); });
    col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('crm-over'); });
    col.addEventListener('drop', e => { e.preventDefault(); col.classList.remove('crm-over'); moveDeal(e.dataTransfer.getData('text/plain'), col.dataset.stage); });
  });
}
/* touch: press and hold a card, then drag it to a column */
function touchDrag(card) {
  let timer, ghost, active = false, sx, sy;
  const colAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest('.crm-col'); };
  const clear = () => OP.qsa('.crm-col.crm-over').forEach(c => c.classList.remove('crm-over'));
  card.addEventListener('touchstart', e => {
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
    timer = setTimeout(() => {
      active = true; card.classList.add('crm-dragging');
      const r = card.getBoundingClientRect();
      ghost = card.cloneNode(true); ghost.classList.add('crm-ghost');
      Object.assign(ghost.style, { width: r.width + 'px', left: (sx - r.width / 2) + 'px', top: (sy - 30) + 'px' });
      document.body.appendChild(ghost);
    }, 350);
  }, { passive: true });
  card.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (!active) { if (Math.abs(t.clientX - sx) > 8 || Math.abs(t.clientY - sy) > 8) clearTimeout(timer); return; }
    e.preventDefault();
    ghost.style.left = (t.clientX - ghost.offsetWidth / 2) + 'px'; ghost.style.top = (t.clientY - 30) + 'px';
    clear(); const c = colAt(t.clientX, t.clientY); if (c) c.classList.add('crm-over');
  }, { passive: false });
  const end = e => {
    clearTimeout(timer); if (!active) return;
    e.preventDefault();
    const t = e.changedTouches[0]; const c = colAt(t.clientX, t.clientY);
    active = false; card.classList.remove('crm-dragging'); ghost.remove(); clear();
    if (c) moveDeal(card.dataset.id, c.dataset.stage);
  };
  card.addEventListener('touchend', end); card.addEventListener('touchcancel', end);
}
function latestActivity(dealId) { return D.activities.filter(a => a.dealId === dealId).sort((a, b) => b.date.localeCompare(a.date))[0]; }
function listHtml(list) {
  if (ui.sort) {
    const { k, dir } = ui.sort;
    list = list.slice().sort((a, b) => (k === 'name' ? a.name.localeCompare(b.name) : k === 'amount' ? (a.amount || 0) - (b.amount || 0) : a.created.localeCompare(b.created)) * dir);
  }
  const th = (k, l, cls = '') => `<th class="${cls}"><button class="crm-th-sort" data-act="sort" data-k="${k}">${l}${ui.sort && ui.sort.k === k ? `<span class="crm-sort-ic ${ui.sort.dir > 0 ? 'crm-up' : ''}">${OP.icon('chevDown', 14)}</span>` : ''}</button></th>`;
  if (!list.length) return `<div class="table-wrap"><div class="empty"><div class="e-ico">${OP.icon('search', 22)}</div><h3>No deals match</h3><p>Clear the search or filters to see more deals.</p></div></div>`;
  return `<div class="table-wrap"><table class="tbl crm-list">
    <thead><tr><th>Deal ID</th>${th('name', 'Company')}<th>Stage</th><th>Owner</th>${th('amount', 'Amount', 'num')}<th>Class</th><th>Source</th><th>Linked RFQ / Quote</th><th>Latest activity</th>${th('created', 'Created')}<th>Activity log</th></tr></thead>
    <tbody>${list.map(x => {
      const la = latestActivity(x.id);
      const links = [...dealRfqs(x).map(r => `<a class="crm-link-chip" href="${OP.link('rfq', r.id)}">${OP.icon('rfq', 13)}${r.id}</a>`), ...dealQuotes(x).map(q => `<a class="crm-link-chip crm-link-q" href="${OP.link('quotes', q.id)}">${OP.icon('quote', 13)}${q.id}</a>`)].join('');
      return `<tr class="click" data-href="${OP.link('crm', 'deal', x.id)}" tabindex="0">
      <td class="nowrap"><span class="t-main">${x.id}</span></td>
      <td><div class="strong">${E(x.name)}</div><div class="t-sub">${E(ctOf(x).name || '—')}</div></td>
      <td>${stageChip(x)} ${reviewPill(x.id)}</td>
      <td>${OP.who(x.ownerId)}</td>
      <td class="num gold strong">${amtHtml(x.amount)}</td>
      <td>${clsChip(x.cls)}</td>
      <td class="nowrap">${E(x.source || '—')}</td>
      <td><div class="crm-chips">${links || '<span class="muted">None</span>'}</div></td>
      <td class="crm-la">${la ? `<div>${OP.chip(la.meetingType, 'grey')} <span class="t-sub">${OP.fmt.date(la.date)}</span></div><div class="t-sub crm-clamp">${E(la.description || la.subject)}</div>` : '<span class="muted">No activity logged</span>'}</td>
      <td class="nowrap tnum">${OP.fmt.date(x.created)}</td>
      <td><button class="link" data-act="viewLog" data-id="${x.id}">View log</button></td></tr>`;
    }).join('')}</tbody></table></div>`;
}

/* ======================= NEW DEAL ======================= */
function newDealModal(pre = {}) {
  if (!canEdit()) return OP.toast("Your role can't create deals", 'error');
  const companies = () => D.companies.slice().sort((a, b) => a.name.localeCompare(b.name));
  /* OP-{YYMM}-{0000}: creation year+month, then a running number that never restarts */
  const nextId = () => {
    const t = OP.TODAY, yymm = String(t.getFullYear()).slice(2) + String(t.getMonth() + 1).padStart(2, '0');
    return `OP-${yymm}-${String(maxOpNo() + 1).padStart(4, '0')}`;
  };
  OP.modal({
    title: 'Create new deal', sub: `Add a new opportunity to the pipeline. It starts in Prospect as ${nextId()}.`,
    body: `<div class="form-grid crm-nd">
      <div class="field full"><label for="nd-co">Company <span class="req">*</span></label>
        <div class="crm-inline"><select class="select" id="nd-co" required>${OP.options(companies().map(c => ({ value: c.id, label: c.name })), pre.companyId || '', 'Select a company')}</select>
        <button type="button" class="btn btn-outline btn-icon crm-add-btn" id="nd-add" title="Add company & contact" aria-label="Add company and contact">${OP.icon('plus', 18)}</button></div></div>
      <div class="field full"><label for="nd-ct">Contact <span class="req">*</span></label><select class="select" id="nd-ct" required disabled><option value="">Select a company first</option></select></div>
      <div class="field"><label for="nd-amt">Deal amount (USD)</label><input class="input" id="nd-amt" type="number" min="1" step="any" placeholder="Optional"><span class="err-msg" id="nd-amt-err" hidden>Enter an amount above 0, or leave it blank.</span></div>
      <div class="field"><label for="nd-cls">Class <span class="req">*</span></label><select class="select" id="nd-cls" required disabled><option value="">Select a company first</option></select></div>
      <div class="field"><label for="nd-src">Source <span class="req">*</span></label><select class="select" id="nd-src" required>${OP.options(SOURCES, '', 'Select a source')}</select></div>
      <div class="field"><label for="nd-prod">Product <span class="req">*</span></label><select class="select" id="nd-prod" required>${OP.options(PRODUCTS, 'OneImport')}</select></div>
      <div class="field"><label for="nd-own">Sales owner <span class="req">*</span></label><select class="select" id="nd-own" required>${OP.options(salesUsers().map(u => ({ value: u.id, label: `${u.name} · ${u.role}` })), '', 'Select owner')}</select></div>
      <div class="field full"><label for="nd-note">Note</label><textarea class="textarea" id="nd-note" placeholder="Additional context for this deal"></textarea></div>
    </div>`,
    actions: [{ label: 'Cancel' }, { label: 'Create deal', kind: 'primary', id: 'nd-go', onClick: (close, r) => {
      const v = s => r.querySelector(s).value.trim();
      if (!valid(r)) return;
      const id = nextId();
      const x = { id, companyId: v('#nd-co'), name: OP.company(v('#nd-co')).name, amount: +v('#nd-amt') || 0, currency: 'USD', ownerId: v('#nd-own'), cls: v('#nd-cls'),
        created: OP.fmt.iso(OP.TODAY), stage: 'prospect', contactId: v('#nd-ct'), product: v('#nd-prod'), source: v('#nd-src'), rfqIds: [], quoteIds: [], shipmentIds: [], note: v('#nd-note') };
      D.deals.unshift(x);
      addHistory(id, { t: 'Deal created in Prospect', tag: 'Prospect' });
      emitDeal(id); close(); OP.toast(`${id} created for ${x.name}`); OP.refresh();
    } }],
    onOpen(r) {
      const co = r.querySelector('#nd-co'), ct = r.querySelector('#nd-ct'), cls = r.querySelector('#nd-cls'), own = r.querySelector('#nd-own');
      const fill = (contactId) => {
        const c = OP.company(co.value);
        if (!c) return;
        const cts = D.contacts.filter(k => k.companyId === c.id);
        ct.disabled = false;
        ct.innerHTML = cts.length ? OP.options(cts.map(k => ({ value: k.id, label: `${k.name}${k.title ? ' · ' + k.title : ''}` })), contactId || cts[0].id) : '<option value="">No contacts yet. Use + to add one</option>';
        cls.disabled = false; cls.innerHTML = OP.options(CLASSES, c.cls);
        if (c.ownerId && own.querySelector(`option[value="${c.ownerId}"]`)) own.value = c.ownerId;
        upd();
      };
      const upd = () => { r.querySelector('#nd-go').disabled = !valid(r, true); };
      co.onchange = () => fill(); [ct, cls, own, r.querySelector('#nd-prod'), r.querySelector('#nd-src')].forEach(s => s.onchange = upd);
      r.querySelector('#nd-amt').oninput = upd;
      r.querySelector('#nd-add').onclick = () => companyContactModal({ name: (OP.company(co.value) || {}).name || '' }, (c, k) => {
        co.innerHTML = OP.options(companies().map(c2 => ({ value: c2.id, label: c2.name })), c.id, 'Select a company'); co.value = c.id; fill(k.id);
      });
      if (pre.companyId) fill();
      upd();
    },
  });
  function valid(r, quiet) {
    const v = s => r.querySelector(s).value.trim();
    const amt = v('#nd-amt'), amtOk = amt === '' || +amt > 0;
    if (!quiet) { r.querySelector('#nd-amt-err').hidden = amtOk; r.querySelector('#nd-amt').closest('.field').classList.toggle('err', !amtOk); }
    const ok = !!(v('#nd-co') && v('#nd-ct') && v('#nd-cls') && v('#nd-prod') && v('#nd-src') && v('#nd-own') && amtOk);
    if (!quiet && !ok) OP.validate(r);
    return ok;
  }
}

/* Add company & contact (also used from Companies tab). If the company exists, only the contact is added. */
function companyContactModal(pre = {}, done) {
  if (!canEdit()) return OP.toast("Your role can't add companies", 'error');
  const findCo = n => D.companies.find(c => c.name.toLowerCase() === n.trim().toLowerCase());
  OP.modal({
    title: pre.companyId ? 'Add contact' : 'Add company & contact', sub: pre.companyId ? `New contact at ${OP.company(pre.companyId).name}` : 'If the company already exists, this just adds the contact to it.',
    body: `<div class="form-grid">
      ${pre.companyId ? '' : `<div class="field full"><label for="cc-name">Company name <span class="req">*</span></label><input class="input" id="cc-name" required value="${E(pre.name || '')}" placeholder="e.g. Dangote Fertilizer" list="cc-list"><datalist id="cc-list">${D.companies.map(c => `<option value="${E(c.name)}">`).join('')}</datalist>
        <span class="hint" id="cc-hint" hidden>This company already exists. The contact below will be added to it.</span></div>
      <div class="field crm-newco"><label for="cc-ind">Industry <span class="req">*</span></label><input class="input" id="cc-ind" placeholder="e.g. Agro export"></div>
      <div class="field crm-newco"><label for="cc-tier">Class <span class="req">*</span></label><select class="select" id="cc-tier">${OP.options(CLASSES, 'SME')}</select></div>
      <div class="field crm-newco"><label for="cc-city">City</label><input class="input" id="cc-city" placeholder="e.g. Lagos"></div>
      <div class="field crm-newco"><label for="cc-email">Company email</label><input class="input" id="cc-email" type="email" placeholder="info@company.com"></div>
      <div class="field full crm-newco"><label for="cc-own">Sales owner <span class="req">*</span></label><select class="select" id="cc-own">${OP.options(salesUsers().map(u => ({ value: u.id, label: `${u.name} · ${u.role}` })), D.currentUserId, 'Select owner')}</select></div>
      <div class="full crm-sub-h">Contact information</div>`}
      <div class="field"><label for="cc-first">First name <span class="req">*</span></label><input class="input" id="cc-first" required></div>
      <div class="field"><label for="cc-last">Last name <span class="req">*</span></label><input class="input" id="cc-last" required></div>
      <div class="field"><label for="cc-title">Job title</label><input class="input" id="cc-title" placeholder="e.g. Logistics Manager"></div>
      <div class="field"><label for="cc-phone">Phone</label><input class="input" id="cc-phone" placeholder="+234 …"></div>
      <div class="field full"><label for="cc-cemail">Email <span class="req">*</span></label><input class="input" id="cc-cemail" type="email" required placeholder="name@company.com"><span class="err-msg" id="cc-err" hidden></span></div>
    </div>`,
    actions: [{ label: 'Cancel' }, { label: 'Add', kind: 'primary', onClick: (close, r) => {
      const v = s => (r.querySelector(s) || {}).value?.trim() || '';
      let ok = OP.validate(r);
      let co = pre.companyId ? OP.company(pre.companyId) : findCo(v('#cc-name'));
      if (!co && !pre.companyId) { ['#cc-ind', '#cc-own'].forEach(s => { const bad = !v(s); r.querySelector(s).closest('.field').classList.toggle('err', bad); if (bad) ok = false; }); }
      const em = v('#cc-cemail'), emOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em);
      const errEl = r.querySelector('#cc-err');
      if (em && !emOk) { errEl.hidden = false; errEl.textContent = 'Enter a valid email address.'; r.querySelector('#cc-cemail').closest('.field').classList.add('err'); ok = false; } else errEl.hidden = true;
      if (!ok) return;
      const isNew = !co;
      if (!co) {
        const slug = v('#cc-name').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'co';
        let id = 'c-' + slug; while (OP.company(id)) id += '-2';
        co = { id, name: v('#cc-name'), cls: v('#cc-tier'), industry: v('#cc-ind'), city: v('#cc-city') || 'Lagos', country: 'Nigeria', ownerId: v('#cc-own'), creditTerms: 'Prepaid', financeStatus: 'Not reviewed', created: OP.fmt.iso(OP.TODAY), email: v('#cc-email') };
        D.companies.push(co);
      }
      const k = { id: OP.uid('k'), companyId: co.id, name: `${v('#cc-first')} ${v('#cc-last')}`.trim(), title: v('#cc-title'), email: em, phone: v('#cc-phone') };
      D.contacts.push(k);
      OP.emit('data', { type: 'company', id: co.id });
      close(); OP.toast(isNew ? `${co.name} and ${k.name} added` : `${k.name} added to ${co.name}`);
      if (done) done(co, k); else OP.refresh();
    } }],
    onOpen(r) {
      const n = r.querySelector('#cc-name'); if (!n) return;
      const sync = () => { const ex = !!findCo(n.value); r.querySelector('#cc-hint').hidden = !ex; OP.qsa('.crm-newco', r).forEach(f => f.hidden = ex); };
      n.addEventListener('input', sync); sync();
    },
  });
}

/* ======================= DEAL PAGE ======================= */
/* Deal page: header (OP ID + 5 fields + actions) · left: deal history and activity in one feed ·
   right: sales owner (change) and linked records (ID, created, status) */
const dealUi = { feed: 'all' };
function dealPage(root, x) {
  OP.setCrumbs([{ label: 'CRM', href: '#crm' }, { label: x.id }]);
  const ct = ctOf(x), open = isOpen(x);
  /* the button before Close deal depends on the stage: Contacted → Send to Finance · Qualified → Create RFQ */
  const rv = REV[x.id] || {};
  const finWhy = rv.status === 'pending' ? 'Already with Finance' : rv.status === 'cleared' ? 'Finance already approved this deal' : rv.status === 'returned' ? 'Finance disqualified this customer' : !canEdit() ? "Your role can't send deals to Finance" : '';
  const stageBtn = !open ? ''
    : x.stage === 'contacted' ? `<button class="btn btn-primary btn-sm" data-act="sendFinance" data-id="${x.id}"${gate(!finWhy, finWhy)}>${OP.icon('money', 16)} Send to Finance</button>`
    : x.stage === 'qualified' ? `<button class="btn btn-primary btn-sm" data-act="createRfq" data-id="${x.id}"${gate(OP.can('rfq.create'), "Your role can't create RFQs")}>${OP.icon('rfq', 16)} Create RFQ</button>` : '';
  const cell = (k, v) => `<div class="crm-rh-cell"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  const owner = OP.user(x.ownerId) || {};
  root.innerHTML = `
    <a class="back" href="#crm">${OP.icon('arrowLeft', 16)} Back to pipeline</a>
    <div class="card crm-rh crm-dp-head">
      <div class="crm-rh-row">
        <div class="crm-rh-id"><h1 class="tnum">${x.id}</h1>${stageDrop(x)}${reviewPill(x.id)}</div>
        <div class="crm-dp-acts">
          ${stageBtn}
          ${open ? `<button class="btn btn-dark btn-sm" data-act="closeDeal" data-id="${x.id}"${gate(canEdit(), "Your role can't close deals")}>${OP.icon('flag', 15)} Close deal</button>` : ''}
          <button class="btn btn-outline btn-sm btn-icon" data-act="dealMenu" data-id="${x.id}" aria-label="More actions">${OP.icon('more', 16)}</button>
        </div>
      </div>
      <div class="crm-rh-strip">
        ${cell('Company name', `<a class="link" href="${OP.link('crm', 'company', x.companyId)}">${E(x.name)}</a>`)}
        ${cell('Contact', ct.name ? `${E(ct.name)}${ct.title ? `<small class="crm-dp-sub">${E(ct.title)}</small>` : ''}` : '<span class="muted">Not set</span>')}
        ${cell('Product', E(x.product || '—'))}
        ${cell('Deal amount', `<span class="gold tnum">${amtHtml(x.amount)}</span>`)}
        ${cell('Class', clsChip(x.cls))}
      </div>
    </div>
    <div class="crm-dp-cols">
      <div class="card card-pad crm-dp-feed">
        <div class="crm-card-h"><div class="card-title">Deal history</div>
          <button class="btn btn-outline btn-sm" data-act="addActivity" data-id="${x.id}"${gate(canEdit(), "Your role can't log activities")}>${OP.icon('plus', 15)} Add activity</button></div>
        <div class="seg light crm-dp-seg" role="tablist">${[['all', 'All'], ['history', 'History'], ['activity', 'Activities']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${dealUi.feed === k}" class="${dealUi.feed === k ? 'on' : ''}" data-act="dealFeed" data-k="${k}" data-id="${x.id}">${l}</button>`).join('')}</div>
        ${feedHtml(x)}
      </div>
      <div class="stack">
        <div class="card card-pad">
          <div class="crm-card-h"><div class="card-title">Sales owner</div>
            <button class="btn btn-ghost btn-sm btn-icon" data-act="reassign" data-id="${x.id}" aria-label="Change sales owner" title="Change sales owner"${gate(canReassign(x), `Only ${uname(x.ownerId)} or a sales manager can change the owner`)}>${OP.icon('refresh', 16)}</button></div>
          <div class="crm-owner">${OP.avatar(x.ownerId, 'av-md')}<div><b>${E(uname(x.ownerId))}</b><small>${E(owner.title || owner.role || '')}</small></div></div>
        </div>
        ${linkedList(x)}
      </div>
    </div>`;
}
/* the stage pill doubles as a stage picker: picking a stage runs the same move as dragging the card */
function stageDrop(x) {
  if (!canEdit()) return stageChip(x);
  const lbl = x.outcome === 'won' ? 'Won' : x.outcome === 'lost' ? 'Lost' : stageLabel(x.stage);
  const kind = x.outcome === 'won' ? 'won' : x.outcome === 'lost' ? 'lost' : 'open';
  return `<button type="button" class="crm-stage-dd crm-stage-${kind}" data-act="stageMenu" data-id="${x.id}" aria-haspopup="menu" aria-label="Stage: ${E(lbl)}. Change stage">${E(lbl)}${OP.icon('chevDown', 14)}</button>`;
}
ACT.stageMenu = (d, el) => {
  const x = OP.deal(d.id); if (!x) return;
  const cur = x.stage === 'closed' ? 'closed' : x.stage;
  const o = STAGES.map(s => s.key), ci = o.indexOf(cur);
  OP.menu(el, STAGES.map((s, i) => ({ label: s.key === 'closed' ? 'Closed (Won / Lost)' : s.label, icon: s.key === cur ? 'check' : i < ci ? 'arrowLeft' : 'arrowRight',
    onClick: () => { if (s.key === cur) return; moveDeal(x.id, s.key); } })));
};
ACT.dealFeed = d => { dealUi.feed = d.k; OP.refresh(); };
ACT.reassign = d => { const x = OP.deal(d.id); if (x) reassignModal(x); };
/* one feed: deal history events and logged activities, newest first */
function feedHtml(x) {
  const ev = hist(x.id).map(e => ({ kind: 'h', at: e.at, e })).concat([{ kind: 'h', at: x.created + 'T09:00', e: { t: 'Deal created', at: x.created + 'T09:00', created: true, by: x.ownerId } }]);
  const acts = D.activities.filter(a => a.dealId === x.id).map(a => ({ kind: 'a', at: `${a.date}T${a.time || '09:00'}`, a }));
  const list = (dealUi.feed === 'history' ? ev : dealUi.feed === 'activity' ? acts : ev.concat(acts)).sort((p, q) => String(q.at).localeCompare(String(p.at)));
  if (!list.length) return `<div class="crm-empty-box">${dealUi.feed === 'activity' ? 'No meetings or calls logged yet.' : 'Nothing yet.'}</div>`;
  const infoEv = (REV[x.id] || {}).status === 'info' && isOpen(x) ? (hist(x.id).find(e => e.tag === 'More info') || null) : null;
  const icon = a => a.meetingType === 'Call' ? 'phone' : a.meetingType === 'Email' ? 'mail' : a.meetingType === 'In-Person Meeting' ? 'users' : 'message';
  return `<ol class="crm-hist">${list.map(it => it.kind === 'h' ? `<li class="crm-ev">
      <div class="crm-ev-r"><b>${linkify(it.e.t)}</b>${it.e.tag ? `<span class="crm-tag ${it.e.tagCls ? 'crm-tag-' + it.e.tagCls : ''}">${E(it.e.tag)}</span>` : ''}</div>
      <div class="crm-ev-meta">${it.e.created ? `${E(uname(it.e.by))} · ${OP.fmt.dateLong(it.e.at)}` : when(it.e.at, it.e.by)}</div>
      ${it.e.comment ? `<div class="crm-ev-cm">${linkify(it.e.comment)}</div>` : ''}
      ${it.e === infoEv ? `<div class="crm-ev-act-row"><button type="button" class="btn btn-primary btn-xs" data-act="sendFinance" data-id="${x.id}"${gate(canEdit(), "Your role can't send deals to Finance")}>${OP.icon('send', 13)} Resend to Finance</button></div>` : ''}</li>`
    : `<li class="crm-ev crm-ev-act"><button type="button" class="crm-act-row" data-act="editActivity" data-aid="${it.a.id}">
      <span class="crm-act-ico">${OP.icon(icon(it.a), 16)}</span>
      <span class="crm-act-tx"><b>${E(it.a.description || it.a.subject)}</b><small>${OP.fmt.dateLong(it.a.date)}${it.a.time ? ' · ' + E(fmtTime(it.a.time)) : ''} · ${E(it.a.meetingType)}${it.a.product ? ' · ' + E(it.a.product) : ''}</small></span>
      ${OP.chip(ACT_STATUS[it.a.status][0], ACT_STATUS[it.a.status][1])}</button></li>`).join('')}</ol>`;
}
/* linked records: RFQs, quotes and shipments for the deal · ID (link) · created · status */
/* what a deal links to depends on its stage: Prospect / Contacted → nothing · Qualified → RFQs ·
   Quote Issued → RFQs + quotes · Won → RFQs + quotes + shipments · Lost → RFQs + quotes (if it got that far) */
const LINKS_BY_STAGE = { prospect: [], contacted: [], qualified: ['rfq'], quote: ['rfq', 'quote'], won: ['rfq', 'quote', 'ship'], lost: ['rfq', 'quote'] };
function linkedList(x) {
  const show = LINKS_BY_STAGE[x.outcome || x.stage] || [];
  const rows = [
    ...(!show.includes('rfq') ? [] : dealRfqs(x)).map(r => ({ ic: 'rfq', cls: 'crm-ico-r', id: r.id, href: OP.link('rfq', r.id), at: r.created, st: OP.chip(r.status, RFQ_KIND[r.status] || 'grey') })),
    ...(!show.includes('quote') ? [] : dealQuotes(x)).map(q => ({ ic: 'quote', cls: 'crm-ico-q', id: q.id, href: OP.link('quotes', q.id), at: q.createdAt || q.issued, st: OP.chip(q.status, Q_KIND[q.status] || 'grey') })),
    ...(!show.includes('ship') ? [] : dealShipments(x)).map(s => ({ ic: 'ship', cls: 'crm-ico-s', id: s.id, href: OP.link('shipments', s.id), at: s.created, st: OP.chip(s.status, SH_KIND[s.status] || 'grey') })),
  ];
  /* same style for every row: "16 Aug 2026, 10:00", or "19 Aug 2026" when only a date is stored */
  const ts = v => !v ? '—' : String(v).length > 10 ? OP.fmt.dateTime(v) : new Date(String(v).slice(0, 10) + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `<div class="card card-pad">
    <div class="card-title">Linked records</div>
    ${rows.length ? `<ul class="crm-lr">${rows.map(r => `<li><span class="crm-node-ico ${r.cls}">${OP.icon(r.ic, 15)}</span>
        <div class="crm-lr-tx"><a class="link tnum" href="${r.href}">${r.id}</a><small>Created ${E(ts(r.at))}</small></div>${r.st}</li>`).join('')}</ul>`
      : `<div class="crm-empty-box">${!show.length ? 'Linked records start once the deal is Qualified.' : x.outcome === 'lost' ? 'This deal was lost before an RFQ was raised.' : x.stage === 'qualified' ? 'No RFQ yet. Use Create RFQ to get this deal priced.' : 'No RFQ, quote or shipment linked to this deal yet.'}</div>`}
  </div>`;
}
function activityRows(list) {
  list = list.slice().sort((a, b) => b.date.localeCompare(a.date));
  if (!list.length) return '<div class="crm-empty-box">No meetings or calls logged yet.</div>';
  return `<div class="crm-acts">${list.map(a => `<button class="crm-act-row" data-act="editActivity" data-aid="${a.id}">
    <span class="crm-act-ico">${OP.icon(a.meetingType === 'Call' ? 'phone' : a.meetingType === 'Email' ? 'mail' : a.meetingType === 'In-Person Meeting' ? 'users' : 'message', 16)}</span>
    <span class="crm-act-tx"><b>${E(a.description || a.subject)}</b><small>${OP.fmt.dateLong(a.date)}${a.time ? ' · ' + E(fmtTime(a.time)) : ''} · ${E(a.meetingType)}${a.product ? ' · ' + E(a.product) : ''}</small></span>
    ${OP.chip(ACT_STATUS[a.status][0], ACT_STATUS[a.status][1])}</button>`).join('')}</div>`;
}
function fmtTime(t) { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`; }
function historyHtml(x) {
  const ev = hist(x.id).concat([{ t: 'Deal created', at: x.created + 'T09:00', created: true, by: x.ownerId }]);
  return `<ol class="crm-hist">${ev.map(e => `<li class="crm-ev">
    <div class="crm-ev-r"><b>${linkify(e.t)}</b>${e.tag ? `<span class="crm-tag ${e.tagCls ? 'crm-tag-' + e.tagCls : ''}">${E(e.tag)}</span>` : ''}</div>
    <div class="crm-ev-meta">${e.created ? `${E(uname(e.by))} · ${OP.fmt.dateLong(e.at)} · ${OP.fmt.rel(OP.fmt.iso(OP.fmt.toDate(e.at)))}` : when(e.at, e.by)}</div>
    ${e.comment ? `<div class="crm-ev-cm">${linkify(e.comment)}</div>` : ''}</li>`).join('')}</ol>`;
}
function linkify(s) {
  return E(s).replace(/\b(RFQ-\d{2,4}-(?:\d{2}-)?\d{3}|Q-\d{2,4}-(?:\d{2}-)?\d{3}|OP-\d{4}-\d{4}|Z[A-Z]{2,5}\d{6,8})\b/g, m => {
    if (m.startsWith('OP-') && !OP.deal(m)) return m;
    const href = m.startsWith('RFQ') ? OP.link('rfq', m) : m.startsWith('Q-') ? OP.link('quotes', m) : m.startsWith('OP-') ? OP.link('crm', 'deal', m) : OP.link('shipments', m);
    return `<a class="link" href="${href}">${m}</a>`;
  });
}
function linkedCard(x) {
  const rfqs = dealRfqs(x), quotes = dealQuotes(x), ships = dealShipments(x);
  const usedQ = new Set(), usedS = new Set();
  const shipNode = s => { usedS.add(s.id); return `<li class="crm-node"><div class="crm-node-row"><span class="crm-node-ico crm-ico-s">${OP.icon('ship', 15)}</span>
    <div class="crm-node-tx"><a class="link" href="${OP.link('shipments', s.id)}">${s.id}</a> ${OP.chip(s.status, SH_KIND[s.status] || 'grey')}<small>${E(s.mode)} · ${E(s.route)}${s.eta ? ' · ETA ' + OP.fmt.date(s.eta) : ''}</small></div></div></li>`; };
  const quoteNode = q => { usedQ.add(q.id); const sh = ships.filter(s => s.quoteId === q.id);
    return `<li class="crm-node"><div class="crm-node-row"><span class="crm-node-ico crm-ico-q">${OP.icon('quote', 15)}</span>
    <div class="crm-node-tx"><a class="link" href="${OP.link('quotes', q.id)}">${q.id}</a> ${OP.chip(q.status, Q_KIND[q.status] || 'grey')}<small>Issued ${OP.fmt.dateLong(q.issued)}${q.carrier ? ' · ' + E(q.carrier) : ''}</small></div>
    <span class="crm-node-amt tnum">${OP.fmt.money(qTotal(q), q.currency)}</span></div>${sh.length ? `<ul class="crm-tree">${sh.map(shipNode).join('')}</ul>` : ''}</li>`; };
  const rfqNode = r => { const qs = quotes.filter(q => q.rfqId === r.id);
    return `<li class="crm-node"><div class="crm-node-row"><span class="crm-node-ico crm-ico-r">${OP.icon('rfq', 15)}</span>
    <div class="crm-node-tx"><a class="link" href="${OP.link('rfq', r.id)}">${r.id}</a> ${OP.chip(r.status, RFQ_KIND[r.status] || 'grey')}<small>${E(r.service)} · ${E(r.origin.split(',')[0])} → ${E(r.destination.split(',')[0])}</small></div></div>
    ${qs.length ? `<ul class="crm-tree">${qs.map(quoteNode).join('')}</ul>` : ''}</li>`; };
  let html = rfqs.map(rfqNode).join('');
  html += quotes.filter(q => !usedQ.has(q.id)).map(quoteNode).join('');
  html += ships.filter(s => !usedS.has(s.id)).map(shipNode).join('');
  const canRfq = isOpen(x) && ['qualified', 'quote'].includes(x.stage);
  return `<div class="card card-pad">
    <div class="crm-card-h"><div class="card-title">Linked records</div>${canRfq ? `<button class="btn btn-outline btn-sm" data-act="createRfq" data-id="${x.id}"${gate(OP.can('rfq.create'), "Your role can't create RFQs")}>${OP.icon('plus', 15)} Create RFQ</button>` : ''}</div>
    <div class="crm-node-row crm-tree-top"><span class="crm-node-ico crm-ico-d">${OP.icon('crm', 15)}</span><div class="crm-node-tx"><b class="tnum">${x.id}</b> ${stageChip(x)}<small>Parent deal · ${E(x.name)} · RFQ → Quote → Shipment</small></div><span class="crm-node-amt tnum">${amtHtml(x.amount)}</span></div>
    ${html ? `<ul class="crm-tree crm-tree-kids">${html}</ul>` : `<div class="crm-empty-box">${canRfq ? 'No RFQ yet. Create one to get this deal priced.' : isOpen(x) ? 'RFQs can be raised once the deal is Qualified.' : 'No RFQ, quote or shipment linked to this deal.'}</div>`}
  </div>`;
}
/* Payment terms checklist tracker (sent → under review → reviewed) */
function financeTracker(x) {
  let r = REV[x.id];
  if (r && r.status === 'withdrawn') r = null;
  if (!r && (!isOpen(x) || x.stage === 'quote')) return '';
  const review = cpLink('review', x.id);
  let pill, steps, foot = '';
  const sendGate = gate(canEdit(), "Your role can't send deals to Finance");
  if (!r) {
    pill = OP.chip('Not sent to Finance', 'grey');
    steps = [['todo', 'Sent to Finance', 'Not sent yet'], ['todo', 'Under review by Finance', 'Waiting'], ['todo', 'Reviewed by Finance', 'Waiting']];
    foot = `<span>${x.stage === 'qualified' ? 'This deal reached Qualified before the Finance check. Send the profile to confirm payment terms.' : 'The customer profile goes to Finance when you move this deal to Qualified.'}</span><button class="btn btn-sm btn-primary" data-act="sendFinance" data-id="${x.id}"${sendGate}>Send to Finance</button>`;
  } else {
    const nd = r.docs ? Object.keys(r.docs).length : 0;
    const sent = ['done', 'Sent to Finance', `${when(r.sentAt, r.sentBy)}${r.mailedTo ? `<br>Emailed to ${E(r.mailedTo)}` : ''}${nd ? `<br>${nd} document${nd === 1 ? '' : 's'} attached` : ''}`];
    const opened = r.openedAt ? ['done', 'Under review by Finance', `Opened by ${when(r.openedAt, r.openedBy)}`] : null;
    if (r.status === 'pending') {
      pill = OP.chip(r.openedAt ? 'Under Finance review' : 'Sent to Finance', 'gold');
      steps = [sent, opened ? ['now', opened[1], opened[2]] : ['now', 'Under review by Finance', 'Waiting for Finance to open the profile'], ['todo', 'Reviewed by Finance', 'Waiting']];
      foot = `<span>You'll be notified when Finance has reviewed the profile.</span><a class="btn btn-sm btn-outline" href="${review}">View customer profile ${OP.icon('chevRight', 15)}</a>`;
    } else if (r.status === 'info') {
      pill = OP.chip('Finance needs more info', 'gold');
      steps = [sent, opened || ['done', 'Under review by Finance', ''], ['bad', 'Reviewed: more information needed', `${when(r.reviewedAt, r.reviewedBy)}<br><b>${E(r.infoNeeded || r.comment || '')}</b>`]];
      foot = `<span>Add what Finance asked for, then send the profile again.</span><button class="btn btn-sm btn-primary" data-act="sendFinance" data-id="${x.id}"${sendGate}>Resend to Finance</button>`;
    } else if (r.status === 'returned') {
      pill = OP.chip('Disqualified by Finance', 'red');
      steps = [sent, opened || ['done', 'Under review by Finance', ''], ['bad', 'Reviewed: customer disqualified', `${when(r.reviewedAt, r.reviewedBy)}<br><b>${E(r.comment)}</b>`]];
      foot = `<span>Finance's decision is final for this deal. It can't move to Qualified.</span>`;
    } else {
      pill = OP.chip('Reviewed by Finance', 'green', 'check');
      steps = [sent, opened || ['done', 'Under review by Finance', ''], ['done', 'Reviewed: cleared', `${when(r.reviewedAt, r.reviewedBy)}<br>${E(clsLine(x, r))}`]];
      foot = readyForQ(x.id) && isOpen(x)
        ? `<span><b>Ready to move to Qualified.</b></span><button class="btn btn-sm btn-dark" data-act="moveQualified" data-id="${x.id}"${gate(canEdit(), "Your role can't move deals")}>Move to Qualified</button>`
        : `<span>Payment terms checklist cleared.</span><a class="btn btn-sm btn-outline" href="${review}">View review ${OP.icon('chevRight', 15)}</a>`;
    }
  }
  return `<div class="card card-pad">
    <div class="crm-card-h"><div class="card-title">Payment terms checklist</div><div class="row-tight"><span class="crm-lock">${OP.icon('lock', 12)} Read only</span>${pill}</div></div>
    <ol class="crm-ftrack">${steps.map(([st, t, d]) => `<li class="crm-ft-${st}"><span class="crm-ft-dot">${st === 'done' ? OP.icon('check', 12, 3) : st === 'bad' ? '!' : ''}</span><div><b>${t}</b><small>${d}</small></div></li>`).join('')}</ol>
    <div class="crm-ftrack-f">${foot}</div>
    ${r && r.status === 'cleared' ? `<div class="crm-ck-detail"><div class="kv c2"><div class="crm-full"><div class="k">Customer classification</div><div class="v">${E(clsLine(x, r))}</div></div></div>
      ${r.finComment ? `<div class="crm-fin-cmt"><b>Finance comment</b>${E(r.finComment)}</div>` : ''}
      <details class="crm-kyc-all"><summary>View checklist</summary>${checklistSummary(r.a, false, x, r)}</details></div>` : ''}
  </div>`;
}
function checklistSummary(a, withCls, x, r) {
  return `${withCls && x ? `<div class="kv c2" style="margin-top:14px"><div class="crm-full"><div class="k">Customer classification</div><div class="v">${E(clsLine(x, r))}</div></div></div>` : ''}
    ${KYC_SECTIONS.map((sec, si) => si === 0 ? (x ? `<div class="crm-kyc-grp"><b>${sec.h}</b><ul>
        <li class="${a.tier ? 'on' : ''}"><span class="crm-bx">${a.tier ? OP.icon('check', 11, 3) : ''}</span><span><b>Customer tier:</b> ${a.tier ? E(tierName(a.tier)) : 'Not recorded'}</span></li></ul></div>` : '')
      : `<div class="crm-kyc-grp"><b>${sec.h}</b><ul>${sec.q.flatMap(q => q.opts.map(o => {
      const na = o.creditOnly && !isCredit(a), on = has(a, q.id, o.v);
      return `<li class="${on ? 'on' : ''}"><span class="crm-bx">${on ? OP.icon('check', 11, 3) : ''}</span><span>${optText(o)}${na ? ' · not applicable' : ''}</span></li>`;
    })).join('')}</ul></div>`).join('')}`;
}

/* deal actions */
ACT.createRfq = d => { const x = OP.deal(d.id); if (!x || !isOpen(x) || !['qualified', 'quote'].includes(x.stage)) return OP.toast('Move the deal to Qualified to raise an RFQ', 'error'); if (OP.newRfq) return OP.newRfq(d.id); OP.go('rfq', 'new', d.id); };
ACT.closeDeal = d => closeDealModal(d.id);
ACT.editDeal = d => editDealModal(d.id);
ACT.addActivity = d => activityModal({ dealId: d.id });
ACT.editActivity = d => activityModal({ activityId: d.aid });
ACT.sendFinance = d => { const r = REV[d.id]; if (r && r.status === 'pending') return OP.toast('This deal is already with Finance', 'error'); sendFinanceModal(d.id, { stage: 'qualified' }); };
ACT.moveQualified = d => moveDeal(d.id, 'qualified'); /* cleared deal: not gated, so this opens the confirm modal */
ACT.dealMenu = (d, el) => {
  const x = OP.deal(d.id), r = REV[x.id];
  OP.menu(el, [
    { label: 'Edit', icon: 'edit', onClick: () => canEdit() ? editDealModal(x.id) : OP.toast("Your role can't edit deals", 'error') },
    ...(isOpen(x) && (!r || ['withdrawn', 'info'].includes(r.status) || !r.status) ? [{ label: 'Send to Finance', icon: 'money', onClick: () => canEdit() ? sendFinanceModal(x.id, { stage: 'qualified' }) : OP.toast("Your role can't send deals to Finance", 'error') }] : []),
  ]);
};

function reassignModal(x) {
  if (!canReassign(x)) return OP.toast(`Only ${uname(x.ownerId)} or a sales manager can reassign this deal`, 'error');
  OP.modal({
    title: 'Reassign deal', sub: `${x.name} · ${x.id}`,
    body: `<div class="crm-owner" style="margin-bottom:16px">${OP.avatar(x.ownerId, 'av-md')}<div><b>${E(uname(x.ownerId))}</b><small>Current owner</small></div></div>
      <div class="field"><label for="ra-u">New owner <span class="req">*</span></label><select class="select" id="ra-u" required>${OP.options(salesUsers().filter(u => u.id !== x.ownerId).map(u => ({ value: u.id, label: `${u.name} · ${u.role}` })), '', 'Select a sales team member')}</select></div>
      <div class="field" style="margin-top:14px"><label for="ra-c">Comment</label><input class="input" id="ra-c" placeholder="Why is this changing?"></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Reassign', kind: 'dark', onClick: (close, r) => {
      if (!OP.validate(r)) return;
      const to = r.querySelector('#ra-u').value, from = x.ownerId;
      x.ownerId = to;
      addHistory(x.id, { t: `Owner changed from ${uname(from)} to ${uname(to)}`, tag: 'Owner', comment: r.querySelector('#ra-c').value.trim() || undefined });
      OP.notify({ text: `${x.name} (${x.id}) was assigned to ${uname(to)}.`, href: OP.link('crm', 'deal', x.id) });
      emitDeal(x.id); close(); OP.toast(`Deal reassigned to ${uname(to)}`); OP.refresh();
    } }],
  });
}

/* ---------- close deal (won / lost with reason) ---------- */
/* Closed: Won asks "Why did we win?" (§4), Lost asks "Why did we lose this deal?" (§5, any stage).
   Pick one; Others opens a required text box; Move deal stays disabled until answered. Manual only. */
const WIN_Q = { q: 'Why did we win?', opts: ['Price', 'Transit time', 'Service scope', 'Existing relationship', 'Payment terms', 'Others'], other: 'Tell us why' };
const LOSS_Q = { q: 'Why did we lose this deal?', opts: ['Price too high', 'Lost to a competitor', 'Shipment cancelled', 'No response / quote expired', 'Failed qualification', "Can't serve route or cargo", 'Others'], other: 'Tell us why' };
function closeDealModal(id, pre = {}) {
  const x = OP.deal(id);
  if (!canEdit()) return OP.toast("Your role can't close deals", 'error');
  const grp = name => r => { const v = (r.querySelector(`input[name="${name}"]:checked`) || {}).value, t = r.querySelector(`#${name}-t`).value.trim(); return !v || (v === 'Others' && !t) ? null : { pick: v, a: v === 'Others' ? t : v, other: v === 'Others' }; };
  const winAns = grp('cl-w'), lossAns = grp('cl-l');
  OP.modal({
    title: `Move ${x.id} to Closed?`, sub: `${x.name} · How did this deal end?`,
    body: `<div id="cl-ft"></div><div class="crm-mq-opts crm-wl" role="radiogroup" aria-label="How did this deal end?" style="margin-top:14px">
      <label class="crm-mq-opt"><input type="radio" name="cl" value="won" ${pre.out !== 'lost' ? 'checked' : ''}><span>Won</span></label>
      <label class="crm-mq-opt"><input type="radio" name="cl" value="lost" ${pre.out === 'lost' ? 'checked' : ''}><span>Lost</span></label></div>
      <div id="cl-wq">${mqHtml(WIN_Q, 'cl-w', WIN_Q.other)}</div>
      <div id="cl-lq" hidden>${mqHtml(LOSS_Q, 'cl-l', LOSS_Q.other)}</div>
      <div id="cl-kyc"></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Move deal', kind: 'primary', id: 'cl-go', onClick: (close, r) => {
      const out = r.querySelector('input[name=cl]:checked').value;
      const ans = out === 'lost' ? lossAns(r) : winAns(r); if (!ans) return false;
      const q = out === 'lost' ? LOSS_Q.q : WIN_Q.q;
      if (out === 'won' && needsKyc(x, 'won')) { close(); return sendFinanceModal(id, { stage: 'won', comment: `${q} ${ans.a}`, apply: pre.apply }); }
      if (pre.apply) pre.apply();
      (x.stageReasons ||= {})[out] = { q, a: ans.a, other: ans.other, at: nowIso(), by: D.currentUserId };
      applyStage(x, out, [`${q} ${ans.a}`, pre.comment].filter(Boolean).join(' · '));
      if (out === 'lost') { x.lostReason = ans.a; x.lostNote = pre.comment || ans.a; }
      close(); OP.toast(`${x.id} marked ${out === 'won' ? 'Won' : 'Lost'}`); OP.refresh();
    } }],
    onOpen(r) {
      const go = r.querySelector('#cl-go');
      const valid = () => { const lost = r.querySelector('input[name=cl]:checked').value === 'lost'; const ok = !!(lost ? lossAns(r) : winAns(r)); go.disabled = !ok; go.setAttribute('aria-disabled', String(!ok)); };
      ['cl-w', 'cl-l'].forEach(n => {
        const box = r.querySelector(`#${n}-t`).closest('.crm-mq-other');
        r.querySelector(`input[name="${n}"]`).closest('.crm-mq-opts').addEventListener('change', () => { const v = (r.querySelector(`input[name="${n}"]:checked`) || {}).value; box.hidden = v !== 'Others'; if (!box.hidden) r.querySelector(`#${n}-t`).focus(); valid(); });
        r.querySelector(`#${n}-t`).addEventListener('input', valid);
      });
      const sync = () => {
        const lost = r.querySelector('input[name=cl]:checked').value === 'lost';
        r.querySelector('#cl-wq').hidden = lost; r.querySelector('#cl-lq').hidden = !lost;
        r.querySelector('#cl-ft').innerHTML = fromTo(x, lost ? 'Lost' : 'Won');
        const kyc = !lost && needsKyc(x, 'won');
        r.querySelector('#cl-kyc').innerHTML = kyc ? `<div class="crm-callout crm-callout-ok" style="margin-top:14px">${OP.icon('info', 16)}<span>Finance hasn't cleared this customer yet. Next you'll send the profile to Finance.</span></div>` : '';
        go.textContent = kyc ? 'Continue' : 'Move deal';
        valid();
      };
      OP.qsa('input[name=cl]', r).forEach(i => i.onchange = sync); sync();
    },
  });
}

/* ---------- edit deal ---------- */
function editDealModal(id) {
  const x = OP.deal(id);
  if (!canEdit()) return OP.toast("Your role can't edit deals", 'error');
  const cur = x.outcome || x.stage;
  const stageOpts = [...STAGES.slice(0, 4).map(s => ({ value: s.key, label: s.label })), { value: 'won', label: 'Closed · Won' }, { value: 'lost', label: 'Closed · Lost' }];
  const reassign = canReassign(x);
  OP.modal({
    title: 'Edit deal', sub: x.id, size: 'wide',
    body: `<div class="form-grid">
      <div class="field"><label for="e-co">Company <span class="req">*</span></label><select class="select" id="e-co" required>${OP.options(D.companies.slice().sort((a, b) => a.name.localeCompare(b.name)).map(c => ({ value: c.id, label: c.name })), x.companyId)}</select></div>
      <div class="field"><label for="e-ct">Contact</label><select class="select" id="e-ct"></select></div>
      <div class="field"><label for="e-a">Amount (USD)</label><input class="input" id="e-a" type="number" min="0" step="any" value="${x.amount || ''}" placeholder="Optional"></div>
      <div class="field"><label for="e-c">Class</label><select class="select" id="e-c">${OP.options(CLASSES, x.cls)}</select></div>
      <div class="field"><label for="e-src">Source <span class="req">*</span></label><select class="select" id="e-src" required>${OP.options(SOURCES, x.source, x.source ? null : 'Select a source')}</select></div>
      <div class="field"><label for="e-p">Product</label><select class="select" id="e-p">${OP.options(PRODUCTS.includes(x.product) ? PRODUCTS : [x.product, ...PRODUCTS], x.product)}</select></div>
      <div class="field"><label for="e-o">Sales owner</label>${reassign ? `<select class="select" id="e-o">${OP.options(salesUsers().map(u => ({ value: u.id, label: u.name })), x.ownerId)}</select>`
        : `<input class="input" value="${E(uname(x.ownerId))}" disabled><span class="hint">Only ${E(uname(x.ownerId))} or a sales manager can reassign this deal.</span>`}</div>
      <div class="field"><label for="e-r">Route</label><input class="input" id="e-r" value="${E(x.route || '')}" placeholder="e.g. Ningbo, China → Apapa, Nigeria"></div>
      <div class="field"><label for="e-cm">Commodity</label><input class="input" id="e-cm" value="${E(x.commodity || '')}"></div>
      <div class="field"><label for="e-s">Stage</label><select class="select" id="e-s">${OP.options(stageOpts, cur)}</select></div>
      <div class="field"><label for="e-v">Volume</label><input class="input" id="e-v" value="${E(x.volume || '')}" placeholder="e.g. 2 × 40 HC a month"></div>
      <div class="full" id="e-msg"></div>
      <div class="field full"><label for="e-n">Note</label><textarea class="textarea" id="e-n">${E(x.note || '')}</textarea></div>
      <div class="field full"><label for="e-why" id="e-why-l">Comment</label><input class="input" id="e-why" placeholder="Why is this changing?"></div>
    </div>`,
    actions: [{ label: 'Cancel' }, { label: 'Save changes', kind: 'dark', id: 'e-save', onClick: (close, r) => {
      const v = s => r.querySelector(s) ? r.querySelector(s).value.trim() : '';
      const s = v('#e-s');
      if (!OP.validate(r)) return;
      const edits = { companyId: v('#e-co'), contactId: v('#e-ct') || null, amount: Math.max(0, +v('#e-a') || 0), cls: v('#e-c'), product: v('#e-p'), source: v('#e-src'), route: v('#e-r'), commodity: v('#e-cm'), volume: v('#e-v'), note: v('#e-n') };
      if (r.querySelector('#e-o')) edits.ownerId = v('#e-o');
      const cm = v('#e-why') || undefined;
      const blocked = s === 'qualified' && x.stage !== 'qualified' && (REV[x.id] || {}).status === 'pending';
      if (blocked) return;
      const apply = () => {
        const changed = Object.keys(edits).filter(k => (x[k] || '') !== (edits[k] || ''));
        const prevOwner = x.ownerId;
        Object.assign(x, edits); x.name = OP.company(x.companyId).name;
        if (edits.ownerId && edits.ownerId !== prevOwner) addHistory(x.id, { t: `Owner changed from ${uname(prevOwner)} to ${uname(edits.ownerId)}`, tag: 'Owner' });
        else if (changed.length) addHistory(x.id, { t: 'Deal details updated', tag: 'Edited', comment: cm });
      };
      if (needsKyc(x, s)) { close(); return sendFinanceModal(x.id, { stage: s, comment: cm, apply }); }
      const stageChange = (s === 'won' || s === 'lost') ? x.outcome !== s : (s !== x.stage || !!x.outcome);
      if (stageChange) {
        close();
        if (s === 'won' || s === 'lost') return closeDealModal(x.id, { out: s, comment: cm, apply });
        return confirmStage(x, s, c => { apply(); applyStage(x, s, c); OP.toast(`${x.id} moved to ${stageLabel(s)}`); OP.refresh(); }, cm || '');
      }
      apply();
      emitDeal(x.id); close(); OP.toast('Deal updated'); OP.refresh();
    } }],
    onOpen(r) {
      const co = r.querySelector('#e-co'), ct = r.querySelector('#e-ct');
      const fillCt = () => { const cts = D.contacts.filter(k => k.companyId === co.value); ct.innerHTML = OP.options(cts.map(k => ({ value: k.id, label: k.name })), co.value === x.companyId ? x.contactId : (cts[0] || {}).id, cts.length ? null : 'No contacts'); };
      co.onchange = fillCt; fillCt();
      const chk = () => {
        const s = r.querySelector('#e-s').value, rv = REV[x.id] || {};
        const held = s === 'qualified' && x.stage !== 'qualified' && rv.status === 'pending';
        const kyc = !held && needsKyc(x, s);
        const closing = (s === 'won' || s === 'lost') && s !== x.outcome;
        r.querySelector('#e-msg').innerHTML = held ? `<div class="crm-callout">${OP.icon('alert', 16)}<span>This deal is with Finance for review. It moves to Qualified when Finance clears it.</span></div>`
          : kyc ? `<div class="crm-callout crm-callout-ok">${OP.icon('info', 16)}<span>Next you'll tick the customer classification and send the customer profile to Finance. Finance completes the rest of the checklist and notifies you when the deal is ready to move to Qualified.</span></div>` : '';
        const b = r.querySelector('#e-save'); b.textContent = kyc || closing || (s !== (x.outcome || x.stage)) ? 'Continue' : 'Save changes'; b.disabled = held;
      };
      r.querySelector('#e-s').onchange = chk; chk();
    },
  });
}

/* ---------- activities (add / edit modal, log drawer) ---------- */
function activityFields(type, a) {
  const date = `<div class="field"><label for="da-date">Date</label><input class="input" type="date" id="da-date" value="${E(a.date || OP.fmt.iso(OP.TODAY))}"></div>`;
  const time = `<div class="field"><label for="da-time">Time</label><input class="input" type="time" id="da-time" value="${E(a.time || '')}"></div>`;
  const note = `<div class="field full"><label for="da-note">Note</label><textarea class="textarea" id="da-note" placeholder="Additional notes">${E(a.note || '')}</textarea></div>`;
  const desc = (l, ph) => `<div class="field full"><label for="da-desc">${l} <span class="req">*</span></label><textarea class="textarea" id="da-desc" required placeholder="${ph}">${E(a.description || '')}</textarea></div>`;
  if (type === 'Call') return desc('Call purpose', 'What is this call about?') + date + time + `<div class="field"><label for="da-dur">Duration (minutes)</label><input class="input" type="number" min="1" id="da-dur" placeholder="e.g. 30" value="${E(a.duration || '')}"></div><div></div>` + note;
  if (type === 'In-Person Meeting') return desc('Meeting agenda', 'What will be discussed?') + date + time + `<div class="field full"><label for="da-loc">Location</label><input class="input" id="da-loc" placeholder="e.g. Client's Lagos office, or a video call link" value="${E(a.location || '')}"></div>` + note;
  if (type === 'Email') return desc('Email summary', 'What was this email about?') + date;
  return desc('Comment', 'Add a quick note. You can fill in details later.') + date;
}
function activityModal({ activityId, dealId, companyId } = {}) {
  if (!canEdit()) return OP.toast("Your role can't log activities", 'error');
  const a = activityId ? D.activities.find(z => z.id === activityId) : null;
  if (activityId && !a) return;
  const dealCtx = OP.deal(dealId || (a && a.dealId) || '');
  const fixed = !!dealId; // opened from a deal: customer, deal and owner come from the deal
  const prodKnown = a ? (ACT_PRODUCTS.includes(a.product) ? a.product : (a.product ? 'Other' : ACT_PRODUCTS[0])) : (dealCtx && ACT_PRODUCTS.includes(dealCtx.product) ? dealCtx.product : ACT_PRODUCTS[0]);
  const types = a && !MEETING_TYPES.includes(a.meetingType) ? [...MEETING_TYPES, a.meetingType] : MEETING_TYPES;
  const coSel = (a && a.companyId) || (dealCtx && dealCtx.companyId) || companyId || '';
  OP.modal({
    title: a ? 'Edit activity' : 'Add activity', sub: fixed ? `${dealCtx.name} · ${dealCtx.id}` : 'Appointments and call logs with your customers',
    body: `<div class="form-grid">
      ${fixed ? '' : `<div class="field"><label for="da-co">Customer <span class="req">*</span></label><select class="select" id="da-co" required>${OP.options(D.companies.slice().sort((p, q) => p.name.localeCompare(q.name)).map(c => ({ value: c.id, label: c.name })), coSel, 'Select a customer')}</select></div>
      <div class="field"><label for="da-deal">Deal</label><select class="select" id="da-deal"></select></div>
      <div class="field"><label for="da-own">Sales owner <span class="req">*</span></label><select class="select" id="da-own" required>${OP.options(salesUsers().map(u => ({ value: u.id, label: u.name })), (a && a.ownerId) || D.currentUserId)}</select></div>`}
      <div class="field"><label for="da-type">Meeting type</label><select class="select" id="da-type">${OP.options(types.map(t => ({ value: t, label: MEETING_TYPES.includes(t) ? t : `${t} (original)` })), a ? a.meetingType : 'Call')}</select></div>
      <div class="field"><label for="da-prod">Product <span class="req">*</span></label><select class="select" id="da-prod" required>${OP.options(ACT_PRODUCTS, prodKnown)}</select></div>
      <div class="field" id="da-other-f" hidden><label for="da-other">Specify product <span class="req">*</span></label><input class="input" id="da-other" value="${E(prodKnown === 'Other' && a ? a.product : '')}" placeholder="Enter the product name"></div>
      ${a ? `<div class="field"><label for="da-st">Status</label><select class="select" id="da-st">${OP.options(Object.entries(ACT_STATUS).map(([k, v]) => ({ value: k, label: v[0] })), a.status)}</select></div>` : ''}
      <div class="full form-grid crm-dyn" id="da-dyn"></div>
    </div>`,
    actions: [{ label: 'Cancel' }, { label: a ? 'Save changes' : 'Save activity', kind: 'primary', onClick: (close, r) => {
      if (!OP.validate(r)) return;
      const v = s => r.querySelector(s) ? r.querySelector(s).value.trim() : '';
      const type = v('#da-type'), prod = v('#da-prod') === 'Other' ? v('#da-other') : v('#da-prod');
      const dId = fixed ? dealId : (v('#da-deal') || null);
      const dl = OP.deal(dId || '');
      const coId = dl ? dl.companyId : v('#da-co');
      const ownerId = fixed ? dealCtx.ownerId : v('#da-own');
      const ctName = (dl && ctOf(dl).name) || (D.contacts.find(k => k.companyId === coId) || {}).name || (OP.company(coId) || {}).name;
      const subject = type === 'Call' ? `Call with ${ctName}` : type === 'In-Person Meeting' ? `Meeting with ${ctName}` : type === 'Email' ? `Email to ${ctName}` : `Note — ${(OP.company(coId) || {}).name}`;
      const payload = { dealId: dId, companyId: coId, ownerId, meetingType: type, product: prod, description: v('#da-desc'), note: v('#da-note'), date: v('#da-date') || OP.fmt.iso(OP.TODAY),
        time: v('#da-time'), duration: v('#da-dur'), location: v('#da-loc') };
      if (a) {
        payload.subject = MEETING_TYPES.includes(type) ? subject : a.subject;
        if (r.querySelector('#da-st')) payload.status = v('#da-st');
        Object.assign(a, payload); OP.toast('Activity updated');
      } else {
        const status = (type === 'Email' || type === 'TBD') ? 'completed' : (payload.date < OP.fmt.iso(OP.TODAY) ? 'completed' : 'scheduled');
        D.activities.unshift(Object.assign({ id: OP.uid('act'), status, priority: 'medium', subject }, payload));
        if (dId) addHistory(dId, { t: `${type === 'TBD' ? 'Note' : type} logged`, tag: type === 'TBD' ? 'Note' : type, comment: payload.description });
        OP.toast(dId ? 'Activity added to this deal' : 'Activity added');
      }
      OP.emit('data', { type: 'activity', id: dId });
      close(); OP.refresh();
    } }],
    onOpen(r) {
      const dyn = r.querySelector('#da-dyn'), type = r.querySelector('#da-type');
      const draw = (pref) => { const keep = r.querySelector('#da-desc') ? { description: r.querySelector('#da-desc').value, date: (r.querySelector('#da-date') || {}).value } : null; dyn.innerHTML = activityFields(type.value, pref || keep || {}); };
      type.onchange = () => draw();
      draw(a || {});
      const prod = r.querySelector('#da-prod'), other = r.querySelector('#da-other');
      const syncP = () => { const on = prod.value === 'Other'; r.querySelector('#da-other-f').hidden = !on; other.required = on; };
      prod.onchange = syncP; syncP();
      const co = r.querySelector('#da-co'), dl = r.querySelector('#da-deal');
      if (co) {
        const fillDeals = () => { const ds = D.deals.filter(d => d.companyId === co.value); dl.innerHTML = OP.options(ds.map(d => ({ value: d.id, label: `${d.id} · ${stageName(d)}` })), a ? a.dealId : '', ds.length ? 'No deal' : 'No deals for this customer'); };
        co.onchange = fillDeals; fillDeals();
      }
    },
  });
}
function activityLogDrawer(dealId) {
  const x = OP.deal(dealId); if (!x) return;
  const list = D.activities.filter(a => a.dealId === dealId).sort((a, b) => b.date.localeCompare(a.date));
  OP.drawer({
    eyebrow: 'Activity log', title: x.name, head: `<div class="t-sub">${x.id} · ${E(stageName(x))}</div>`,
    body: list.length ? `<ol class="crm-hist">${list.map(a => `<li class="crm-ev crm-ev-click" data-aid="${a.id}" tabindex="0">
        <div class="crm-ev-r"><b>${E(a.subject || a.description)}</b>${OP.chip(ACT_STATUS[a.status][0], ACT_STATUS[a.status][1])}</div>
        <div class="crm-ev-meta">${OP.fmt.dateLong(a.date)}${a.time ? ' · ' + fmtTime(a.time) : ''} · ${E(a.meetingType)}${a.product ? ' · ' + E(a.product) : ''}</div>
        <div class="crm-ev-cm">${E(a.description || a.note || 'No comment added.')}</div></li>`).join('')}</ol>`
      : `<div class="empty"><div class="e-ico">${OP.icon('activity', 22)}</div><h3>No activity yet</h3><p>No activity logged for this customer yet.</p></div>`,
    foot: `<div class="row" style="width:100%;justify-content:flex-end"><a class="btn btn-outline" href="${OP.link('crm', 'deal', x.id)}">Open deal</a><button class="btn btn-primary" id="ald-add"${gate(canEdit(), "Your role can't log activities")}>${OP.icon('plus', 16)} Add activity</button></div>`,
    onOpen(w, close) {
      OP.qsa('[data-aid]', w).forEach(li => { const open = () => { close(); activityModal({ activityId: li.dataset.aid }); }; li.onclick = open; li.onkeydown = e => { if (e.key === 'Enter') open(); }; });
      w.querySelector('#ald-add').onclick = (e) => { if (!canEdit()) return OP.toast("Your role can't log activities", 'error'); close(); activityModal({ dealId: x.id }); };
      w.querySelectorAll('a[href]').forEach(l => l.addEventListener('click', () => close()));
    },
  });
}

/* ======================= SEND TO FINANCE (sales) ======================= */
/* New vs Existing customer, detected by the system: existing = the company has at least one
   other deal closed as Won with us. Sales no longer picks this — they only pick the payment term. */
function customerType(x) {
  const won = D.deals.filter(d => d.companyId === x.companyId && d.id !== x.id && d.stage === 'closed' && d.outcome === 'won').length;
  const existing = won > 0;
  const why = existing ? `${won} won deal${won === 1 ? '' : 's'} with OnePort 365` : 'No won deals with OnePort 365 yet';
  return { key: existing ? 'existing' : 'new', label: existing ? 'Existing customer' : 'New customer', why };
}


function sendFinanceModal(dealId, pending = {}) {
  const x = OP.deal(dealId), r = REV[dealId] || {};
  if (!canEdit()) return OP.toast("Your role can't send deals to Finance", 'error');
  /* one request per deal: Sales can only send again when Finance asked for more information */
  if (r.status === 'pending') return OP.toast(`${x.id} is already with Finance.`, 'error');
  if (r.status === 'cleared') return OP.toast(`Finance already approved ${x.id}.`, 'error');
  if (r.status === 'returned') return OP.toast(`Finance disqualified the customer on ${x.id}. It can't be sent again.`, 'error');
  const onFile = companyDocs(x.companyId).docs;
  const up = Object.fromEntries(onFile.map(d => [d.did, { name: d.name, size: d.size, type: d.type, url: d.url, onFile: true, dealId: d.dealId, at: d.at, by: d.by }]));
  const cust = customerType(x), target = pending.stage || 'qualified';
  const st = { step: 1, basis: basisOf(r), term: r.terms || null, note: r.note || '' };
  OP.modal({
    title: 'Send to Finance', size: 'wide', sticky: true,
    sub: `${x.name} · ${x.id} · Finance sets the customer tier before the deal moves to ${stageLabel(target === 'won' ? 'qualified' : target)}.`,
    body: `<div id="sf-s1"></div><div id="sf-s2" hidden></div>
      <div id="sf-err" class="crm-err"></div>`,
    actions: [{ label: 'Cancel', id: 'sf-back', onClick: (close, root) => { if (st.step === 1) return close(); st.step = 1; paint(root); } },
      { label: 'Next', kind: 'dark', id: 'sf-next', onClick: (close, root) => {
        const err = root.querySelector('#sf-err');
        if (st.step === 1) {
          if (!st.basis) { root.querySelector('.crm-terms').classList.add('crm-bad'); err.textContent = 'Select the payment basis requested to continue.'; return; }
          st.term = BASIS_DOCS[st.basis];
          st.step = 2; paint(root); return;
        }
        const need = DOCS[st.term] || [], miss = need.filter(d => !up[d.id]);
        if (miss.length) { OP.qsa('.crm-doc[data-doc]', root).forEach(el => el.classList.toggle('crm-bad', !up[el.dataset.doc])); err.textContent = `Upload all ${need.length} required documents to continue. Missing: ${miss.map(d => d.t).join(', ')}.`; return; }
        st.note = root.querySelector('#sf-n').value.trim();
        const prev = REV[dealId];
        if (pending.apply) pending.apply();
        REV[dealId] = { status: 'pending', a: prev && prev.a, sentBy: D.currentUserId, sentAt: nowIso(), from: stageName(x), target, basis: st.basis, terms: st.term, customerType: cust.key,
          note: st.note, mailedTo: FINANCE_MAIL, docs: Object.fromEntries(need.map(d => [d.id, up[d.id]])) };
        const co = OP.company(x.companyId); if (co && co.financeStatus !== 'Approved') co.financeStatus = 'Pending review';
        addHistory(dealId, { t: 'Sent to Finance for review', tag: 'Finance review', comment: `${cust.label} (detected) · Payment basis requested: ${basisName(st.basis)} · ${need.length} documents (${need.filter(d => up[d.id].onFile).length} already on file)${st.note ? ` · Note: ${st.note}` : ''}${pending.comment ? ` · ${pending.comment}` : ''}` });
        x.readyForQualified = false;
        OP.notify({ text: `${x.name} (${x.id}) sent to Finance: ${basisName(st.basis)} requested.`, href: cpLink('review', dealId) });
        emitDeal(dealId); close(); OP.refresh();
        successModal(need.length);
      } }],
    onOpen(root) { paint(root); },
  });
  function step1(root) {
    root.querySelector('#sf-s1').innerHTML = `
      <div class="crm-sf-h"><div class="crm-kh" style="margin:0">Payment basis requested</div>
</div>
      <div class="crm-terms crm-mq-opts" role="radiogroup" aria-label="Payment basis requested">${BASIS.map(([v, t, h]) => `<label class="crm-mq-opt"><input type="radio" name="sf-term" value="${v}" data-desc="${E(h)}" ${st.basis === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
      <p class="crm-mq-desc">${E((BASIS.find(b => b[0] === st.basis) || [])[2] || '')}</p>
      ${r.status === 'info' ? `<div class="crm-callout" style="margin-top:12px">${OP.icon('alert', 16)}<span><b>Finance needs more information:</b> ${E(r.infoNeeded || r.comment || '')}</span></div>` : ''}
      `;
    OP.qsa('input[name="sf-term"]', root).forEach(i => i.onchange = () => { st.basis = i.value; root.querySelector('.crm-terms').classList.remove('crm-bad'); root.querySelector('#sf-err').textContent = ''; });
  }
  function step2(root) {
    const box = root.querySelector('#sf-s2'), list = DOCS[st.term] || [];
    const nOn = list.filter(d => up[d.id] && up[d.id].onFile).length, nMiss = list.filter(d => !up[d.id]).length;
    box.innerHTML = `<div class="crm-docs-h"><b>Documents required</b><span>${list.length - nMiss} of ${list.length} ready${nOn ? ` · ${nOn} on file` : ''}</span></div>
      <p class="crm-hint">${E(basisName(st.basis))} requests need these documents before Finance can review the profile. PDF, JPG or PNG.</p>
      <div class="crm-docs">${list.map(d => { const f = up[d.id]; return `<div class="crm-doc ${f ? 'crm-doc-ok' : ''}" data-doc="${d.id}">
        <span class="crm-doc-ic">${OP.icon(f ? 'check' : 'doc', 15, f ? 2.6 : 1.8)}</span>
        <div class="crm-doc-tx"><b>${E(d.t)}</b><small>${f ? E(f.name) : 'Not uploaded'}</small></div>
        ${f ? `<button type="button" class="btn btn-sm btn-outline" data-view="${d.id}">View</button>` : ''}
        <label class="btn btn-sm ${f ? 'btn-outline' : 'btn-dark'}" for="sf-f-${d.id}">${f ? 'Update' : 'Upload'}</label>
        <input type="file" id="sf-f-${d.id}" data-did="${d.id}" accept=".pdf,.jpg,.jpeg,.png" hidden></div>`; }).join('')}</div>
      <div class="field" style="margin-top:16px"><label for="sf-n">Note to Finance (optional)</label><textarea class="textarea" id="sf-n" rows="3" placeholder="Anything Finance should know about this customer">${E(st.note)}</textarea></div>`;
    const n = box.querySelector('#sf-n'); n.oninput = () => { st.note = n.value; };
    OP.qsa('input[type=file]', box).forEach(inp => inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) { root.querySelector('#sf-err').textContent = 'Upload a PDF, JPG or PNG file.'; return; }
      up[inp.dataset.did] = { name: f.name, size: f.size, type: f.type, url: URL.createObjectURL(f) };
      root.querySelector('#sf-err').textContent = ''; step2(root);
    });
    OP.qsa('[data-view]', box).forEach(b => b.onclick = () => {
      const f = up[b.dataset.view], t = (list.find(o => o.id === b.dataset.view) || {}).t || '';
      const img = f.url && /^image\//.test(f.type || '');
      OP.modal({ title: t, sub: f.name,
        body: img ? `<img src="${f.url}" alt="${E(t)}" style="width:100%;border:1px solid var(--line);border-radius:8px">`
          : `<div class="crm-doc-preview">${OP.icon('doc', 40, 1.4)}<b>${E(f.name)}</b><span class="t-sub">A preview of this file type isn't available in the prototype.</span></div>`,
        actions: [{ label: 'Close', kind: 'dark' }] });
    });
  }
  function paint(root) {
    root.querySelector('#sf-err').textContent = '';
    root.querySelector('#sf-back').textContent = st.step === 1 ? 'Cancel' : 'Back';
    root.querySelector('#sf-next').textContent = st.step === 1 ? 'Next' : 'Send to Finance';
    root.querySelector('#sf-s1').hidden = st.step !== 1; root.querySelector('#sf-s2').hidden = st.step !== 2;
    if (st.step === 1) step1(root); else step2(root);
    root.querySelector('.op-modal-body').scrollTop = 0;
  }
  function successModal(nDocs) {
    OP.modal({ size: 'sh-success', sticky: true,
      body: `<div class="sh-ok">
        <div class="sh-ok-ico">${OP.icon('check', 30, 2.6)}</div>
        <h3>Sent to Finance</h3>
        <div class="sh-ok-card">
          <div class="crm-ok-id">${E(x.id)}</div>
          <div class="sh-ok-t1">${E(x.name)}</div>
          <div class="sh-ok-t2">${E(basisName(st.basis))} requested</div>
        </div>
        <p class="crm-hint" style="margin-top:14px">You'll be notified when Finance clears it, so you can move the deal to ${E(stageLabel(target === 'won' ? 'qualified' : target))}.</p>
      </div>`,
      actions: [{ label: 'Done', kind: 'primary' }] });
  }
}

/* ======================= FINANCE · CUSTOMER PROFILES ======================= */
const REV_STATUS = { pending: 'Awaiting review', review: 'Under review', info: 'Need more info', cleared: 'Cleared', returned: 'Disqualified' };
const revKey = r => r.status === 'pending' ? (r.openedAt ? 'review' : 'pending') : r.status;
const REV_ORDER = { pending: 0, review: 0, info: 1, returned: 1, cleared: 2 };
const customersWithDocs = () => D.companies.map(c => Object.assign({ company: c }, companyDocs(c.id))).filter(c => c.docs.length).sort((a, b) => b.last.localeCompare(a.last));
function financePage(root) {
  /* Finance table: Pending | Cleared | Rejected, same columns on every tab */
  const rows = Object.entries(REV).map(([id, r]) => ({ x: OP.deal(id), r })).filter(o => o.x && o.r.status !== 'withdrawn');
  const by = st => rows.filter(o => o.r.status === st);
  if (!['pending', 'info', 'cleared', 'returned'].includes(ui.ftab)) ui.ftab = 'pending';
  const tabs = [['pending', 'Pending', by('pending').length], ['info', 'Need more info', by('info').length], ['cleared', 'Cleared', by('cleared').length], ['returned', 'Disqualified', by('returned').length]];
  const list = by(ui.ftab).sort((a, b) => (b.r.reviewedAt || b.r.sentAt).localeCompare(a.r.reviewedAt || a.r.sentAt));
  const ctype = (x, r) => (r.customerType || customerType(x).key) === 'existing' ? 'Existing' : 'New';
  const status = r => r.status === 'cleared' ? OP.chip('Cleared', 'green', 'check') : r.status === 'returned' ? OP.chip('Disqualified', 'red') : r.status === 'info' ? OP.chip('Need more info', 'gold') : OP.chip(r.openedAt ? 'Under review' : 'Pending', 'gold');
  root.innerHTML = `${tabsHtml('finance')}
    <div class="crm-fin-head"><div><div class="section-title" style="margin:0">Customer profile reviews</div><div class="t-sub">Sales sends a deal here before it moves to Qualified. Finance checks the profile, completes the payment terms checklist, and the deal can move on.</div></div>
      ${canFin() ? '' : `<span class="crm-lock">${OP.icon('lock', 12)} View only · your role can't complete reviews</span>`}</div>
    <div class="seg light crm-fseg" role="tablist">${tabs.map(([k, l, n]) => `<button type="button" role="tab" aria-selected="${ui.ftab === k}" class="${ui.ftab === k ? 'on' : ''}" data-act="ftab" data-k="${k}">${l} <span class="crm-cnt">${n}</span></button>`).join('')}</div>
    ${list.length ? `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>Deal ID</th><th>Company</th><th>Customer type</th><th>Payment basis</th><th>Product</th><th class="num">Amount</th><th>Status</th></tr></thead>
      <tbody>${list.map(({ x, r }) => `<tr class="click" tabindex="0" data-href="${OP.link('crm', 'finance', 'review', x.id)}">
        <td class="nowrap"><span class="t-main">${x.id}</span></td><td class="strong">${E(x.name)}</td>
        <td>${OP.chip(ctype(x, r), ctype(x, r) === 'Existing' ? 'green' : 'blue')}</td>
        <td>${basisOf(r) ? E(basisName(basisOf(r))) : '—'}</td><td>${E(x.product)}</td>
        <td class="num gold strong">${money(x.amount)}</td><td>${status(r)}</td></tr>`).join('')}</tbody></table></div>`
      : emptyCard('check', { pending: 'Nothing pending', info: 'Nothing waiting on sales', cleared: 'Nothing cleared yet', returned: 'Nothing disqualified' }[ui.ftab], ui.ftab === 'pending' ? 'Deals appear here when sales sends them to Finance before Qualified.' : 'Reviewed deals show up here.')}`;
}
ACT.ftab = d => { ui.ftab = d.k; OP.go('crm', 'finance'); };
const emptyCard = (ic, t, p) => `<div class="card"><div class="empty"><div class="e-ico">${OP.icon(ic, 22)}</div><h3>${E(t)}</h3><p>${E(p)}</p></div></div>`;

function reviewPage(root, x) {
  const r = REV[x.id];
  const fin = canFin();
  if (fin && r.status === 'pending' && !r.openedAt) {
    Object.assign(r, { openedAt: nowIso(), openedBy: D.currentUserId });
    addHistory(x.id, { t: 'Finance opened the customer profile for review', tag: 'Under review' });
  }
  OP.setCrumbs([{ label: 'CRM', href: '#crm' }, { label: 'Finance review', href: '#crm--finance' }, { label: x.name }]);
  const c = coOf(x), ct = ctOf(x);
  const past = D.deals.filter(d => d.companyId === x.companyId && d.id !== x.id), won = past.filter(d => d.outcome === 'won');
  const histTxt = past.length ? `${past.length} other deal${past.length === 1 ? '' : 's'} · ${won.length} won${won.length ? ` (${money(won.reduce((a, d) => a + d.amount, 0))})` : ''}` : 'No previous deals with OnePort365';
  const kv = (k, v, full) => `<div class="${full ? 'crm-full' : ''}"><div class="k">${k}</div><div class="v">${v || '<span class="muted">Not on file</span>'}</div></div>`;
  const secH = (ic, t) => `<div class="crm-sec-h"><span class="crm-sec-ic">${OP.icon(ic, 16)}</span><div class="card-title" style="margin:0">${t}</div></div>`;
  const ctype = r.customerType ? (r.customerType === 'existing' ? 'Existing customer' : 'New customer') : customerType(x).label;
  const sub = (t, first) => `<div class="crm-bi-sub ${first ? 'first' : ''}">${t}</div>`;
  const cell = (k, v) => `<div class="crm-rh-cell"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  root.innerHTML = `
    <a class="back" href="#crm--finance">${OP.icon('arrowLeft', 16)} Back to customer reviews</a>
    <div class="card crm-rh">
      <div class="crm-rh-row">
        <div><div class="crm-rh-id"><h1>${E(x.name)}</h1>${revStatusChip(r)}</div><div class="crm-rh-sub">${x.id}</div></div>
        <a class="btn btn-outline btn-sm" href="${OP.link('crm', 'deal', x.id)}">Open deal ${OP.icon('chevRight', 15)}</a>
      </div>
      <div class="crm-rh-strip">
        ${cell('Customer type', E(ctype))}
        ${cell('Company class', E(x.cls || '—'))}
        ${cell('Product', E(x.product || '—'))}
        ${cell('Amount', `<span class="gold tnum">${money(x.amount)}</span>`)}
        ${cell('Payment basis requested', basisOf(r) ? E(basisName(basisOf(r))) : '—')}
      </div>
      <details class="crm-rh-more"><summary><span class="crm-rh-c">View more details</span><span class="crm-rh-o">Hide details</span>${OP.icon('chevDown', 15)}</summary>
        <div class="crm-rh-body">
          ${sub('Company', 1)}<div class="kv c3">
            ${kv('Industry', E(c.industry))}${kv('RC number', E(c.rc))}${kv('Tax ID (TIN)', E(c.tin))}
            ${kv('Registered address', E(c.address))}${kv('Website', c.web ? E(c.web) : '')}${kv('Customer history', E(histTxt))}</div>
          ${sub('Contact')}<div class="kv c3">
            ${kv('Contact person', E(ct.name))}${kv('Role', E(ct.title))}
            ${kv('Email', ct.email ? `<a class="link" href="mailto:${E(ct.email)}">${E(ct.email)}</a>` : '')}${kv('Phone', ct.phone ? `<a class="link" href="tel:${E(ct.phone.replace(/\s/g, ''))}">${E(ct.phone)}</a>` : '')}
            <div><div class="k">Sales owner</div><div class="crm-owner">${OP.avatar(x.ownerId, 'av-md')}<div><b>${E(uname(x.ownerId))}</b><small>${E((OP.user(x.ownerId) || {}).role || '')}</small></div></div></div></div>
          ${sub('Deal')}<div class="kv c3">
            ${x.route ? kv('Route', E(x.route)) : ''}${x.volume ? kv('Volume', E(x.volume)) : ''}
            ${kv('Sent by', `${E(uname(r.sentBy))} · ${OP.fmt.dateTime(r.sentAt)}`)}${kv('Moving', `${E(r.from)} → ${E(stageLabel(r.target && r.target !== 'won' ? r.target : 'qualified'))}`)}
            ${r.reviewedAt ? kv(r.status === 'cleared' ? 'Cleared by' : 'Disqualified by', `${E(uname(r.reviewedBy))} · ${OP.fmt.dateLong(r.reviewedAt)}`) : ''}
            ${r.note ? kv('Note from sales', E(r.note), 1) : ''}</div>
        </div></details>
    </div>
    <div class="crm-rv-cols">
      <div class="card card-pad crm-ck-panel" id="crm-ck">${checklistPanel(x, r, !fin)}</div>
      ${docsPanel(x, r)}
    </div>`;
  if (fin && r.status === 'pending') bindChecklist(root, x, r);
}
function docsPanel(x, r) {
  const list = DOCS[r.terms] || [], docs = r.docs || {};
  const others = companyDocs(x.companyId).docs.filter(d => !list.some(o => o.id === d.did));
  const row = (t, f, view) => `<div class="crm-doc ${f ? 'crm-doc-ok' : 'crm-doc-miss'}">
      <span class="crm-doc-ic">${OP.icon(f ? 'check' : 'alert', 15, f ? 2.6 : 1.8)}</span>
      <div class="crm-doc-tx"><b>${E(t)}</b><small>${f ? E(f.name) : 'Not uploaded'}</small></div>
      ${f ? view : ''}</div>`;
  return `<div class="card card-pad crm-rv-docs"><div class="crm-sec-h"><span class="crm-sec-ic">${OP.icon('doc', 16)}</span><div class="card-title" style="margin:0">Documents</div></div>
    <div class="crm-docs">${list.map(d => row(d.t, docs[d.id], `<button class="btn btn-sm btn-outline" data-act="viewDoc" data-id="${x.id}" data-doc="${d.id}">View</button>`)).join('') || '<p class="crm-hint">No documents required for this payment basis.</p>'}</div>
    ${others.length ? `<div class="crm-bi-sub">Other documents on file</div><div class="crm-docs">${others.map(d => row(d.t, d, `<button class="btn btn-sm btn-outline" data-act="viewDoc" data-id="${d.dealId}" data-doc="${d.did}">View</button>`)).join('')}</div>` : ''}
  </div>`;
}
ACT.viewDoc = d => {
  const r = REV[d.id], f = r.docs[d.doc], t = ((DOCS[r.terms] || []).find(o => o.id === d.doc) || {}).t || d.doc;
  const img = f.url && /^image\//.test(f.type);
  OP.modal({ title: t, sub: `${f.name} · ${fileSize(f.size)} · uploaded by ${uname(f.onFile ? f.by : r.sentBy)}${f.onFile ? ` with ${f.dealId}` : ''}`,
    body: img ? `<img src="${f.url}" alt="${E(t)}" style="width:100%;border:1px solid var(--line);border-radius:8px">`
      : `<div class="crm-doc-preview">${OP.icon('doc', 40, 1.4)}<b>${E(f.name)}</b><span class="t-sub">A preview of this file type isn't available in the prototype.</span></div>`,
    actions: [{ label: 'Close', kind: 'dark' }] });
};
function sectionA(x, r, a, editable) {
  const req = basisOf(r), tier = a.tier || req;
  const tiers = `
    <div class="crm-mq-opts crm-tiers-pills" data-q="tier" role="radiogroup" aria-label="Customer tier">${TIERS.map(([v, t, h]) => `<label class="crm-mq-opt"><input type="radio" name="k-tier" value="${v}" data-desc="${E(h)}" ${tier === v ? 'checked' : ''} ${editable ? '' : 'disabled'}><span>${t}${v === req ? ' <em class="crm-req-tag">Requested</em>' : ''}</span></label>`).join('')}</div>
    <p class="crm-mq-desc">${E((TIERS.find(t => t[0] === tier) || [])[2] || '')}</p>`;
  return `<div class="crm-kyc-locked"><h4 class="crm-kh">A. Customer tier <small>(${editable ? 'select one' : 'Finance selects one'})</small></h4>${tiers}</div>`;
}
function checklistPanel(x, r, ro) {
  const head = `<div class="crm-ckh"><h3>Qualification process</h3></div>`;
  if (r.status === 'cleared') return `${head}
    ${r.finComment ? `<div class="crm-fin-cmt"><b>Finance comment</b>${E(r.finComment)}</div>` : ''}
    ${checklistSummary(r.a, false, x, r)}`;
  if (r.status === 'info') return `${head}
    <div class="crm-callout" style="margin-top:18px">${OP.icon('alert', 16)}<span><b>More information needed:</b> ${E(r.infoNeeded || r.comment || '')}<br>${ro ? 'Add what Finance asked for, then resend from the deal page.' : 'The checklist reopens here when sales sends the deal again.'}</span></div>`;
  if (r.status === 'returned') return `${head}
    <div class="crm-callout crm-callout-bad" style="margin-top:18px">${OP.icon('alert', 16)}<span><b>Customer disqualified:</b> ${E(r.comment)}<br>This decision is final for this deal.</span></div>`;
  const a = Object.assign({}, r.a || {}, r.terms ? { cls: [r.terms] } : {}, { clr: [] });
  const A0 = KYC_SECTIONS[0];
  if (ro) return `${head}
    <div class="crm-ck-stat">${OP.chip('With Finance', 'gold')}<span class="crm-lock">${OP.icon('lock', 12)} Read only</span></div>
    ${sectionA(x, r, a, false)}
    ${FIN_STEPS.map(si => { const sec = KYC_SECTIONS[si]; return `<div class="crm-kyc-grp"><b>${sec.h}</b><ul>${sec.q.flatMap(q => q.opts.map(o => `<li><span class="crm-bx"></span><span>${optText(o)}</span></li>`)).join('')}</ul></div>`; }).join('')}
    <div class="crm-callout" style="margin-top:18px">${OP.icon('info', 16)}<span>Finance completes steps B and C. Sales is notified when the deal is ready to move to Qualified.</span></div>`;
  return `${head}
    <div id="k-secA">${sectionA(x, r, a, true)}</div>
    <div class="crm-ckb">${FIN_STEPS.map((si, i) => { const sec = KYC_SECTIONS[si]; return `<div class="crm-kyc-sec" data-step="${i}"><h4 class="crm-kh">${sec.h}${sec.hint ? ` <small>(${sec.hint.toLowerCase()})</small>` : ''}</h4>
      ${sec.q.map(q => `<div class="crm-ticks" data-q="${q.id}">${q.opts.map(o => `<label class="crm-tick" data-v="${o.v}"><input type="checkbox" name="k-${q.id}" value="${o.v}" ${has(a, q.id, o.v) ? 'checked' : ''}>
        <span>${optText(o)}${o.creditOnly ? '<em class="crm-na">Not applicable: customer is not a credit customer</em>' : ''}</span></label>`).join('')}</div>`).join('')}
      </div>`; }).join('')}</div>
    <div class="crm-err" id="k-err"></div>
    <div class="crm-ckf">
      <button class="btn btn-danger-outline btn-sm" id="k-ret">Disqualify</button>
      <button class="btn btn-outline btn-sm" id="k-info">Need more info</button><span class="spacer"></span>
      <button class="btn btn-dark" id="k-next">${OP.icon('check', 16)}Approve: set tier</button>
    </div>`;
}
function bindChecklist(root, x, r) {
  const panel = root.querySelector('#crm-ck');
  const credit = has(Object.assign({}, r.a, { cls: [r.terms] }), 'cls', 'credit');
  const dd = panel.querySelector('.crm-tick[data-v="dd"]');
  if (dd) { dd.classList.toggle('crm-off', !credit); const b = dd.querySelector('input'); b.disabled = !credit; if (!credit) b.checked = false; }
  const read = () => { const a = { cls: [r.terms], tier: (panel.querySelector('input[name="k-tier"]:checked') || {}).value || null }; KYC_Q.slice(1).forEach(q => { a[q.id] = OP.qsa(`input[name="k-${q.id}"]:checked`, panel).map(i => i.value); }); return a; };
  panel.addEventListener('change', e => { const g = e.target.closest('[data-q]'); if (g) g.classList.remove('crm-bad'); if (!panel.querySelector('.crm-bad')) panel.querySelector('#k-err').textContent = ''; });
  panel.querySelector('#k-next').onclick = () => {
    const a = read();
    OP.qsa('.crm-bad', panel).forEach(f => f.classList.remove('crm-bad'));
    const issues = [];
    if (!a.tier) { issues.push('select the customer tier (Section A)'); panel.querySelector('[data-q="tier"]').classList.add('crm-bad'); }
    FIN_STEPS.map(si => KYC_SECTIONS[si]).flatMap(sec => sec.q).forEach(q => {
      const need = q.opts.filter(o => !(o.creditOnly && !isCredit(a))).map(o => o.v), got = a[q.id] || [];
      if (q.all && need.some(v => !got.includes(v))) {
        issues.push(q.id === 'clr' ? 'tick the clearance box (Section C)' : `tick all ${need.length} applicable requirements in Section B (${need.filter(v => !got.includes(v)).length} unticked)`);
        panel.querySelector(`[data-q="${q.id}"]`).classList.add('crm-bad');
      }
    });
    if (issues.length) { panel.querySelector('#k-err').textContent = `To approve, ${issues.join('; ')}.`; const bad = panel.querySelector('.crm-bad'); if (bad) bad.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    OP.modal({ title: 'Approve this customer', sub: `${x.name} · ${x.id}`,
      body: `<div class="crm-callout crm-callout-ok">${OP.icon('check', 16)}<span><b>${E(tierName(a.tier))} tier</b>${a.tier !== basisOf(r) && basisOf(r) ? ` <span class="t-sub">(Sales requested ${E(basisName(basisOf(r)))})</span>` : ''}</span></div>
        <p class="crm-hint">Approving is final for this deal. Sales is told it's ready to move to Qualified.</p>`,
      actions: [{ label: 'Cancel' }, { label: 'Approve', kind: 'primary', onClick: (close) => { close(); clearIt(a, ''); } }] });
  };
  const clearIt = (a, cmt) => {
    /* clear: sales owner is told the deal is ready to move to Qualified */
    const inQ = x.stage === 'qualified' && isOpen(x);
    Object.assign(r, { status: 'cleared', a, reviewedBy: D.currentUserId, reviewedAt: nowIso(), used: inQ, finComment: cmt });
    const co = OP.company(x.companyId); if (co) { co.financeStatus = 'Approved'; co.tier = a.tier; co.creditTerms = `${tierName(a.tier)} tier`; }
    x.readyForQualified = !inQ;
    addHistory(x.id, { t: `Finance approved: ${tierName(a.tier)} tier`, tag: 'Cleared', tagCls: 'won', comment: [cmt, inQ ? 'Deal is already in Qualified.' : 'Sales notified: ready to confirm Qualified.'].filter(Boolean).join(' · ') });
    OP.notify({ text: inQ ? `${x.name} (${x.id}) approved by Finance: ${tierName(a.tier)} tier.` : `${x.name} is ready to move to Qualified. Finance approved ${x.id}: ${tierName(a.tier)} tier.`, href: OP.link('crm', 'deal', x.id) });
    emitDeal(x.id);
    OP.toast(`Approved. ${uname(x.ownerId)} notified that ${x.id} is ready for Qualified`); OP.refresh(); OP._renderRail && OP._renderRail();
  };
  const decide = (kind) => {
    const mq = kind === 'info'
      ? { q: "What's missing?", opts: ['Company documents (CAC / TIN)', 'Shipment details', 'Others'] }
      : { q: 'Why?', opts: ['Failed KYC', 'Poor credit history', 'Outstanding balance', 'Others'] };
    let get = () => null;
    OP.modal({ title: kind === 'info' ? 'Need more information' : 'Disqualify this customer', sub: `${x.name} · ${x.id}`,
      body: `${mqHtml(mq, 'k-dq', kind === 'info' ? "Tell sales what's missing" : 'Give the reason')}
        ${kind === 'info' ? '' : '<p class="crm-hint">Disqualifying is final for this deal. It can\'t be sent to Finance again.</p>'}`,
      onOpen(ov) { get = mqBind(ov, 'k-dq', ov.querySelector('#k-dgo')); },
      actions: [{ label: 'Cancel' }, { label: kind === 'info' ? 'Send back to sales' : 'Disqualify', kind: kind === 'info' ? 'dark' : 'danger', id: 'k-dgo', onClick: (close, m) => {
        const ans = get(); if (!ans) return false;
        const text = ans.a;
        if (kind === 'info') {
          Object.assign(r, { status: 'info', infoNeeded: text, infoPick: ans.pick, reviewedBy: D.currentUserId, reviewedAt: nowIso() });
          addHistory(x.id, { t: 'Finance needs more information', tag: 'More info', comment: `What's missing? ${text}` });
          OP.notify({ text: `Finance needs more information on ${x.name} (${x.id}): ${text}`, href: OP.link('crm', 'deal', x.id) });
          OP.toast(`Sent back to ${uname(x.ownerId)} for more information`);
        } else {
          Object.assign(r, { status: 'returned', comment: text, rejectPick: ans.pick, reviewedBy: D.currentUserId, reviewedAt: nowIso() });
          addHistory(x.id, { t: 'Finance disqualified the customer', tag: 'Disqualified', tagCls: 'bad', comment: `Why? ${text}` });
          OP.notify({ text: `Finance disqualified ${x.name} (${x.id}): ${text}`, href: OP.link('crm', 'deal', x.id) });
          OP.toast(`${x.name} disqualified. ${uname(x.ownerId)} notified`);
        }
        emitDeal(x.id); close(); OP.refresh(); OP._renderRail && OP._renderRail();
      } }] });
  };
  panel.querySelector('#k-ret').onclick = () => decide('reject');
  panel.querySelector('#k-info').onclick = () => decide('info');
}

function docsPage(root, co) {
  const c = companyDocs(co.id);
  OP.setCrumbs([{ label: 'CRM', href: '#crm' }, { label: 'Finance review', href: '#crm--finance' }, { label: `${co.name} documents` }]);
  const need = DOCS[c.cls] || [];
  const order = d => { const i = need.findIndex(o => o.id === d.did); return i < 0 ? 99 : i; };
  root.innerHTML = `<a class="back" href="#crm--finance" data-act="ftab" data-k="pending">${OP.icon('arrowLeft', 16)} Back to customer reviews</a>
    <div class="card card-pad crm-rv-head"><div><h1 class="crm-h1">${E(co.name)}</h1>
      <div class="crm-dh-chips">${c.deals.map(id => `<a class="chip chip-grey chip-sq" href="${cpLink('review', id)}" title="Open review for ${id}">${id}</a>`).join('')}${finChip(co.financeStatus)}</div>
      <div class="crm-rv-meta">${[co.industry, co.rc, c.cls ? CLS_LABEL[c.cls] : ''].filter(Boolean).map(s => `<span>${E(s)}</span>`).join('')}</div></div>
      <a class="btn btn-outline" href="${OP.link('crm', 'company', co.id)}">Open company ${OP.icon('chevRight', 16)}</a></div>
    <div class="card card-pad">
      <div class="crm-sec-h"><span class="crm-sec-ic">${OP.icon('doc', 16)}</span><div class="card-title" style="margin:0">Customer documents</div>
        <button class="btn btn-sm btn-outline" style="margin-left:auto" data-act="toggleDocs" aria-expanded="true" aria-controls="crm-docs-body">Hide documents</button></div>
      <div id="crm-docs-body">
        ${c.docs.length ? `<div class="table-wrap" style="border:0"><table class="tbl"><thead><tr><th>Document</th><th>File</th><th>Uploaded by</th><th>Date</th><th>Deal</th><th></th></tr></thead>
        <tbody>${c.docs.sort((p, q) => order(p) - order(q)).map(d => `<tr><td class="strong">${E(d.t)}</td><td>${E(d.name)} <span class="muted">· ${fileSize(d.size)}</span></td>
          <td>${OP.who(d.by)}</td><td class="tnum nowrap">${OP.fmt.date(d.at)}</td><td><a class="link" href="${cpLink('review', d.dealId)}">${d.dealId}</a></td>
          <td class="actions"><button class="btn btn-sm btn-outline" data-act="viewDoc" data-id="${d.dealId}" data-doc="${d.did}">View</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="crm-empty-box">No documents uploaded for this customer.</div>'}
        ${need.filter(n => !c.docs.some(d => d.did === n.id)).map(n => `<div class="crm-callout" style="margin-top:12px">${OP.icon('alert', 16)}<span>${E(n.t)} not uploaded yet.</span></div>`).join('')}
      </div></div>`;
}
ACT.toggleDocs = (d, btn) => {
  const body = OP.qs('#crm-docs-body'), show = body.hidden;
  body.hidden = !show; btn.textContent = show ? 'Hide documents' : `Show documents (${OP.qsa('#crm-docs-body tbody tr').length})`;
  btn.setAttribute('aria-expanded', show);
};

/* ======================= COMPANIES ======================= */
function companyStats(c) {
  const ds = D.deals.filter(d => d.companyId === c.id);
  const open = ds.filter(isOpen), won = ds.filter(d => d.outcome === 'won');
  return { ds, open, won, openSum: open.reduce((a, d) => a + (d.amount || 0), 0), wonSum: won.reduce((a, d) => a + (d.amount || 0), 0), contacts: D.contacts.filter(k => k.companyId === c.id) };
}
function companiesPage(root) {
  root.innerHTML = `${tabsHtml('companies')}
    <div class="toolbar">
      <label class="search">${OP.icon('search', 18)}<input class="input" id="co-q" placeholder="Search companies, industry or city..." value="${E(ui.coQ)}" aria-label="Search companies"></label>
      <select class="select" id="co-cls" aria-label="Class">${OP.options(CLASSES, ui.coCls, 'All classes')}</select>
      <select class="select" id="co-fin" aria-label="Finance status">${OP.options(['Approved', 'Pending review', 'Declined', 'Not reviewed'], ui.coFin, 'All finance statuses')}</select>
      <button class="btn btn-primary" data-act="addCompany"${gate(canEdit(), "Your role can't add companies")}>${OP.icon('plus', 18, 2.2)} Add company</button>
    </div>
    <div id="co-res"></div>`;
  const paint = () => {
    const q = ui.coQ.trim().toLowerCase();
    const list = D.companies.filter(c => (!ui.coCls || c.cls === ui.coCls) && (!ui.coFin || c.financeStatus === ui.coFin) && (!q || [c.name, c.industry, c.city].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
    root.querySelector('#co-res').innerHTML = `<div class="crm-count">Showing <b>${list.length}</b> of ${D.companies.length} companies</div>` + (list.length ? `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>Company</th><th>Class</th><th>City</th><th>Sales owner</th><th class="num">Contacts</th><th class="num">Open pipeline</th><th class="num">Won</th><th>Finance status</th><th>Payment terms</th></tr></thead>
      <tbody>${list.map(c => { const s = companyStats(c); return `<tr class="click" tabindex="0" data-href="${OP.link('crm', 'company', c.id)}">
        <td><div class="t-main">${E(c.name)}</div><div class="t-sub">${E(c.industry || '—')}</div></td><td>${clsChip(c.cls)}</td><td>${E(c.city || '—')}</td><td>${OP.who(c.ownerId)}</td>
        <td class="num">${s.contacts.length}</td><td class="num"><span class="strong">${money(s.openSum)}</span><div class="t-sub">${s.open.length} open</div></td>
        <td class="num"><span class="gold strong">${money(s.wonSum)}</span><div class="t-sub">${s.won.length} won</div></td><td>${finChip(c.financeStatus)}</td><td>${E(c.creditTerms || '—')}</td></tr>`; }).join('')}</tbody></table></div>`
      : emptyCard('building', 'No companies match', 'Clear the search or filters to see more companies.'));
  };
  const q = root.querySelector('#co-q');
  q.addEventListener('input', OP.debounce(() => { ui.coQ = q.value; paint(); }, 120));
  root.querySelector('#co-cls').onchange = e => { ui.coCls = e.target.value; paint(); };
  root.querySelector('#co-fin').onchange = e => { ui.coFin = e.target.value; paint(); };
  paint();
}
ACT.addCompany = () => companyContactModal({}, (c) => OP.go('crm', 'company', c.id));
ACT.addContact = d => companyContactModal({ companyId: d.id });
ACT.newDealFor = d => newDealModal({ companyId: d.id });
ACT.addActivityCo = d => activityModal({ companyId: d.id });

function companyPage(root, c) {
  OP.setCrumbs([{ label: 'CRM', href: '#crm' }, { label: 'Companies', href: '#crm--companies' }, { label: c.name }]);
  const s = companyStats(c);
  const ships = (D.shipments || []).filter(sh => sh.companyId === c.id);
  const acts = D.activities.filter(a => a.companyId === c.id);
  const cd = companyDocs(c.id);
  root.innerHTML = `
    <a class="back" href="#crm--companies">${OP.icon('arrowLeft', 16)} Back to companies</a>
    <div class="card card-pad crm-rv-head">
      <div><h1 class="crm-h1">${E(c.name)}</h1>
        <div class="crm-dh-sub">${[c.industry, [c.city, c.country].filter(Boolean).join(', '), c.email].filter(Boolean).map(E).join(' · ')}</div>
        <div class="crm-dh-chips">${clsChip(c.cls)}${finChip(c.financeStatus)}${OP.chip(c.creditTerms || 'Prepaid', 'grey')}</div></div>
      <div class="row">
        <button class="btn btn-outline" data-act="addContact" data-id="${c.id}"${gate(canEdit(), "Your role can't add contacts")}>${OP.icon('user', 17)} Add contact</button>
        <button class="btn btn-primary" data-act="newDealFor" data-id="${c.id}"${gate(canEdit(), "Your role can't create deals")}>${OP.icon('plus', 18, 2.2)} New deal</button>
      </div>
    </div>
    <div class="kpis">
      <div class="kpi tint"><div class="k-label">Open pipeline (USD)</div><div class="k-value">${money(s.openSum)}</div><div class="k-meta">${s.open.length} open deal${s.open.length === 1 ? '' : 's'}</div><span class="k-ico">${OP.icon('chart', 17)}</span></div>
      <div class="kpi"><div class="k-label">Won (USD)</div><div class="k-value gold">${money(s.wonSum)}</div><div class="k-meta">${s.won.length} deal${s.won.length === 1 ? '' : 's'} won</div><span class="k-ico">${OP.icon('trophy', 17)}</span></div>
      <div class="kpi"><div class="k-label">Shipments</div><div class="k-value">${ships.length}</div><div class="k-meta">${ships.filter(x => x.status === 'Active').length} active</div><span class="k-ico">${OP.icon('ship', 17)}</span></div>
    </div>
    <div class="crm-grid2">
      <div class="card card-pad"><div class="card-title">Company information</div><div class="kv c2">
        <div class="crm-full"><div class="k">Company name</div><div class="v">${E(c.name)}</div></div>
        <div><div class="k">Industry</div><div class="v">${E(c.industry || '—')}</div></div>
        <div><div class="k">Class</div><div class="v">${clsChip(c.cls)}</div></div>
        <div><div class="k">Email address</div><div class="v">${c.email ? `<a class="link" href="mailto:${E(c.email)}">${E(c.email)}</a>` : '—'}</div></div>
        <div><div class="k">Website</div><div class="v">${E(c.web || '—')}</div></div>
        <div><div class="k">RC number</div><div class="v">${E(c.rc || '—')}</div></div>
        <div><div class="k">Tax ID (TIN)</div><div class="v">${E(c.tin || '—')}</div></div>
        <div class="crm-full"><div class="k">Address</div><div class="v">${E(c.address || [c.city, c.country].filter(Boolean).join(', '))}</div></div>
        <div><div class="k">Customer since</div><div class="v tnum">${OP.fmt.date(c.created)}</div></div>
        <div><div class="k">Customer documents</div><div class="v">${cd.docs.length ? `<a class="link" href="${cpLink('docs', c.id)}">${cd.docs.length} on file</a>` : 'None on file'}</div></div>
        <div class="crm-full"><div class="k">Sales owner</div><div class="crm-owner">${OP.avatar(c.ownerId, 'av-md')}<div><b>${E(uname(c.ownerId))}</b><small>${E((OP.user(c.ownerId) || {}).role || '')}</small></div></div></div>
      </div></div>
      <div class="card card-pad"><div class="crm-card-h"><div class="card-title">Contacts</div><span class="count-badge">${s.contacts.length}</span></div>
        ${s.contacts.length ? `<div class="crm-people">${s.contacts.map(k => `<div class="crm-person"><span class="av av-md" style="background:var(--rail);color:var(--lime)">${E(OP.fmt.initials(k.name))}</span>
          <div><b>${E(k.name)}</b><small>${[k.title, k.phone].filter(Boolean).map(E).join(' · ') || 'No contact details on file'}</small>${k.email ? `<a class="link crm-mail-l" href="mailto:${E(k.email)}">${E(k.email)}</a>` : ''}</div></div>`).join('')}</div>`
          : '<div class="crm-empty-box">No contacts on file yet.</div>'}</div>
    </div>
    <div class="card crm-sec"><div class="card-head"><h3>Deals</h3><span class="count-badge">${s.ds.length}</span></div>
      ${s.ds.length ? `<div class="table-wrap crm-flat"><table class="tbl"><thead><tr><th>Deal ID</th><th>Product</th><th>Stage</th><th>Owner</th><th class="num">Amount</th><th>Created</th></tr></thead>
      <tbody>${s.ds.map(x => `<tr class="click" tabindex="0" data-href="${OP.link('crm', 'deal', x.id)}"><td><span class="t-main">${x.id}</span></td><td>${E(x.product)}</td><td>${stageChip(x)} ${reviewPill(x.id)}</td><td>${OP.who(x.ownerId)}</td><td class="num gold strong">${amtHtml(x.amount)}</td><td class="tnum">${OP.fmt.date(x.created)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card-pad"><div class="crm-empty-box">No deals with this company yet.</div></div>'}</div>
    <div class="card crm-sec"><div class="card-head"><h3>Shipments</h3><span class="count-badge">${ships.length}</span></div>
      ${ships.length ? `<div class="table-wrap crm-flat"><table class="tbl"><thead><tr><th>Shipment</th><th>Mode</th><th>Route</th><th>Status</th><th>ETD</th><th>ETA</th><th>Deal</th></tr></thead>
      <tbody>${ships.map(sh => `<tr class="click" tabindex="0" data-href="${OP.link('shipments', sh.id)}"><td><span class="t-main">${sh.id}</span></td><td>${E(sh.mode)} · ${E(sh.serviceType)}</td><td>${E(sh.route)}</td><td>${OP.chip(sh.status, SH_KIND[sh.status] || 'grey')}</td>
        <td class="tnum">${OP.fmt.date(sh.etd)}</td><td class="tnum">${OP.fmt.date(sh.eta)}</td><td><a class="link" href="${OP.link('crm', 'deal', sh.dealId)}">${sh.dealId}</a></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card-pad"><div class="crm-empty-box">No shipments for this company yet.</div></div>'}</div>
    <div class="card card-pad crm-sec"><div class="crm-card-h"><div class="card-title">Activity</div><button class="btn btn-outline btn-sm" data-act="addActivityCo" data-id="${c.id}"${gate(canEdit(), "Your role can't log activities")}>${OP.icon('plus', 15)} Add activity</button></div>
      ${activityRows(acts)}</div>`;
}

/* ======================= CONTACTS ======================= */
function contactsPage(root) {
  const team = salesUsers().map(u => { const ds = D.deals.filter(d => d.ownerId === u.id), open = ds.filter(isOpen); return { u, open, sum: open.reduce((a, d) => a + (d.amount || 0), 0), won: ds.filter(d => d.outcome === 'won').length }; })
    .filter(t => t.open.length || t.won).sort((a, b) => b.sum - a.sum);
  root.innerHTML = `${tabsHtml('contacts')}
    <div class="crm-sub-h2">Sales team</div>
    <div class="crm-team">${team.map(t => `<button class="card card-pad crm-team-card" data-act="ownerFilter" data-id="${t.u.id}" title="Show ${E(t.u.name)}'s deals">
      <div class="crm-owner">${OP.avatar(t.u, 'av-md')}<div><b>${E(t.u.name)}</b><small>${E(t.u.role)}</small></div></div>
      <div class="crm-team-n tnum">${t.open.length}<span> active deal${t.open.length === 1 ? '' : 's'}</span></div>
      <div class="t-sub">${money(t.sum)} open · ${t.won} won</div></button>`).join('')}</div>
    <div class="crm-sub-h2">Customer contacts</div>
    <div class="toolbar">
      <label class="search">${OP.icon('search', 18)}<input class="input" id="ct-q" placeholder="Search contacts, company or email..." value="${E(ui.ctQ)}" aria-label="Search contacts"></label>
      <button class="btn btn-primary" data-act="addCompany"${gate(canEdit(), "Your role can't add contacts")}>${OP.icon('plus', 18, 2.2)} Add contact</button>
    </div>
    <div id="ct-res"></div>`;
  const paint = () => {
    const q = ui.ctQ.trim().toLowerCase();
    const list = D.contacts.filter(k => { const c = OP.company(k.companyId) || {}; return !q || [k.name, k.title, k.email, k.phone, c.name].join(' ').toLowerCase().includes(q); });
    root.querySelector('#ct-res').innerHTML = `<div class="crm-count">Showing <b>${list.length}</b> of ${D.contacts.length} contacts</div>` + (list.length ? `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>Contact</th><th>Company</th><th>Email</th><th>Phone</th><th class="num">Deal amount</th><th>Latest stage</th><th>Sales owner</th></tr></thead>
      <tbody>${list.map(k => { const c = OP.company(k.companyId) || {}; const ds = D.deals.filter(d => d.contactId === k.id || (!d.contactId && d.companyId === k.companyId)); const latest = ds.slice().sort((a, b) => b.created.localeCompare(a.created))[0];
        return `<tr class="click" tabindex="0" data-href="${latest ? OP.link('crm', 'deal', latest.id) : OP.link('crm', 'company', k.companyId)}">
        <td><div class="t-main">${E(k.name)}</div><div class="t-sub">${E(k.title || '—')}</div></td>
        <td><a class="link" href="${OP.link('crm', 'company', k.companyId)}">${E(c.name || '—')}</a></td>
        <td>${k.email ? `<a class="link" href="mailto:${E(k.email)}">${E(k.email)}</a>` : '—'}</td><td class="nowrap">${E(k.phone || '—')}</td>
        <td class="num gold strong">${ds.length ? money(ds.filter(isOpen).reduce((a, d) => a + (d.amount || 0), 0) || (latest.amount || 0)) : '—'}</td>
        <td>${latest ? stageChip(latest) : '<span class="muted">No deals</span>'}</td><td>${OP.who(c.ownerId)}</td></tr>`; }).join('')}</tbody></table></div>`
      : emptyCard('user', 'No contacts match', 'Clear the search to see all contacts.'));
  };
  const q = root.querySelector('#ct-q');
  q.addEventListener('input', OP.debounce(() => { ui.ctQ = q.value; paint(); }, 120));
  paint();
}
ACT.ownerFilter = d => { ui.owner = d.id; ui.status = ''; OP.go('crm'); };

/* ======================= ACTIVITY LOG ======================= */
function activityPage(root) {
  const owners = D.users.filter(u => D.activities.some(a => a.ownerId === u.id));
  root.innerHTML = `${tabsHtml('activity')}
    <div class="toolbar">
      <label class="search">${OP.icon('search', 18)}<input class="input" id="ac-q" placeholder="Search customer, subject or deal..." value="${E(ui.acQ)}" aria-label="Search activities"></label>
      <select class="select" id="ac-own" aria-label="Sales owner">${OP.options(owners.map(u => ({ value: u.id, label: u.name })), ui.acOwner, 'All owners')}</select>
      <select class="select" id="ac-type" aria-label="Meeting type">${OP.options(MEETING_TYPES, ui.acType, 'All meeting types')}</select>
      <select class="select" id="ac-st" aria-label="Status">${OP.options(Object.entries(ACT_STATUS).map(([k, v]) => ({ value: k, label: v[0] })), ui.acStatus, 'All statuses')}</select>
      <button class="btn btn-primary" data-act="addActivityAny"${gate(canEdit(), "Your role can't log activities")}>${OP.icon('plus', 18, 2.2)} Add activity</button>
    </div>
    <div id="ac-res"></div>`;
  const paint = () => {
    const q = ui.acQ.trim().toLowerCase();
    const list = D.activities.filter(a => (!ui.acOwner || a.ownerId === ui.acOwner) && (!ui.acType || a.meetingType === ui.acType) && (!ui.acStatus || a.status === ui.acStatus)
      && (!q || [(OP.company(a.companyId) || {}).name, a.subject, a.description, a.dealId].join(' ').toLowerCase().includes(q))).sort((a, b) => b.date.localeCompare(a.date));
    root.querySelector('#ac-res').innerHTML = `<div class="crm-count">Showing <b>${list.length}</b> of ${D.activities.length} activities</div>` + (list.length ? `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>Customer</th><th>Deal</th><th>Date</th><th>Time</th><th>Sales owner</th><th>Meeting type</th><th>Status</th><th class="actions">Action</th></tr></thead>
      <tbody>${list.map(a => `<tr class="click crm-act-tr" tabindex="0" data-aid="${a.id}">
        <td><div class="t-main">${E((OP.company(a.companyId) || {}).name || '—')}</div><div class="t-sub crm-clamp">${E(a.subject || '')}</div></td>
        <td>${a.dealId ? `<a class="link nowrap" href="${OP.link('crm', 'deal', a.dealId)}">${a.dealId}</a>` : '<span class="muted">No deal</span>'}</td>
        <td class="nowrap tnum">${OP.fmt.date(a.date)}</td><td class="nowrap">${a.time ? fmtTime(a.time) : '—'}</td><td>${OP.who(a.ownerId)}</td>
        <td><div class="crm-chips">${OP.chip(a.meetingType, 'grey')}${a.product ? OP.chip(a.product, 'lime') : ''}</div></td>
        <td>${OP.chip(ACT_STATUS[a.status][0], ACT_STATUS[a.status][1])}</td>
        <td class="actions"><button class="btn btn-outline btn-sm" data-act="editActivity" data-aid="${a.id}">View / Edit</button></td></tr>`).join('')}</tbody></table></div>`
      : emptyCard('activity', 'No activity logged', 'Calls, meetings and emails with customers show up here.'));
    OP.qsa('.crm-act-tr', root).forEach(tr => { tr.onclick = e => { if (e.target.closest('a,button')) return; activityModal({ activityId: tr.dataset.aid }); }; tr.onkeydown = e => { if (e.key === 'Enter' && e.target === tr) activityModal({ activityId: tr.dataset.aid }); }; });
  };
  const q = root.querySelector('#ac-q');
  q.addEventListener('input', OP.debounce(() => { ui.acQ = q.value; paint(); }, 120));
  [['#ac-own', 'acOwner'], ['#ac-type', 'acType'], ['#ac-st', 'acStatus']].forEach(([s, k]) => root.querySelector(s).onchange = e => { ui[k] = e.target.value; paint(); });
  paint();
}
ACT.addActivityAny = () => activityModal({});
})();
