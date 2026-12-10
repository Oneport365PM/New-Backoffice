/* ==========================================================================
   OnePort 365 Backoffice — shared sample data (window.OP.data)
   One linked chain runs through every module:
     company → contact → deal (CRM) → RFQ → quote → shipment → payables
   Modules may ADD their own collections/fields (e.g. OP.data.payables,
   shipment.milestones) but must not rename the fields defined here.
   All records are fictional demo data.
   ========================================================================== */
(function(){
const D = window.OP.data;
D.currentUserId = 'u-fu';

/* ---------- roles & permissions (used by User Management + OP.can) ---------- */
D.permissionGroups = [
  { module:'CRM', perms:[['crm.view','View pipeline & deals'],['crm.edit','Create & edit deals'],['crm.finance','Finance customer review']] },
  { module:'Rates', perms:[['rates.view','View rates'],['rates.upload','Upload & edit rates'],['rates.export','Export rates']] },
  { module:'User Management', perms:[['users.view','View users'],['users.manage','Invite, edit & deactivate users'],['roles.manage','Manage roles & permissions']] },
  { module:'RFQ', perms:[['rfq.view','View RFQs'],['rfq.create','Create & edit RFQs']] },
  { module:'Quotes', perms:[['quotes.view','View quotes'],['quotes.create','Build & re-price quotes'],['quotes.approve','Approve quotes (Head of Commercial)'],['quotes.approveMargin','Override the margin check (CEO)'],['quotes.send','Send approved quotes to customers'],['quotes.respond','Record customer accept / decline']] },
  { module:'Shipments', perms:[['shipments.view','View shipments'],['shipments.edit','Update milestones, team & documents']] },
  { module:'Expense & Payables', perms:[['expenses.view','View payables'],['expenses.request','Raise payment requests'],['expenses.approve','Approve / reject payables'],['expenses.pay','Record payments'],['finance.credit','Confirm credit & payment terms']] },
  { module:'Leadership View', perms:[['leadership.view','View leadership dashboards']] },
];
D.roles = [
  { id:'r-admin', name:'Super Admin', desc:'Full access to every module and to user administration.', permissions:['*'], system:true },
  { id:'r-salesmgr', name:'Sales Manager', desc:'Owns the pipeline, reassigns deals and approves low-margin quotes.', permissions:['crm.*','rates.view','rates.export','rfq.*','quotes.*','shipments.view','leadership.view'] },
  { id:'r-sales', name:'Sales Executive', desc:'Works deals, raises RFQs and sends quotes to customers.', permissions:['crm.view','crm.edit','rates.view','rfq.*','quotes.view','quotes.create','shipments.view'] },
  { id:'r-pricing', name:'Pricing', desc:'Maintains carrier rates and prices RFQs.', permissions:['rates.*','rfq.view','quotes.view','quotes.create'] },
  { id:'r-ops', name:'Operations', desc:'Runs shipments end to end and raises payment requests for vendors.', permissions:['shipments.*','rfq.view','quotes.view','expenses.view','expenses.request'] },
  { id:'r-finance', name:'Finance', desc:'Reviews customers, approves and pays shipment payables.', permissions:['crm.view','crm.finance','expenses.*','shipments.view','quotes.view'] },
  { id:'r-lead', name:'Leadership', desc:'Read-only view across modules plus leadership dashboards.', permissions:['crm.view','rates.view','rfq.view','quotes.view','shipments.view','expenses.view','leadership.view'] },
];

/* ---------- staff users ---------- */
const U = (id, name, role, dept, branch, color, email, status='Active', lastActive='2026-11-28T09:12', extra={}) =>
  ({ id, name, initials: name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase(), role, dept, branch, color, status, lastActive,
     email: email || name.toLowerCase().replace(/[^a-z ]/g,'').replace(/ /g,'.') + '@oneport365.com', phone:'+234 80' + (Math.abs(hash(id))%90000000+10000000), joined:'2025-03-10', mfa:true, ...extra });
function hash(s){ let h=0; for (const c of s) h = (h*31 + c.charCodeAt(0))|0; return h; }
D.users = [
  U('u-fu','Funmi Usman','Super Admin','Product & Technology','Lagos','#3aa34c'),
  U('u-ka','Kayode Akintade','Sales Manager','Sales','Lagos','#123b20'),
  U('u-nm','Nkechi Moses','Sales Executive','Sales','Lagos','#8a9a8c'),
  U('u-ku','Kimeen Ugwu','Sales Executive','Sales','Lagos','#4f6455'),
  U('u-ft','Fuad Tayo-Subair','Sales Executive','Sales','Lagos','#8a9a8c'),
  U('u-mo','Micheal Olaniran','Sales Executive','Sales','Abuja','#123b20'),
  U('u-aj','Aishat Jimoh','Sales Executive','Sales','Lagos','#123b20'),
  U('u-go','Gift Osaremen','Sales Executive','Sales','Port Harcourt','#4f6455'),
  U('u-ea','Emmanuel Akinrodolu','Pricing','Pricing','Lagos','#6b7f3a'),
  U('u-se','Sotonye Ebadan','Pricing','Pricing','Port Harcourt','#6b7f3a'),
  U('u-sa','Sarah Adeyemi','Operations','Operations','Lagos','#22579a'),
  U('u-mi','Michael Ibe','Operations','Operations','Lagos','#22579a'),
  U('u-ce','Chidi Eze','Operations','Operations','Port Harcourt','#3c6e91'),
  U('u-ao','Amaka Okoro','Operations','Operations','Lagos','#3c6e91'),
  U('u-td','Tobi Daramola','Operations','Operations','Kano','#3c6e91'),
  U('u-fa','Folake Adebayo','Finance','Finance','Lagos','#9a6a00'),
  U('u-to','Tunde Ojo','Finance','Finance','Lagos','#9a6a00'),
  U('u-hs','Halima Sule','Leadership','Executive','Lagos','#7a3b69'),
  U('u-ob','Olumide Bankole','Leadership','Executive','Lagos','#7a3b69'),
  U('u-bc','Biggie Cole','Sales Executive','Sales','Lagos','#8a9a8c','', 'Deactivated', '2026-09-30T17:40'),
  U('u-ze','Zainab Eze','Operations','Operations','Lagos','#3c6e91','', 'Invited', null),
  U('u-pn','Peter Nwosu','Finance','Finance','Abuja','#9a6a00','', 'Invited', null),
];
D.users.find(u=>u.id==='u-bc').mfa = false;
D.branches = ['Lagos','Port Harcourt','Abuja','Kano'];
D.departments = ['Sales','Pricing','Operations','Finance','Executive','Product & Technology'];

/* ---------- customers (companies) & contacts ---------- */
const C = (id, name, cls, industry, city, ownerId, extra={}) => ({ id, name, cls, industry, city, country:'Nigeria', ownerId, creditTerms: extra.creditTerms || 'Prepaid', financeStatus: extra.financeStatus || 'Not reviewed', created: extra.created || '2026-06-02', ...extra });
D.companies = [
  C('c-manuchar','Manuchar Trading House Int Nigeria','Enterprise','Chemicals distribution','Lagos','u-ka',{creditTerms:'30 days', financeStatus:'Approved', created:'2026-03-14'}),
  C('c-fasttrack','Fast track export','Growth','Agro export','Lagos','u-nm',{financeStatus:'Approved'}),
  C('c-fastmoves','Fast moves ltd','SME','Retail','Lagos','u-nm'),
  C('c-fuad','Fuad plc','SME','Manufacturing','Lagos','u-ft',{financeStatus:'Pending review'}),
  C('c-mufc','Mufc','SME','FMCG','Ibadan','u-mo'),
  C('c-ugwu','Ugwu nnenna','Growth','Fashion import','Enugu','u-ku',{financeStatus:'Pending review'}),
  C('c-brians','Brian\'s logistics','SME','Logistics','Lagos','u-ku'),
  C('c-eunisell','Eunisell','SME','Oilfield chemicals','Lagos','u-aj',{financeStatus:'Approved', creditTerms:'15 days'}),
  C('c-moversbill','Movers bill','SME','Logistics','Abuja','u-ku'),
  C('c-kimee','Kimee ventures','Growth','Electronics import','Lagos','u-ku'),
  C('c-chisco','Chisco','SME','Transport','Lagos','u-ku',{financeStatus:'Approved'}),
  C('c-chevron','Chevron','Enterprise','Oil & gas','Lagos','u-go',{creditTerms:'45 days', financeStatus:'Approved'}),
  C('c-cybele','Cybele cosmetics','SME','Cosmetics','Lagos','u-go'),
  C('c-premium','Premium agro','Growth','Agro export','Kano','u-go'),
  C('c-unilever','Unilever Nigeria','Enterprise','FMCG','Lagos','u-ka',{creditTerms:'30 days', financeStatus:'Approved', created:'2025-11-20'}),
  C('c-dangote','Dangote Industries','Enterprise','Manufacturing','Lagos','u-ka',{creditTerms:'30 days', financeStatus:'Approved', created:'2025-10-02'}),
  C('c-nlng','Nigeria LNG','Enterprise','Oil & gas','Port Harcourt','u-go',{creditTerms:'45 days', financeStatus:'Approved'}),
  C('c-adire','House of Adire','SME','Fashion export','Abeokuta','u-aj',{financeStatus:'Approved'}),
  C('c-valency','Valency Agro','Growth','Agro export','Lagos','u-nm',{financeStatus:'Approved'}),
  C('c-coscharis','Coscharis Motors','Enterprise','Automotive','Lagos','u-mo',{creditTerms:'30 days', financeStatus:'Approved'}),
  C('c-lafarge','Lafarge Africa','Enterprise','Building materials','Lagos','u-mo',{creditTerms:'30 days', financeStatus:'Approved'}),
  C('c-delta','Delta foods','Growth','Food processing','Warri','u-ku',{financeStatus:'Declined'}),
];
const K = (id, companyId, name, title, email, phone) => ({ id, companyId, name, title, email, phone });
D.contacts = [
  K('k-ekene','c-manuchar','Ekene Abiaziem','Import Manager','ekene.abiaziem@manuchar.example','+234 803 410 2291'),
  K('k-grace','c-fasttrack','Grace Kelmo','Export Director','grace@fasttrackexport.example','+234 802 551 0098'),
  K('k-tobi','c-fastmoves','Tobi Ajayi','Operations Lead','tobi@fastmoves.example','+234 809 112 7744'),
  K('k-fuad','c-fuad','Fuad Bello','Procurement Officer','f.bello@fuadplc.example','+234 701 334 9012'),
  K('k-mufc','c-mufc','Musa Fagbemi','CEO','musa@mufc.example','+234 805 776 1120'),
  K('k-nnenna','c-ugwu','Nnenna Ugwu','Owner','nnenna@ugwu.example','+234 816 223 4455'),
  K('k-brian','c-brians','Brian Okafor','Managing Director','brian@brianslogistics.example','+234 803 998 2210'),
  K('k-kunle','c-eunisell','Kunle Adebayo','Supply Chain Manager','kunle.adebayo@eunisell.example','+234 802 404 3321'),
  K('k-bill','c-moversbill','Bill Ahmed','Director','bill@moversbill.example','+234 703 129 8890'),
  K('k-kim','c-kimee','Kimberly Eze','Purchasing Lead','kim@kimee.example','+234 814 566 0021'),
  K('k-chisco','c-chisco','Chinedu Isco','Fleet Manager','fleet@chisco.example','+234 806 220 1199'),
  K('k-daniel','c-chevron','Daniel Ekong','Logistics Superintendent','daniel.ekong@chevron.example','+234 802 700 1100'),
  K('k-funmi','c-cybele','Funke Adeyemi','Founder','funke@cybele.example','+234 818 442 9910'),
  K('k-sani','c-premium','Sani Musa','Export Manager','sani@premiumagro.example','+234 803 667 4410'),
  K('k-adaeze','c-unilever','Adaeze Nwankwo','Inbound Logistics Manager','adaeze.nwankwo@unilever.example','+234 802 300 4500'),
  K('k-chinedu','c-dangote','Chinedu Okafor','Shipping Coordinator','c.okafor@dangote.example','+234 802 000 1122'),
  K('k-ibim','c-nlng','Ibim Georgewill','Materials Lead','ibim.g@nlng.example','+234 803 900 2211'),
  K('k-yetunde','c-adire','Yetunde Ogun','Creative Director','yetunde@houseofadire.example','+234 805 120 3344'),
  K('k-tayo','c-valency','Tayo Bakare','Export Lead','tayo@valencyagro.example','+234 809 455 6677'),
  K('k-emeka','c-coscharis','Emeka Obi','Vehicle Import Manager','emeka.obi@coscharis.example','+234 803 221 9087'),
  K('k-lara','c-lafarge','Lara Coker','Logistics Manager','lara.coker@lafarge.example','+234 802 671 2290'),
  K('k-efe','c-delta','Efe Okoro','Purchasing Manager','efe@deltafoods.example','+234 805 330 7712'),
];

/* ---------- CRM deals ----------
   stage: prospect | contacted | qualified | quote | closed ; outcome (closed): won | lost */
const Dl = (id, companyId, amount, ownerId, cls, created, stage, extra={}) => {
  const co = D.companies.find(c=>c.id===companyId); const ct = D.contacts.find(k=>k.companyId===companyId);
  return { id, companyId, name: co.name, amount, currency:'USD', ownerId, cls, created, stage, contactId: ct?.id, product: extra.product || 'Ocean freight', rfqIds:[], quoteIds:[], shipmentIds:[], ...extra };
};
D.deals = [
  Dl('OP-2611-0029','c-fastmoves',10000,'u-nm','SME','2026-11-27','prospect',{product:'Ocean freight'}),
  Dl('OP-2611-0024','c-mufc',4900,'u-mo','SME','2026-11-20','prospect',{product:'Haulage'}),
  Dl('OP-2611-0025','c-fastmoves',2000,'u-nm','SME','2026-11-20','prospect',{product:'Customs clearance'}),
  Dl('OP-2611-0018','c-brians',2000,'u-ku','Growth','2026-11-05','prospect',{product:'Haulage'}),
  Dl('OP-2610-0014','c-premium',50000,'u-se','SME','2026-10-28','prospect',{product:'Ocean freight'}),
  Dl('OP-2611-0031','c-fuad',1200,'u-ft','SME','2026-11-28','contacted',{product:'Air freight'}),
  Dl('OP-2611-0028','c-fuad',50000,'u-ft','SME','2026-11-27','contacted',{product:'Ocean freight', readyForQualified:true,
    route:'Ningbo, China → Apapa, Nigeria', commodity:'Packaging machinery', volume:'2 × 40 HC a month', note:'Customer confirmed volumes and shared last 3 invoices. Waiting on Finance review to move to Qualified.'}),
  Dl('OP-2611-0026','c-ugwu',2000,'u-ku','Growth','2026-11-20','contacted',{product:'Air freight', readyForQualified:true}),
  Dl('OP-2611-0019','c-fasttrack',4000,'u-se','Growth','2026-11-06','contacted',{product:'FreightSaver',
    route:'Apapa, Nigeria → Rotterdam, Netherlands', commodity:'Hulled sesame seeds', volume:'4 × 40 FT a month', note:'Monthly sesame export programme from December.'}),
  Dl('OP-2610-0011','c-chevron',10000,'u-go','Enterprise','2026-10-08','contacted',{product:'Project cargo', route:'Onne, Nigeria → Houston, USA', commodity:'Drilling equipment (breakbulk)', volume:'2 breakbulk lots, about 180 t'}),
  Dl('OP-2611-0030','c-fuad',4300,'u-ft','SME','2026-11-28','qualified',{product:'Ocean freight', rfqIds:['RFQ-26-11-021']}),
  Dl('OP-2611-0027','c-ugwu',4000,'u-ku','Growth','2026-11-26','qualified',{product:'Air freight', rfqIds:['RFQ-26-11-022']}),
  Dl('OP-2611-0023','c-ugwu',2000,'u-ku','SME','2026-11-20','qualified',{product:'Customs clearance'}),
  Dl('OP-2611-0016','c-manuchar',3500,'u-ka','Enterprise','2026-11-03','qualified',{product:'Ocean freight', rfqIds:['RFQ-26-11-015'],
    route:'Aarhus, Denmark → Apapa, Nigeria', commodity:'Chemical (FAK)', volume:'3 × 20 FT dry, 28 t', note:'Chemical import. Customer needs the NAFDAC permit cleared before shipping.'}),
  Dl('OP-2609-0009','c-cybele',7840,'u-go','SME','2026-09-22','qualified',{product:'Air freight'}),
  Dl('OP-2611-0020','c-brians',200,'u-ku','SME','2026-11-16','quote',{product:'Customs clearance', rfqIds:['RFQ-26-11-018'], quoteIds:['Q-26-11-020']}),
  Dl('OP-2609-0007','c-eunisell',5200,'u-aj','SME','2026-09-03','quote',{product:'Ocean freight', rfqIds:['RFQ-26-09-006'], quoteIds:['Q-26-09-007']}),
  Dl('OP-2611-0017','c-manuchar',73,'u-ka','Enterprise','2026-11-04','quote',{product:'Customs clearance (NAFDAC permit)', rfqIds:['RFQ-26-11-016'], quoteIds:['Q-26-11-017']}),
  Dl('OP-2611-0021','c-moversbill',8000,'u-ku','SME','2026-11-20','closed',{outcome:'won', product:'Haulage', closedAt:'2026-11-24'}),
  Dl('OP-2611-0022','c-kimee',2000,'u-ku','Growth','2026-11-20','closed',{outcome:'lost', lostReason:'Price', lostNote:'Lost deal — customer went with a cheaper NVOCC.', closedAt:'2026-11-25'}),
  Dl('OP-2611-0015','c-chisco',890000,'u-ku','SME','2026-11-02','closed',{outcome:'won', product:'Haulage contract', closedAt:'2026-11-18'}),
  Dl('OP-2607-0001','c-unilever',184000,'u-ka','Enterprise','2026-07-02','closed',{outcome:'won', product:'Ocean freight', rfqIds:['RFQ-26-07-002'], quoteIds:['Q-26-07-003'], shipmentIds:['ZILOS26070001','ZILOS26070003'], closedAt:'2026-07-08'}),
  Dl('OP-2607-0002','c-dangote',96500,'u-ka','Enterprise','2026-07-05','closed',{outcome:'won', product:'Ocean freight', rfqIds:['RFQ-26-07-004'], quoteIds:['Q-26-07-005'], shipmentIds:['ZILOS26070002'], closedAt:'2026-07-10'}),
  Dl('OP-2608-0003','c-nlng',42000,'u-go','Enterprise','2026-08-04','closed',{outcome:'won', product:'Air freight', rfqIds:['RFQ-26-08-005'], quoteIds:['Q-26-08-006'], shipmentIds:['ZEPHC26080001'], closedAt:'2026-08-09'}),
  Dl('OP-2608-0005','c-adire',6400,'u-aj','SME','2026-08-14','closed',{outcome:'won', product:'Air freight', shipmentIds:['ZELOS26080001'], closedAt:'2026-08-18'}),
  Dl('OP-2609-0006','c-coscharis',118000,'u-mo','Enterprise','2026-09-01','closed',{outcome:'won', product:'Ro-Ro', rfqIds:['RFQ-26-09-003'], quoteIds:['Q-26-09-004'], shipmentIds:['ZILOS26090001'], closedAt:'2026-09-06'}),
  Dl('OP-2609-0008','c-valency',22500,'u-nm','Growth','2026-09-10','closed',{outcome:'won', product:'Air freight', shipmentIds:['ZELOS26090001'], closedAt:'2026-09-14'}),
  Dl('OP-2610-0012','c-fasttrack',30000,'u-nm','SME','2026-10-09','closed',{outcome:'won', product:'Ocean freight', shipmentIds:['ZELOS26100001'], closedAt:'2026-10-15'}),
  Dl('OP-2610-0010','c-lafarge',51000,'u-mo','Enterprise','2026-10-02','closed',{outcome:'won', product:'Haulage', shipmentIds:['ZELOS26100002'], closedAt:'2026-10-07'}),
  Dl('OP-2608-0004','c-delta',6800,'u-ku','Growth','2026-08-12','closed',{outcome:'lost', lostReason:'Credit terms', lostNote:'Finance declined credit terms.', product:'Reefer haulage', closedAt:'2026-08-30'}),
  Dl('OP-2610-0013','c-eunisell',14200,'u-aj','SME','2026-10-20','closed',{outcome:'won', product:'Ocean freight', shipmentIds:['ZELOS26100003'], closedAt:'2026-10-24'}),
];

/* ---------- RFQs ----------
   status: New | Pricing | Quoted | Expired | Cancelled */
const R = (id, dealId, service, origin, destination, status, created, extra={}) => {
  const d = D.deals.find(x=>x.id===dealId);
  return { id, dealId, companyId: d.companyId, contactId: d.contactId, ownerId: d.ownerId, pricingOwnerId: extra.pricingOwnerId || 'u-ea',
    service, origin, destination, status, created, incoterm: extra.incoterm || 'FOB', branch: extra.branch || 'Lagos', source: extra.source || 'Backoffice',
    cargoReady: extra.cargoReady || null, goodsValue: extra.goodsValue || null, commodity: extra.commodity || 'General cargo (FAK)',
    containers: extra.containers || [], services: extra.services || [], notes: extra.notes || '', quoteIds: extra.quoteIds || [] };
};
D.rfqs = [
  R('RFQ-26-11-015','OP-2611-0016','Ocean Freight FCL','Aarhus (DKAAR), Denmark','Apapa (NGAPP), Nigeria','Pricing','2026-11-05T11:20',{incoterm:'CFR', goodsValue:'USD 400,000', commodity:'Chemical',
    containers:[{cls:'FAK', commodity:'Chemical', size:'20 FT', type:'Dry', count:3, weight:28}], services:['Customs clearance','Haulage to warehouse'], notes:'NAFDAC permit must be cleared before vessel arrival.', cargoReady:'2026-12-10'}),
  R('RFQ-26-11-016','OP-2611-0017','Customs Clearance','Apapa (NGAPP), Nigeria','Apapa (NGAPP), Nigeria','Quoted','2026-11-04T09:10',{incoterm:'CFR', commodity:'Chemical', containers:[{cls:'FAK', commodity:'Chemical', size:'20 FT', type:'Dry', count:3, weight:28}], services:['NAFDAC permit'], notes:'Request for permit to clear. Customer approved payment.', quoteIds:['Q-26-11-017']}),
  R('RFQ-26-11-018','OP-2611-0020','Customs Clearance','Tin Can (NGTIN), Nigeria','Tin Can (NGTIN), Nigeria','Quoted','2026-11-16T14:02',{quoteIds:['Q-26-11-020'], containers:[{cls:'FAK', commodity:'Spare parts', size:'40 FT', type:'Dry', count:1, weight:18}]}),
  R('RFQ-26-11-021','OP-2611-0030','Ocean Freight FCL','Ningbo (CNNGB), China','Apapa (NGAPP), Nigeria','New','2026-11-28T08:40',{incoterm:'FOB', commodity:'Packaging machinery', containers:[{cls:'FAK', commodity:'Machinery', size:'40 FT', type:'High cube', count:2, weight:24}], services:['Customs clearance'], pricingOwnerId:null, cargoReady:'2026-12-20'}),
  R('RFQ-26-11-022','OP-2611-0027','Air Freight','London Heathrow (LHR), UK','Lagos (LOS), Nigeria','Pricing','2026-11-26T16:30',{incoterm:'EXW', commodity:'Fashion accessories', containers:[], services:['Pickup at origin','Customs clearance'], notes:'14 cartons, 410 kg chargeable.', pricingOwnerId:'u-se'}),
  R('RFQ-26-09-006','OP-2609-0007','Ocean Freight FCL','Apapa (NGAPP), Nigeria','Antwerp (BEANR), Belgium','Quoted','2026-09-03T10:00',{incoterm:'FOB', commodity:'Oilfield chemicals (returns)', containers:[{cls:'FAK', commodity:'Chemical', size:'20 FT', type:'Dry', count:2, weight:30}], quoteIds:['Q-26-09-007']}),
  R('RFQ-26-07-002','OP-2607-0001','Ocean Freight FCL','Shanghai (CNSHA), China','Apapa (NGAPP), Nigeria','Quoted','2026-07-02T09:00',{incoterm:'FOB', commodity:'Packaging materials', containers:[{cls:'FAK', commodity:'Packaging', size:'40 FT', type:'High cube', count:4, weight:22}], services:['Customs clearance','Haulage to warehouse'], quoteIds:['Q-26-07-003']}),
  R('RFQ-26-07-004','OP-2607-0002','Ocean Freight FCL','Hamburg (DEHAM), Germany','Apapa (NGAPP), Nigeria','Quoted','2026-07-05T12:00',{incoterm:'FOB', commodity:'Plant spare parts', containers:[{cls:'FAK', commodity:'Machinery', size:'40 FT', type:'Dry', count:2, weight:26}], quoteIds:['Q-26-07-005']}),
  R('RFQ-26-08-005','OP-2608-0003','Air Freight','Port Harcourt (PHC), Nigeria','Aberdeen (ABZ), UK','Quoted','2026-08-04T10:30',{incoterm:'DAP', commodity:'Valve assemblies', quoteIds:['Q-26-08-006'], pricingOwnerId:'u-se'}),
  R('RFQ-26-09-003','OP-2609-0006','Ocean Freight Ro-Ro','Baltimore (USBAL), USA','Lagos (NGLOS), Nigeria','Quoted','2026-09-01T11:00',{incoterm:'FOB', commodity:'Vehicles (12 units)', quoteIds:['Q-26-09-004']}),
  R('RFQ-26-10-009','OP-2610-0014','Ocean Freight FCL','Apapa (NGAPP), Nigeria','Jebel Ali (AEJEA), UAE','Expired','2026-10-28T15:00',{commodity:'Sesame seeds', containers:[{cls:'FAK', commodity:'Agro', size:'40 FT', type:'Dry', count:5, weight:26}]}),
];

/* ---------- quotes ----------
   status: Draft | Ready | Sent | Accepted | Declined | Expired
   charges: {desc, basis, qty, cost, margin (fraction), sell (unit sell), cur} */
const Q = (id, rfqId, status, issued, cur, charges, extra={}) => {
  const r = D.rfqs.find(x=>x.id===rfqId);
  return { id, rfqId, dealId: r.dealId, companyId: r.companyId, ownerId: r.ownerId, preparedById: r.pricingOwnerId || 'u-ea', status, issued, validDays: extra.validDays || 7, currency: cur, charges,
    terms: extra.terms || 'Rates valid for cargo loaded within validity. Subject to space and equipment availability. Local charges at destination as per carrier tariff.', carrier: extra.carrier || null, transit: extra.transit || null, ...extra };
};
const ch = (desc, basis, qty, cost, margin, cur) => ({ desc, basis, qty, cost, margin, sell: Math.round(cost/(1-margin)), cur }); // margin on sell, as in the live Backoffice (155 at 50% → 310)
D.quotes = [
  Q('Q-26-11-017','RFQ-26-11-016','Ready','2026-11-06T10:05','NGN',[ch('NAFDAC permit','Per container',3,30000,.1667,'NGN')]),
  Q('Q-26-11-020','RFQ-26-11-018','Sent','2026-11-17T09:30','USD',[ch('Customs clearance','Per BL',1,120,.25,'USD'),ch('Terminal handling','Per container',1,40,.2,'USD')]),
  Q('Q-26-09-007','RFQ-26-09-006','Sent','2026-09-05T13:00','USD',[ch('Ocean freight','Per container',2,1900,.12,'USD'),ch('THC origin','Per container',2,250,.1,'USD'),ch('Documentation','Per BL',1,85,.2,'USD')],{carrier:'Maersk', transit:'18 days'}),
  Q('Q-26-07-003','RFQ-26-07-002','Accepted','2026-07-04T10:00','USD',[ch('Ocean freight','Per container',4,3800,.12,'USD'),ch('Customs clearance','Per BL',1,450,.25,'USD'),ch('Haulage to warehouse','Per container',4,600,.15,'USD')],{carrier:'MSC', transit:'38 days', acceptedAt:'2026-07-07'}),
  Q('Q-26-07-005','RFQ-26-07-004','Accepted','2026-07-07T11:00','USD',[ch('Ocean freight','Per container',2,4200,.1,'USD'),ch('Documentation','Per BL',1,85,.2,'USD')],{carrier:'Hapag-Lloyd', transit:'24 days', acceptedAt:'2026-07-09'}),
  Q('Q-26-08-006','RFQ-26-08-005','Accepted','2026-08-06T09:00','USD',[ch('Air freight','Per kg',1200,3.1,.14,'USD'),ch('Screening & handling','Per shipment',1,180,.2,'USD')],{carrier:'KLM Cargo', transit:'2 days', acceptedAt:'2026-08-08'}),
  Q('Q-26-09-004','RFQ-26-09-003','Accepted','2026-09-03T15:00','USD',[ch('Ro-Ro freight','Per unit',12,1450,.1,'USD'),ch('Port charges','Per unit',12,120,.15,'USD')],{carrier:'Grimaldi', transit:'21 days', acceptedAt:'2026-09-05'}),
  Q('Q-26-11-023','RFQ-26-11-015','Draft','2026-11-27T17:20','USD',[ch('Ocean freight','Per container',3,1850,.12,'USD'),ch('Customs clearance','Per BL',1,380,.2,'USD'),ch('Haulage to warehouse','Per container',3,450,.06,'USD')],{carrier:'Maersk', transit:'21 days', belowMargin:true}),
  Q('Q-26-10-012','RFQ-26-10-009','Expired','2026-10-30T10:00','USD',[ch('Ocean freight','Per container',5,1600,.1,'USD')],{carrier:'CMA CGM', transit:'26 days'}),
];
D.rfqs.find(r=>r.id==='RFQ-26-11-015').quoteIds.push('Q-26-11-023');
D.rfqs.find(r=>r.id==='RFQ-26-10-009').quoteIds.push('Q-26-10-012');
/* RFQs and quotes behind the won and lost deals (dates follow each deal's history; accepted quotes point at
   the deal's existing shipment so no new one is created) */
D.rfqs.push(
  R('RFQ-26-08-091','OP-2608-0005','Air Freight','Lagos (LOS), Nigeria','Paris (CDG), France','Quoted','2026-08-16T10:00',{incoterm:'DAP', commodity:'Textiles (adire fabric)', quoteIds:['Q-26-08-092'], pricingOwnerId:'u-se'}),
  R('RFQ-26-09-093','OP-2609-0008','Air Freight','Lagos (LOS), Nigeria','Amsterdam (AMS), Netherlands','Quoted','2026-09-12T09:30',{incoterm:'FCA', commodity:'Fresh produce', quoteIds:['Q-26-09-094']}),
  R('RFQ-26-10-095','OP-2610-0012','Ocean Freight FCL','Apapa (NGAPP), Nigeria','Rotterdam (NLRTM), Netherlands','Quoted','2026-10-10T10:00',{incoterm:'FOB', commodity:'Cocoa beans', containers:[{cls:'FAK', commodity:'Agro', size:'40 FT', type:'Dry', count:4, weight:26}], quoteIds:['Q-26-10-096']}),
  R('RFQ-26-10-097','OP-2610-0010','Haulage','Lomé, Togo','Cotonou, Benin','Quoted','2026-10-04T09:00',{incoterm:'DAP', commodity:'Cement (break bulk)', quoteIds:['Q-26-10-098']}),
  R('RFQ-26-10-099','OP-2610-0013','Ocean Freight FCL','Apapa (NGAPP), Nigeria','Antwerp (BEANR), Belgium','Quoted','2026-10-21T15:30',{incoterm:'FOB', commodity:'Oilfield chemicals', containers:[{cls:'FAK', commodity:'Chemical', size:'20 FT', type:'Dry', count:2, weight:28}], quoteIds:['Q-26-10-100']}),
  R('RFQ-26-11-101','OP-2611-0021','Haulage','Apapa (NGAPP), Nigeria','Ikeja, Lagos, Nigeria','Quoted','2026-11-21T14:30',{incoterm:'DAP', commodity:'Household goods', quoteIds:['Q-26-11-102']}),
  R('RFQ-26-11-103','OP-2611-0015','Haulage','Apapa (NGAPP), Nigeria','Kano, Nigeria','Quoted','2026-11-03T15:30',{incoterm:'DAP', commodity:'Bus spare parts (12-month contract)', quoteIds:['Q-26-11-104']}),
  R('RFQ-26-11-105','OP-2611-0022','Ocean Freight LCL','Shenzhen (CNSZX), China','Apapa (NGAPP), Nigeria','Quoted','2026-11-22T11:00',{incoterm:'FOB', commodity:'Phone accessories', quoteIds:['Q-26-11-106']}),
);
D.quotes.push(
  Q('Q-26-08-092','RFQ-26-08-091','Accepted','2026-08-18T11:00','USD',[ch('Air freight','Per kg',340,14.5,.15,'USD'),ch('Screening & handling','Per shipment',1,150,.2,'USD')],{carrier:'Air France Cargo', transit:'1 day', acceptedAt:'2026-08-20', shipmentId:'ZELOS26080001'}),
  Q('Q-26-09-094','RFQ-26-09-093','Accepted','2026-09-14T10:00','USD',[ch('Air freight','Per kg',2050,8.9,.14,'USD'),ch('Cold chain handling','Per shipment',1,600,.2,'USD')],{carrier:'KLM Cargo', transit:'1 day', acceptedAt:'2026-09-16', shipmentId:'ZELOS26090001'}),
  Q('Q-26-10-096','RFQ-26-10-095','Accepted','2026-10-12T11:00','USD',[ch('Ocean freight','Per container',4,5600,.12,'USD'),ch('THC origin','Per container',4,350,.1,'USD')],{carrier:'Maersk', transit:'20 days', acceptedAt:'2026-10-14', shipmentId:'ZELOS26100001'}),
  Q('Q-26-10-098','RFQ-26-10-097','Accepted','2026-10-08T10:00','USD',[ch('Haulage','Per truck',6,7200,.15,'USD'),ch('Border clearance','Per truck',6,450,.2,'USD')],{carrier:'OnePort Haulage', transit:'4 days', acceptedAt:'2026-10-11', shipmentId:'ZELOS26100002'}),
  Q('Q-26-10-100','RFQ-26-10-099','Accepted','2026-10-23T10:00','USD',[ch('Ocean freight','Per container',2,5900,.12,'USD'),ch('Documentation','Per BL',1,85,.2,'USD')],{carrier:'CMA CGM', transit:'18 days', acceptedAt:'2026-10-26', shipmentId:'ZELOS26100003'}),
  Q('Q-26-11-102','RFQ-26-11-101','Accepted','2026-11-22T10:00','NGN',[ch('Haulage','Per truck',2,2600000,.15,'NGN')],{carrier:'OnePort Haulage', transit:'1 day', acceptedAt:'2026-11-23', shipmentId:'ZILOS26100002'}),
  Q('Q-26-11-104','RFQ-26-11-103','Accepted','2026-11-04T10:00','USD',[ch('Haulage contract','Per month',12,64000,.14,'USD')],{carrier:'OnePort Haulage', transit:'2 days', acceptedAt:'2026-11-06'}),
  Q('Q-26-11-106','RFQ-26-11-105','Declined','2026-11-24T10:00','USD',[ch('Ocean freight LCL','Per CBM',6,95,.18,'USD'),ch('Documentation','Per BL',1,85,.2,'USD')],{carrier:'CMA CGM', transit:'35 days', declinedAt:'2026-11-27', declineReason:'Went with a cheaper NVOCC'}),
);
D.quoteTotal = q => q.charges.reduce((s,c)=>s + c.sell*c.qty, 0);
D.quoteCost = q => q.charges.reduce((s,c)=>s + c.cost*c.qty, 0);

/* ---------- shipments (core fields; Shipments module adds milestones/docs/comms) ----------
   status: Active | Completed | Cancelled */
const S = (id, dealId, quoteId, mode, serviceType, route, status, extra={}) => {
  const d = D.deals.find(x=>x.id===dealId);
  return { id, dealId, quoteId, companyId: d.companyId, customer: d.name, mode, serviceType, route, status, ownerId: extra.ownerId || 'u-sa', supportingOwnerIds: extra.supportingOwnerIds || [],
    carrier: extra.carrier || null, vessel: extra.vessel || null, bl: extra.bl || null, containers: extra.containers || '', etd: extra.etd || null, eta: extra.eta || null, created: extra.created || '2026-07-10',
    sell: extra.sell || 0, budget: extra.budget || 0, currency:'USD' };
};
D.shipments = [
  S('ZILOS26070001','OP-2607-0001','Q-26-07-003','Ocean Import','FCL','Shanghai → Lagos','Active',{ownerId:'u-sa', supportingOwnerIds:['u-mi'], carrier:'MSC', vessel:'MSC Aurora', bl:'MEDUSH4410023', containers:'4 × 40HC', etd:'2026-11-02', eta:'2026-12-09', sell:21402, budget:18800, created:'2026-07-10'}),
  S('ZILOS26070002','OP-2607-0002','Q-26-07-005','Ocean Import','FCL','Hamburg → Lagos','Active',{ownerId:'u-mi', supportingOwnerIds:['u-ce'], carrier:'Hapag-Lloyd', vessel:'Hamburg Express', bl:'HLCUHAM774410', containers:'2 × 40FT', etd:'2026-11-10', eta:'2026-12-04', sell:9342, budget:8600, created:'2026-07-11'}),
  S('ZILOS26090001','OP-2609-0006','Q-26-09-004','Ocean Import','Ro-Ro','Baltimore → Lagos','Active',{ownerId:'u-ce', supportingOwnerIds:['u-sa'], carrier:'Grimaldi', vessel:'Grande Lagos', bl:'GRIMBAL771002', containers:'12 vehicles', etd:'2026-11-06', eta:'2026-11-27', sell:20796, budget:19100, created:'2026-09-08'}),
  S('ZEPHC26080001','OP-2608-0003','Q-26-08-006','Air Export','Air Freight','Port Harcourt → Aberdeen','Active',{ownerId:'u-ao', supportingOwnerIds:['u-ce'], carrier:'KLM Cargo', bl:'MAWB-074-55102231', containers:'1,200 kg', etd:'2026-11-29', eta:'2026-12-01', sell:4457, budget:3950, created:'2026-08-10'}),
  S('ZELOS26080001','OP-2608-0005',null,'Air Export','Air Freight','Lagos → Paris','Active',{ownerId:'u-ao', carrier:'Air France Cargo', bl:'MAWB-057-88120044', containers:'340 kg', etd:'2026-11-30', eta:'2026-12-01', sell:6400, budget:5100, created:'2026-08-19'}),
  S('ZILOS26070003','OP-2607-0001','Q-26-07-003','Ocean Import','FCL','Shanghai → Lagos','Completed',{ownerId:'u-sa', carrier:'MSC', vessel:'MSC Leonie', bl:'MEDUSH4398811', containers:'4 × 40HC', etd:'2026-08-01', eta:'2026-09-08', sell:21402, budget:18800, created:'2026-07-12'}),
  S('ZELOS26090001','OP-2609-0008',null,'Air Export','Air Freight','Lagos → Amsterdam','Active',{ownerId:'u-td', supportingOwnerIds:['u-ao'], carrier:'KLM Cargo', bl:'MAWB-074-55109932', containers:'2,050 kg', etd:'2026-12-02', eta:'2026-12-03', sell:22500, budget:19200, created:'2026-09-15'}),
  S('ZELOS26100001','OP-2610-0012',null,'Ocean Export','FCL','Apapa → Rotterdam','Active',{ownerId:'u-mi', supportingOwnerIds:['u-td'], carrier:'Maersk', vessel:'Maersk Lagos', bl:'MAEU225118870', containers:'4 × 40FT', etd:'2026-11-22', eta:'2026-12-12', sell:30000, budget:26100, created:'2026-10-16'}),
  S('ZELOS26100002','OP-2610-0010',null,'Haulage','Break Bulk','Lomé → Cotonou','Active',{ownerId:'u-ce', supportingOwnerIds:['u-ao'], carrier:'OnePort Haulage', bl:'CMR-LFW-20931', containers:'6 trucks', etd:'2026-11-25', eta:'2026-11-29', sell:51000, budget:47800, created:'2026-10-08'}),
  S('ZELOS26100003','OP-2610-0013',null,'Ocean Export','FCL','Apapa → Antwerp','Cancelled',{ownerId:'u-sa', carrier:'CMA CGM', bl:null, containers:'2 × 20FT', sell:14200, budget:12300, created:'2026-10-25'}),
];

/* ---------- notifications (topbar bell) ---------- */
D.notifications = [
  { id:'n1', text:'Fuad plc deal is ready for Qualified — Finance review requested.', href:'#crm--deal--OP-2611-0028', at:'2026-11-28T09:05', unread:true },
  { id:'n2', text:'Quote Q-26-11-023 is below the 10% margin floor and needs approval.', href:'#quotes--Q-26-11-023', at:'2026-11-27T17:21', unread:true },
  { id:'n3', text:'3 ocean rates expire within 7 days.', href:'#rates', at:'2026-11-27T08:00', unread:true },
  { id:'n4', text:'ZILOS26090001 vessel arrived at Lagos — discharge milestone due.', href:'#shipments--ZILOS26090001', at:'2026-11-27T06:40', unread:false },
];
})();

/* ---------- demo personas (Backoffice 2.0 live demo, 30 Nov — "Who" column) ----------
   The topbar persona switcher swaps the signed-in person and their permissions
   without leaving the prototype. Each persona maps to a demo user. */
(function(){
const D = window.OP.data;
const VIEW_ALL = ['crm.view','rates.view','users.view','rfq.view','quotes.view','shipments.view','expenses.view','leadership.view'];
D.personas = [
  { id:'sales', label:'Sales', userId:'u-nm', home:'crm',
    desc:'Opens jobs in CRM, sends customers to Finance, raises RFQs, sends approved quotes and records the customer’s decision.',
    permissions:['crm.view','crm.edit','rates.view','rfq.view','rfq.create','quotes.view','quotes.send','quotes.respond','shipments.view'] },
  { id:'finance', label:'Finance', userId:'u-fa', home:'finance',
    desc:'Qualifies customers, confirms credit and payment terms, approves and pays shipment payables.',
    permissions:['crm.view','crm.finance','finance.credit','quotes.view','shipments.view','expenses.view','expenses.approve','expenses.pay'] },
  { id:'pricing', label:'Pricing', userId:'u-ea', home:'rfq',
    desc:'Searches the rate book, builds quotes with cost lines and re-prices quotes that fail the margin check.',
    permissions:['rates.view','rates.upload','rates.export','rfq.view','quotes.view','quotes.create','shipments.view'] },
  { id:'hoc', label:'Head of Commercial', userId:'u-ka', home:'quotes',
    desc:'Approves quotes before they go to the customer. Oversees the sales pipeline.',
    permissions:['crm.view','crm.edit','rates.view','rates.export','rfq.view','rfq.create','quotes.view','quotes.create','quotes.approve','quotes.send','quotes.respond','shipments.view','leadership.view'] },
  { id:'ops', label:'Ops', userId:'u-sa', home:'shipments',
    desc:'Takes over the job once credit is OK: tasks, SLAs, documents, carrier booking and payment requests.',
    permissions:['crm.view','rfq.view','quotes.view','shipments.view','shipments.edit','expenses.view','expenses.request'] },
  { id:'ceo', label:'CEO', userId:'u-hs', home:'leadership',
    desc:'Full access. Overrides the margin check on locked quotes and receives escalations.',
    permissions:['*'] },
  { id:'hos', label:'Head of Sales', userId:'u-go', home:'crm', escalation:true,
    desc:'Receives L1 escalations on open opportunities, Finance requests, RFQs, quote sending and customer follow-up.',
    permissions:['crm.view','crm.edit','rates.view','rfq.view','rfq.create','quotes.view','quotes.send','quotes.respond','shipments.view','leadership.view'] },
  { id:'hof', label:'Head of Finance', userId:'u-to', home:'finance', escalation:true,
    desc:'Receives L1 escalations on customer reviews and credit confirmation; approves and pays payables.',
    permissions:['crm.view','crm.finance','finance.credit','quotes.view','shipments.view','expenses.view','expenses.approve','expenses.pay','leadership.view'] },
  { id:'hoo', label:'Head of Ops', userId:'u-ce', home:'shipments', escalation:true,
    desc:'Receives L1 escalations when Ops hasn’t taken over a job and started booking.',
    permissions:['crm.view','rfq.view','quotes.view','shipments.view','shipments.edit','expenses.view','expenses.request','leadership.view'] },
  { id:'customer', label:'Customer', home:'quotes', customer:true,
    user:{ id:'cust-ekene', name:'Ekene Abiaziem', initials:'EA', role:'Customer', color:'#22579a', companyId:'c-manuchar', contactId:'k-ekene', email:'ekene.abiaziem@manuchar.example' },
    desc:'Opens the quote link, then accepts the quote or declines it with a reason.',
    permissions:['quotes.view','quotes.customer'] },
];
D.personaId = 'sales';
})();
