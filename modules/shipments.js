/* ==========================================================================
   Shipments — ported from "OnePort 365 · Freight Operations Workspace"
   List · detail (Overview / Progress / Documents / Communications) · team,
   status, edit, containers · service-delivery tasks with SLA, flags and
   comments · tracking · documents · Outlook/WhatsApp matching + simulator.
   The task/milestone model is exposed on OP.ship so Leadership View reads
   the same in-memory state.
   ========================================================================== */
(function(){
const D = OP.data;
const esc = OP.esc;
const SH = OP.ship = {};

/* ---------------- clock: demo "now" is 28 Nov 2026 10:30, ticking ---------------- */
const LOADED = Date.now();
const NOW_BASE = new Date(OP.TODAY.getFullYear(), OP.TODAY.getMonth(), OP.TODAY.getDate(), 10, 30).getTime();
const nowMs = () => NOW_BASE + (Date.now() - LOADED);
const now = () => new Date(nowMs());
const DAY = 864e5, HOUR = 36e5;
SH.now = now; SH.nowMs = nowMs;
const makeId = p => p + '-' + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const fmtDT = d => d ? OP.fmt.date(d) + ', ' + hm(d) : '—';
function fmtDue(d){
  if (!d) return '—';
  const diff = Math.round((startOfDay(d) - startOfDay(now())) / DAY);
  if (diff === 0) return 'Today, ' + hm(d);
  if (diff === 1) return 'Tomorrow, ' + hm(d);
  if (diff === -1) return 'Yesterday, ' + hm(d);
  return OP.fmt.date(d) + ', ' + hm(d);
}
function timeAgo(d){
  const mins = Math.floor((nowMs() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return mins + 'm ago';
  const h = Math.floor(mins / 60); if (h < 24) return h + 'h ago';
  const days = Math.floor(h / 24); if (days < 7) return days + 'd ago';
  return OP.fmt.date(d);
}
function liveHealth(due){
  if (!due) return 'Healthy';
  const diff = (due.getTime() - nowMs()) / DAY;
  if (diff < 0) return 'Breached';
  if (diff <= 2) return 'At-Risk';
  return 'Healthy';
}
SH.fmtDT = fmtDT; SH.fmtDue = fmtDue; SH.timeAgo = timeAgo; SH.liveHealth = liveHealth;

/* ---------------- reference lists ---------------- */
const RESPONSIBILITIES = ['Operations Manager','QA Manager','Clearing Officer','Customer Success Officer','Finance','Documentation Officer / Admin','Transport Manager','Transport Officer','Vendor Manager'];
const EXTERNAL_OWNERS = ['Customer','Terminal Operator (external)'];
const isExternal = r => EXTERNAL_OWNERS.includes(r);
SH.RESPONSIBILITIES = RESPONSIBILITIES;

const PORTS = [
  ['Shanghai Yangshan Port','CNSHA'],['Apapa Port, Lagos','NGAPP'],['Tin Can Island Port, Lagos','NGTIN'],['Lekki Deep Sea Port','NGLKK'],['Onne Port','NGONN'],
  ['Port of Rotterdam','NLRTM'],['Tema Port','GHTEM'],['Port of Hamburg','DEHAM'],['Port of Douala','CMDLA'],['Port of Antwerp','BEANR'],['Port of Singapore','SGSIN'],
  ['Port of New York','USNYC'],['Port of Felixstowe','GBFXT'],['Port of Valencia','ESVLC'],['Port of Busan','KRPUS'],['Port of Qingdao','CNTAO'],['Port of Ningbo','CNNGB'],
  ['Port of Aarhus','DKAAR'],['Jebel Ali Port, Dubai','AEJEA'],['Port of Houston','USHOU'],['Port of Baltimore','USBAL'],['Port of Santos','BRSSZ'],['Port of Abidjan','CIABJ'],
  ['Port of Lomé','TGLFW'],['Port of Cotonou','BJCOO'],
  ["Shenzhen Bao'an Airport",'CNSZX'],['Murtala Muhammed Airport','NGLOS'],['Port Harcourt International Airport','NGPHC'],['Nnamdi Azikiwe International Airport','NGABV'],
  ['Mallam Aminu Kano International Airport','NGKAN'],['George Bush Intercontinental Airport','USIAH'],['Frankfurt Airport','DEFRA'],['London Heathrow Airport','GBLHR'],
  ['Dubai International Airport','AEDXB'],['Hong Kong International Airport','HKHKG'],['Chhatrapati Shivaji Maharaj International Airport','INBOM'],
  ['Paris Charles de Gaulle Airport','FRCDG'],['Milan Malpensa Airport','ITMXP'],['Aberdeen Airport','GBABZ'],['Singapore Changi Airport','SGSIN'],['Amsterdam Schiphol Airport','NLAMS'],
].map(([name, code]) => ({ name, code }));
const LOCATIONS = ['Shanghai, China','Lagos, Nigeria','Rotterdam, Netherlands','Tema, Ghana','Hamburg, Germany','Shenzhen, China','Douala, Cameroon','Antwerp, Belgium','Singapore','Dubai, UAE',
  'Mombasa, Kenya','Durban, South Africa','New York, USA','Felixstowe, United Kingdom','Valencia, Spain','Tianjin, China','Busan, South Korea','Qingdao, China','Ningbo, China','Santos, Brazil',
  'Port Harcourt, Nigeria','Abuja, Nigeria','Kano, Nigeria','Houston, USA','Baltimore, USA','Lomé, Togo','Cotonou, Benin',"Abidjan, Côte d'Ivoire",'Frankfurt, Germany','London, United Kingdom',
  'Hong Kong','Mumbai, India','Paris, France','Milan, Italy','Aberdeen, United Kingdom','Amsterdam, Netherlands','Aarhus, Denmark'];
function portCode(name){ if (!name) return '—'; const p = PORTS.find(x => x.name === name); if (p) return p.code; const m = String(name).match(/\(([A-Z]{5})\)/); return m ? m[1] : name; }
const portLabel = name => { const p = PORTS.find(x => x.name === name); return p ? `${p.code} — ${p.name}` : (name || ''); };
const portFromLabel = v => { const p = PORTS.find(x => `${x.code} — ${x.name}` === v || x.name === v || x.code === v.toUpperCase()); return p ? p.name : v; };
SH.portCode = portCode;

const TRANSPORT_MODES = ['Ocean Import','Ocean Export','Air Import','Air Export','Haulage'];
const SERVICE_TYPES = ['FCL','LCL','Break Bulk','Ro-Ro','Air Freight'];
const INCOTERMS = ['EXW','FCA','FOB','CFR','CIF','DAP','DDP'];
const CONTAINER_SIZES = ['20ft','40ft','40ft HC','45ft HC'];
const CONTAINER_TYPES = ['Dry','Reefer','Open Top','Flat Rack','Tank'];

/* Document checklist — driven by direction (Import/Export) only */
const OTHERS = 'Others';
const DOC_TAXONOMY = {
  Import: {
    'Commercial & Shipping Documents': ['Commercial Invoice','Packing List','Bill of Lading (SWB or Telex)','Certificate of Origin','Air Waybill','CCVO','Insurance Certificate'],
    'Regulatory & Customs Documents': ['Form M','PAAR','SONCAP / SON Documents','NAFDAC Documents','NESREA Documents','NCS-Required Permits/Approvals','End User Certificate','Product-Specific Regulatory Permits','Customs Duty Payment Evidence'],
    'Importer/Consignee Documents': ['Importer Authorisation / Letter of Authority','Shipping Invoice','Shipping Receipt','Delivery Order','Terminal Invoice'],
    'Clearing Documents': ['Terminal Receipt','Final Assessment','Inspection Act','Exit Note/Gate','TDO','EIR','Waybill'],
  },
  Export: {
    'Commercial Documents': ['Proforma Invoice','Packing List','Commercial Invoice'],
    'Regulatory & Export Documents': ['NXP Form','Clean Certificate of Inspection','Single Goods Declaration (SGD)','Inspection Act','Shipping Export Docs Acknowledgement','Vessel Plan Confirmation','Terminal Invoice','Terminal Receipt','Customs Examination/Release Documentation','EIR / Indemnity'],
    'Shipping Documents': ['Booking Confirmation','Shipping Instruction','Bill of Lading / Sea Waybill','Shipping Invoice (Freight)','Shipping Payment (Freight)','Shipping Invoice (Local)','Shipping Receipt (Local)'],
    'Post Shipment Documents': ['Certificate of Origin','Fumigation Certificate','Phytosanitary Certificate','SON/Export Regulatory Documents','Exporter Acknowledged Copy','Other Commodity-Specific Permits'],
  },
};
const docCategories = dir => Object.keys(DOC_TAXONOMY[dir] || DOC_TAXONOMY.Import);
const docTypes = (dir, cat) => [...((DOC_TAXONOMY[dir] || {})[cat] || []), OTHERS];

/* OnePort Service Workbook — generated from the user's "OnePort Service Workbook" artifact
   (version 1795090213-bfbb; identical task data in "Simplified Service Workbook" 1795090836-c542).
   WB_TASKS: [stage P|B|K|X, module, task, owner, works with[], hands off to[], documents[], expected outcome, source, SLA, opt, Lekki note]
   WB_COMBOS: id -> [product, Tier 2 name, direction, task indexes in workbook order] */
const WB_TASKS = [["P","Core","Deal created","Sales Exec",[],[],[],"Deal recorded in the pipeline","Deck",null,null,null],["P","Core","Customer contacted","Sales Exec",[],[],[],"First contact made and logged","Deck",null,null,null],["P","Core","Customer qualified (check 1)","Finance Analyst",[],[],[],"Customer passes the finance check","Deck",null,null,null],["P","Core","Customer qualified (check 2)","Sales Exec",[],[],[],"Customer confirmed as a qualified prospect","Deck",null,null,null],["B","Core","Send loading schedule (forecast)","Customer Success Officer",["Customer"],["Operations Manager","QA Manager"],["Loading schedule"],"Monthly and weekly volumes known for capacity planning","Q4 SOP 1.1","Monthly and weekly",null,null],["B","Core","RFQ logged","Sales Exec",[],[],[],"Request for quote recorded","Deck",null,null,null],["B","Core","Rate request","Pricing Coordinator",[],[],[],"Rates obtained for the lane","Deck",null,null,null],["B","Core","Quoting","Pricing Coordinator",[],[],["Draft quotation"],"Quote prepared","Deck",null,null,null],["B","Core","Margin gate","Head of Commercial",[],[],["Draft quotation"],"Margin approved or sent back for repricing","Deck",null,null,null],["B","Core","Quote sent to customer","Sales Exec",[],["Customer"],["Quotation"],"Customer has the quote","Deck",null,null,null],["B","Core","Receive order from client; confirm scope","Sales Exec",["Customer"],["Commercial"],["Customer order"],"Scope confirmed; client told the NXP and PI are needed","SOP 2","Weekly or daily",null,null],["B","Core","Accept or reject quote; move accepted job to Ops stage","Sales Exec",["Customer"],["Customer Success Officer","Operations Manager","Vendor Manager"],["Accepted quotation"],"Job moved to the Ops stage with an execution budget","Deck","≤5 h after the order is received",null,null],["B","Core","Credit and terms","Finance Analyst",[],[],[],"Payment terms agreed for the job","Deck",null,null,null],["K","Core","File entry and activation","Customer Success Officer",["Customer"],["Operations Manager"],["Written instruction","Accepted quotation"],"File active on the platform with the mandatory data set","Q4 SOP 1.2","≥2 working days before loading",null,null],["K","OF","Place booking; get booking confirmation and ERO","QA Manager",["Customer"],["Transport Officer"],["Booking confirmation","Empty Release Order (ERO)"],"Space booked; empty released; drop-off terminal confirmed by email; cut-offs recorded","Q4 SOP 2.2","Booking ≤2 working hours after file activation; confirmation and ERO 1–3 h after booking",null,null],["K","Core","Gate 1: assign file to the Clearing Officer","Operations Manager",[],["Clearing Officer"],["NXP","Proforma Invoice (PI)"],"File owner assigned; Gate 1 passed","Q4 SOP 2.3","≤1 h after quote acceptance",null,null],["X","OF","Submit SI; get draft BL","QA Manager",["Customer Success Officer","Customer"],["Customer Success Officer"],["Shipping Instruction (SI)","Draft Bill of Lading"],"Draft BL checked against SGD, PI and stuffing record and approved by the shipper","Q4 SOP 7.1","≤2 h after assessment",null,null],["X","OF","Obtain shipping clearance","Clearing Officer",[],["QA Manager"],["Shipping clearance (acknowledged copy)"],"Cleared to load on the planned vessel","Q4 SOP 8.1","≥3 working days before vessel arrival (CMA CGM: ≥7 working days)",null,null],["X","OF","Vessel confirmation (ETA / ETD); confirm to customer","QA Manager",["Customer Success Officer"],["Customer Success Officer"],[],"Vessel confirmed by email; customer told the sailing plan","Q4 SOP 9.1","≤1 h after documents go to the shipping line",null,null],["X","OF","Loading on vessel","QA Manager",[],[],[],"Loading confirmed on the planned vessel, or waiver sought if rolled over","Q4 SOP 9.2","1–3 days after vessel arrival",null,null],["X","OF","Confirm final draft from client; share with Operations","QA Manager",["Customer Success Officer","Customer"],[],["Final draft Bill of Lading","VGM"],"Final BL details agreed with the correct VGM","Q4 SOP 9.3","≤24 working hours after the vessel sails",null,null],["X","OF","Obtain freight and local invoices","QA Manager",[],["Finance"],["Freight invoice","Local charges invoice"],"Invoices received and checked against budget","Q4 SOP 10.1","24–48 h after departure",null,null],["X","OF","Pay invoices, get receipt, obtain OBL","QA Manager",["Finance","Finance Officer","Customer Success Officer"],[],["Shipping receipt","Original Bill of Lading (OBL)"],"OBL released (NXP revalidated if expired)","Q4 SOP 10.2","≤48 working hours after the shipping invoice (Lekki: after departure)",null,null],["X","Core","Send closure email with date","QA Manager",["Finance"],["Finance","Business Intelligence"],[],"Closure email sent; Finance and BI know the shipment is complete","SOP 26","End of the week the shipment completes",null,null],["X","Core","Approve and dispatch OBL / FECD to shipper","Finance",["Finance Officer","Documentation Officer / Admin"],["Customer"],["Original Bill of Lading (OBL)","FECD","Acknowledgement copy"],"Documents released after payment and delivered to the shipper","Q4 SOP 10.5","≤24 working hours after OBL receipt",null,"Internal Control approves dispatch"],["X","Core","Reconcile costs against quote","Finance",["Operations Manager"],[],["Freight invoice","Local charges invoice","Terminal invoices","Vendor invoices"],"Actual cost matched to quote; waivers and variances approved","Checklist 6.6","Before the final invoice",null,null],["X","Core","Final invoice","QA Manager",["Finance"],[],["Final invoice"],"Customer invoiced","Q4 SOP 10.6","As the business advises",null,null],["X","Core","File all documents; Gate 2 closure","QA Manager",[],["Operations Manager"],[],"Checklist complete; all documents filed per Job ID; file closed","Q4 SOP 10.7","Ends the end-to-end clock",null,null],["X","Core","Monthly SLA review","Operations Manager",["Business Intelligence","QA Manager"],[],[],"SLA report reviewed; recurring issues raised","Q4 SOP 11.1","≤1 week after month-end",null,null],["X","H","Allocate vendor and truck","Vendor Manager",[],["Transport Officer"],[],"Vendor allocated; truck booked at agreed price and terms","Q4 SOP 3.2","≤2 h after booking is shared",null,null],["X","H","Pick up empty container or triangulate","Transport Officer",["Port Runner"],["Clearing Officer"],["Authority letter","Indemnity (triangulation)","EIR-out"],"Inspected empty container at the factory or holding bay","Q4 SOP 4.1","24–48 working hours after the terminal confirms the ERO (Kano: 5–6 days)",null,"Carrier seals procured for triangulated containers diverted from outside Lagos to Lekki"],["X","H","Update EDI of units","Clearing Officer",[],[],[],"EDI updated; units visible in the Lekki terminal system","Q4 SOP 4.2","≤3 h after pick-up","Lekki",null],["X","H","Exit warehouse or terminal; gate in to port","Transport Officer",["Finance","Clearing Officer"],[],["THC receipt","EIR-in"],"Gate-in documents processed; container gated in before cargo cut-off","Q4 SOP 8.2","After exit is granted, before cargo cut-off",null,"Transport Manager does gate-in"],["K","CBT","Share NXP / Proforma Invoice","Customer Success Officer",["Customer"],["Clearing Officer"],["NXP","Proforma Invoice (PI)","CAC certificate (new customers)","NEPC certificate (new customers)","COA and MSDS (DG cargo)"],"Export documents on file","Q4 SOP 2.1","With file entry",null,null],["X","CBT","Apply to NCS and agencies for outside stuffing","Clearing Officer",[],[],["Outside-stuffing application letter"],"Approval to stuff outside the port","Q4 SOP 3.1","≤24 working hours after booking, NXP and PI are shared",null,null],["X","CBT","Stuff container with Customs and agencies","Clearing Officer",["Port Runner","Customer"],["Customer Success Officer"],["Tally sheet","Weight report","Proof of loading"],"Container stuffed and sealed; seal number and stuffing photos recorded","Q4 SOP 5.1","≤24 working hours after the container arrives",null,null],["X","CBT","Send CI and PL to Neroli for NESS; get SI from client","Customer Success Officer",["Customer","Clearing Officer"],["Clearing Officer"],["Commercial Invoice (CI)","Packing List (PL)","Shipping Instruction (SI)","NESS payment receipt"],"NESS paid and SI in hand","Q4 SOP 6.1","≤6 h after stuffing (Lekki: ≤1 h)",null,null],["X","CBT","Receive CCI, upload NXP validation, get G2G","Clearing Officer",["Customer Success Officer","QA Manager","Customer"],["QA Manager"],["Clean Certificate of Inspection (CCI)","NXP validation","G2G"],"CCI barcode verified; G2G obtained","Q4 SOP 6.2","≤24 h after NESS payment",null,null],["X","CBT","Generate assessment","QA Manager",[],[],["Assessment"],"Export assessment generated","Q4 SOP 6.3","1–3 h after the CCI is collected",null,null],["X","CBT","Get Inspection Act; submit export documents to the shipping line","Clearing Officer",[],[],["Inspection Act"],"Inspection Act obtained; export documents lodged with the shipping line","Q4 SOP 7.2","≤24 working hours after the Inspection Act (Lekki: after CCI)",null,null],["X","CBT","Share draft post-shipment documents with client for vetting","QA Manager",["Customer Success Officer","Finance Officer","Customer"],[],["Draft Phytosanitary certificate","Draft fumigation certificate","Draft Certificate of Origin"],"Client confirms the drafts before they are processed","Q4 SOP 10.3","≤24 h after the final draft BL is confirmed",null,null],["X","CBT","Process post-shipment documents","QA Manager",["Finance Officer","Finance"],["Finance"],["Phytosanitary certificate","Fumigation certificate","Certificate of Origin"],"Final post-shipment documents issued","Q4 SOP 10.4","≤48 h after OBL (Lekki: ≤24 h)",null,null],["B","Core","RFQ: confirm scope (compliant or controlled)","Sales Exec",["Commercial","Operations Manager"],[],["Commercial Invoice (CI)"],"Scope agreed as compliant or controlled","SOP 1",null,null,null],["B","Core","Receive order / PO; verify NSW and B'Odogwu logins","Sales Exec",[],["Commercial","Customer"],["Purchase order (PO)"],"Order confirmed; customer's Customs platform logins checked","SOP 2","≤2 working hours after the order arrives by email",null,null],["B","Core","Accept or reject quote on Logitude / BO 2.0; move accepted job to Ops stage","Sales Exec",["Customer"],["Operations Manager"],["Accepted quotation"],"Job moved to the Ops stage","Deck","Immediately after the order is confirmed",null,null],["K","Core","Gate 1: open file; assign Clearing Officer; record ETA and free time","Operations Manager",[],["Clearing Officer"],[],"File opened, owner assigned, clock started","Q4 Flow S3.1","Same day as the complete pre-alert",null,null],["X","H","Load containers for dispatch to the warehouse","Transport Manager",["Clearing Officer"],[],["Terminal Delivery Order (TDO)","EIR"],"Container out of the port within free time","Q4 Flow S9.3","≤48 h after TDO",null,null],["X","H","Deliver; check seal and cargo; get signed proof of delivery","Transport Manager",["Customer"],["Customer"],["Signed proof of delivery (POD)"],"Cargo delivered in good condition","Q4 Flow S10.1","Lagos ≤1 day, Kano ≤5 days after load-out",null,null],["X","Core","Daily and weekly wrap-up reports to customer","Customer Success Officer",[],["Customer"],[],"Daily and weekly wrap-up reports sent; customer kept informed","Q4 Flow R","Daily and weekly",null,null],["X","H","Return empty; get EIR; claim deposit refund","Transport Manager",["Finance"],["QA Manager"],["EIR","Deposit refund claim"],"Empty returned; deposit refund claimed","Q4 Flow S10.2","Lagos ≤2 days, Kano ≤5 days after offloading",null,null],["X","Core","Prepare post-delivery documents; upload; send to Finance for invoicing","QA Manager",["Clearing Officer"],["Finance"],[],"Post-delivery documents complete and uploaded; Finance can invoice","Q4 Flow S11.2","≤2 days after empty return",null,null],["X","Core","Reconcile vendor costs against quote","Finance",["Operations Manager"],[],["Terminal invoices","Shipping invoice","Trucking invoices","Agent invoices"],"Actual cost matched to quote; variances approved","Checklist 6.2","Before invoicing",null,null],["X","Core","Issue customer invoice","Finance",[],[],["Customer invoice"],"Customer invoiced","Checklist 6.4","On reconciliation",null,null],["X","Core","Release original documents after full payment or agreed terms","Finance",[],["Documentation Officer / Admin"],[],"Full payment confirmed; originals cleared for release","Q4 Flow S11.2","≤5 h after full payment",null,null],["X","Core","Dispatch documents; file customer acknowledgement","Documentation Officer / Admin",["QA Manager"],["Customer"],["Acknowledgement copy"],"Original documents delivered to the customer; acknowledgement on file","Q4 Flow S11.2",null,null,null],["X","Core","Gate 2: close the file","QA Manager",[],["Operations Manager"],[],"Closure checklist complete; file marked completed","Q4 Flow S11.2","Ends the end-to-end clock",null,null],["X","Core","End-to-end supervision; monthly SLA review","Operations Manager",["Customer Success Officer","Business Intelligence"],[],[],"Shipment tracker and SLA report reviewed; recurring issues raised","Q4 Flow R","≤1 week after month-end",null,null],["K","CBT","Customer provides pre-shipment documents","Customer",["Sales Exec","Clearing Officer"],["Customer Success Officer","Clearing Officer"],["Proforma Invoice (PI)","Marine insurance","Product certificate","NAFDAC certificate","Form M"],"Pre-shipment documents on file","Q4 Flow S1.1","Before the shipment is booked",null,null],["K","CBT","Obtain and validate Form M; check permits","Clearing Officer",[],[],["Form M","Product permits"],"Valid Form M and permits in place","Q4 Flow S1.1","Before the shipment is booked","B",null],["K","CBT","Upload soft copies, SONCAP and Form M to Customs; generate PAAR","Clearing Officer",[],["Customer Success Officer"],["SONCAP","Form M","PAAR"],"PAAR issued","Q4 Flow S2.1","On vessel departure, or once all documents are held","B",null],["K","CBT","Pre-alert: receive soft copies and PAAR","Customer Success Officer",["Customer"],["Operations Manager","Clearing Officer"],["Commercial Invoice (CI)","Packing List (PL)","Bill of Lading","Form M","PAAR"],"Complete pre-alert at least 14 working days before ETA","Q4 Flow S3.1","≥14 working days before ETA",null,null],["X","CBT","Obtain rotation number from the shipping line","Clearing Officer",[],[],["Bill of Lading"],"Rotation number confirmed","Q4 Flow S4.1",null,null,null],["X","CBT","Generate duty assessment; send to customer for payment","Clearing Officer",["Customer Success Officer"],["Customer"],["PAAR","SGD","Draft assessment","Final Assessment"],"Customer has the assessment to pay duty","Q4 Flow S4.2","4 days before ETA",null,null],["X","CBT","Customer pays duty, shares receipt and delivers original documents","Customer",["Customer Success Officer"],["Clearing Officer","Finance"],["Duty payment receipt","Letter of Authority (LOA)","Original Bill of Lading (OBL)","Form M","PAAR","SONCAP","NAFDAC certificate","NESREA"],"Duty paid and originals held (this triggers Customs, THC and exam)","Q4 Flow S5.1–5.3","≥3 working days before ATA (duty receipt ≥1 working day before ATA)",null,null],["X","CBT","Obtain shipping invoice and pay","Clearing Officer",["Finance"],[],["Shipping invoice","Bill of Lading","Letter of Authority (LOA)"],"Shipping line paid","Q4 Flow S6.1","≤24 working hours",null,null],["X","CBT","Get POP, official receipt and Delivery Order","Clearing Officer",[],[],["Proof of payment (POP)","Official receipt","Delivery Order (DO)"],"Delivery Order in hand","Q4 Flow S6.2","≤24 h after payment",null,null],["X","CBT","Trigger Customs at the bonded terminal","Clearing Officer",[],[],["SGD"],"Customs process started at the terminal; C number recorded","Q4 Flow S7.1","≤24 working hours after the duty receipt",null,null],["X","CBT","Obtain and pay THC","Clearing Officer",["Finance"],[],["THC invoice","THC receipt"],"Terminal charges paid","Q4 Flow S7.2","≤24 working hours after the duty receipt",null,null],["X","CBT","Book scanning or examination","Clearing Officer",[],["Terminal Operator (external)"],["Letter of Authority (LOA)"],"Examination booked with the full import document set","Q4 Flow S8.1","≤6 working hours after payment",null,null],["X","CBT","Containers scanned or dropped for examination","Terminal Operator (external)",["Clearing Officer"],["Clearing Officer"],[],"Container presented for examination","Q4 Flow S8.2","From 48 working hours after booking (terminal)",null,null],["X","CBT","Obtain agencies' report, customs release and DC stamp","Clearing Officer",[],[],["Agencies' report","Customs release"],"Cargo released by Customs; DC stamp obtained","Q4 Flow S8.3","≤24 working hours after scanning",null,null],["X","CBT","Obtain exit and gate pass","Clearing Officer",[],[],["Exit note","Gate pass"],"Cargo cleared to leave the terminal","Q4 Flow S9.1","≤24 working hours after clearance",null,null],["X","CBT","Obtain Terminal Delivery Order","Clearing Officer",[],["Transport Manager"],["Delivery Order (DO)","Terminal Delivery Order (TDO)"],"TDO issued for load-out","Q4 Flow S9.2","≤24 h after release",null,null],["X","CBT","FECD closure","Clearing Officer",["QA Manager"],[],["FECD"],"FECD closed","Q4 Flow S11.1","≤72 h after gate-out",null,null],["B","Core","Receive order / PO; verify NSW and B'Odogwu logins","Sales Exec",[],["Commercial","Customer"],["Purchase order (PO)"],"Order confirmed; customer's Customs platform logins checked","SOP 2","Weekly or daily",null,null],["B","Core","Accept or reject quote (compliant, benchmark or compromise); move accepted job to Ops stage","Sales Exec",["Customer"],["QA Manager","Clearing Officer"],["Accepted quotation"],"Job moved to the Ops stage","Deck","Immediately after the order is confirmed",null,null],["K","AF","Book air freight with airline or origin agent; get AWB","QA Manager",[],["Customer Success Officer"],["Booking confirmation","Air Waybill (AWB)"],"Space booked on a flight","Draft",null,null,null],["X","AF","Confirm cargo handover at origin airport","Customer Success Officer",["Customer"],["QA Manager"],["Cargo receipt"],"Cargo accepted at origin","Draft",null,null,null],["K","Core","Build shipment on Back Office","QA Manager",["Clearing Officer"],[],["Air Waybill (AWB)","Commercial Invoice (CI)","Letter of Authority (LOA)"],"Shipment live on Back Office","SOP 5","≤10 h after quote acceptance",null,null],["K","Core","Open file; assign Clearing Officer","Operations Manager",[],["Clearing Officer"],[],"File owner assigned","Checklist 1.7","Same day as the complete pre-alert",null,null],["X","AF","Track flight; send ETA to customer","QA Manager",[],["Customer Success Officer"],[],"Customer knows the arrival time","Draft",null,null,null],["X","AF","Pay air freight (prepaid or collect); release AWB","Finance",["QA Manager"],["Clearing Officer"],["Freight invoice","Payment receipt"],"Freight paid; AWB released","Draft",null,null,null],["X","Core","Upload and file physical copies","Clearing Officer",["QA Manager"],["Finance"],[],"All import documents filed","SOP 15","≤72 h after the waybill",null,null],["X","Core","Reconcile vendor costs against quote","Finance",["Operations Manager"],[],["Airline invoice","Warehouse invoice","Trucking invoices","Agent invoices"],"Actual cost matched to quote; variances approved","Checklist 6.2","Before invoicing",null,null],["X","Core","Close shipment (Gate 2)","Operations Manager",[],[],[],"Exception log updated; shipment closed","Checklist 6.8","Ends the end-to-end clock",null,null],["X","Core","End-to-end supervision","Operations Manager",[],[],[],"Shipment tracker reviewed; job delivered within SLA and issues followed up","SOP 17",null,null,null],["B","Core","Accept or reject quote; move accepted job to Ops stage","Sales Exec",["Customer"],["QA Manager","Operations Manager"],["Accepted quotation"],"Job moved to the Ops stage","Deck",null,null,null],["K","Core","File entry and activation","Customer Success Officer",["Customer"],["Operations Manager"],["Written instruction","Accepted quotation"],"File active on the platform","Draft",null,null,null],["K","Core","Gate 1: assign file to the Clearing Officer","Operations Manager",[],["Clearing Officer"],[],"File owner assigned","Draft",null,null,null],["K","AF","Book with airline; get booking and AWB number","QA Manager",[],["Transport Officer"],["Booking confirmation","Air Waybill (AWB)"],"Space booked on a flight","Draft",null,null,null],["X","AF","Submit AWB details; cargo accepted by handler","QA Manager",[],["Customer Success Officer"],["Air Waybill (AWB)","Cargo acceptance receipt"],"Cargo accepted for the flight","Draft",null,null,null],["X","AF","Confirm flight departure to customer","Customer Success Officer",["QA Manager"],["Customer"],[],"Flight departure confirmed to the customer","Draft",null,null,null],["X","AF","Obtain airline invoice and pay","Finance",["QA Manager"],[],["Airline invoice","Payment receipt"],"Airline paid","Draft",null,null,null],["X","Core","Approve dispatch of documents to customer","Finance",[],["Documentation Officer / Admin"],[],"Documents cleared for release","Draft",null,null,null],["X","Core","Deliver closing documents to shipper","Documentation Officer / Admin",[],["Customer"],["Acknowledgement copy"],"Closing documents delivered to the shipper; acknowledgement on file","Draft",null,null,null],["X","Core","Issue final invoice","Finance",[],["QA Manager"],["Final invoice"],"Customer invoiced","Draft",null,null,null],["X","Core","Upload and file all documents","QA Manager",[],["Operations Manager"],[],"Checklist complete; all documents filed per Job ID","Draft",null,null,null],["X","Core","Close file and SLA review","Operations Manager",[],[],[],"File closed; SLA report reviewed","Draft",null,null,null],["X","H","Deliver cargo to customer","Clearing Officer",[],["Customer"],["Waybill"],"Cargo delivered","SOP 12","3–5 working days after ATA",null,null],["X","H","Customer offloads","Customer",["Clearing Officer"],["Clearing Officer"],["Waybill"],"Cargo offloaded at the warehouse","SOP 13","1 day after arrival at the warehouse",null,null],["X","H","Obtain waybill from driver","Clearing Officer",[],[],["Waybill"],"Proof of delivery on file","SOP 14","1 day after exit from the warehouse",null,null],["X","H","Allocate vendor and truck","Vendor Manager",[],["Transport Officer"],[],"Vendor allocated; truck booked at agreed price and terms","Draft",null,null,null],["X","H","Pick up cargo; deliver to airport export warehouse","Transport Officer",["Customer"],["Clearing Officer"],["Waybill","Warehouse receipt"],"Cargo at the airport export warehouse","Draft",null,null,null],["K","CBT","Customer provides pre-shipment documents","Customer",["Sales Exec","Clearing Officer"],["Customer Success Officer","Clearing Officer"],["Certificate of Inspection (COI)","Air Waybill (AWB)","Product certificate","NAFDAC certificate","Form M"],"Pre-shipment documents on file","SOP 4","5 days before flight ETA",null,null],["K","CBT","Obtain Form M and apply for PAAR on the customer's behalf","Clearing Officer",[],["Customer Success Officer"],["Form M","PAAR"],"Form M and PAAR in place","SOP 4","5 days before flight ETA","B",null],["K","CBT","Pre-alert: receive soft copies and PAAR","Customer Success Officer",["Customer"],["Clearing Officer"],["Commercial Invoice (CI)","Packing List (PL)","Air Waybill (AWB)","Form M","PAAR"],"Complete pre-alert 5 working days before flight ETA","SOP 6","5 working days before flight ETA",null,null],["X","CBT","Receive original documents including AWB","Clearing Officer",["Customer"],[],["Letter of Authority (LOA)","Air Waybill (AWB)","Form M","PAAR","SONCAP","NAFDAC certificate","NESREA"],"Originals held before arrival","SOP 7","5 working days before ATA",null,null],["X","CBT","Draft assessment, customer approval, Final Assessment","Clearing Officer",["Customer Success Officer"],["Customer"],["Draft assessment","Final Assessment"],"Customer approves; Final Assessment generated","SOP 8","2 days before ATA",null,null],["X","CBT","Customer pays duty and shares receipt","Customer",["Finance"],["Clearing Officer"],["Duty payment receipt"],"Duty paid","SOP 9","1–2 working days after Final Assessment",null,null],["X","CBT","Airline invoice and payment","Clearing Officer",["Finance"],[],["Airline invoice","Air Waybill (AWB)","Letter of Authority (LOA)"],"Airline paid","SOP 10","1–2 working days after ATA",null,null],["X","CBT","Warehouse invoice and payment","Clearing Officer",["Finance"],[],["Warehouse invoice","Duty payment receipt"],"Warehouse charges paid","SOP 11","1–2 working days after ATA",null,null],["X","CBT","Clear cargo: FA, IA, exit note, gate pass","Clearing Officer",[],["Customer"],["Final Assessment","Inspection Act","Exit note","Gate pass"],"Cargo released from the airport warehouse","SOP 12","3–5 working days after ATA",null,null],["X","CBT","FECD closure; approve delivery of documents to customer","Finance",["Clearing Officer"],["Customer","Operations Manager"],["FECD"],"FECD closed; documents cleared for release","SOP 16","1 day after the FECD",null,null],["K","CBT","Share NXP / Proforma Invoice and export permits","Customer Success Officer",["Customer"],["Clearing Officer"],["NXP","Proforma Invoice (PI)","Export permits"],"Export documents on file","Draft",null,null,null],["X","CBT","Export customs processing and inspection at the airport","Clearing Officer",[],["QA Manager"],["SGD","Inspection report","Export release"],"Cargo cleared for export","Draft",null,null,null],["X","CBT","Process post-shipment documents (as ordered)","QA Manager",["Finance","Documentation Officer / Admin"],["Documentation Officer / Admin"],["Certificate of Origin","Phytosanitary certificate"],"Post-shipment documents issued","Draft",null,null,null],["K","Core","Build shipment on platform","QA Manager",[],[],["Accepted quotation"],"Shipment live on the platform","Draft",null,null,null],["K","Core","Assign file to Ops officer","Operations Manager",[],["QA Manager"],[],"File owner assigned","Draft",null,null,null],["K","OF","Book freight with carrier or origin agent; get booking confirmation","QA Manager",[],["Customer Success Officer"],["Booking confirmation","Sailing schedule"],"Space booked on a vessel","Draft",null,null,null],["X","OF","Confirm cargo readiness and pick-up with shipper or origin agent","Customer Success Officer",["Customer"],["QA Manager"],[],"Cargo ready and collected at origin","Draft",null,null,null],["X","OF","Submit SI; get draft BL; customer confirms","QA Manager",["Customer Success Officer","Customer"],["Customer Success Officer"],["Shipping Instruction (SI)","Draft Bill of Lading"],"BL details agreed with the customer","Draft",null,null,null],["X","OF","Track vessel; send ETA updates to customer","QA Manager",[],["Customer Success Officer"],[],"Customer knows the arrival time","Draft",null,null,null],["X","OF","Arrival notice to consignee","Customer Success Officer",[],["Customer"],["Arrival notice"],"Consignee ready to collect","Draft",null,null,null],["X","OF","Obtain and pay freight invoice","Finance",["QA Manager"],["QA Manager"],["Freight invoice","Payment receipt"],"Carrier paid","Draft",null,null,null],["X","OF","Release OBL or telex release to customer","QA Manager",["Finance"],["Customer"],["Original Bill of Lading (OBL) or telex release"],"Customer can take delivery","Draft",null,null,null],["X","Core","Issue customer invoice","Finance",[],[],["Customer invoice"],"Customer invoiced","Draft",null,null,null],["K","AUTO","Collect vehicle documents","Customer Success Officer",["Customer"],["QA Manager"],["Vehicle title","Bill of sale","VIN record"],"Vehicle documents on file","Draft",null,null,null],["K","OF","Book vehicle with carrier (RoRo or container); get booking confirmation","QA Manager",[],["Customer Success Officer"],["Booking confirmation","Sailing schedule"],"Space booked on a vessel","Draft",null,null,null]];
const WB_COMBOS = {"OE-OF":["OneExport","Ocean Freight",null,[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28]],"OE-H":["OneExport","Haulage",null,[0,1,2,3,4,5,6,7,8,9,10,11,12,13,15,29,30,31,32,23,24,25,26,27,28]],"OE-CBT":["OneExport","Customs Clearing & Docs",null,[0,1,2,3,4,5,6,7,8,9,10,11,12,13,33,15,34,35,36,37,38,39,40,41,23,24,25,26,27,28]],"OE-OFH":["OneExport","OF + H",null,[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,29,30,31,16,17,32,18,19,20,21,22,23,24,25,26,27,28]],"OE-OFCBT":["OneExport","OF + CBT",null,[0,1,2,3,4,5,6,7,8,9,10,11,12,13,33,14,15,34,35,36,37,38,16,39,17,18,19,20,21,22,40,41,23,24,25,26,27,28]],"OE-HCBT":["OneExport","H + CBT",null,[0,1,2,3,4,5,6,7,8,9,10,11,12,13,33,15,34,29,30,31,35,36,37,38,39,32,40,41,23,24,25,26,27,28]],"OE-FULL":["OneExport","OF + H + CBT",null,[0,1,2,3,4,5,6,7,8,9,10,11,12,13,33,14,15,34,29,30,31,35,36,37,38,16,39,17,32,18,19,20,21,22,40,41,23,24,25,26,27,28]],"OI-H":["OneImport","Haulage",null,[0,1,2,3,42,6,7,8,9,43,44,12,45,46,47,48,49,50,51,52,53,54,55,56]],"OI-CBT":["OneImport","Customs Clearing & Docs",null,[0,1,2,3,42,6,7,8,9,43,44,12,57,58,59,60,45,61,62,63,64,65,66,67,68,69,70,71,72,48,73,50,51,52,53,54,55,56]],"OI-HCBT":["OneImport","H + CBT",null,[0,1,2,3,42,6,7,8,9,43,44,12,57,58,59,60,45,61,62,63,64,65,66,67,68,69,70,71,72,46,47,48,49,73,50,51,52,53,54,55,56]],"VA-AF-IMPORT":["VAAS","Air Freight","import",[0,1,2,3,42,6,7,8,9,74,75,12,76,77,78,79,80,81,82,83,52,84,85]],"VA-AF-EXPORT":["VAAS","Air Freight","export",[0,1,2,3,5,6,7,8,9,86,12,87,88,89,90,91,92,93,94,95,96,97]],"VA-H-IMPORT":["VAAS","Air Haulage","import",[0,1,2,3,42,6,7,8,9,74,75,12,78,79,98,99,100,82,83,52,84,85]],"VA-H-EXPORT":["VAAS","Air Haulage","export",[0,1,2,3,5,6,7,8,9,86,12,87,88,101,102,93,94,95,96,97]],"VA-CBT-IMPORT":["VAAS","Air Customs Clearing & Docs","import",[0,1,2,3,42,6,7,8,9,74,75,12,103,104,78,79,105,106,107,108,109,110,111,82,112,83,52,84,85]],"VA-CBT-EXPORT":["VAAS","Air Customs Clearing & Docs","export",[0,1,2,3,5,6,7,8,9,86,12,87,88,113,114,115,93,94,95,96,97]],"VA-AFH-IMPORT":["VAAS","AF + H","import",[0,1,2,3,42,6,7,8,9,74,75,12,76,77,78,79,80,81,98,99,100,82,83,52,84,85]],"VA-AFH-EXPORT":["VAAS","AF + H","export",[0,1,2,3,5,6,7,8,9,86,12,87,88,89,101,102,90,91,92,93,94,95,96,97]],"VA-AFCBT-IMPORT":["VAAS","AF + CBT","import",[0,1,2,3,42,6,7,8,9,74,75,12,76,77,103,104,78,79,105,80,81,106,107,108,109,110,111,82,112,83,52,84,85]],"VA-AFCBT-EXPORT":["VAAS","AF + CBT","export",[0,1,2,3,5,6,7,8,9,86,12,87,88,113,89,114,90,91,92,115,93,94,95,96,97]],"VA-HCBT-IMPORT":["VAAS","Air H + Air CBT","import",[0,1,2,3,42,6,7,8,9,74,75,12,103,104,78,79,105,106,107,108,109,110,111,98,99,100,82,112,83,52,84,85]],"VA-HCBT-EXPORT":["VAAS","Air H + Air CBT","export",[0,1,2,3,5,6,7,8,9,86,12,87,88,113,101,102,114,115,93,94,95,96,97]],"VA-FULL-IMPORT":["VAAS","AF + H + CBT","import",[0,1,2,3,42,6,7,8,9,74,75,12,76,77,103,104,78,79,105,80,81,106,107,108,109,110,111,98,99,100,82,112,83,52,84,85]],"VA-FULL-EXPORT":["VAAS","AF + H + CBT","export",[0,1,2,3,5,6,7,8,9,86,12,87,88,113,89,101,102,114,90,91,92,115,93,94,95,96,97]],"VA-OTHER":["VAAS","Other Uncategorized",null,[0,1,2,3,42,6,7,8,9,74,75,12,78,79,82,83,52,84,85]],"FS-OF":["FreightSaver","Ocean Freight",null,[0,1,2,3,5,6,7,8,9,86,12,116,117,118,119,120,121,122,123,124,125,96,97]],"AI-OF-AUTO":["Auto Import","Ocean Freight (Tier 3: Automobiles)",null,[0,1,2,3,5,6,7,8,9,86,12,116,117,126,127,119,120,121,122,123,124,125,96,97]]};

/* Combinations exactly as the workbook defines them: product, Tier 2 name and the
   ordered task list (Prospecting → Pre-Booking → Booking → Post-Booking) with the
   workbook owner, SLA, documents and expected outcome. */
const WB_STAGE = { P:'Prospecting', B:'Pre-Booking', K:'Booking', X:'Post-Booking' };
const KIND_DIR = { OI:'Ocean Import', OE:'Ocean Export', AI:'Air Import', AE:'Air Export', RR:'Ocean Import', HL:'Haulage' };
const KIND_OF = id => /^OE-/.test(id) ? 'OE' : /^OI-|^FS-/.test(id) ? 'OI' : id === 'AI-OF-AUTO' ? 'RR' : id === 'VA-OTHER' ? 'HL' : /-EXPORT$/.test(id) ? 'AE' : 'AI';
const MODES_OF = id => /^OE-/.test(id) ? ['Ocean Export'] : /^OI-/.test(id) ? ['Ocean Import', ...(id === 'OI-H' ? ['Haulage'] : [])] : /^FS-/.test(id) ? ['Ocean Import','Ocean Export'] : id === 'AI-OF-AUTO' ? ['Ocean Import']
  : id === 'VA-OTHER' ? ['Haulage','Ocean Import','Ocean Export','Air Import','Air Export'] : /-EXPORT$/.test(id) ? ['Air Export'] : ['Air Import'];
// end-to-end SLA (calendar days) and its clock triggers, per the workbook's SLA section
const WB_E2E = {
  OE:{ min:10, max:14, start:'Place booking; get booking confirmation and ERO', stop:'File all documents; Gate 2 closure' },
  OI:{ min:7, max:10, start:'Obtain shipping invoice and pay', stop:'Gate 2: close the file' },
  AI:{ min:3, max:5, start:'Airline invoice and payment', stop:'Close shipment (Gate 2)' },
};
const COMBOS = {};
/* tasks the user removed from every service combination (and so from Leadership too) */
const WB_REMOVED = new Set(["Receive order / PO; verify NSW and B'Odogwu logins"]);
Object.entries(WB_COMBOS).forEach(([id, [product, name, dir, idxAll]]) => {
  const idx = idxAll.filter(i => !WB_REMOVED.has(WB_TASKS[i][2]));
  const tasks = idx.map((i, n) => { const [st, mod, task, owner, withR, hands, docs, outcome, src, sla, opt, lekki] = WB_TASKS[i];
    return { no:n + 1, stage:WB_STAGE[st], task, owner, module:mod, sla, documents:docs, expected_outcome:outcome, works_with:withR, hands_off_to:hands, source:src,
      status: src === 'Draft' ? 'Draft' : 'Final', condition: opt === 'B' ? 'OnePort handles Form M / PAAR' : opt === 'Lekki' ? 'Lekki only' : null, lekkiOnly: opt === 'Lekki',
      lekki_variant: lekki, sla_not_set_reason: sla ? null : (src === 'Draft' ? 'draft task, no SOP yet' : 'no figure in the SOPs') }; });
  const kind = KIND_OF(id), e = /^OE-/.test(id) ? WB_E2E.OE : /^OI-/.test(id) ? WB_E2E.OI : /-IMPORT$/.test(id) ? WB_E2E.AI : null;
  const noOf = t => (tasks.find(x => x.task === t) || {}).no;
  const prog = tasks.filter(t => t.stage === 'Booking' || t.stage === 'Post-Booking');
  const allDraft = prog.length && prog.every(t => t.status === 'Draft');
  COMBOS[id] = { service_id:id, tier1_product:product, tier2_service_combination:name, kind, direction:KIND_DIR[kind], modes:MODES_OF(id), workbookDirection:dir,
    source_status: allDraft ? 'Draft — no SOP yet' : 'From the OnePort Service Workbook',
    end_to_end_sla: e ? { clock_starts:{ task_no:noOf(e.start) || null }, clock_stops:{ task_no:noOf(e.stop) || null }, range_calendar_days:{ min:e.min, max:e.max } } : null,
    tasks };
});
D.serviceWorkbook = { source:'OnePort Service Workbook', service_combinations: Object.values(COMBOS) };
SH.COMBOS = COMBOS;
/* the tasks that apply to this shipment (Lekki-only tasks only when the port is Lekki) */
const comboTasks = (s, combo) => combo.tasks.filter(t => !t.lekkiOnly || /Lekki|NGLKK/i.test(String((s && s.pol) || '')));

const PROGRESS_STAGES = ['Booking','Post-Booking'];
const isProgressStage = st => PROGRESS_STAGES.includes(st);
const progress = s => (s.milestones || []).filter(m => isProgressStage(m.stage));
SH.isProgressStage = isProgressStage; SH.progress = progress;
function productOf(s){ const c = COMBOS[s.serviceId]; return c ? { tier1:c.tier1_product, tier2:c.tier2_service_combination, direction:c.direction, sourceStatus:c.source_status, e2e:c.end_to_end_sla } : { tier1:'—', tier2:'—', direction:'', sourceStatus:'', e2e:null }; }
SH.productOf = productOf;
const shipmentType = s => /Import/.test(s.mode) ? 'Import' : /Export/.test(s.mode) ? 'Export' : 'Cross-trade';
const docDirection = s => shipmentType(s) === 'Export' ? 'Export' : 'Import';
const transportLabel = s => /Ocean/.test(s.mode) ? 'Ocean Freight' : /Air/.test(s.mode) ? 'Air Freight' : s.mode;
const modeIcon = s => /Ocean/.test(s.mode) ? 'anchor' : /Air/.test(s.mode) ? 'plane' : 'truck';
function modeKind(s){ if (s.mode === 'Ocean Import') return s.serviceType === 'Ro-Ro' ? 'RR' : 'OI'; return { 'Ocean Export':'OE', 'Air Import':'AI', 'Air Export':'AE' }[s.mode] || 'HL'; }
const combosForMode = mode => Object.values(COMBOS).filter(c => (c.modes || []).includes(mode));

/* Lays a combination's Progress tasks out in time (see source: planProgressDates) */
function planDates(combo, done, lead, list){
  const vis = (list || combo.tasks).filter(t => isProgressStage(t.stage));
  const n = vis.length, e = combo.end_to_end_sla || {};
  const idxOf = no => vis.findIndex(t => t.no === no);
  let si = 0, ei = n - 1;
  if (e.clock_starts && idxOf(e.clock_starts.task_no) >= 0) si = idxOf(e.clock_starts.task_no);
  if (e.clock_stops && idxOf(e.clock_stops.task_no) >= 0) ei = idxOf(e.clock_stops.task_no);
  if (ei <= si){ si = 0; ei = n - 1; }
  const span = (e.range_calendar_days && e.range_calendar_days.max) || (/Air/.test(combo.direction) ? 5 : combo.kind === 'HL' ? 4 : 14);
  const pre = Math.max(2, si * 0.6);
  const off = vis.map((t, i) => i < si ? -pre * (si - i) / si : i <= ei ? span * (i - si) / Math.max(1, ei - si) : span + 3 * (i - ei) / Math.max(1, n - 1 - ei));
  const anchor = nowMs() + lead * DAY - off[Math.min(done, n - 1)] * DAY;
  const due = off.map((o, i) => { const d = new Date(anchor + o * DAY); d.setHours(9 + ((i * 3) % 8), (i % 2) * 30, 0, 0); return d; });
  return { vis, due, startIdx: si, stopIdx: ei };
}

/* ---------------- team & responsibilities ---------------- */
function teamIds(s){ return [s.ownerId, ...(s.supportingOwnerIds || []).filter(id => id !== s.ownerId)].filter(Boolean); }
function assignResponsibilities(ids, seed){
  const resp = {}; ids.forEach(id => resp[id] = []);
  resp[ids[0]].push('Operations Manager');
  RESPONSIBILITIES.filter(r => r !== 'Operations Manager').forEach((r, i) => resp[ids[(i + seed) % ids.length]].push(r));
  if (seed === 7) Object.keys(resp).forEach(id => resp[id] = resp[id].filter(r => r !== 'QA Manager')); // guaranteed "Unassigned" demo case
  return resp;
}
function resolveOwners(s, responsibility){ const resp = s.responsibilities || {}; return teamIds(s).filter(uid => (resp[uid] || []).includes(responsibility)).map(OP.user).filter(Boolean); }
SH.teamIds = teamIds; SH.resolveOwners = resolveOwners; SH.isExternal = isExternal;
const userByName = n => D.users.find(u => u.name === n);
const extFill = name => ['var(--ink-2)','var(--muted)','var(--gold-ink)','var(--info)'][Math.abs(hashStr(String(name))) % 4];
function hashStr(str){ let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return h; }
function initialsOf(name){ const p = String(name || '?').replace(/[()+]/g, '').trim().split(/\s+/).filter(Boolean); if (!p.length) return '?'; if (p.length === 1) return p[0].slice(0, 2).toUpperCase(); return (p[0][0] + p[1][0]).toUpperCase(); }
function avatarByName(name, size=''){ const u = userByName(name); if (u) return OP.avatar(u, size); return `<span class="av ${size}" style="background:${extFill(name)}" title="${esc(name)}">${esc(initialsOf(name))}</span>`; }
SH.avatarByName = avatarByName;

/* ---------------- deal timeline (Prospect / Pre-Booking dates) ----------------
   Real timestamps first (deal, CRM history, finance review, RFQ, quote, approval,
   acceptance); missing ones are interpolated between known neighbours so the
   sequence is always increasing and never before the deal existed. */
const TL_KEYS = ['created','contacted','finance','qualified','rfq','rate','margin','quote','accepted'];
function atTime(v, seed, addMin){
  if (!v) return null;
  let d;
  if (v instanceof Date) d = new Date(v.getTime());
  else if (/T\d/.test(v)){ const [dt, tm] = v.split('T'); const [y, m, dd] = dt.split('-').map(Number); const [hh, mi] = tm.split(':').map(Number); d = new Date(y, m - 1, dd, hh || 0, mi || 0); }
  else { d = OP.fmt.toDate(v); if (!d || isNaN(d)) return null; const h = Math.abs(hashStr(String(seed))); d.setHours(9 + h % 3, (h >> 3) % 60, 0, 0); }
  return addMin ? new Date(d.getTime() + addMin * 60000) : d;
}
function dealTimeline(deal, q, rfq){
  const hist = ((D.dealHistory || {})[deal.id]) || [], rev = (D.financeReviews || {})[deal.id];
  const hAt = re => { const e = hist.find(x => re.test(x.t)); return e ? atTime(e.at) : null; };
  const lvl = { prospect:0, contacted:1, qualified:2, quote:3, closed:4 }[deal.stage] || 0;
  const won = deal.outcome === 'won';
  const quoteOut = q && ['Sent','Accepted'].includes(q.status);
  const approved = q && q.approval && q.approval.status === 'Approved';
  const accepted = won || (q && q.status === 'Accepted');
  const done = {
    created:true, contacted: won || lvl >= 1 || !!rfq, finance: won || (rev ? rev.status === 'cleared' : lvl >= 2 || !!rfq),
    qualified: won || lvl >= 2 || !!rfq, rfq: won || !!rfq, rate: won || !!q || (rfq && rfq.status === 'Quoted'),
    margin: won || !!(q && (!q.belowMargin || approved || quoteOut)), quote: won || !!quoteOut, accepted: !!accepted,
  };
  const known = {
    created: atTime(deal.created, deal.id), contacted: hAt(/to Contacted/), finance: rev && rev.reviewedAt && rev.status === 'cleared' ? atTime(rev.reviewedAt) : null,
    qualified: hAt(/to Qualified/), rfq: rfq ? atTime(rfq.created) : null, rate: null,
    margin: q ? (approved && q.approval.decidedAt ? atTime(q.approval.decidedAt) : !q.belowMargin && q.issued ? atTime(q.issued, q.id, -20) : null) : null,
    quote: q && quoteOut && q.issued ? atTime(q.issued) : null,
    accepted: accepted ? (q && q.acceptedAt ? atTime(q.acceptedAt, q.id + 'a') : deal.closedAt ? atTime(deal.closedAt, deal.id + 'c') : null) : null,
  };
  const out = {}; let prev = null;
  TL_KEYS.forEach((k, i) => {
    if (!done[k]){ out[k] = null; return; }
    let t = known[k];
    if (!t){ // interpolate toward the next known done timestamp
      const nk = TL_KEYS.slice(i + 1).find(x => done[x] && known[x]);
      const gapSteps = nk ? TL_KEYS.slice(i, TL_KEYS.indexOf(nk) + 1).filter(x => done[x]).length : 0;
      if (prev && nk && known[nk] > prev) t = new Date(prev.getTime() + (known[nk] - prev) / (gapSteps + 1) * 1);
      else t = new Date((prev ? prev.getTime() : nowMs()) + (2 + Math.abs(hashStr(deal.id + k)) % 5) * HOUR);
    }
    if (prev && t <= prev) t = new Date(prev.getTime() + (10 + Math.abs(hashStr(deal.id + k)) % 50) * 60000);
    if (t.getTime() > nowMs() && k !== 'created') t = new Date(Math.max(prev ? prev.getTime() + 60000 : 0, nowMs() - HOUR));
    out[k] = t; prev = t;
  });
  out.done = done; out.last = prev;
  return out;
}
SH.dealTimeline = dealTimeline;
const PRE_KEY_EXACT = { 'Deal created':'created', 'Customer contacted':'contacted', 'Customer qualified (check 1)':'finance', 'Customer qualified (check 2)':'qualified',
  'RFQ logged':'rfq', 'RFQ: confirm scope (compliant or controlled)':'rfq', 'Rate request':'rate', 'Margin gate':'margin', 'Quote sent to customer':'quote' };
const preKey = name => PRE_KEY_EXACT[name] || (/^Accept or reject quote/.test(name) ? 'accepted' : null);
SH.preKey = preKey;
/* Prospecting / Pre-Booking times: real record times where the step maps to one,
   others spread evenly between their known neighbours (always increasing). */
function preTimes(preTasks, tl, firstDue){
  const known = preTasks.map(t => { const k = preKey(t.task); return tl && k && tl[k] ? tl[k].getTime() : null; });
  const end = firstDue - 0.3 * DAY;
  if (!known.some(Boolean)) return preTasks.map((t, i) => new Date(end - (preTasks.length - i) * 0.5 * DAY));
  const out = known.slice();
  for (let i = 0; i < out.length; i++){
    if (out[i] != null) continue;
    let j = i; while (j < out.length && out[j] == null) j++;
    const lo = i > 0 ? out[i - 1] : (known.find(Boolean) - DAY), hi = j < out.length ? out[j] : Math.min(lo + 4 * HOUR * (j - i + 1), Math.max(lo + HOUR * (j - i + 1), end));
    for (let k = i; k < j; k++) out[k] = lo + (hi - lo) * (k - i + 1) / (j - i + 1);
    i = j - 1;
  }
  for (let i = 1; i < out.length; i++) if (out[i] <= out[i - 1]) out[i] = out[i - 1] + 20 * 60000;
  return out.map(x => new Date(x));
}
function shipTimeline(s){
  const deal = s.dealId && OP.deal(s.dealId); if (!deal) return null;
  const q = (s.quoteId && OP.quote(s.quoteId)) || (deal.quoteIds || []).map(OP.quote).filter(Boolean).slice(-1)[0];
  const rfq = q ? OP.rfq(q.rfqId) : (deal.rfqIds || []).map(OP.rfq).filter(Boolean).slice(-1)[0];
  // a shipment exists, so every pre-booking step happened
  const tl = dealTimeline(Object.assign({}, deal, { outcome:'won', closedAt: deal.closedAt || (s.created || '').slice(0, 10) }), q && Object.assign({}, q, { status:'Accepted' }), rfq);
  return tl;
}

const msFromWorkbook = (t, extra) => Object.assign({ id: makeId('ms'), no: t.no, stage: t.stage, name: t.task, responsibility: t.owner, module: t.module, slaLabel: t.sla,
  slaNotSetReason: t.sla_not_set_reason, documents: t.documents || [], expectedOutcome: t.expected_outcome || '', worksWith: t.works_with || [], handsOffTo: t.hands_off_to || [],
  draft: t.status === 'Draft', condition: t.condition, lekkiVariant: t.lekki_variant, comment: '', flagged: false, flagHistory: [], comments: [] }, extra);

/* ---------------- shipment detail builder ---------------- */
const TRANSSHIP = s => /China|Singapore|India|Hong Kong/.test(s.origin) ? 'Port Klang, Malaysia' : /USA|Brazil/.test(s.origin) ? 'Algeciras, Spain' : 'Tanger Med, Morocco';
function buildTracking(s, seed){
  const k = modeKind(s);
  const T = (source, label, location) => ({ source, label, location });
  let tpl;
  if (k === 'OI') tpl = [T('Terminal','Container gated in · origin terminal',s.pol),T('Vessel','Vessel departed',s.pol),T('Vessel','In transit · ocean voyage','At sea'),T('Terminal','Transshipment',TRANSSHIP(s)),T('Vessel','Vessel arrived',s.pod),T('Terminal','Container gated out',s.pod),T('Haulage','Inland haulage to consignee',s.destination)];
  else if (k === 'RR') tpl = [T('Terminal','Vehicles received at origin terminal',s.pol),T('Vessel','Vessel departed',s.pol),T('Vessel','In transit · ocean voyage','At sea'),T('Vessel','Vessel arrived',s.pod),T('Terminal','Vehicles discharged (Ro-Ro ramp)',s.pod),T('Haulage','Released to consignee',s.destination)];
  else if (k === 'OE') tpl = [T('Haulage','Empty container released to shipper',s.origin),T('Terminal','Laden container gated in',s.pol),T('Terminal','Container loaded on vessel',s.pol),T('Vessel','Vessel departed',s.pol),T('Vessel','In transit · ocean voyage','At sea'),T('Vessel','Vessel arrived',s.pod),T('Terminal','Container discharged',s.pod)];
  else if (k === 'AI' || k === 'AE') tpl = [T('Haulage','Cargo picked up from shipper',s.origin),T('Terminal','Received at export warehouse',s.pol),T('Flight','Flight departed',s.pol),T('Flight','Flight arrived',s.pod),T('Terminal','Released from import warehouse',s.pod),T('Haulage','Delivered to consignee',s.destination)];
  else tpl = [T('Haulage','Trucks loaded at origin terminal',s.pol),T('Haulage','Departed origin',s.origin),T('Terminal','Border crossing · Sanvee Condji / Hillacondji','Togo–Benin border'),T('Haulage','Arrived at destination',s.destination),T('Haulage','Cargo offloaded at consignee',s.destination)];
  const ratio = cfg => { const pr = progress(s); return pr.length ? pr.filter(m => m.status === 'Completed').length / pr.length : 0; };
  const count = (s.status === 'Delivered' || s.status === 'Completed') ? tpl.length : s.status === 'Cancelled' ? 1 : s.status === 'Pending' ? 0 : Math.max(1, Math.min(tpl.length - 1, Math.round(ratio() * (tpl.length - 1)) + (seed % 2)));
  const gap = /Ocean/.test(s.mode) ? 2.5 * DAY : 9 * HOUR;
  return tpl.map((t, i) => Object.assign(t, { done: i < count, at: i < count ? new Date(nowMs() - (count - i) * gap) : null }));
}
function buildContainers(s, seed){
  if (!/Ocean/.test(s.mode) || s.serviceType === 'Ro-Ro') return [];
  const m = String(s.containers || '').match(/(\d+)\s*×\s*(\d+)\s*(HC|FT)?/i);
  const count = m ? Math.min(+m[1], 6) : 2 + (seed % 3);
  const size = m ? (m[2] === '20' ? '20ft' : /HC/i.test(m[3] || '') ? '40ft HC' : '40ft') : null;
  const prefix = ({ MSC:'MSCU', Maersk:'MAEU', 'Hapag-Lloyd':'HLXU', 'CMA CGM':'CMAU', OOCL:'OOLU', Grimaldi:'GRIU' })[s.carrier] || ['OOCU','MSCU','MAEU','CMAU'][seed % 4];
  return Array.from({ length: count }, (_, i) => ({ id: makeId('cnt'), number: `${prefix}${7000000 + seed * 137 + i * 91}`, size: size || ['20ft','40ft','40ft HC'][(seed + i) % 3],
    type: ['Dry','Reefer','Dry','Dry'][(seed + i) % 4], seal: i % 2 === 0 ? `SL-${8800 + seed + i}` : '', weight: i % 3 !== 0 ? `${OP.fmt.num(17000 + seed * 40 + i * 300)} kg` : '' }));
}
function containerSummary(list){
  if (!list.length) return '';
  const by = {}; list.forEach(c => by[c.size] = (by[c.size] || 0) + 1);
  return Object.entries(by).map(([sz, n]) => `${n} × ${sz.replace('ft HC','HC').replace('ft','FT')}`).join(', ');
}

function buildDetail(s, cfg, seed){
  if (s.status === 'Completed') s.status = 'Delivered'; // live label
  const combo = COMBOS[s.serviceId];
  const ids = teamIds(s);
  s.responsibilities = assignResponsibilities(ids, seed);
  const list = comboTasks(s, combo);
  const plan = planDates(combo, cfg.done, cfg.lead, list);
  const completedCount = Math.min(cfg.done, plan.vis.length);
  const fromWorkbook = msFromWorkbook;
  const preTasks = list.filter(t => !isProgressStage(t.stage));
  const tl = shipTimeline(s);
  // Booking must start after the last Pre-Booking step: shift the plan later if needed
  if (tl && tl.last){ const minStart = tl.last.getTime() + 0.5 * DAY; const first = plan.due[0].getTime() - 0.25 * DAY;
    if (first < minStart){ const delta = minStart - first; plan.due = plan.due.map(d => new Date(d.getTime() + delta)); } }
  const firstDue = plan.due[0].getTime();
  const preAt = preTimes(preTasks, tl, firstDue);
  const pre = preTasks.map((t, i) => {
    const completedAt = preAt[i];
    const dueDate = new Date(completedAt.getTime() + 2 * HOUR);
    return fromWorkbook(t, { status:'Completed', dueDate, completedAt, completedBy: t.owner, completedSlaHealth:'Healthy' }); });
  const prog = plan.vis.map((t, i) => {
    const dueDate = plan.due[i], isDone = i < completedCount;
    let completedSlaHealth = null, completedBy = '', completedAt = null, comment = '', flagged = false, flagHistory = [], comments = [];
    if (isDone){
      completedSlaHealth = ((i + seed) % 5 === 0) ? 'Breached' : ((i + seed) % 7 === 0) ? 'At-Risk' : 'Healthy';
      const who = resolveOwners(s, t.owner)[0] || OP.user(ids[(i + seed + 1) % ids.length]);
      completedBy = isExternal(t.owner) ? t.owner : (who ? who.name : 'Operations');
      const offsetH = completedSlaHealth === 'Breached' ? 26 : completedSlaHealth === 'At-Risk' ? -3 : -8;
      completedAt = new Date(Math.min(dueDate.getTime() + offsetH * HOUR, nowMs() - HOUR));
      comment = (i % 3 === 0) ? 'Cleared without exceptions.' : '';
      if (completedSlaHealth === 'Breached'){
        flagged = true;
        flagHistory = [{ note:'Customer invoice is still outstanding — holding release until it clears.', by: completedBy, at: new Date(completedAt.getTime() - 4 * HOUR) },
                       { note:'Still waiting on payment confirmation from the customer.', by: completedBy, at: new Date(completedAt.getTime() - 2 * HOUR) }];
        comments = [{ text:'Following up with the customer directly today.', by: completedBy, at: new Date(completedAt.getTime() - 3 * HOUR) },
                    { text:'Payment confirmed — proceeding now.', by: completedBy, at: new Date(completedAt.getTime() - HOUR) }];
      }
    }
    return fromWorkbook(t, { status: isDone ? 'Completed' : 'Not Started', dueDate, completedBy, completedAt, completedSlaHealth, comment, flagged, flagHistory, comments });
  });
  // completion times follow task order (a late task can't finish after the next one)
  { let prev = Math.max(0, ...pre.map(m => m.completedAt.getTime()));
    prog.forEach(m => { if (!m.completedAt) return; let t = Math.max(m.completedAt.getTime(), prev + (20 + (m.no % 4) * 10) * 60000);
      if (t > nowMs() - 30 * 60000) t = Math.max(prev + 60000, nowMs() - 30 * 60000); m.completedAt = new Date(t); prev = t;
      (m.flagHistory || []).concat(m.comments || []).forEach(e => { if (e.at > m.completedAt) e.at = new Date(m.completedAt.getTime() - HOUR); }); }); }
  if (cfg.openFlag && prog[completedCount]){
    const m = prog[completedCount];
    const flagger = resolveOwners(s, m.responsibility)[0] || OP.user(s.ownerId);
    m.flagged = true; m.flagHistory = [{ note: cfg.openFlag, by: flagger ? flagger.name : 'Operations', at: new Date(nowMs() - 5 * HOUR) }];
  }
  s.milestones = [...pre, ...prog];
  s.activatedAt = cfg.activatedAt !== undefined ? cfg.activatedAt : new Date(plan.due[0].getTime() - 0.25 * DAY);
  if (s.activatedAt && prog[0] && prog[0].completedAt && s.activatedAt > prog[0].completedAt){
    const lastPre = Math.max(0, ...pre.map(m => m.completedAt.getTime()));
    s.activatedAt = new Date(Math.max(lastPre + HOUR, prog[0].completedAt.getTime() - 45 * 60000)); }
  if (!s.etd) s.etd = OP.fmt.iso(plan.due[plan.startIdx]);
  if (!s.eta) s.eta = OP.fmt.iso(plan.due[plan.stopIdx]);
  s.surveyResponse = null;
  s.containerList = buildContainers(s, seed);
  s.tracking = buildTracking(s, seed);
  s.statusLog = [];
  const dir = docDirection(s), cats = docCategories(dir), n = cfg.docs == null ? 2 + (seed % 3) : cfg.docs;
  s.documents = Array.from({ length: n }, (_, i) => {
    const category = cats[(i + seed) % cats.length];
    const types = docTypes(dir, category).filter(t => t !== OTHERS);
    const docType = types[(i + seed * 2) % types.length];
    const who = OP.user(ids[(i + seed) % ids.length]);
    return { id: makeId('doc'), name: docType.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') + '.pdf', category, docType, docTypeOther:'',
      uploadedBy: who ? who.name : 'Operations', uploadedOn: new Date(nowMs() - (n - i) * DAY * 2 - i * HOUR * 7), fileUrl: null, size: null, source: null };
  });
  s.communications = [];
  // live list columns: start date when the job went Active, delivery date when Delivered
  if ((s.status === 'Active' || s.status === 'Delivered') && !s.startDate) s.startDate = s.activatedAt ? OP.fmt.iso(s.activatedAt) : s.created;
  if (s.status === 'Delivered' && !s.actualDeliveryDate){ const last = s.tracking.filter(t => t.at).slice(-1)[0]; s.actualDeliveryDate = s.eta || (last ? OP.fmt.iso(last.at) : OP.fmt.iso(now())); }
  return s;
}

/* ---------------- map source shipments onto shared OP.data.shipments ---------------- */
/* Live job-number format: Z + I/E + branch (LOS/PHC/ABV/KAN) + YYMM + 4-digit seq. */
const BRANCH_OF = loc => /Port Harcourt|Onne/i.test(loc) ? 'PHC' : /Abuja/i.test(loc) ? 'ABV' : /Kano/i.test(loc) ? 'KAN' : 'LOS';
function branchFor(mode, origin, destination){ return BRANCH_OF(/Import/.test(mode) ? destination : origin); }
function newShipmentId(mode, branch, date){
  try { if (OP.nextShipmentId){ const id = OP.nextShipmentId({ mode, branch, date }); if (typeof id === 'string' && id && !OP.shipment(id)) return id; } } catch(e){}
  const d = OP.fmt.toDate(date) || now();
  const prefix = 'Z' + (/Import/.test(mode) ? 'I' : 'E') + branch + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1);
  const seq = Math.max(0, ...D.shipments.filter(x => String(x.id).startsWith(prefix)).map(x => +String(x.id).slice(prefix.length) || 0)) + 1;
  return prefix + String(seq).padStart(4, '0');
}
SH.newShipmentId = newShipmentId;
const SRC_USER = { u1:'u-ce', u2:'u-sa', u3:'u-mi', u4:'u-ao', u5:'u-td', u6:'u-mi' };
const CORE_MAP = {
  ZILOS26070001:{ serviceId:'OI-HCBT', done:9, lead:0.6, origin:'Shanghai, China', destination:'Lagos, Nigeria', pol:'Shanghai Yangshan Port', pod:'Apapa Port, Lagos', incoterm:'FOB' },
  ZILOS26070002:{ serviceId:'OI-CBT', done:6, lead:-2.5, origin:'Hamburg, Germany', destination:'Lagos, Nigeria', pol:'Port of Hamburg', pod:'Apapa Port, Lagos', incoterm:'FOB', openFlag:'Examination stalled: Customs raised a query on the HS code.' },
  ZILOS26090001:{ serviceId:'AI-OF-AUTO', done:7, lead:0.4, origin:'Baltimore, USA', destination:'Lagos, Nigeria', pol:'Port of Baltimore', pod:'Tin Can Island Port, Lagos', incoterm:'FOB' },
  ZEPHC26080001:{ serviceId:'VA-HCBT-EXPORT', done:5, lead:1, origin:'Port Harcourt, Nigeria', destination:'Aberdeen, United Kingdom', pol:'Port Harcourt International Airport', pod:'Aberdeen Airport', incoterm:'DAP' },
  ZELOS26080001:{ serviceId:'VA-AFCBT-EXPORT', done:6, lead:2.5, origin:'Lagos, Nigeria', destination:'Paris, France', pol:'Murtala Muhammed Airport', pod:'Paris Charles de Gaulle Airport', incoterm:'DAP' },
  ZILOS26070003:{ serviceId:'OI-H', done:99, lead:-20, origin:'Shanghai, China', destination:'Lagos, Nigeria', pol:'Shanghai Yangshan Port', pod:'Apapa Port, Lagos', incoterm:'FOB' },
  ZELOS26090001:{ serviceId:'VA-FULL-EXPORT', done:6, lead:3, origin:'Lagos, Nigeria', destination:'Amsterdam, Netherlands', pol:'Murtala Muhammed Airport', pod:'Amsterdam Schiphol Airport', incoterm:'FCA' },
  ZELOS26100001:{ serviceId:'OE-OFCBT', done:10, lead:-1.5, origin:'Lagos, Nigeria', destination:'Rotterdam, Netherlands', pol:'Apapa Port, Lagos', pod:'Port of Rotterdam', incoterm:'FOB' },
  ZELOS26100002:{ serviceId:'VA-OTHER', done:3, lead:1.2, origin:'Lomé, Togo', destination:'Cotonou, Benin', pol:'Port of Lomé', pod:'Port of Cotonou', incoterm:'DAP' },
  ZELOS26100003:{ serviceId:'OE-OF', done:4, lead:3.5, origin:'Lagos, Nigeria', destination:'Antwerp, Belgium', pol:'Apapa Port, Lagos', pod:'Port of Antwerp', incoterm:'FOB' },
};
// Remaining source jobs, re-pointed at existing customers (dealId null)
const EXTRA = [
  ['c-brians','FS-OF','Rotterdam → Tema','Ocean Import','FCL','Active','u2',['u4'],5,1.5,'MSCURTM998211','FOB','Rotterdam, Netherlands','Tema, Ghana','Port of Rotterdam','Tema Port','MSC','1 × 20FT (LCL share)',3100],
  ['c-kimee','VA-AFH-IMPORT','Shenzhen → Lagos','Air Import','Air Freight','Cancelled','u4',['u1'],3,1,'MAWB-176-882130','FCA','Shenzhen, China','Lagos, Nigeria',"Shenzhen Bao'an Airport",'Murtala Muhammed Airport','Emirates SkyCargo','640 kg',5200],
  ['c-dangote','OE-FULL','Lagos → Douala','Ocean Export','FCL','Active','u5',['u2','u3'],14,3,'OOLU2384910X','CIF','Lagos, Nigeria','Douala, Cameroon','Apapa Port, Lagos','Port of Douala','OOCL','3 × 40FT',18900],
  ['c-chevron','OE-CBT','Port Harcourt → Houston','Ocean Export','FCL','Active','u1',['u4'],6,1,'MAEUONN204417','FOB','Port Harcourt, Nigeria','Houston, USA','Onne Port','Port of Houston','Maersk','2 × 40FT',7400],
  ['c-mufc','OE-OFH','Lagos → Abidjan','Ocean Export','FCL','Active','u6',['u2'],8,4,'CMAULKK330915','CFR','Lagos, Nigeria',"Abidjan, Côte d'Ivoire",'Lekki Deep Sea Port','Port of Abidjan','CMA CGM','2 × 20FT',6100],
  ['c-eunisell','OE-HCBT','Port Harcourt → Santos','Ocean Export','Break Bulk','Active','u4',['u3','u5'],5,0.5,'GRIMONN557201','FOB','Port Harcourt, Nigeria','Santos, Brazil','Onne Port','Port of Santos','Grimaldi','3 × 40FT',24300,'Truck held at the Onne checkpoint; awaiting escort clearance.'],
  ['c-fasttrack','OE-H','Lagos → Rotterdam','Ocean Export','FCL','Active','u5',['u1'],3,3,'MSCULOS990214','FOB','Lagos, Nigeria','Rotterdam, Netherlands','Apapa Port, Lagos','Port of Rotterdam','MSC','4 × 40FT',4800],
  ['c-fastmoves','VA-AF-IMPORT','Dubai → Lagos','Air Import','Air Freight','Active','u2',['u6'],4,1.5,'MAWB-176-551038','EXW','Dubai, UAE','Lagos, Nigeria','Dubai International Airport','Murtala Muhammed Airport','Emirates SkyCargo','480 kg',3900],
  ['c-moversbill','VA-H-IMPORT','Shenzhen → Abuja','Air Import','Air Freight','Active','u4',['u2'],4,1,'MAWB-784-300912','DAP','Shenzhen, China','Abuja, Nigeria',"Shenzhen Bao'an Airport",'Nnamdi Azikiwe International Airport','China Southern Cargo','920 kg',2600],
  ['c-cybele','VA-CBT-IMPORT','Mumbai → Lagos','Air Import','Air Freight','Active','u6',['u3'],7,0.4,'MAWB-098-114522','FCA','Mumbai, India','Lagos, Nigeria','Chhatrapati Shivaji Maharaj International Airport','Murtala Muhammed Airport','Air India Cargo','310 kg',1800,'NAFDAC permit not yet uploaded by the customer.'],
  ['c-fuad','VA-AFCBT-IMPORT','Frankfurt → Lagos','Air Import','Air Freight','Active','u1',['u5'],8,2,'MAWB-020-773109','EXW','Frankfurt, Germany','Lagos, Nigeria','Frankfurt Airport','Murtala Muhammed Airport','Lufthansa Cargo','1,150 kg',8700],
  ['c-ugwu','VA-HCBT-IMPORT','Hong Kong → Lagos','Air Import','Air Freight','Active','u3',['u4'],9,-0.8,'MAWB-160-448203','FCA','Hong Kong','Lagos, Nigeria','Hong Kong International Airport','Murtala Muhammed Airport','Cathay Cargo','560 kg',4100],
  ['c-nlng','VA-FULL-IMPORT','Houston → Port Harcourt','Air Import','Air Freight','Active','u4',['u2'],10,-1,'MAWB-001-447820','EXW','Houston, USA','Port Harcourt, Nigeria','George Bush Intercontinental Airport','Port Harcourt International Airport','American Airlines Cargo','2,400 kg',19600,'Customs yet to release; awaiting PAAR confirmation.'],
  ['c-valency','VA-AF-EXPORT','Lagos → Singapore','Air Export','Air Freight','Active','u5',['u6'],3,2,'MAWB-618-220415','FCA','Lagos, Nigeria','Singapore','Murtala Muhammed Airport','Singapore Changi Airport','Singapore Airlines Cargo','760 kg',5600],
  ['c-premium','VA-H-EXPORT','Lagos → Dubai','Air Export','Air Freight','Active','u2',['u1'],3,3,'MAWB-176-902317','FCA','Lagos, Nigeria','Dubai, UAE','Murtala Muhammed Airport','Dubai International Airport','Emirates SkyCargo','1,020 kg',1500],
  ['c-adire','VA-CBT-EXPORT','Kano → Milan','Air Export','Air Freight','Active','u3',['u5'],4,-1,'MAWB-055-310877','FCA','Kano, Nigeria','Milan, Italy','Mallam Aminu Kano International Airport','Milan Malpensa Airport','ITA Airways Cargo','280 kg',1300],
  ['c-unilever','VA-AFH-EXPORT','Lagos → London','Air Export','Air Freight','Active','u2',['u5','u6'],5,1,'MAWB-125-903311','FCA','Lagos, Nigeria','London, United Kingdom','Murtala Muhammed Airport','London Heathrow Airport','British Airways World Cargo','1,480 kg',9800,'Airline offloaded the cargo to the next flight for lack of space.'],
];
const SEED_CFG = {};
D.shipments.forEach(s => { const m = CORE_MAP[s.id]; if (m){ Object.assign(s, { serviceId:m.serviceId, incoterm:m.incoterm, origin:m.origin, destination:m.destination, pol:m.pol, pod:m.pod }); SEED_CFG[s.id] = m; } });
EXTRA.forEach((r, i) => {
  const [companyId, serviceId, route, mode, serviceType, status, owner, supp, done, lead, bl, incoterm, origin, destination, pol, pod, carrier, containers, sell, openFlag] = r;
  const co = OP.company(companyId);
  const created = OP.fmt.iso(new Date(nowMs() - (20 + i * 2) * DAY));
  const id = newShipmentId(mode, branchFor(mode, origin, destination), created);
  const ownerId = SRC_USER[owner];
  // attach to the customer's closed-won deal (the OP-YYYY-NNN parent) when one exists
  const parent = D.deals.find(d => d.companyId === companyId && d.outcome === 'won');
  if (parent) (parent.shipmentIds = parent.shipmentIds || []).push(id);
  D.shipments.push({ id, dealId: parent ? parent.id : null, quoteId:null, companyId, customer: co ? co.name : companyId, mode, serviceType, route, status, ownerId,
    supportingOwnerIds: [...new Set(supp.map(u => SRC_USER[u]))].filter(u => u !== ownerId), carrier, vessel: /Ocean/.test(mode) ? carrier + ' ' + ['Lagos','Accra','Tema','Onne','Lekki'][i % 5] : null,
    bl, containers, etd:null, eta:null, created, sell, budget: Math.round(sell * 0.87), currency:'USD',
    serviceId, incoterm, origin, destination, pol, pod });
  SEED_CFG[id] = { done, lead, openFlag };
});
D.shipments.forEach((s, i) => { if (!s.serviceId){ s.serviceId = 'OI-HCBT'; s.origin = s.origin || ''; s.destination = s.destination || ''; } buildDetail(s, SEED_CFG[s.id] || { done:0, lead:1 }, i + 3); });

/* Lazy-init for shipments added after load (e.g. Quotes creates one at runtime) */
function ensure(s){
  if (!s || (s.milestones && s.documents && s.containerList)) return s;
  if (!s.serviceId || !COMBOS[s.serviceId]){
    const q = s.quoteId && OP.quote(s.quoteId), r = q && OP.rfq(q.rfqId);
    s.serviceId = defaultCombo(s.mode, s.serviceType, r && r.service) || 'OI-HCBT';
    if (r){ s.incoterm = s.incoterm || r.incoterm; s.origin = s.origin || locFromRfq(r.origin); s.destination = s.destination || locFromRfq(r.destination); s.pol = s.pol || portFromRfq(r.origin); s.pod = s.pod || portFromRfq(r.destination); }
  }
  const [o, d] = String(s.route || '').split('→').map(x => x.trim());
  s.origin = s.origin || o || ''; s.destination = s.destination || d || ''; s.pol = s.pol || ''; s.pod = s.pod || ''; s.incoterm = s.incoterm || 'FOB';
  s.supportingOwnerIds = s.supportingOwnerIds || [];
  if (!s.ownerId) s.ownerId = 'u-sa';
  buildDetail(s, { done:0, lead:1, activatedAt: s.status === 'Active' ? now() : null, docs:0 }, D.shipments.indexOf(s) + 3);
  if (!s.activatedAt && s.status !== 'Active') s.activatedAt = null;
  s.tracking.forEach(t => { t.done = false; t.at = null; });
  try { applyCombination(s); } catch(e){ console.error(e); }
  return s;
}
SH.ensure = ensure;

/* ==========================================================================
   RFQ job combination → Service Delivery tasks
   The tasks are exactly the workbook blocks for the combination chosen on the
   RFQ: freight (ocean FCL/LCL, Ro-Ro, air; import or export), customs
   brokerage when selected, haulage when selected (Nigerian leg = trucking
   tasks, overseas leg = agent pickup/delivery tasks), plus job open/close.
   ========================================================================== */
const SVC_NAME = { fcl:'Ocean Freight FCL', lcl:'Ocean Freight LCL', air:'Air Freight', roro:'Ocean Freight Ro-Ro', haul:'Haulage', customs:'Customs Brokerage' };
function svcKindOf(label){
  const l = String(label || '').toLowerCase();
  if (/ro-?ro|vehicle|auto/.test(l)) return 'roro'; if (/air/.test(l)) return 'air'; if (/lcl|consol|groupage/.test(l)) return 'lcl';
  if (/fcl|ocean|sea/.test(l)) return 'fcl'; if (/haul|truck/.test(l)) return 'haul'; if (/custom|clear|brokerage/.test(l)) return 'customs';
  return null;
}
const isNg = v => /Nigeria|Lagos|Apapa|Tin Can|Onne|Lekki|Port Harcourt|Abuja|Kano|Ogun|Agbara|\bNG[A-Z]{3}\b/i.test(String(v || ''));
function rfqCompatible(r, s){
  const k = svcKindOf(r.service); if (!k) return false;
  if (k === 'air') return /Air/.test(s.mode); if (k === 'haul') return s.mode === 'Haulage'; return /Ocean/.test(s.mode);
}
function rfqForShipment(s){
  const q = s.quoteId && OP.quote(s.quoteId), r = q && OP.rfq(q.rfqId);
  if (r) return r;
  if (s.rfqId && OP.rfq(s.rfqId)) return OP.rfq(s.rfqId);
  const d = s.dealId && OP.deal(s.dealId); if (!d) return null;
  // without a quote only trust the deal's RFQ when it is the same kind of job
  return (D.rfqs || []).filter(x => x.dealId === d.id || (d.rfqIds || []).includes(x.id)).find(x => rfqCompatible(x, s) && (!x.quoteIds || !x.quoteIds.length || !(D.shipments || []).some(o => o !== s && o.quoteId && x.quoteIds.includes(o.quoteId)))) || null;
}
/* The workbook's own classifier ("How a shipment is classified", first match wins):
   1 car by ocean, freight only, not an export → Auto Import (AI-OF-AUTO)
   2 air → VAAS (VA-AF / H / CBT / AFH / AFCBT / HCBT / FULL, import or export)
   3 ocean export → OneExport (OE-OF / H / CBT / OFH / OFCBT / HCBT / FULL)
   4 ocean freight only → FreightSaver (FS-OF)
   5 import with haulage or customs → OneImport (OI-H / OI-CBT / OI-HCBT; no freight module)
   6 anything else (e.g. cross-trade landside) → VAAS · Other (VA-OTHER) */
function workbookCode({ mode, route, car, F, H, C }){
  const pick = (pre, fr) => F && H && C ? pre + '-FULL' : pre + '-' + [F ? fr : '', H ? 'H' : '', C ? 'CBT' : ''].join('');
  if (!F && !H && !C) return 'VA-OTHER';
  if (car && mode === 'ocean' && F && !H && !C && route !== 'export') return 'AI-OF-AUTO';
  if (mode === 'air') return pick('VA', 'AF') + (route === 'export' ? '-EXPORT' : '-IMPORT');
  if (route === 'export') return pick('OE', 'OF');
  if (F && !H && !C) return 'FS-OF';
  if (route === 'import') return H && C ? 'OI-HCBT' : H ? 'OI-H' : 'OI-CBT';
  return 'VA-OTHER';
}
SH.workbookCode = workbookCode;
function rfqCombination(r, s){
  /* RFQs created through step 1 carry the combination Sales picked: use it as-is */
  if (r.combo && COMBOS[r.combo.id]) {
    const c = r.combo, k0 = svcKindOf(r.service) || (c.mode === 'air' ? 'air' : c.car ? 'roro' : 'fcl');
    const where = c.H && r.haulage && r.haulage.where ? r.haulage.where : null;
    const label = [c.F ? SVC_NAME[k0] || 'Freight' : '', c.C ? 'Customs Brokerage' : '', c.H ? (where ? `Haulage (${where === 'both' ? 'origin & destination' : where})` : 'Haulage') : ''].filter(Boolean).join(' + ');
    return { id: c.id, label, rfqId: r.id, F: c.F, H: c.H, C: c.C, mode: c.mode, route: c.route, car: c.car, kind: k0, where };
  }
  const k = svcKindOf(r.service); if (!k) return null;
  const extras = [...(r.additionalServices || []), ...(r.services || [])].map(String);
  const ngO = isNg(r.origin), ngD = isNg(r.destination);
  let route = /export/i.test(r.shipmentType || '') ? 'export' : /import/i.test(r.shipmentType || '') ? 'import'
    : ngO && !ngD ? 'export' : !ngO && ngD ? 'import' : (shipmentType(s) === 'Export' ? 'export' : 'import');
  if (k === 'haul' && !ngO && !ngD) route = 'cross';
  const F = !['haul','customs'].includes(k);
  const C = k === 'customs' || extras.some(x => /custom|clear|brokerage|nafdac|permit|paar|form m/i.test(x));
  let where = null;
  if (k !== 'haul'){
    const hx = extras.filter(x => /haul|truck|pickup|warehouse/i.test(x));
    if (r.haulage && r.haulage.where) where = r.haulage.where;
    else if (hx.length){ const o = hx.some(x => /origin|pickup/i.test(x)), d = hx.some(x => /destination|warehouse|deliver/i.test(x)); where = o && d ? 'both' : o ? 'origin' : d ? 'destination' : (route === 'export' ? 'origin' : 'destination'); }
  }
  const H = k === 'haul' || !!where;
  const mode = k === 'air' || (k === 'customs' && /Air/.test(s.mode)) ? 'air' : 'ocean';
  const id = workbookCode({ mode, route, car: k === 'roro', F, H, C });
  const label = [SVC_NAME[k], ...(C && k !== 'customs' ? ['Customs Brokerage'] : []), ...(where ? [`Haulage (${where === 'both' ? 'origin & destination' : where})`] : [])].join(' + ');
  return { id, label, rfqId: r.id, F, H, C, mode, route, car: k === 'roro', kind:k, where };
}
SH.rfqCombination = (s) => { const r = rfqForShipment(s); return r ? rfqCombination(r, s) : null; };
SH.rfqCombinationOf = rfqCombination;
/* old prototype task names → workbook names (cosmetic renames keep their state) */
const RENAMED = {
  'Open job file and confirm service scope': ['File entry and activation','Build shipment on Back Office','Build shipment on platform','Gate 1: open file; assign Clearing Officer; record ETA and free time','Open file; assign Clearing Officer'],
  'QA check of job file (Gate 1)': ['Gate 1: assign file to the Clearing Officer','Gate 1: open file; assign Clearing Officer; record ETA and free time','Open file; assign Clearing Officer','Assign file to Ops officer'],
  'Confirm booking with the shipping line': ['Book freight with carrier or origin agent; get booking confirmation','Book vehicle with carrier (RoRo or container); get booking confirmation'],
  'Book space with the shipping line': ['Place booking; get booking confirmation and ERO'],
  'Book airline space': ['Book with airline; get booking and AWB number'],
  'Confirm airline booking with origin agent': ['Book air freight with airline or origin agent; get AWB'],
  'Receive Form M and PAAR from customer': ['Obtain and validate Form M; check permits','Obtain Form M and apply for PAAR on the customer\'s behalf'],
  'Upload regulatory permits (NAFDAC / SON)': ['Customer provides pre-shipment documents'],
  'Register NXP and book export inspection': ['Share NXP / Proforma Invoice','Share NXP / Proforma Invoice and export permits'],
  'Receive shipping instruction from customer': ['Send CI and PL to Neroli for NESS; get SI from client'],
  'Collect shipping documents from the shipper': ['Submit SI; get draft BL; customer confirms'],
  'Confirm haulage rate with vendor': ['Allocate vendor and truck'],
  'Assign truck and driver': ['Pick up empty container or triangulate','Load containers for dispatch to the warehouse'],
  'Deliver cargo to consignee': ['Deliver; check seal and cargo; get signed proof of delivery','Deliver cargo to customer'],
  'Final invoice': ['Issue customer invoice','Issue final invoice'],
  'Issue final invoice': ['Final invoice','Issue customer invoice'],
  'Reconcile vendor costs against quote': ['Reconcile costs against quote'],
  'Inspect vehicles at discharge (VIN check)': ['Collect vehicle documents'],
};
/* Rewrite a shipment's Progress tasks to its workbook combination (from its RFQ, or
   its current service id). Keeps the state of tasks that stay (and of cosmetic
   renames), adds missing ones as Not Started, files removed ones in s.removedTasks.
   Returns true only when something changed, so repeated runs are no-ops. */
function applyCombination(s){
  if (!s || !s.milestones) return false;
  // tasks removed from the workbook disappear from every stage of existing shipments (kept in removedTasks)
  const gone = s.milestones.filter(m => WB_REMOVED.has(m.name || m.task));
  if (gone.length){
    s.milestones = s.milestones.filter(m => !WB_REMOVED.has(m.name || m.task));
    s.removedTasks = [...(s.removedTasks || []), ...gone.map(m => ({ name:m.name || m.task, status:m.status, completedAt:m.completedAt || null, completedBy:m.completedBy || '',
      flags:(m.flagHistory || []).length, comments:(m.comments || []).length, removedAt:new Date(), reason:'Task removed from the service workbook' }))];
    applyCombination(s); return true;
  }
  const r = rfqForShipment(s);
  const c = r ? rfqCombination(r, s) : null;
  const conf = s.serviceConfirmation && COMBOS[s.serviceConfirmation.id] ? s.serviceConfirmation : null;   // Ops' confirmation at activation is the shipment's own combination
  const id = conf ? conf.id : c && COMBOS[c.id] ? c.id : COMBOS[s.serviceId] ? s.serviceId : null;
  if (!id) return false;
  const label = conf ? conf.label : c ? c.label : (s.combination || null);
  const list = comboTasks(s, COMBOS[id]);
  const want = list.filter(t => isProgressStage(t.stage));
  const have = progress(s);
  const same = s.serviceId === id && have.length === want.length && have.every((m, i) => m.name === want[i].task && m.stage === want[i].stage && m.responsibility === want[i].owner && (m.slaLabel || null) === (want[i].sla || null));
  if (same){ if ((s.combination || null) === label && (s.rfqId || null) === (r ? r.id : (s.rfqId || null))) return false; s.combination = label; if (r) s.rfqId = r.id; return true; }
  const byName = new Map(have.map(m => [m.name, m]));
  const wantNames = new Set(want.map(t => t.task));
  have.forEach(m => { if (wantNames.has(m.name)) return; const to = (RENAMED[m.name] || []).find(n => wantNames.has(n) && !byName.has(n)); if (to){ byName.set(to, m); m.renamedFrom = m.name; } });
  let prevDue = null;
  const used = new Set();
  const next = want.map(t => {
    const old = byName.get(t.task);
    if (old && !used.has(old)){ used.add(old);
      Object.assign(old, { name:t.task, no:t.no, stage:t.stage, responsibility:t.owner, module:t.module, slaLabel:t.sla, slaNotSetReason:t.sla_not_set_reason, documents:t.documents || [],
        expectedOutcome:t.expected_outcome || '', worksWith:t.works_with || [], handsOffTo:t.hands_off_to || [], draft:t.status === 'Draft', condition:t.condition, lekkiVariant:t.lekki_variant });
      prevDue = old.dueDate || prevDue; return old; }
    const due = new Date(Math.max(prevDue ? prevDue.getTime() + 12 * HOUR : 0, nowMs() + DAY));
    due.setMinutes(due.getMinutes() < 30 ? 0 : 30, 0, 0); prevDue = due;
    return msFromWorkbook(t, { status:'Not Started', dueDate: due, completedBy:'', completedAt:null, completedSlaHealth:null });
  });
  const dropped = have.filter(m => !used.has(m));
  if (dropped.length) s.removedTasks = [...(s.removedTasks || []), ...dropped.map(m => ({ name:m.name, status:m.status, completedAt:m.completedAt || null, completedBy:m.completedBy || '',
    flags:(m.flagHistory || []).length, comments:(m.comments || []).length, removedAt:new Date(), reason:`Not part of ${COMBOS[id].tier1_product} · ${COMBOS[id].tier2_service_combination}` }))];
  // Prospecting / Pre-Booking: workbook list, keeping done state by name (all done once a shipment exists)
  const oldPre = s.milestones.filter(m => !isProgressStage(m.stage)), preByName = new Map(oldPre.map(m => [m.name, m]));
  const preList = list.filter(t => !isProgressStage(t.stage));
  const firstDue = next.length && next[0].dueDate ? next[0].dueDate.getTime() : nowMs();
  const preAt = preTimes(preList, shipTimeline(s), Math.min(firstDue, s.activatedAt ? new Date(s.activatedAt).getTime() + 0.3 * DAY : firstDue));
  const pre = preList.map((t, i) => { const o = preByName.get(t.task); if (o){ Object.assign(o, { no:t.no, stage:t.stage, responsibility:t.owner, slaLabel:t.sla }); return o; }
    return msFromWorkbook(t, { status:'Completed', dueDate:new Date(preAt[i].getTime() + 2 * HOUR), completedAt:preAt[i], completedBy:t.owner, completedSlaHealth:'Healthy' }); });
  s.milestones = [...pre, ...next];
  s.serviceId = id; s.combination = label; if (r) s.rfqId = r.id;
  return true;
}
SH.applyCombination = applyCombination;
function recomputeCombinations(){
  let n = 0;
  (D.shipments || []).forEach(s => { ensure(s); if (applyCombination(s)) n++; });
  return n;
}
SH.recomputeCombinations = recomputeCombinations;
let recomputing = false;
function recomputeAndRefresh(){
  if (recomputing) return; recomputing = true;
  try {
    const n = recomputeCombinations();
    if (n){ OP.queueSave && OP.queueSave(); const mod = OP.current && OP.current.mod;
      if ((mod === 'shipments' || mod === 'leadership') && !document.querySelector('.op-overlay,.op-drawer-wrap')) OP.refresh(); }
  } finally { recomputing = false; }
}
setTimeout(recomputeAndRefresh, 0);                       // after every module has loaded its seed RFQs
try { OP.sync && OP.sync.whenReady && OP.sync.whenReady.then(() => setTimeout(recomputeAndRefresh, 0)); } catch(e){}
OP.on('data', p => { if (p && ['rfq','quote','shipment','deal','restore'].includes(p.type)) setTimeout(recomputeAndRefresh, 0); });
const ensureAll = () => D.shipments.forEach(ensure);
SH.ensureAll = ensureAll;

/* Live shipment SLA health (Progress tab's rule, applied to open tasks) */
function slaOf(s){
  ensure(s);
  if (s.status !== 'Active' && s.status !== 'Pending') return 'Healthy';
  const open = progress(s).filter(m => m.status !== 'Completed');
  if (open.some(m => m.dueDate && m.dueDate.getTime() < nowMs())) return 'Breached';
  if (open.some(m => m.flagged) || open.some(m => liveHealth(m.dueDate) === 'At-Risk')) return 'At-Risk';
  return 'Healthy';
}
SH.slaOf = slaOf;

/* ==========================================================================
   Communications (Outlook / WATI) — trigger policy + deterministic matching
   ========================================================================== */
const EMAIL_WATCHLIST = [
  { address:'ops@oneport365.com', label:'Ops Distribution List', members:['sarah.adeyemi@oneport365.com','michael.ibe@oneport365.com','chidi.eze@oneport365.com','amaka.okoro@oneport365.com','tobi.daramola@oneport365.com','folake.adebayo@oneport365.com'] },
  { address:'finance@oneport365.com', label:'Finance Distribution List', members:['folake.adebayo@oneport365.com','tunde.ojo@oneport365.com'] },
];
const PHONE_WATCHLIST = [
  { number:'+2348020001122', label:'OnePort Ops WhatsApp Business Line' },
  { number:'+2348051203344', label:'House of Adire — Primary Contact' },
];
const normEmail = e => (e || '').trim().toLowerCase();
const normPhone = p => (p || '').replace(/[^\d+]/g, '');
const isWatchedEmail = a => { const n = normEmail(a); return !!n && EMAIL_WATCHLIST.some(r => normEmail(r.address) === n || r.members.some(m => normEmail(m) === n)); };
const isWatchedPhone = p => { const n = normPhone(p); return !!n && n.length > 5 && PHONE_WATCHLIST.some(r => normPhone(r.number) === n); };
function matchesTriggerPolicy(c){
  if (c.source === 'OUTLOOK') return [c.sender, ...(c.recipients || [])].some(isWatchedEmail);
  if (c.source === 'WATI') return [c.phone, c.sender, ...(c.recipients || [])].filter(Boolean).some(isWatchedPhone);
  return false;
}
const extractZelo = t => [...new Set((t.match(/\bZ[IE][A-Z]{3}\d{8}\b|\bZELO\d{4,}\b/gi) || []).map(m => m.toUpperCase()))];
const extractBl = t => D.shipments.filter(s => s.bl && t.includes(s.bl)).map(s => s.id);
const ingestLog = SH.ingestLog = [];
function resolveMatches(c){
  const text = [c.subject || '', c.content || ''].join(' ');
  const ids = extractZelo(text);
  const zeloMatches = ids.filter(id => OP.shipment(id)), invalidZelo = ids.filter(id => !OP.shipment(id));
  if (invalidZelo.length) ingestLog.push(`Unresolved job number(s) in ${c.id}: ${invalidZelo.join(', ')}`);
  const blMatches = [...new Set(extractBl(text))];
  if (zeloMatches.length && blMatches.length && new Set([...zeloMatches, ...blMatches]).size > 1){
    ingestLog.push(`Conflicting references in ${c.id}: Job no.→[${zeloMatches}] vs B/L→[${blMatches}] — not associated, logged for review.`);
    return { matches:[], conflict:true, zeloMatches, blMatches, invalidZelo };
  }
  return { matches:[...new Set([...zeloMatches, ...blMatches])], conflict:false, zeloMatches, blMatches, invalidZelo };
}
const commThreadKey = c => c.source === 'WATI' && c.groupName ? 'WAGROUP::' + String(c.groupName).trim().toLowerCase() : (c.sourceThreadId || c.id);
const THREAD_INDEX = {};
D.communications = [];
function ingest(c){
  D.communications.push(c);
  if (!matchesTriggerPolicy(c)){ c.matchedShipments = []; ingestLog.push(`${c.id} not ingested — sender/recipients not on the watch-list.`); return { triggered:false, matches:[], conflict:false, zeloMatches:[], blMatches:[], invalidZelo:[], inherited:false }; }
  const key = commThreadKey(c), r = resolveMatches(c);
  r.inherited = false;
  if (!r.matches.length && !r.conflict && THREAD_INDEX[key] && THREAD_INDEX[key].size){ r.matches = [...THREAD_INDEX[key]]; r.inherited = true; }
  r.triggered = true; c.matchedShipments = r.matches;
  if (r.matches.length){ THREAD_INDEX[key] = THREAD_INDEX[key] || new Set(); r.matches.forEach(id => THREAD_INDEX[key].add(id)); }
  r.matches.forEach(id => { const s = ensure(OP.shipment(id)); s.communications.push(c);
    (c.attachments || []).forEach(a => s.documents.push({ id: makeId('doc'), name: a.name, category:'', docType:'', docTypeOther:'', uploadedBy: c.source === 'OUTLOOK' ? c.sender : (c.groupName || c.sender),
      uploadedOn: c.timestamp, fileUrl:null, size:a.sizeBytes, source:c.source, commId:c.id })); });
  return r;
}
const T = (m, d, h, mi) => new Date(2026, m, d, h, mi);
[
  { id:'c1', source:'OUTLOOK', sender:'ops@msccargo.example', recipients:['sarah.adeyemi@oneport365.com','ops@oneport365.com'], subject:'RE: ZILOS26070001 — Vessel Departure Confirmation',
    content:'Dear Team,\n\nPlease find attached the vessel departure confirmation for shipment ZILOS26070001. MSC Aurora sailed on schedule from Shanghai Yangshan Port.\n\nRegards,\nMSC Cargo Ops', timestamp:T(10,3,9,20), sourceThreadId:'THREAD-OUT-771', attachments:[{ name:'Vessel_Departure_Confirmation.pdf', sizeBytes:184320 }] },
  { id:'c1b', source:'OUTLOOK', sender:'sarah.adeyemi@oneport365.com', recipients:['ops@msccargo.example'], subject:'RE: ZILOS26070001 — Vessel Departure Confirmation',
    content:'Thanks for confirming the departure. Could you also share the estimated transit time to Lagos?', timestamp:T(10,3,15,10), sourceThreadId:'THREAD-OUT-771', attachments:[] },
  { id:'c1c', source:'OUTLOOK', sender:'ops@msccargo.example', recipients:['sarah.adeyemi@oneport365.com','ops@oneport365.com'], subject:'RE: ZILOS26070001 — Vessel Departure Confirmation',
    content:'Estimated transit time is 36 days, so arrival in Apapa around 9 December is expected, weather permitting.', timestamp:T(10,4,8,30), sourceThreadId:'THREAD-OUT-771', attachments:[] },
  { id:'c2', source:'WATI', sender:'Adaeze Nwankwo', groupName:'OnePort Ops — Unilever Team', recipients:['Ops Desk'], phone:'+2348020001122',
    content:'Good morning, kindly confirm ETA for ZILOS26070001. Our warehouse team is planning receiving slots.', timestamp:T(10,24,11,5), sourceThreadId:'WATI-CONV-4471', attachments:[] },
  { id:'c3', source:'OUTLOOK', sender:'documentation@hapag-lloyd.example', recipients:['michael.ibe@oneport365.com'], subject:'Original Bill of Lading — HLCUHAM774410',
    content:'Hello,\n\nAttached is the original Bill of Lading (HLCUHAM774410) for your records ahead of vessel arrival.\n\nBest,\nHapag-Lloyd Documentation', timestamp:T(10,18,14,40), sourceThreadId:'THREAD-OUT-812', attachments:[{ name:'Original_BL_HLCUHAM774410.pdf', sizeBytes:97280 }] },
  { id:'c4', source:'WATI', sender:'+234 805 120 3344', recipients:['Amaka Okoro'],
    content:'Hello, following up on ZELOS26080001 — has the cargo reached the airport export warehouse yet?', timestamp:T(10,26,9,50), sourceThreadId:'WATI-CONV-4488', attachments:[] },
  { id:'c4b', source:'WATI', sender:'Amaka Okoro', recipients:['+234 805 120 3344'],
    content:"Good morning — yes, it was received this morning. I'll share the warehouse receipt shortly.", timestamp:T(10,26,10,15), sourceThreadId:'WATI-CONV-4488', attachments:[] },
  { id:'c4c', source:'WATI', sender:'+234 805 120 3344', recipients:['Amaka Okoro'], content:'Perfect, thank you for the quick update!', timestamp:T(10,26,10,20), sourceThreadId:'WATI-CONV-4488', attachments:[] },
  { id:'c5', source:'OUTLOOK', sender:'customs.desk@oneport365.com', recipients:['ops@oneport365.com','finance@oneport365.com'], subject:'Consolidated Customs Update — ZILOS26070001 & ZELOS26080001',
    content:'Hi team,\n\nSharing a consolidated customs status update covering ZILOS26070001 and ZELOS26080001. Both shipments have cleared the first inspection stage.\n\nThanks,\nCustoms Desk', timestamp:T(10,21,16,5), sourceThreadId:'THREAD-OUT-845', attachments:[{ name:'Customs_Status_Update.pdf', sizeBytes:152064 }] },
  { id:'c6', source:'WATI', sender:'Kunle Adebayo', groupName:'Eunisell — Export Updates', recipients:['Sarah Adeyemi'], phone:'+2348020001122',
    content:'Hi team, noting that ZELOS26100003 has been cancelled on our end per our last call. Please confirm no further action is needed.', timestamp:T(10,22,13,30), sourceThreadId:'WATI-CONV-4520', attachments:[] },
  { id:'c6b', source:'WATI', sender:'Sarah Adeyemi', groupName:'Eunisell — Export Updates', recipients:['Kunle Adebayo'], phone:'+2348020001122',
    content:"Confirmed — we've closed this out on our end as well, no further action needed.", timestamp:T(10,22,14,0), sourceThreadId:'WATI-CONV-4523', attachments:[] },
  { id:'c6c', source:'WATI', sender:'Bisi (Eunisell)', groupName:'Eunisell — Export Updates', recipients:['Sarah Adeyemi'], phone:'+2348020001122',
    content:'Thank you for confirming, appreciate the quick turnaround.', timestamp:T(10,22,14,20), sourceThreadId:'WATI-CONV-4524', attachments:[] },
  { id:'c7', source:'OUTLOOK', sender:'random-vendor@example.com', recipients:['ops@oneport365.com'], subject:'Regarding ZILOS26079999',
    content:'Hello, following up on ZILOS26079999 shipment status please.', timestamp:T(10,23,10,0), sourceThreadId:'THREAD-OUT-861', attachments:[] },
  { id:'c8', source:'OUTLOOK', sender:'agent@freightpartner.example', recipients:['ops@oneport365.com'], subject:'ZILOS26070001 documents — BL HLCUHAM774410 attached',
    content:'Hi, please find attached documents referencing ZILOS26070001. Note the B/L number is HLCUHAM774410.', timestamp:T(10,24,12,15), sourceThreadId:'THREAD-OUT-878', attachments:[{ name:'Conflicting_Reference_Docs.pdf', sizeBytes:63488 }] },
  { id:'c9', source:'WATI', sender:'Sarah Adeyemi', recipients:['Ops Group'], phone:'+2348020001122', content:'Good morning everyone, hope you all have a great week ahead!', timestamp:T(10,25,9,0), sourceThreadId:'WATI-CONV-4531', attachments:[] },
  { id:'c10', source:'OUTLOOK', sender:'export.docs@oneport365.com', recipients:['sarah.adeyemi@oneport365.com','folake.adebayo@oneport365.com'], subject:'Export Docs Pack — ZELOS26080001',
    content:'Hi team,\n\nAttached is the full export documentation pack for ZELOS26080001 ahead of the flight.\n\nRegards,\nExport Docs', timestamp:T(10,26,15,45), sourceThreadId:'THREAD-OUT-902', attachments:[{ name:'Packing_List_Export.xlsx', sizeBytes:45056 },{ name:'Certificate_of_Origin_Export.pdf', sizeBytes:71680 }] },
  { id:'c11', source:'WATI', sender:'Folake Adebayo', recipients:['Finance Desk'], phone:'+2348020001122', content:'Hi, can we get confirmation that the final invoice for ZILOS26070003 has been settled?', timestamp:T(8,15,10,0), sourceThreadId:'WATI-CONV-4200', attachments:[] },
  { id:'c12', source:'WATI', sender:'Unilever Finance', recipients:['Folake Adebayo'], phone:'+2348020001122', content:'Confirmed — payment for ZILOS26070003 was settled this morning. Thank you.', timestamp:T(8,15,14,30), sourceThreadId:'WATI-CONV-4200', attachments:[] },
  { id:'c12b', source:'WATI', sender:'Folake Adebayo', recipients:['Unilever Finance'], phone:'+2348020001122', content:'Perfect, thank you for confirming so quickly!', timestamp:T(8,15,14,45), sourceThreadId:'WATI-CONV-4200', attachments:[] },
  { id:'c13', source:'OUTLOOK', sender:'newsletter@shippingweekly.example', recipients:['distribution@shippingweekly-subscribers.example'], subject:'Industry News feat. ZILOS26070001',
    content:'This week in shipping news, we highlight ZILOS26070001 as an example of efficient customs clearance...', timestamp:T(10,27,8,0), sourceThreadId:'THREAD-OUT-915', attachments:[] },
].forEach(ingest);

function groupThreads(comms){
  const order = [], by = {};
  comms.forEach(c => { const k = commThreadKey(c); if (!by[k]){ by[k] = []; order.push(k); } by[k].push(c); });
  return order.map(k => by[k].slice().sort((a, b) => a.timestamp - b.timestamp));
}
const threadKey = t => commThreadKey(t[0]);
function threadContact(t){ const f = t[0]; const name = f.groupName || f.sender;
  const sub = f.source === 'OUTLOOK' ? (f.recipients && f.recipients.length ? 'To: ' + f.recipients.join(', ') : 'Email') : (f.groupName ? 'WhatsApp Group' : (f.phone || 'WhatsApp'));
  return { name, sub }; }
const isOutgoing = c => c.source === 'OUTLOOK' ? normEmail(c.sender).endsWith('@oneport365.com') : !!userByName(c.sender);
const fmtBytes = b => b == null ? '' : b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
const allThreadsGlobal = () => { ensureAll(); const seen = new Map(); D.shipments.forEach(s => (s.communications || []).forEach(c => { if (!seen.has(c.id)) seen.set(c.id, c); })); return groupThreads([...seen.values()]); };

/* ==========================================================================
   UI helpers
   ========================================================================== */
const canEdit = () => OP.can('shipments.edit');
const NO_EDIT = "Your role can't update shipments";
const gate = () => canEdit() ? '' : `disabled title="${NO_EDIT}"`;
const ST_ORDER = { Pending:0, Active:1, Delivered:2, Completed:2, Cancelled:3 };
function statusChip(st){
  if (st === 'Pending') return '<span class="chip chip-gold sh-chip-sm">Pending</span>';
  if (st === 'Delivered' || st === 'Completed') return '<span class="chip chip-green sh-chip-sm">Delivered</span>';
  if (st === 'Cancelled') return '<span class="chip chip-grey sh-chip-sm">Cancelled</span>';
  return '<span class="chip chip-lime sh-chip-sm">Active</span>';
}
function slaChip(h, sm){
  const cls = sm ? ' sh-chip-sm' : '';
  if (h === 'Breached') return `<span class="chip chip-red${cls}">${OP.icon('alert', 12)}Breached</span>`;
  if (h === 'At-Risk') return `<span class="chip chip-gold${cls}">${OP.icon('clock', 12)}At risk</span>`;
  return `<span class="chip chip-green${cls}">${OP.icon('check', 12)}Healthy</span>`;
}
const modeChip = s => `<span class="chip chip-grey">${OP.icon(modeIcon(s), 12)}${esc(transportLabel(s))}</span>`;
const SRC_TAG = { Terminal:'chip-grey', Vessel:'chip-blue', Flight:'chip-blue', Haulage:'chip-gold' };
const SRC_ICON = { Terminal:'building', Vessel:'anchor', Flight:'plane', Haulage:'truck' };
const sourceChip = d => d.source === 'OUTLOOK' ? `<span class="chip chip-grey sh-chip-sm">${OP.icon('mail', 11)}Outlook</span>` : d.source === 'WATI' ? `<span class="chip chip-green sh-chip-sm">${OP.icon('whatsapp', 11)}WhatsApp</span>` : `<span class="chip chip-grey sh-chip-sm">Manual</span>`;
const emptyRow = (cols, text) => `<tr><td colspan="${cols}"><div class="empty" style="padding:28px 12px">${esc(text)}</div></td></tr>`;
const cityOf = loc => String(loc || '').split(',')[0].trim();
function emitShip(id){ OP.emit('data', { type:'shipment', id }); }

const ui = { listQ:'', listStatus:'', listSla:'', listMode:'', tab:'overview', commFilter:'all', commSearch:'', selThread:null, readThreads:new Set(), lastShip:null };

/* ==========================================================================
   List view
   ========================================================================== */
const dmy = d => { d = OP.fmt.toDate(d); return d && !isNaN(d) ? d.toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' }) : '—'; };
SH.dmy = dmy;
function renderList(root){
  ensureAll();
  OP.setCrumbs([{ label:'Shipments' }]);
  const editable = canEdit();
  ui.page = ui.page || 1; ui.per = ui.per || 10;
  root.innerHTML = `
    <div class="sh-actions">
      <button class="btn btn-primary" id="sh-add" ${gate()}>New Shipment${OP.icon('chevDown', 16)}</button>
    </div>
    <div class="toolbar">
      <label class="search sh-search">${OP.icon('search', 18)}<input class="input" id="sh-q" placeholder="Search shipment number or customer…" value="${esc(ui.listQ)}"></label>
    </div>
    <div class="table-wrap sh-listwrap"><table class="tbl sh-list">
      <thead><tr><th>Shipment Number</th><th>Customer</th><th>POL</th><th>POD</th><th>Transport Mode</th><th>Shipment Status</th><th>SLA Status</th><th>Start Date</th><th>Actual Delivery Date</th><th>Owner</th></tr></thead>
      <tbody id="sh-tbody"></tbody></table>
      <div class="tbl-foot sh-foot" id="sh-foot"></div></div>`;
  const draw = () => {
    const q = ui.listQ.trim().toLowerCase();
    const list = D.shipments.filter(s => !q || [s.id, s.customer, s.dealId].some(v => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')) || b.id.localeCompare(a.id));
    const pages = Math.max(1, Math.ceil(list.length / ui.per)); ui.page = Math.min(ui.page, pages);
    const rows = list.slice((ui.page - 1) * ui.per, ui.page * ui.per);
    OP.qs('#sh-tbody', root).innerHTML = rows.map(s => { const o = OP.user(s.ownerId);
      return `<tr class="click" data-open="${s.id}" tabindex="0">
        <td><a class="t-main sh-idlink" href="${OP.link('shipments', s.id)}">${esc(s.id)}</a></td>
        <td class="sh-cust">${esc(s.customer)}</td>
        <td class="nowrap">${esc(portCode(s.pol))}</td><td class="nowrap">${esc(portCode(s.pod))}</td>
        <td class="nowrap">${esc(transportLabel(s))}</td><td>${statusChip(s.status)}</td><td>${slaChip(slaOf(s), true)}</td>
        <td class="nowrap">${s.startDate ? dmy(s.startDate) : '—'}</td><td class="nowrap">${s.actualDeliveryDate ? dmy(s.actualDeliveryDate) : '—'}</td>
        <td class="nowrap">${o ? esc(o.name) : '<span class="muted">Unassigned</span>'}</td></tr>`; }).join('')
      || emptyRow(10, q ? 'No shipments match your search.' : 'No shipments yet.');
    OP.qs('#sh-foot', root).innerHTML = `<div class="row-tight">Showing <select class="select sh-mini" id="sh-per" aria-label="Items per page">${OP.options([10,25,50], ui.per)}</select> items per page</div>
      <div class="row-tight"><select class="select sh-mini" id="sh-page" aria-label="Page">${OP.options(Array.from({ length:pages }, (_, i) => i + 1), ui.page)}</select> of ${pages} page${pages === 1 ? '' : 's'}
        <div class="pager"><button id="sh-prev" ${ui.page <= 1 ? 'disabled' : ''} aria-label="Previous page">${OP.icon('chevLeft', 14)}</button><button id="sh-next" ${ui.page >= pages ? 'disabled' : ''} aria-label="Next page">${OP.icon('chevRight', 14)}</button></div></div>`;
    OP.qs('#sh-per', root).onchange = e => { ui.per = +e.target.value; ui.page = 1; draw(); };
    OP.qs('#sh-page', root).onchange = e => { ui.page = +e.target.value; draw(); };
    OP.qs('#sh-prev', root).onclick = () => { ui.page--; draw(); };
    OP.qs('#sh-next', root).onclick = () => { ui.page++; draw(); };
  };
  draw();
  OP.qs('#sh-q', root).oninput = e => { ui.listQ = e.target.value; ui.page = 1; draw(); };
  root.addEventListener('click', e => {
    if (e.target.closest('#sh-add')){ if (!editable) return; OP.menu(e.target.closest('#sh-add'), [
      { label:'From an accepted quote', icon:'quote', onClick:() => openCreate('quote') },
      { label:'Create manually', icon:'edit', onClick:() => openCreate('manual') } ]); return; }
    const tr = e.target.closest('tr[data-open]');
    if (tr && !e.target.closest('a')) OP.go('shipments', tr.dataset.open);
  });
  root.addEventListener('keydown', e => { const tr = e.target.closest && e.target.closest('tr[data-open]'); if (tr && e.key === 'Enter') OP.go('shipments', tr.dataset.open); });
}

/* ---------------- Add Shipment (from quote / manual) ---------------- */
function quoteMode(q){
  const r = OP.rfq(q.rfqId) || {};
  const svc = r.service || '', o = r.origin || '', d = r.destination || '';
  const exp = /Nigeria/.test(o) && !/Nigeria/.test(d);
  if (/Air/.test(svc)) return { mode: exp ? 'Air Export' : 'Air Import', serviceType:'Air Freight' };
  if (/Ro-Ro/.test(svc)) return { mode:'Ocean Import', serviceType:'Ro-Ro' };
  if (/Haulage/.test(svc)) return { mode:'Haulage', serviceType:'Break Bulk' };
  return { mode: exp ? 'Ocean Export' : 'Ocean Import', serviceType: /LCL/.test(svc) ? 'LCL' : 'FCL' };
}
function defaultCombo(mode, serviceType, svc){
  const route = /Export/.test(mode) ? 'export' : /Import/.test(mode) ? 'import' : 'cross';
  const customs = /Clearance|Customs|Brokerage/i.test(svc || '');
  if (mode === 'Haulage') return workbookCode({ mode:'ocean', route:'cross', F:false, H:true, C:false });
  return workbookCode({ mode: /Air/.test(mode) ? 'air' : 'ocean', route, car: serviceType === 'Ro-Ro', F: !customs, H: !customs && route !== 'cross' && serviceType !== 'Ro-Ro' && !/LCL/.test(serviceType || ''), C: customs || (route !== 'cross' && serviceType !== 'Ro-Ro') });
}
const portFromRfq = v => { const m = String(v || '').match(/\(([A-Z]{5})\)/); const p = m && PORTS.find(x => x.code === m[1]); return p ? p.name : String(v || '').replace(/,.*$/, ''); };
const locFromRfq = v => String(v || '').replace(/\s*\([A-Z]{5}\)/, '');
const opsUsers = () => D.users.filter(u => u.status === 'Active' && (u.role === 'Operations' || u.role === 'Finance'));
const ownerOptions = sel => OP.options(D.users.filter(u => u.status === 'Active' && u.role === 'Operations').map(u => ({ value:u.id, label:u.name })), sel);
const comboOptions = (mode, sel) => OP.options(combosForMode(mode).map(c => ({ value:c.service_id, label:`${c.tier1_product} · ${c.tier2_service_combination}` })), sel);
const dataLists = () => `<datalist id="sh-dl-ports">${PORTS.map(p => `<option value="${esc(p.code + ' — ' + p.name)}"></option>`).join('')}</datalist><datalist id="sh-dl-locs">${LOCATIONS.map(l => `<option value="${esc(l)}"></option>`).join('')}</datalist>`;

function openCreate(kind){
  const quotes = D.quotes.filter(q => q.status === 'Accepted');
  const me = OP.me();
  const defOwner = me && me.role === 'Operations' ? me.id : 'u-sa';
  const body = kind === 'quote' ? `
    <div class="form-grid">
      <div class="field full"><label>Accepted quote <span class="req">*</span></label><select class="select" name="quoteId" required>${OP.options(quotes.map(q => { const r = OP.rfq(q.rfqId) || {}; return { value:q.id, label:`${q.id} · ${(OP.company(q.companyId) || {}).name} · ${cityOf(r.origin)} → ${cityOf(r.destination)}` }; }), '', 'Select a quote…')}</select>
        <span class="hint">Only accepted quotes can become shipments. Customer, route and incoterm come from the quote's RFQ.</span></div>
      <div class="field full sh-prefill" id="sh-prefill"></div>
      <div class="field full"><label>Service combination (Tier 2) <span class="req">*</span></label><select class="select" name="serviceId" required></select></div>
      <div class="field"><label>Primary owner</label><select class="select" name="ownerId">${ownerOptions(defOwner)}</select></div>
      <div class="field"><label>Bill of Lading (B/L)</label><input class="input" name="bl" placeholder="e.g. MEDUSH4410023"></div>
      <div class="field"><label>ETD <span class="req">*</span></label><input class="input" type="date" name="etd" required></div>
      <div class="field"><label>ETA <span class="req">*</span></label><input class="input" type="date" name="eta" required></div>
    </div>` : `
    <div class="form-grid">
      <div class="field full"><label>Customer <span class="req">*</span></label><select class="select" name="companyId" required>${OP.options(D.companies.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(c => ({ value:c.id, label:c.name })), '', 'Select a customer…')}</select></div>
      <div class="field"><label>Transport mode</label><select class="select" name="mode">${OP.options(TRANSPORT_MODES, 'Ocean Import')}</select></div>
      <div class="field"><label>Service type</label><select class="select" name="serviceType">${OP.options(SERVICE_TYPES, 'FCL')}</select></div>
      <div class="field full"><label>Service combination (Tier 2) <span class="req">*</span></label><select class="select" name="serviceId" required>${comboOptions('Ocean Import', 'OI-HCBT')}</select></div>
      <div class="field"><label>Origin <span class="req">*</span></label><input class="input" name="origin" list="sh-dl-locs" required placeholder="Search…"></div>
      <div class="field"><label>Destination <span class="req">*</span></label><input class="input" name="destination" list="sh-dl-locs" required placeholder="Search…"></div>
      <div class="field"><label>Port of loading</label><input class="input" name="pol" list="sh-dl-ports" placeholder="Search ports…"></div>
      <div class="field"><label>Port of discharge</label><input class="input" name="pod" list="sh-dl-ports" placeholder="Search ports…"></div>
      <div class="field"><label>Incoterm</label><select class="select" name="incoterm">${OP.options(INCOTERMS, 'FOB')}</select></div>
      <div class="field"><label>Bill of Lading (B/L)</label><input class="input" name="bl" placeholder="Optional"></div>
      <div class="field"><label>Primary owner</label><select class="select" name="ownerId">${ownerOptions(defOwner)}</select></div>
      <div class="field"><label>Carrier</label><input class="input" name="carrier" placeholder="e.g. Maersk"></div>
      <div class="field"><label>ETD <span class="req">*</span></label><input class="input" type="date" name="etd" required></div>
      <div class="field"><label>ETA <span class="req">*</span></label><input class="input" type="date" name="eta" required></div>
    </div>`;
  OP.modal({ title: kind === 'quote' ? 'Create shipment from quote' : 'Create shipment manually', sub:'The job opens as Pending with its Booking and Post-Booking tasks planned from today.', size:'wide',
    body: body + dataLists(),
    onOpen(root){
      const f = n => root.querySelector(`[name="${n}"]`);
      f('etd').value = OP.fmt.iso(new Date(nowMs() + 5 * DAY)); f('eta').value = OP.fmt.iso(new Date(nowMs() + 26 * DAY));
      if (kind === 'quote'){
        f('quoteId').onchange = () => { const q = OP.quote(f('quoteId').value); const pf = root.querySelector('#sh-prefill');
          if (!q){ pf.innerHTML = ''; f('serviceId').innerHTML = ''; return; }
          const r = OP.rfq(q.rfqId) || {}, qm = quoteMode(q);
          pf.innerHTML = `<div class="sh-prefill-box"><div class="kv c4"><div><div class="k">Customer</div><div class="v">${esc((OP.company(q.companyId) || {}).name)}</div></div><div><div class="k">Route</div><div class="v">${esc(cityOf(r.origin))} → ${esc(cityOf(r.destination))}</div></div><div><div class="k">Mode</div><div class="v">${esc(qm.mode)} · ${esc(qm.serviceType)}</div></div><div><div class="k">Incoterm · Carrier</div><div class="v">${esc(r.incoterm || '—')} · ${esc(q.carrier || '—')}</div></div></div></div>`;
          f('serviceId').innerHTML = comboOptions(qm.mode, defaultCombo(qm.mode, qm.serviceType, r.service)); };
      } else {
        const sync = () => { f('serviceId').innerHTML = comboOptions(f('mode').value, defaultCombo(f('mode').value, f('serviceType').value)); };
        f('mode').onchange = () => { if (/Air/.test(f('mode').value)) f('serviceType').value = 'Air Freight'; else if (f('serviceType').value === 'Air Freight') f('serviceType').value = 'FCL'; sync(); };
        f('serviceType').onchange = sync;
      }
    },
    actions:[{ label:'Cancel' }, { label:'Create shipment', kind:'primary', onClick:(close, root) => {
      if (!OP.validate(root)) return;
      const v = OP.formData(root);
      if (v.eta < v.etd){ const fe = root.querySelector('[name="eta"]').closest('.field'); fe.classList.add('err'); OP.toast('ETA must be on or after ETD', 'error'); return; }
      let s;
      if (kind === 'quote'){
        const q = OP.quote(v.quoteId), r = OP.rfq(q.rfqId) || {}, deal = OP.deal(q.dealId), qm = quoteMode(q), co = OP.company(q.companyId);
        const id = newShipmentId(qm.mode, branchFor(qm.mode, locFromRfq(r.origin), locFromRfq(r.destination)), now());
        s = { id, dealId:q.dealId, quoteId:q.id, companyId:q.companyId, customer:co ? co.name : '', mode:qm.mode, serviceType:qm.serviceType, route:`${cityOf(r.origin)} → ${cityOf(r.destination)}`,
          status:'Pending', ownerId:v.ownerId, supportingOwnerIds:[], carrier:q.carrier || null, vessel:null, bl:v.bl || null,
          containers:(r.containers || []).map(c => `${c.count} × ${String(c.size).replace(' FT','FT')}`).join(', '), etd:v.etd, eta:v.eta, created:OP.fmt.iso(now()),
          sell:D.quoteTotal(q), budget:D.quoteCost(q), currency:q.currency || 'USD', serviceId:v.serviceId, incoterm:r.incoterm || 'FOB',
          origin:locFromRfq(r.origin), destination:locFromRfq(r.destination), pol:portFromRfq(r.origin), pod:portFromRfq(r.destination) };
        if (deal) (deal.shipmentIds = deal.shipmentIds || []).push(id);
      } else {
        const co = OP.company(v.companyId);
        const id = newShipmentId(v.mode, branchFor(v.mode, v.origin, v.destination), now());
        s = { id, dealId:null, quoteId:null, companyId:v.companyId, customer:co.name, mode:v.mode, serviceType:v.serviceType, route:`${cityOf(v.origin)} → ${cityOf(v.destination)}`,
          status:'Pending', ownerId:v.ownerId, supportingOwnerIds:[], carrier:v.carrier || null, vessel:null, bl:v.bl || null, containers:'', etd:v.etd, eta:v.eta, created:OP.fmt.iso(now()),
          sell:0, budget:0, currency:'USD', serviceId:v.serviceId, incoterm:v.incoterm, origin:v.origin, destination:v.destination, pol:portFromLabel(v.pol || ''), pod:portFromLabel(v.pod || '') };
      }
      const id = s.id;
      D.shipments.push(s);
      buildDetail(s, { done:0, lead:1, activatedAt:null, docs:0 }, D.shipments.length + 2);
      s.tracking.forEach(t => { t.done = false; t.at = null; });
      applyCombination(s);
      close();
      emitShip(id);
      OP.notify({ text:`Shipment ${id} opened for ${s.customer}.`, href:OP.link('shipments', id) });
      OP.toast(`Shipment ${id} created`);
      OP.go('shipments', id);
    } }] });
}

/* ==========================================================================
   Detail view
   ========================================================================== */
const TABS = [['overview','Overview'],['progress','Progress'],['documents','Documents'],['propay','Propay']];
function renderDetail(root, id, tab){
  const s = ensure(OP.shipment(id));
  if (!s){ OP.setCrumbs([{ label:'Shipments', href:OP.link('shipments') }, { label:id }]);
    root.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('ship', 24)}</div><h3>Shipment ${esc(id)} not found</h3><p>It may have been removed. <a class="link" href="${OP.link('shipments')}">Back to Shipments</a></p></div>`; return; }
  if (ui.lastShip !== id){ ui.lastShip = id; ui.commFilter = 'all'; ui.commSearch = ''; ui.selThread = null; }
  ui.tab = TABS.some(t => t[0] === tab) ? tab : 'overview';
  OP.setCrumbs([{ label:'Shipments', href:OP.link('shipments') }, { label:s.id }]);
  root.innerHTML = `<a class="back" href="${OP.link('shipments')}">${OP.icon('chevLeft', 15)}Back to Shipments</a>
    <div class="card sh-head" id="sh-head"></div>
    <div class="tabs-card"><div class="tabs" id="sh-tabs"></div></div>
    <div id="sh-pane"></div>`;
  const ctx = { root, s };
  drawHeader(ctx); drawTabs(ctx); drawPane(ctx);
  root.addEventListener('click', e => onDetailClick(e, ctx));
}
function drawTabs(ctx){
  OP.qs('#sh-tabs', ctx.root).innerHTML = TABS.map(([k, l]) => `<button class="tab ${ui.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('');
}
function drawHeader(ctx){
  const s = ctx.s, co = OP.company(s.companyId);
  OP.qs('#sh-head', ctx.root).innerHTML = `
    <div class="sh-head-row">
      <div class="sh-head-id"><h1>${esc(s.id)}</h1>${statusChip(s.status)}</div>
      <button class="btn btn-primary btn-sm" data-act="actions" aria-haspopup="menu">Actions${OP.icon('chevDown', 15)}</button>
    </div>
    <div class="sh-strip">
      <div class="sh-cell"><div class="k">Customer</div><div class="v">${co ? `<a class="sh-plain" href="${OP.link('crm','company',co.id)}">${esc(s.customer)}</a>` : esc(s.customer)}</div></div>
      <div class="sh-cell"><div class="k">Transport mode</div><div class="v">${esc(transportLabel(s))}</div></div>
      <div class="sh-cell"><div class="k">Port of loading</div><div class="v" title="${esc(s.pol || '')}">${esc(portCode(s.pol))}</div></div>
      <div class="sh-cell"><div class="k">Port of discharge</div><div class="v" title="${esc(s.pod || '')}">${esc(portCode(s.pod))}</div></div>
    </div>`;
}
function drawPane(ctx){
  const pane = OP.qs('#sh-pane', ctx.root);
  ({ overview:paneOverview, progress:paneProgress, documents:paneDocuments, propay:panePropay, communications:paneComms })[ui.tab](pane, ctx);
}
function refreshDetail(ctx){ drawHeader(ctx); drawTabs(ctx); drawPane(ctx); }

function onDetailClick(e, ctx){
  const t = e.target, s = ctx.s;
  const tabBtn = t.closest('[data-tab]');
  if (tabBtn){ ui.tab = tabBtn.dataset.tab; try { history.replaceState(null, '', OP.link('shipments', s.id, ui.tab === 'overview' ? null : ui.tab)); } catch(err){} drawTabs(ctx); drawPane(ctx); return; }
  const act = t.closest('[data-act]');
  if (!act || act.disabled) return;
  const a = act.dataset.act;
  if (a === 'simulate') return openSimulate(ctx);
  if (a === 'actions'){ const g = fn => () => canEdit() ? fn(ctx) : OP.toast(NO_EDIT, 'error');
    const next = NEXT_STATUS[s.status] || [];
    const m = OP.menu(act, [
      { label: next.length ? `Update status (${next.join(' / ')})` : 'Update status', icon:'check', onClick:() => openStatus(ctx) },
      { label:'Shipment Team', icon:'users', onClick:g(openTeam) },
      { label:'Edit Shipment', icon:'edit', onClick:g(openEdit) } ]);
    const sb = m.querySelector('button');
    if (!canStatus() || !next.length){ sb.disabled = true; sb.classList.add('sh-menu-off'); sb.title = !canStatus() ? NO_STATUS : `No further status changes from ${s.status}`; sb.setAttribute('aria-disabled', 'true'); }
    if (!canEdit()) [...m.querySelectorAll('button')].slice(1).forEach(b => { b.disabled = true; b.classList.add('sh-menu-off'); b.title = NO_EDIT; });
    return; }
  if (a === 'team') return openTeam(ctx);
  if (a === 'add-container') return openContainer(ctx, null);
  if (a === 'edit-container') return openContainer(ctx, act.dataset.id);
  if (a === 'del-container'){ const c = s.containerList.find(x => x.id === act.dataset.id);
    return OP.confirm({ title:'Remove container?', message:`Remove <b>${esc(c.number)}</b> from ${esc(s.id)}?`, confirmLabel:'Remove container', danger:true, onConfirm:() => {
      s.containerList = s.containerList.filter(x => x !== c); if (s.containerList.length) s.containers = containerSummary(s.containerList); emitShip(s.id); drawPane(ctx); OP.toast('Container removed'); } }); }
  if (a === 'task') return openTask(ctx, act.dataset.id);
  if (a === 'upload') return openUpload(ctx);
  if (a === 'doc-menu'){ const d = s.documents.find(x => x.id === act.dataset.id); const ce = canEdit();
    return OP.menu(act, [
      { label:'View', icon:'eye', onClick:() => d.fileUrl ? window.open(d.fileUrl, '_blank') : OP.toast('Preview unavailable — this demo document has no attached file', 'error') },
      { label:'Update File', icon:'upload', onClick:() => ce ? openReplace(ctx, d) : OP.toast(NO_EDIT, 'error') },
      { label:'Download', icon:'download', onClick:() => { if (!d.fileUrl) return OP.toast('Download unavailable — this demo document has no attached file', 'error'); const l = document.createElement('a'); l.href = d.fileUrl; l.download = d.name; l.click(); } },
      '-',
      { label:'Delete', icon:'trash', danger:true, onClick:() => ce ? OP.confirm({ title:'Delete document', message:`Are you sure you want to delete <b>${esc(d.name)}</b>? This can't be undone in this demo session.`, confirmLabel:'Delete', danger:true,
        onConfirm:() => { s.documents = s.documents.filter(x => x !== d); drawTabs(ctx); drawPane(ctx); OP.toast('Document deleted'); } }) : OP.toast(NO_EDIT, 'error') } ]); }
  if (a === 'comm-filter'){ ui.commFilter = act.dataset.f; drawComms(ctx); return; }
  if (a === 'thread'){ ui.selThread = act.dataset.key; ui.readThreads.add(act.dataset.key); drawComms(ctx); return; }
}

/* ---------------- Overview ---------------- */
function paneOverview(pane, ctx){
  const s = ctx.s, p = productOf(s), deal = s.dealId && OP.deal(s.dealId), q = s.quoteId && OP.quote(s.quoteId);
  const kv = (k, v, sub) => `<div><div class="k">${k}</div><div class="v">${v}${sub ? `<div class="sh-vsub">${sub}</div>` : ''}</div></div>`;
  const team = teamIds(s);
  const resp = uid => (s.responsibilities || {})[uid] || [];
  const rfq = q ? OP.rfq(q.rfqId) : deal && (deal.rfqIds || []).map(OP.rfq).filter(Boolean).slice(-1)[0];
  const contact = (deal && OP.contact(deal.contactId)) || (D.contacts || []).find(k => k.companyId === s.companyId);
  const place = (loc, port) => { if (!loc) return '—'; const [city, ...rest] = String(loc).split(','); const code = portCode(port); return `${city.trim()}${code && code !== '—' && code !== port ? ` (${code})` : ''}${rest.length ? ' ' + rest.join(',').trim() : ''}`; };
  const hasH = /H/.test((s.serviceId || '').split('-').slice(1).join('')) || /FULL|OTHER/.test(s.serviceId || '');
  const exp = shipmentType(s) === 'Export';
  const pickup = s.pickupLocation || (hasH && exp ? `${cityOf(s.origin)} — shipper's warehouse` : '—');
  const delivery = s.deliveryLocation || (hasH && !exp ? `${cityOf(s.destination)} — consignee's warehouse` : '—');
  const branch = { LOS:'Lagos', PHC:'Port Harcourt', ABV:'Abuja', KAN:'Kano' }[String(s.id).slice(2, 5)] || 'Lagos';
  const goodsType = rfq && rfq.containers && rfq.containers[0] ? rfq.containers[0].cls : (s.goodsType || '—');
  pane.innerHTML = `
    <div class="sh-ov">
      <div class="card card-pad">
        <div class="card-title">Shipment Details</div><p class="small muted sh-cap">Core reference data for this job.</p>
        <div class="kv sh-kv">
          ${kv('Customer', s.companyId ? `<a class="link" href="${OP.link('crm','company',s.companyId)}">${esc(s.customer)}</a>` : esc(s.customer), deal ? `Deal <a class="link" href="${OP.link('crm','deal',deal.id)}">${esc(deal.id)}</a>` : '')}
          ${kv('Booking contact', esc(contact ? contact.name : '—'))}
          ${kv('Quote reference', q ? `<a class="link" href="${OP.link('quotes',q.id)}">${esc(q.id)}</a>` : '—')}
          ${kv('Bill of lading', esc(s.bl || '—'))}
          ${kv('Shipment type', esc(shipmentType(s)))}
          ${kv('Transport mode', esc(transportLabel(s)))}
          ${kv('Service type', esc(s.serviceType || '—'))}
          ${kv('Service combination', (() => { const p = productOf(s), sc = s.serviceConfirmation; return `${esc(p.tier1)} · ${esc(p.tier2)}`; })(),
            s.serviceConfirmation ? `Confirmed by ${esc(s.serviceConfirmation.by)} at activation${s.serviceConfirmation.changed ? ` · <span class="gold">changed from RFQ</span>` : ''}` : 'From the RFQ · Ops confirms it at activation')}
          ${kv('Incoterm', esc(s.incoterm || '—'))}
          ${kv('Origin', esc(place(s.origin, s.pol)))}
          ${kv('Destination', esc(place(s.destination, s.pod)))}
          ${kv('ETD', s.etd ? dmy(s.etd) : '—')}
          ${kv('ETA', s.eta ? dmy(s.eta) : '—')}
          ${kv('Start date', s.startDate ? dmy(s.startDate) : '—')}
          ${kv('Actual delivery date', s.actualDeliveryDate ? dmy(s.actualDeliveryDate) : '—')}
          ${kv('SLA status', slaChip(slaOf(s), true))}
          ${kv('Pickup location', esc(pickup))}
          ${kv('Delivery location', esc(delivery))}
          ${kv('Branch', esc(branch))}
          ${kv('Mode of booking', esc(s.bookingMode || 'Backoffice'))}
          ${kv('Booked', dmy(s.created))}
          ${kv('Goods type', esc(goodsType))}
          ${kv('Commodity', esc((rfq && rfq.commodity) || s.commodity || '—'))}
          ${kv('Goods value', esc((rfq && rfq.goodsValue) || s.goodsValue || '—'))}
        </div>
        ${s.statusLog.length ? `<div class="sh-statuslog"><div class="label">Status notes</div>${s.statusLog.slice().reverse().map(l => `<div class="sh-log">${OP.avatar(userByName(l.by) || null)}<div><div class="small"><b>${esc(l.by)}</b> set status to <b>${esc(l.status)}</b> · <span class="muted">${fmtDT(l.at)}</span></div>${l.note ? `<div class="small ink2">${esc(l.note)}</div>` : ''}</div></div>`).join('')}</div>` : ''}
      </div>
      <div class="sh-sidecol">
      <div class="card card-pad sh-team">
        <div class="row" style="justify-content:space-between"><div class="card-title" style="margin:0">Shipment Team</div><button class="btn btn-ghost btn-xs" data-act="team" ${gate()}>${OP.icon('edit', 14)}Edit</button></div>
        <p class="small muted sh-cap">Who's assigned to this shipment.</p>
        ${team.map((uid, i) => { const u = OP.user(uid); if (!u) return ''; return `
          ${i === 1 ? '<div class="sh-divider"></div>' : ''}
          <div class="sh-member ${i === 0 ? 'primary' : ''}">
            ${i === 0 ? `<span class="sh-crown" title="Primary owner">${OP.icon('crown', 16)}</span>` : ''}
            ${OP.avatar(u, i === 0 ? 'av-md' : '')}
            <div class="sh-mname"><div class="${i === 0 ? 'strong' : ''}">${esc(u.name)}</div><div class="xs muted">${esc(resp(uid)[0] || u.role)}${resp(uid).length > 1 ? ` <span title="${esc(resp(uid).join(', '))}">+${resp(uid).length - 1}</span>` : ''}</div></div>
          </div>`; }).join('')}
        ${team.length < 2 ? '<div class="sh-divider"></div><div class="small muted">No supporting owners.</div>' : ''}
      </div>
      ${OP.surveys ? OP.surveys.card(s) : ''}
      </div>
    </div>
    <div class="card sh-gap">
      <div class="card-head"><div><h3>Containers</h3><div class="small muted">Containers assigned to this shipment.</div></div>
        <button class="btn btn-primary btn-sm" data-act="add-container" ${gate()}>${OP.icon('plus', 16)}Add Container</button></div>
      <div class="table-wrap sh-flat"><table class="tbl">
        <thead><tr><th>Container Number</th><th>Size</th><th>Type</th><th>Seal Number</th><th>Weight</th><th class="actions">Actions</th></tr></thead>
        <tbody>${s.containerList.map(c => `<tr><td class="t-main">${esc(c.number)}</td><td>${esc(c.size)}</td><td>${esc(c.type)}</td><td>${esc(c.seal || '—')}</td><td>${esc(c.weight || '—')}</td>
          <td class="actions"><button class="btn btn-ghost btn-icon" data-act="edit-container" data-id="${c.id}" title="Edit container" aria-label="Edit container" ${gate()}>${OP.icon('edit', 16)}</button><button class="btn btn-ghost btn-icon" data-act="del-container" data-id="${c.id}" title="Remove container" aria-label="Remove container" ${gate()}>${OP.icon('trash', 16)}</button></td></tr>`).join('')
          || emptyRow(6, /Ocean/.test(s.mode) && s.serviceType !== 'Ro-Ro' ? 'No containers added yet.' : `No containers — this is ${/Air/.test(s.mode) ? 'an air' : s.serviceType === 'Ro-Ro' ? 'a Ro-Ro' : 'a haulage'} shipment (${s.containers || 'no equipment'}).`)}</tbody></table></div>
    </div>`;
}

/* ---------------- Propay (rendered by the Finance module) ---------------- */
function panePropay(pane, ctx){
  const fin = OP.finance && OP.finance.renderShipmentPropay;
  if (typeof fin === 'function'){
    const host = OP.h('<div class="sh-propay"></div>'); pane.innerHTML = ''; pane.append(host);
    try { fin(host, ctx.s.id); return; } catch(e){ console.error(e); }
  }
  pane.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${OP.icon('wallet', 24)}</div><h3>Propay isn't available yet</h3>
    <p>Shipment payables appear here once the Finance module is loaded. <a class="link" href="${OP.link('finance')}">Open Finance</a></p></div></div>`;
}

/* ---------------- Progress ---------------- */
const productBadge = s => productOf(s).tier1;
/* short service code under the Tier 1 label: OF / AF (freight), H (haulage), CBT (customs & docs) */
function comboCode(id){
  if (!id || !COMBOS[id] || id === 'VA-OTHER') return '';
  const fr = /^VA-/.test(id) ? 'AF' : 'OF';
  if (/-FULL/.test(id)) return [fr, 'H', 'CBT'].join(' + ');
  const v = servicesOfId(id);
  return [v.F ? fr : '', v.H ? 'H' : '', v.C ? 'CBT' : ''].filter(Boolean).join(' + ');
}
const OWNER_SHORT = r => String(r || '').replace(/ Manager$/, ' Manager').replace('Customer Success Officer', 'CX Officer').replace('Documentation Officer / Admin', 'Documentation Officer').replace('QA Manager', 'QA Officer');
const dueStamp = d => d ? `${dmy(d)} • ${hm(d)}` : '—';
function paneProgress(pane, ctx){
  const s = ctx.s, p = productOf(s);
  const tasks = progress(s).slice().sort((a, b) => a.no - b.no);
  const tr = s.tracking || [];
  const tracked = tr.some(ev => ev.done);
  pane.innerHTML = `<div class="sh-prog">
    <div class="card sh-sd">
      <div class="sh-sd-head"><div><h3>Service Delivery</h3></div>
        <span class="sh-prodbadge" title="${esc(s.combination || (p.tier1 + ' · ' + p.tier2))}"><b>${esc(productBadge(s))}</b>${comboCode(s.serviceId) ? `<span>${esc(comboCode(s.serviceId))}</span>` : ''}</span></div>
      <div class="table-wrap sh-tablebox"><table class="tbl sh-tasks">
        <thead><tr><th>Task</th><th>Owner</th><th>Due Date &amp; Time</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${tasks.map(m => taskRow(s, m)).join('') || emptyRow(5, 'No milestones for this shipment.')}</tbody></table></div>
    </div>
    <div class="card sh-trk">
      <h3>Shipment Tracking</h3>
      <div class="sh-trk-sub">Powered by <b>OneTrack365</b></div>
      ${tracked ? `<div class="sh-timeline">${tr.map((ev, i) => `
        <div class="sh-tl ${ev.done ? '' : 'pending'}">
          <div class="sh-tl-rail"><span class="sh-tl-dot">${OP.icon(SRC_ICON[ev.source], 13)}</span>${i < tr.length - 1 ? '<span class="sh-tl-line"></span>' : ''}</div>
          <div class="sh-tl-body"><div class="row-tight" style="flex-wrap:wrap"><span class="chip chip-sq sh-chip-sm ${SRC_TAG[ev.source]}">${ev.source}</span><span class="sh-tl-title">${esc(ev.label)}</span></div>
            <div class="xs muted">${esc(ev.location || '—')} · ${ev.at ? fmtDT(ev.at) : 'Pending'}</div></div>
        </div>`).join('')}</div>`
      : `<div class="sh-trk-empty">${OP.icon('box', 30, 1.4)}<b>No shipments yet</b><span>Your tracked shipments will appear here</span></div>`}
    </div></div>`;
}
function taskRow(s, m){
  const owners = resolveOwners(s, m.responsibility), done = m.status === 'Completed';
  const live = done ? null : liveHealth(m.dueDate);
  const cls = !done && live === 'Breached' ? 'sh-breached' : !done && live === 'At-Risk' ? 'sh-atrisk' : '';
  const flags = (m.flagHistory || []).length;
  const role = OWNER_SHORT(m.responsibility);
  const ownerCell = isExternal(m.responsibility) ? `<span class="sh-own">External · ${esc(m.responsibility)}</span>`
    : owners.length ? `<span class="sh-own">${esc(owners.map(o => o.name).join(', '))} · ${esc(role)}</span>` : `<span class="sh-own un">Unassigned · ${esc(role)}</span>`;
  const status = done ? `<span class="chip chip-green sh-chip-sm">Completed</span>${m.completedBy ? `<div class="xs muted">by ${esc(m.completedBy)}${m.autoCompleted ? ' · auto' : ''}</div>` : ''}${m.completedSlaHealth === 'Breached' ? '<div class="sh-hist bad">After breach</div>' : m.completedSlaHealth === 'At-Risk' ? '<div class="sh-hist warn">While at risk</div>' : ''}` : '<span class="chip chip-blue sh-chip-sm">Not Started</span>';
  return `<tr class="${cls}">
    <td><b class="sh-tn">${esc(m.name)}</b>${m.flagged ? ` <span class="chip chip-red sh-chip-xs" title="${flags} blocker flag${flags === 1 ? '' : 's'}">${OP.icon('flag', 10)}${flags}</span>` : ''}</td>
    <td>${ownerCell}</td>
    <td class="nowrap"><div>${dueStamp(m.dueDate)}</div><div class="xs muted sh-sla">${m.slaLabel ? esc(m.slaLabel) : 'SLA not set'}</div></td>
    <td>${status}</td>
    <td><button class="btn btn-ghost btn-icon sh-eye" data-act="task" data-id="${m.id}" title="View task details" aria-label="View ${esc(m.name)}">${OP.icon('eye', 17)}</button></td>
  </tr>`;
}

/* Task Details & Completion */
function openTask(ctx, msId){
  const s = ctx.s, m = s.milestones.find(x => x.id === msId); if (!m) return;
  const draw = root => {
    const done = m.status === 'Completed';
    const flags = (m.flagHistory || []).length;
    const by = done ? userByName(m.completedBy) : null;
    const list = a => a && a.length ? a.map(esc).join(', ') : '—';
    const activity = [...(m.flagHistory || []).map(e => ({ kind:'flag', text:e.note, by:e.by, at:e.at })), ...(m.comments || []).map(e => ({ kind:'comment', text:e.text, by:e.by, at:e.at }))].sort((a, b) => a.at - b.at);
    root.querySelector('.sh-task').innerHTML = `
      <div class="sh-ms-status">
        <div class="row-tight" style="flex-wrap:wrap"><span class="small strong ink2">Status:</span>${done ? OP.chip('Completed', 'green') : OP.chip('Not Started', 'grey')}
          ${done && m.completedSlaHealth === 'Breached' ? OP.chip('After breach', 'red') : done && m.completedSlaHealth === 'At-Risk' ? OP.chip('Completed while at risk', 'gold') : ''}
          ${!done ? slaChip(liveHealth(m.dueDate)) : ''}
          ${m.flagged ? `<span class="chip chip-red">${OP.icon('flag', 11)}${flags} flag${flags === 1 ? '' : 's'}</span>` : ''}</div>
        <div class="small muted">${m.slaLabel ? 'SLA: ' + esc(m.slaLabel) : 'SLA not set' + (m.slaNotSetReason && !/draft/i.test(m.slaNotSetReason) ? ' (' + esc(m.slaNotSetReason) + ')' : '')}</div>
      </div>
      <div class="kv c2 sh-ms-info">
        <div><div class="k">Completed by</div><div class="v">${done ? `<span class="who">${by ? OP.avatar(by) : avatarByName(m.completedBy)}<span class="nm">${esc(m.completedBy)}</span></span>` : '—'}</div></div>
        <div><div class="k">Completed at</div><div class="v">${done ? fmtDue(m.completedAt) : '—'}</div></div>
        <div><div class="k">Due date</div><div class="v">${fmtDue(m.dueDate)}</div></div>
        <div><div class="k">Required role</div><div class="v">${esc(m.responsibility)}${isExternal(m.responsibility) ? ' (external)' : ''}</div></div>
      </div>
      <div class="sh-wb">
        <div class="k">Stage</div><div>${esc(m.stage)} · task ${m.no} · ${esc(m.module || '')}</div>
        <div class="k">Expected outcome</div><div>${esc(m.expectedOutcome || '—')}</div>
        <div class="k">Documents</div><div>${list(m.documents)}</div>
        <div class="k">Works with</div><div>${list(m.worksWith)}</div>
        <div class="k">Hands off to</div><div>${list(m.handsOffTo)}</div>
        ${m.condition ? `<div class="k">Only if</div><div>${esc(m.condition)}</div>` : ''}
        ${m.lekkiVariant ? `<div class="k">At Lekki</div><div>${esc(m.lekkiVariant)}</div>` : ''}
      </div>
      <div class="field" style="margin-top:16px"><label for="sh-ms-note">Completion note</label><textarea class="textarea" id="sh-ms-note" rows="2" placeholder="Add any relevant detail…" ${done ? 'readonly' : ''}>${esc(m.comment || '')}</textarea></div>
      <div class="sh-act-head">${OP.icon('message', 14)} Field activity &amp; comments (${activity.length})</div>
      <div class="sh-act-list">${activity.length ? activity.map(a => `<div class="sh-act">${avatarByName(a.by)}<div style="min-width:0;flex:1"><div class="row-tight" style="flex-wrap:wrap"><b class="small">${esc(a.by || 'Unknown')}</b>${a.kind === 'flag' ? `<span class="chip chip-red sh-chip-xs">${OP.icon('flag', 10)}Blocker flag</span>` : ''}<span class="xs muted" style="margin-left:auto">${timeAgo(a.at)}</span></div><div class="small ink2">${esc(a.text)}</div></div></div>`).join('') : '<div class="small muted">No activity yet.</div>'}</div>
      <div class="sh-compose">
        <textarea class="textarea" id="sh-ms-comment" rows="2" placeholder="Write a comment…"></textarea>
        <div class="row" style="justify-content:space-between;margin-top:8px">
          <label class="check sh-flagcheck" ${canEdit() ? '' : `title="${NO_EDIT}"`}><input type="checkbox" id="sh-ms-flag" ${canEdit() ? '' : 'disabled'}>${OP.icon('flag', 13)} Flag as blocker</label>
          <button class="btn btn-outline btn-sm" id="sh-ms-post">Post</button>
        </div>
      </div>`;
    const btn = root.querySelector('#sh-ms-complete'); if (btn) btn.style.display = done ? 'none' : '';
    root.querySelector('#sh-ms-post').onclick = () => {
      const text = root.querySelector('#sh-ms-comment').value.trim();
      if (!text){ root.querySelector('#sh-ms-comment').closest('.sh-compose').classList.add('err'); OP.toast('Write something before posting.', 'error'); return; }
      const isFlag = root.querySelector('#sh-ms-flag').checked, me = OP.me().name;
      if (isFlag){ m.flagged = true; m.flagHistory = [...(m.flagHistory || []), { note:text, by:me, at:now() }];
        OP.notify({ text:`Blocker flagged on ${s.id}: ${m.name}.`, href:OP.link('shipments', s.id, 'progress') }); }
      else m.comments = [...(m.comments || []), { text, by:me, at:now() }];
      draw(root); emitShip(s.id); refreshDetail(ctx);
      OP.toast(isFlag ? 'Blocker flagged' : 'Comment added');
    };
  };
  OP.modal({ title:'Task Details & Completion', sub:m.name, size:'wide', body:'<div class="sh-task"></div>',
    onOpen:root => draw(root),
    actions:[{ label:'Close' }, { label:'Mark Complete', kind:'primary', id:'sh-ms-complete', onClick:(close, root) => {
      if (!canEdit()) return OP.toast(NO_EDIT, 'error');
      m.status = 'Completed'; m.completedBy = OP.me().name; m.completedAt = now(); m.completedSlaHealth = liveHealth(m.dueDate);
      m.comment = root.querySelector('#sh-ms-note').value.trim();
      close(); emitShip(s.id); refreshDetail(ctx);
      OP.toast(`Task marked complete${m.completedSlaHealth === 'Breached' ? ' (after breach)' : ''}`);
    } }] });
}

/* ---------------- Documents ---------------- */
const docTypeCell = d => !d.docType ? '<span class="muted">—</span>' : d.docType === OTHERS ? esc('Others' + (d.docTypeOther ? ' — ' + d.docTypeOther : '')) : esc(d.docType);
function paneDocuments(pane, ctx){
  const s = ctx.s;
  const docs = s.documents.slice().sort((a, b) => b.uploadedOn - a.uploadedOn);
  pane.innerHTML = `<div class="card">
    <div class="card-head"><div class="sh-doccount"><span class="sh-docnum">${s.documents.length}</span><span class="small muted">document${s.documents.length === 1 ? '' : 's'} uploaded</span></div>
      <button class="btn btn-primary" data-act="upload" ${gate()}>${OP.icon('upload', 17)}Upload Documents</button></div>
    <div class="table-wrap sh-flat"><table class="tbl">
      <thead><tr><th>File Name</th><th>Category</th><th>Document Type</th><th>Source</th><th>Uploaded By</th><th>Date &amp; Time</th><th class="actions">Actions</th></tr></thead>
      <tbody>${docs.map(d => `<tr>
        <td><div class="row-tight sh-fname">${OP.icon('doc', 16)}<b>${esc(d.name)}</b></div>${d.size ? `<div class="t-sub">${fmtBytes(d.size)}</div>` : ''}</td>
        <td>${d.category ? `<span class="chip chip-grey chip-sq">${esc(d.category)}</span>` : '<span class="muted" style="font-style:italic">Uncategorised</span>'}</td>
        <td>${docTypeCell(d)}</td><td>${sourceChip(d)}</td><td class="small">${esc(d.uploadedBy)}</td><td class="nowrap small">${fmtDT(d.uploadedOn)}</td>
        <td class="actions"><button class="btn btn-ghost btn-icon" data-act="doc-menu" data-id="${d.id}" aria-label="Document actions">${OP.icon('more', 18)}</button></td></tr>`).join('')
        || emptyRow(7, 'No documents uploaded yet.')}</tbody></table></div></div>`;
}
const MAX_MB = 25;
function docPickers(dir, cat, type, other){
  return `<div class="form-grid">
    <div class="field"><label>Category <span class="req">*</span></label><select class="select" data-dp="cat">${OP.options(docCategories(dir), cat, 'Select category…')}</select></div>
    <div class="field" data-dp-wrap="type" ${cat ? '' : 'hidden'}><label>Document type <span class="req">*</span></label><select class="select" data-dp="type">${cat ? OP.options(docTypes(dir, cat), type, 'Select document type…') : ''}</select></div>
    <div class="field full" data-dp-wrap="other" ${type === OTHERS ? '' : 'hidden'}><label>Describe the document <span class="req">*</span></label><input class="input" data-dp="other" placeholder="e.g. Pre-shipment inspection waiver" value="${esc(other || '')}"></div>
  </div>`;
}
function wirePickers(root, dir, onChange){
  const cat = root.querySelector('[data-dp="cat"]'), type = root.querySelector('[data-dp="type"]'), other = root.querySelector('[data-dp="other"]');
  cat.onchange = () => { type.innerHTML = cat.value ? OP.options(docTypes(dir, cat.value), '', 'Select document type…') : ''; root.querySelector('[data-dp-wrap="type"]').hidden = !cat.value; root.querySelector('[data-dp-wrap="other"]').hidden = true; other.value = ''; onChange(); };
  type.onchange = () => { root.querySelector('[data-dp-wrap="other"]').hidden = type.value !== OTHERS; onChange(); };
  other.oninput = onChange;
  return () => { const c = cat.value, t = type.value, o = other.value.trim(); return { ok: !!c && !!t && (t !== OTHERS || !!o), category:c, docType:t, docTypeOther: t === OTHERS ? o : '' }; };
}
function wireDropzone(root, multiple, onFiles){
  const dz = root.querySelector('.sh-dz'), input = dz.querySelector('input[type=file]');
  dz.onclick = e => { if (e.target !== input) input.click(); };
  dz.onkeydown = e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); input.click(); } };
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); };
  dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); onFiles(Array.from(e.dataTransfer.files || []).slice(0, multiple ? 99 : 1)); };
  input.onchange = () => { onFiles(Array.from(input.files || [])); input.value = ''; };
}
const dropzoneHtml = (multiple, title, sub) => `<div class="sh-dz" tabindex="0" role="button" aria-label="Choose files">${OP.icon('upload', 28)}<input type="file" ${multiple ? 'multiple' : ''} hidden>
  <div class="strong">${title}</div><div class="small muted">${sub}</div></div>
  <div class="xs muted" style="margin-top:8px">Supported formats: PDF, DOC, DOCX, XLS, XLSX, CSV, JPG, JPEG, PNG, GIF, ZIP · Maximum file size: ${MAX_MB} MB per file</div>`;
function openUpload(ctx){
  const s = ctx.s, dir = docDirection(s); let files = [];
  OP.modal({ title:'Upload Documents', sub:`Add supporting files for ${s.id}. The checklist follows the ${dir.toLowerCase()} document list.`, size:'wide',
    body:`${docPickers(dir, '', '', '')}<div style="margin-top:16px">${dropzoneHtml(true, 'Drag &amp; drop files here', 'or click to browse from your device')}</div><div class="sh-pills"></div>`,
    onOpen(root){
      const save = root.querySelector('#sh-up-save');
      let read;
      const sync = () => {
        root.querySelector('.sh-pills').innerHTML = files.map((f, i) => `<div class="sh-pill">${OP.icon('doc', 14)}<span class="sh-pill-name">${esc(f.name)}</span><span class="xs muted">${fmtBytes(f.size)}</span><button class="op-x" data-rm="${i}" aria-label="Remove ${esc(f.name)}">${OP.icon('x', 14)}</button></div>`).join('');
        save.disabled = !(files.length && read().ok);
      };
      read = wirePickers(root, dir, sync);
      wireDropzone(root, true, list => { list.forEach(f => { if (f.size > MAX_MB * 1048576) OP.toast(`"${f.name}" exceeds the ${MAX_MB} MB limit`, 'error'); else files.push(f); }); sync(); });
      root.querySelector('.sh-pills').onclick = e => { const b = e.target.closest('[data-rm]'); if (b){ files.splice(+b.dataset.rm, 1); sync(); } };
      sync();
    },
    actions:[{ label:'Cancel' }, { label:'Upload Files', kind:'primary', id:'sh-up-save', onClick:(close, root) => {
      const cat = root.querySelector('[data-dp="cat"]').value, type = root.querySelector('[data-dp="type"]').value, other = root.querySelector('[data-dp="other"]').value.trim();
      if (!files.length || !cat || !type || (type === OTHERS && !other)) return;
      files.forEach(f => s.documents.push({ id:makeId('doc'), name:f.name, category:cat, docType:type, docTypeOther: type === OTHERS ? other : '', uploadedBy:OP.me().name, uploadedOn:now(), fileUrl:URL.createObjectURL(f), size:f.size, source:null }));
      close(); drawTabs(ctx); drawPane(ctx); OP.toast(`${files.length} document${files.length === 1 ? '' : 's'} uploaded`);
    } }] });
}
function openReplace(ctx, d){
  const s = ctx.s, dir = docDirection(s); let file = null;
  OP.modal({ title:'Update File', sub:`Replacing the file for “${d.name}”`, body:`${docPickers(dir, d.category || '', d.docType || '', d.docTypeOther)}<div style="margin-top:16px">${dropzoneHtml(false, 'Select a replacement file', 'The file changes — category and document type can be corrected here too')}</div>`,
    onOpen(root){
      const save = root.querySelector('#sh-rp-save'); let read;
      const sync = () => { save.disabled = !(file && read().ok); };
      read = wirePickers(root, dir, sync);
      wireDropzone(root, false, list => { const f = list[0]; if (!f) return; if (f.size > MAX_MB * 1048576) return OP.toast(`File exceeds the ${MAX_MB} MB limit`, 'error'); file = f; root.querySelector('.sh-dz .strong').textContent = f.name; sync(); });
      sync();
    },
    actions:[{ label:'Cancel' }, { label:'Replace File', kind:'primary', id:'sh-rp-save', onClick:(close, root) => {
      const cat = root.querySelector('[data-dp="cat"]').value, type = root.querySelector('[data-dp="type"]').value, other = root.querySelector('[data-dp="other"]').value.trim();
      if (!file || !cat || !type) return;
      Object.assign(d, { name:file.name, fileUrl:URL.createObjectURL(file), size:file.size, uploadedOn:now(), uploadedBy:OP.me().name, category:cat, docType:type, docTypeOther: type === OTHERS ? other : '', source:null });
      close(); drawPane(ctx); OP.toast('File replaced');
    } }] });
}

/* ---------------- Communications ---------------- */
function paneComms(pane, ctx){
  pane.innerHTML = `<div class="card card-pad">
    <div class="card-title" style="margin-bottom:2px">Communications</div>
    <p class="small muted sh-cap">Emails and WhatsApp messages matched to this shipment via job number or B/L Number.</p>
    <div class="sh-inbox">
      <div class="sh-ib-list">
        <div class="sh-ib-head"><div class="seg light sh-ib-seg" id="sh-ib-seg"></div>
          <label class="search sh-ib-search">${OP.icon('search', 16)}<input class="input" id="sh-ib-q" placeholder="Search messages…" value="${esc(ui.commSearch)}"></label></div>
        <div class="sh-ib-scroll" id="sh-ib-items"></div>
      </div>
      <div class="sh-ib-detail"><div class="sh-ib-dhead" id="sh-ib-dhead"></div><div class="sh-ib-msgs" id="sh-ib-msgs"></div>
        <div class="sh-ib-note" id="sh-ib-note" hidden>${OP.icon('lock', 13)} Read-only — replies aren't supported here. Continue this conversation in Outlook or WhatsApp.</div></div>
    </div></div>`;
  OP.qs('#sh-ib-q', pane).oninput = e => { ui.commSearch = e.target.value; drawComms(ctx); };
  drawComms(ctx);
}
function drawComms(ctx){
  const root = ctx.root, s = ctx.s;
  if (!OP.qs('#sh-ib-items', root)) return;
  const all = groupThreads(s.communications.slice().sort((a, b) => a.timestamp - b.timestamp));
  const nE = all.filter(t => t[0].source === 'OUTLOOK').length, nW = all.length - nE;
  OP.qs('#sh-ib-seg', root).innerHTML = [['all','All',all.length],['email','Email',nE],['whatsapp','WhatsApp',nW]].map(([k, l, n]) => `<button class="${ui.commFilter === k ? 'on' : ''}" data-act="comm-filter" data-f="${k}">${l} <span class="count-badge">${n}</span></button>`).join('');
  let threads = all.filter(t => ui.commFilter === 'all' || (ui.commFilter === 'email') === (t[0].source === 'OUTLOOK'));
  const q = ui.commSearch.trim().toLowerCase();
  if (q) threads = threads.filter(t => { const c = threadContact(t); return [c.name, c.sub, ...t.map(m => m.content), ...t.map(m => m.subject || '')].join(' ').toLowerCase().includes(q); });
  threads.sort((a, b) => b[b.length - 1].timestamp - a[a.length - 1].timestamp);
  if (!threads.some(t => threadKey(t) === ui.selThread)) ui.selThread = threads[0] ? threadKey(threads[0]) : null;
  if (ui.selThread) ui.readThreads.add(ui.selThread);
  OP.qs('#sh-ib-items', root).innerHTML = threads.length ? threads.map(t => { const k = threadKey(t), c = threadContact(t), last = t[t.length - 1];
    return `<button class="sh-ib-item ${ui.selThread === k ? 'on' : ''}" data-act="thread" data-key="${esc(k)}">${avatarByName(c.name)}
      <span class="sh-ib-main"><span class="sh-ib-top"><b>${esc(c.name)}</b><span class="xs muted">${timeAgo(last.timestamp)}</span></span>
      <span class="sh-ib-prev">${OP.icon(last.source === 'OUTLOOK' ? 'mail' : 'whatsapp', 12)}<span>${esc(last.subject || last.content)}</span></span></span>
      ${ui.readThreads.has(k) ? '' : '<span class="sh-unread" aria-label="Unread"></span>'}</button>`; }).join('')
    : `<div class="empty small" style="padding:36px 16px">${all.length ? 'No conversations match your search.' : 'No communications matched to this shipment yet.'}</div>`;
  const th = threads.find(t => threadKey(t) === ui.selThread);
  const dh = OP.qs('#sh-ib-dhead', root), msgs = OP.qs('#sh-ib-msgs', root), note = OP.qs('#sh-ib-note', root);
  if (!th){ dh.innerHTML = ''; dh.hidden = true; msgs.innerHTML = '<div class="sh-ib-empty small muted">Select a conversation to view messages.</div>'; note.hidden = true; return; }
  const c = threadContact(th), last = th[th.length - 1];
  dh.hidden = false;
  dh.innerHTML = `${avatarByName(c.name, 'av-md')}<div style="min-width:0;flex:1"><b class="sh-ib-dn">${esc(c.name)}</b><div class="xs muted sh-ib-ds">${esc(c.sub)} · Last message ${timeAgo(last.timestamp)}</div></div>
    <span class="chip chip-grey">${th.length} ${th[0].source === 'OUTLOOK' ? (th.length === 1 ? 'mail' : 'mails') : (th.length === 1 ? 'message' : 'messages')}</span>`;
  msgs.innerHTML = th.map(m => { const out = isOutgoing(m);
    return `<div class="sh-bub-row ${out ? 'out' : ''}">${avatarByName(m.sender)}<div style="min-width:0"><div class="sh-bub">
      ${m.source === 'OUTLOOK' && m.subject ? `<div class="strong small" style="margin-bottom:6px">${esc(m.subject)}</div>` : ''}<div class="sh-bub-body">${esc(m.content)}</div>
      ${(m.attachments || []).map(a => `<div class="sh-att">${OP.icon('paperclip', 13)}<span>${esc(a.name)}</span><span class="xs muted" style="margin-left:auto">${fmtBytes(a.sizeBytes)}</span></div>`).join('')}</div>
      <div class="sh-bub-meta xs muted">${OP.icon(m.source === 'OUTLOOK' ? 'mail' : 'whatsapp', 11)}${m.source === 'OUTLOOK' ? 'Email' : 'WhatsApp'} · ${esc(m.sender)} · ${fmtDT(m.timestamp)}</div></div></div>`; }).join('');
  msgs.scrollTop = msgs.scrollHeight;
  note.hidden = false;
}

/* ---------------- Simulate Communication ---------------- */
function openSimulate(ctx){
  const emailBits = EMAIL_WATCHLIST.map(r => `${r.address}${r.members.length ? ` (+ ${r.members.length} DL members)` : ''}`).join(', ');
  const phoneBits = PHONE_WATCHLIST.map(r => `${r.number} — ${r.label}`).join(', ');
  OP.modal({ title:'Simulate Incoming Communication', sub:'Draft a test email or WhatsApp message and run it through the same trigger policy and deterministic job number / B/L Number matcher used for real Outlook and WATI ingestion.', size:'wide',
    body:`<div class="sh-watch small"><b>Active watch-list</b> (customer engagement trigger policy) — only messages sent or received by these are ingested at all.<br>Emails: ${esc(emailBits)}<br>Numbers: ${esc(phoneBits)}</div>
    <div class="form-grid">
      <div class="field"><label>Message type</label><select class="select" name="mode">${OP.options([{value:'new',label:'New conversation'},{value:'reply',label:'Reply to existing conversation'}], 'new')}</select></div>
      <div class="field" data-w="thread" hidden><label>Existing conversation</label><select class="select" name="thread"></select></div>
      <div class="field"><label>Source</label><select class="select" name="source">${OP.options([{value:'OUTLOOK',label:'Outlook (Email)'},{value:'WATI',label:'WATI (WhatsApp)'}], 'OUTLOOK')}</select></div>
      <div class="field"><label>Sender <span class="req">*</span></label><input class="input" name="sender" placeholder="e.g. ops@carrier.com or +234 803 000 0000"></div>
      <div class="field full" data-w="subject"><label>Subject</label><input class="input" name="subject" placeholder="e.g. RE: ${esc(ctx.s.id)} Vessel Update"></div>
      <div class="field full" data-w="group" hidden><label>WhatsApp group name (optional)</label><input class="input" name="group" placeholder="e.g. Ops Team — Customer X"></div>
      <div class="field full" data-w="phone" hidden><label>Phone number (used for trigger matching)</label><input class="input" name="phone" placeholder="e.g. +2348020001122"></div>
      <div class="field full"><label>Recipients (comma-separated, optional)</label><input class="input" name="recipients" placeholder="e.g. ops@oneport365.com, finance@oneport365.com"></div>
      <div class="field full"><label>Message content <span class="req">*</span></label><textarea class="textarea" name="content" rows="4" placeholder="Type the message body — include a job number (e.g. ZILOS26070001) or a shipment's Bill of Lading number to test matching…"></textarea></div>
      <div class="field full"><label>Attachment file name(s) (comma-separated, optional)</label><input class="input" name="attachments" placeholder="e.g. Booking_Confirmation.pdf"></div>
    </div>
    <div class="sh-sim-result" hidden></div>`,
    onOpen(root){
      const f = n => root.querySelector(`[name="${n}"]`), w = n => root.querySelector(`[data-w="${n}"]`);
      const vis = () => { const em = f('source').value === 'OUTLOOK'; w('subject').hidden = !em; w('group').hidden = em; w('phone').hidden = em; };
      const prefill = () => { const th = allThreadsGlobal().find(t => threadKey(t) === f('thread').value); if (!th) return; const first = th[0];
        f('source').value = first.source; f('source').disabled = true; vis();
        f('subject').value = first.source === 'OUTLOOK' ? 'RE: ' + String(first.subject || '').replace(/^\s*(re|fwd?)\s*:\s*/i, '').trim() : '';
        f('group').value = first.groupName || ''; f('phone').value = first.phone || ''; };
      f('mode').onchange = () => { const reply = f('mode').value === 'reply'; w('thread').hidden = !reply; f('source').disabled = reply;
        if (reply){ const ths = allThreadsGlobal().sort((a, b) => b[b.length - 1].timestamp - a[a.length - 1].timestamp);
          f('thread').innerHTML = ths.map(t => { const refs = [...new Set(t.flatMap(c => c.matchedShipments || []))].join('/') || 'Unmatched'; const ch = t[0].source === 'OUTLOOK' ? 'Email' : (t[0].groupName ? 'WhatsApp group' : 'WhatsApp');
            return `<option value="${esc(threadKey(t))}">[${esc(refs)}] ${esc(threadContact(t).name)} — ${ch}</option>`; }).join(''); prefill(); }
        else { f('group').value = ''; f('phone').value = ''; f('subject').value = ''; } };
      f('thread').onchange = prefill; f('source').onchange = vis; vis();
    },
    actions:[{ label:'Close' }, { label:'Ingest & Match', kind:'primary', onClick:(close, root) => {
      const f = n => root.querySelector(`[name="${n}"]`);
      const reply = f('mode').value === 'reply', source = f('source').value, sender = f('sender').value.trim(), content = f('content').value.trim();
      f('sender').closest('.field').classList.toggle('err', !sender); f('content').closest('.field').classList.toggle('err', !content);
      if (!sender || !content) return OP.toast('Sender and message content are required', 'error');
      if (reply && !f('thread').value) return OP.toast('Choose an existing conversation to reply to', 'error');
      const split = v => v.split(',').map(x => x.trim()).filter(Boolean);
      let sourceThreadId = makeId('THREAD-SIM');
      if (reply){ const th = allThreadsGlobal().find(t => threadKey(t) === f('thread').value); if (th) sourceThreadId = th[0].sourceThreadId || sourceThreadId; }
      const attachments = split(f('attachments').value).map(name => ({ name, sizeBytes: 40000 + name.length * 500 }));
      const c = { id:makeId('sim'), source, sender, recipients:split(f('recipients').value), subject: source === 'OUTLOOK' ? (f('subject').value.trim() || undefined) : undefined,
        groupName: source === 'WATI' ? (f('group').value.trim() || undefined) : undefined, phone: source === 'WATI' ? (f('phone').value.trim() || undefined) : undefined,
        content, timestamp:now(), sourceMessageId:makeId('MSG-SIM'), sourceThreadId, attachments };
      const r = ingest(c);
      const box = root.querySelector('.sh-sim-result'); box.hidden = false;
      const pre = reply ? '<b>Added as a reply in the existing conversation.</b> ' : '';
      const show = (html, bad) => { box.className = 'sh-sim-result ' + (bad ? 'bad' : 'ok'); box.innerHTML = pre + html; };
      if (!r.triggered){ show("<b>Not ingested.</b> Sender and recipients aren't on the watched email/DL or phone list, so this message never entered the pipeline — per the customer engagement trigger policy, job number/B/L matching was not attempted.", true); OP.toast('Not on watch-list — communication not ingested', 'error'); }
      else if (r.matches.length){ show(`<b>Matched to:</b> ${r.matches.map(id => `<a class="link" href="${OP.link('shipments', id, 'communications')}">${esc(id)}</a>`).join(', ')}${r.inherited ? ' (no job number or B/L Number in this message — inherited from its conversation trail)' : ''} — now visible in ${r.matches.length > 1 ? "each shipment's" : "the shipment's"} Communications tab${attachments.length ? ' and Documents tab' : ''}.`, false); OP.toast(`Communication matched to ${r.matches.join(', ')}`); }
      else if (r.conflict){ show(`<b>Conflicting references detected</b> — the job number and B/L Number point to different shipments (Job no. → ${esc(r.zeloMatches.join(', ') || '—')}, B/L → ${esc(r.blMatches.join(', ') || '—')}). Per the matching rules, no association was made; the conflict is logged for review.`, true); OP.toast('Conflict detected — not associated', 'error'); }
      else { show(`<b>No shipment reference recognised.</b>${r.invalidZelo.length ? ` ${esc(r.invalidZelo.join(', '))} doesn't exist.` : ''} This message was not stored against any shipment — there is no unmatched-communications queue in this MVP.`, true); OP.toast('No shipment reference recognised', 'error'); }
      if (r.matches.includes(ctx.s.id)){ drawTabs(ctx); drawPane(ctx); }
    } }] });
}

/* ---------------- Shipment Team ---------------- */
function openTeam(ctx){
  const s = ctx.s;
  const st = { checked:new Set(teamIds(s)), primary:s.ownerId, resp:{}, open:null };
  Object.keys(s.responsibilities || {}).forEach(uid => st.resp[uid] = [...s.responsibilities[uid]]);
  const people = opsUsers();
  const draw = root => {
    root.querySelector('.sh-owners-list').innerHTML = people.map(u => {
      const on = st.checked.has(u.id), prim = st.primary === u.id, mine = st.resp[u.id] || [];
      return `<div class="sh-orow ${prim ? 'primary' : ''}">
        <div class="sh-orow-main">
          <input type="checkbox" class="sh-ocheck" data-o="check" data-u="${u.id}" ${on ? 'checked' : ''} aria-label="Include ${esc(u.name)}">
          ${OP.avatar(u)}<div class="sh-oname"><b class="small">${esc(u.name)}</b><div class="xs muted">${esc(u.role)} · ${esc(u.branch)}</div></div>
          ${on ? `<button type="button" class="sh-resp-btn" data-o="resp" data-u="${u.id}"><span>${mine.length ? esc(mine.join(', ')) : 'Add responsibility'}</span>${OP.icon(st.open === u.id ? 'chevDown' : 'chevRight', 13)}</button>
            <button type="button" class="sh-crown-btn ${prim ? 'on' : ''}" data-o="primary" data-u="${u.id}" title="${prim ? 'Primary owner' : 'Make primary owner'}" aria-label="${prim ? 'Primary owner' : 'Make primary owner'}">${OP.icon('crown', 17)}</button>` : ''}
        </div>
        ${on && st.open === u.id ? `<div class="sh-resp-grid">${RESPONSIBILITIES.map(r => `<label class="check small"><input type="checkbox" data-o="toggle" data-u="${u.id}" data-r="${esc(r)}" ${mine.includes(r) ? 'checked' : ''}>${esc(r)}</label>`).join('')}</div>` : ''}
      </div>`; }).join('');
    const uncovered = RESPONSIBILITIES.filter(r => ![...st.checked].some(uid => (st.resp[uid] || []).includes(r)));
    root.querySelector('.sh-uncovered').innerHTML = uncovered.length ? `${OP.icon('alert', 14)} Not covered by anyone: ${esc(uncovered.join(', '))}. Tasks for these roles will show as Unassigned.` : `${OP.icon('check', 14)} Every workbook role is covered.`;
    root.querySelector('.sh-uncovered').className = 'sh-uncovered small ' + (uncovered.length ? 'warn' : 'ok');
  };
  OP.modal({ title:'Shipment Team', sub:'Select the people working on this shipment, assign responsibilities, and designate one Primary Owner.', size:'wide',
    body:'<div class="sh-owners-list"></div><div class="sh-uncovered small"></div>',
    onOpen(root){
      draw(root);
      root.querySelector('.sh-owners-list').addEventListener('click', e => {
        const el = e.target.closest('[data-o]'); if (!el) return;
        const uid = el.dataset.u, o = el.dataset.o;
        if (o === 'check'){
          if (!el.checked && uid === st.primary){ const rest = [...st.checked].filter(x => x !== uid); if (!rest.length){ el.checked = true; return OP.toast('A primary owner is required', 'error'); } st.checked.delete(uid); st.primary = rest[0]; OP.toast(`${OP.user(st.primary).name} is now the primary owner`); }
          else if (el.checked) st.checked.add(uid); else st.checked.delete(uid);
          if (st.open === uid && !el.checked) st.open = null;
        } else if (o === 'primary'){ st.primary = uid; st.checked.add(uid); }
        else if (o === 'resp'){ st.open = st.open === uid ? null : uid; }
        else if (o === 'toggle'){ const arr = st.resp[uid] = st.resp[uid] || []; const r = el.dataset.r; const i = arr.indexOf(r); if (i >= 0) arr.splice(i, 1); else arr.push(r); }
        else return;
        draw(root);
      });
    },
    actions:[{ label:'Cancel' }, { label:'Save', kind:'primary', onClick:close => {
      s.ownerId = st.primary; s.supportingOwnerIds = [...st.checked].filter(id => id !== st.primary);
      const fin = {}; st.checked.forEach(uid => fin[uid] = st.resp[uid] || []); s.responsibilities = fin;
      close(); emitShip(s.id); refreshDetail(ctx); OP.toast('Shipment team updated');
    } }] });
}

/* ---------------- Status ---------------- */
const NEXT_STATUS = { Pending:['Active','Cancelled'], Active:['Delivered','Cancelled','Pending'], Delivered:['Pending'], Cancelled:['Pending'] };   // back to Pending: rare reset (e.g. re-recording a demo)
/* the workbook's first job-open task for this combination */
const JOB_OPEN = ['File entry and activation','Build shipment on Back Office','Build shipment on platform','Gate 1: open file; assign Clearing Officer; record ETA and free time','Open file; assign Clearing Officer','Open job file and confirm service scope'];
const jobOpenTask = s => { const pr = progress(s); for (const n of JOB_OPEN){ const m = pr.find(x => x.name === n); if (m) return m; } return pr[0] || null; };
SH.jobOpenTask = jobOpenTask;
function autoOpenJob(s){
  const m = jobOpenTask(s); if (!m || m.status === 'Completed') return null;
  const me = OP.me() || {}, at = now();
  Object.assign(m, { status:'Completed', completedBy: me.name || 'Operations', completedById: me.id || null, completedAt: at, completedSlaHealth: liveHealth(m.dueDate), autoCompleted: true });
  m.comments = [...(m.comments || []), { text:'Completed automatically when the shipment went Active', by: me.name || 'Operations', at }];
  return m;
}
function undoAutoOpenJob(s){
  const m = progress(s).find(x => x.autoCompleted); if (!m) return null;
  const me = OP.me() || {};
  Object.assign(m, { status:'Not Started', completedBy:'', completedById:null, completedAt:null, completedSlaHealth:null, autoCompleted:false });
  m.comments = [...(m.comments || []), { text:'Reopened automatically when the shipment went back to Pending', by: me.name || 'Operations', at: now() }];
  return m;
}
SH.autoOpenJob = autoOpenJob; SH.undoAutoOpenJob = undoAutoOpenJob;
const canStatus = () => { const p = OP.persona && OP.persona(); return p ? ['ops','hoo','ceo'].includes(p.id) || (p.permissions || []).includes('*') : canEdit(); };
SH.canStatus = canStatus;
const NO_STATUS = "Your role can't update shipment status";
/* ---------------- Activation: Ops confirms the service combination ----------------
   The RFQ holds the first combination, but scope can change through pricing and the
   customer conversation (e.g. the accepted quote drops haulage). When Ops moves a job
   from Pending to Active, the status modal shows the combination with a Change button
   (a compact version of the workbook classifier: mode, route, cargo, services). The
   RFQ keeps its own combination; the shipment's confirmed one drives its Booking and
   Post-Booking milestones (applyCombination reads s.serviceConfirmation). */
function serviceBase(s){
  const r = rfqForShipment(s), c = r ? rfqCombination(r, s) : null;
  const route = c ? c.route : shipmentType(s) === 'Export' ? 'export' : shipmentType(s) === 'Import' ? 'import' : 'cross';
  const mode = c ? c.mode : /Air/.test(s.mode) ? 'air' : 'ocean';
  const car = c ? c.car : s.serviceType === 'Ro-Ro';
  const kind = c && c.kind && !['haul','customs'].includes(c.kind) ? c.kind : mode === 'air' ? 'air' : car ? 'roro' : /LCL/i.test(s.serviceType || '') ? 'lcl' : 'fcl';
  return { r, c, route, mode, car, kind };
}
function servicesOfId(id){   // fallback when there is no RFQ: read the services off the workbook id
  if (/-FULL/.test(id)) return { F:true, H:true, C:true };
  if (id === 'VA-OTHER') return { F:false, H:false, C:false };
  const rest = id.split('-').slice(1).filter(x => !/IMPORT|EXPORT|AUTO/.test(x)).join('');
  return { F: /OF|AF/.test(rest) || /^(FS|AI-OF)/.test(id), C: /CBT/.test(rest), H: /H/.test(rest.replace('CBT', '')) };
}
function comboPlan(s, id){
  const c = COMBOS[id]; if (!c) return null;
  const tasks = comboTasks(s, c).filter(t => isProgressStage(t.stage));
  const docs = [...new Set(tasks.flatMap(t => t.documents || []))];
  const people = new Set(tasks.map(t => t.owner));
  return { c, tasks, booking: tasks.filter(t => t.stage === 'Booking').length, post: tasks.filter(t => t.stage === 'Post-Booking').length, docs, people: [...people] };
}
const freightName = (b, v) => v.mode === 'air' ? SVC_NAME.air : v.car ? SVC_NAME.roro : ['fcl','lcl'].includes(b.kind) ? SVC_NAME[b.kind] : 'Ocean Freight';
const svcLabel = (b, v) => [v.F ? freightName(b, v) : '', v.C ? 'Customs Brokerage' : '', v.H ? 'Haulage' : ''].filter(Boolean).join(' + ') || '—';
const comboName = id => COMBOS[id] ? `${COMBOS[id].tier1_product} · ${COMBOS[id].tier2_service_combination}` : '—';
const comboIdOf = v => workbookCode({ mode:v.mode, route:v.route, car: v.mode === 'ocean' && v.car, F:v.F, H:v.H, C:v.C });

/* state for the combination component in the status modal */
function activationState(s){
  const b = serviceBase(s);
  const rfqV = { mode:b.mode, route:b.route, car:b.car, ...(b.c ? { F:b.c.F, H:b.c.H, C:b.c.C } : servicesOfId(s.serviceId)) };
  const rfqId = b.c && COMBOS[b.c.id] ? b.c.id : s.serviceId;
  const prev = s.serviceConfirmation;   // after a reset to Pending, start from what Ops confirmed last time
  return { b, rfqV, rfqId, rfqLabel: b.c ? b.c.label : svcLabel(b, rfqV), v: prev && prev.v ? { ...prev.v } : { ...rfqV }, open:false };
}
function comboHead(st){
  const id = comboIdOf(st.v), ok = (st.v.F || st.v.H || st.v.C) && COMBOS[id];
  return `<label>Service combination${st.b.r ? ` <span class="muted sh-cc-from">· from <a class="link" href="${OP.link('rfq', st.b.r.id)}">${esc(st.b.r.id)}</a></span>` : ''}</label>
    <div class="sh-cc-head"><div class="sh-cc-main">
      <span class="sh-cc-svc">${ok ? esc(svcLabel(st.b, st.v)) : '<span class="red">Select at least one service</span>'}</span></div>
      <button type="button" class="btn btn-outline btn-sm sh-cc-tog" aria-expanded="${st.open}">${OP.icon(st.open ? 'x' : 'edit', 14)}${st.open ? 'Close' : 'Change'}</button></div>`;
}
function comboPick(st){
  if (!st.open) return '';
  const id = comboIdOf(st.v), changed = (st.v.F || st.v.H || st.v.C) && COMBOS[id] && id !== st.rfqId;
  const chip = (row, val, label, on) => `<button type="button" class="sh-cc-chip ${on ? 'on' : ''}" data-row="${row}" data-val="${val}" aria-pressed="${on}">${label}</button>`;
  return `<div class="sh-cc-pick">
      <div class="sh-cc-row"><span>Mode</span>${chip('mode','ocean','Ocean', st.v.mode === 'ocean')}${chip('mode','air','Air', st.v.mode === 'air')}</div>
      <div class="sh-cc-row"><span>Route</span>${chip('route','import','Import into Nigeria', st.v.route === 'import')}${chip('route','export','Export out of Nigeria', st.v.route === 'export')}${chip('route','cross','Cross-trade (neither end Nigeria)', st.v.route === 'cross')}</div>
      ${st.v.mode === 'ocean' ? `<div class="sh-cc-row"><span>Cargo</span>${chip('car','0','General cargo', !st.v.car)}${chip('car','1','Automobile', !!st.v.car)}</div>` : ''}
      <div class="sh-cc-row"><span>Services we provide</span>${chip('F','1','Freight', st.v.F)}${chip('H','1','Haulage', st.v.H)}${chip('C','1','Customs &amp; docs', st.v.C)}</div>
      ${changed ? `<button type="button" class="link sh-cc-reset">Reset to the RFQ combination</button>` : ''}
    </div>`;
}
function bindComboBox(head, pick, st){
  const draw = () => { head.innerHTML = comboHead(st); pick.innerHTML = comboPick(st); };
  const on = e => {
    if (e.target.closest('.sh-cc-tog')){ st.open = !st.open; return draw(); }
    if (e.target.closest('.sh-cc-reset')){ st.v = { ...st.rfqV }; return draw(); }
    const c = e.target.closest('.sh-cc-chip'); if (!c) return;
    const { row, val } = c.dataset;
    if (row === 'mode' || row === 'route') st.v[row] = val; else if (row === 'car') st.v.car = val === '1'; else st.v[row] = !st.v[row];
    draw();
  };
  head.onclick = on; pick.onclick = on;
  draw();
}
function activate(ctx, st, note){
  const s = ctx.s, me = OP.me() || {}, today = OP.fmt.iso(new Date());
  const id = comboIdOf(st.v), P = comboPlan(s, id), changed = id !== st.rfqId, label = svcLabel(st.b, st.v);
  s.serviceConfirmation = { id, label, v:{ ...st.v }, changed, rfqId: st.b.r ? st.b.r.id : null, rfqServiceId: st.rfqId, rfqLabel: st.rfqLabel,
    tasks:P.tasks.length, documents:P.docs.length, people:P.people.length, by: me.name || 'Operations', byId: me.id || null, at: new Date() };
  // the confirmed mode, route and cargo become the shipment's own transport mode and service type
  const v = st.v, newMode = (v.mode === 'air' ? 'Air' : 'Ocean') + (v.route === 'import' ? ' Import' : v.route === 'export' ? ' Export' : ' Freight');
  const newType = v.mode === 'air' ? 'Air Freight' : v.car ? 'Ro-Ro' : ['FCL','LCL','Break Bulk'].includes(s.serviceType) ? s.serviceType : 'FCL';
  if (newMode !== s.mode || newType !== s.serviceType){
    s.serviceConfirmation.previous = { mode: s.mode, serviceType: s.serviceType };
    s.mode = newMode; s.serviceType = newType;
  }
  applyCombination(s);
  s.status = 'Active'; s.startDate = today; s.activatedAt = now();
  if (s.tracking && s.tracking[0] && !s.tracking.some(t => t.done)) Object.assign(s.tracking[0], { done:true, at:now(), auto:true });
  autoOpenJob(s);
  const cn = `Service combination confirmed: ${comboName(id)}${changed ? ` (changed from RFQ: ${st.rfqLabel})` : ''}`;
  s.statusLog.push({ status:'Active', note: [cn, note].filter(Boolean).join(' · '), by: me.name, at: new Date() });
  emitShip(s.id); refreshDetail(ctx);
  OP.notify({ text:`${s.id} (${s.customer}) is now Active · ${COMBOS[id].tier2_service_combination}.`, href: OP.link('shipments', s.id) });
  const n = (x, w) => `${x} ${w}${x === 1 ? '' : 's'}`;
  OP.modal({ size:'sh-success', sticky:true,
    body:`<div class="sh-ok">
      <div class="sh-ok-ico">${OP.icon('check', 30, 2.6)}</div>
      <h3>Shipment has successfully been activated</h3>
      <p class="sh-ok-id">${esc(s.id)} · ${esc(s.customer)}</p>
      <div class="sh-ok-card">
        <div class="sh-ok-t1">${esc(COMBOS[id].tier1_product)}</div>
        <div class="sh-ok-t2">${esc(COMBOS[id].tier2_service_combination)}</div>
        <div class="sh-ok-n">${n(P.tasks.length, 'task')} · ${n(P.docs.length, 'document')} · ${P.people.length} ${P.people.length === 1 ? 'person' : 'people'}</div>
      </div></div>`,
    actions:[{ label:'Done', kind:'primary' }] });
}

const NEXT_STATUS_NOTE = '';
function openStatus(ctx){
  const s = ctx.s;
  if (!canStatus()) return OP.toast(NO_STATUS, 'error');
  const next = NEXT_STATUS[s.status] || [];
  if (!next.length) return OP.toast(`${s.id} is ${s.status} — no further status changes.`, 'error');
  const activating = v => v === 'Active' && s.status === 'Pending';
  const what = v => activating(v) ? NEXT_STATUS_NOTE : v === 'Active' ? `Records today as the start date and completes “${(jobOpenTask(s) || {}).name || 'the job-open task'}” as you. Ops takes over and the booking step’s SLA clock stops.` : v === 'Delivered' ? 'Records today as the actual delivery date.' : v === 'Pending' ? 'Resets the job to Pending: the recorded start date (and delivery date) are hidden and the booking step’s SLA clock starts again.' : 'Stops all work on this job.';
  const st = s.status === 'Pending' ? activationState(s) : null;
  OP.modal({ title:'Update shipment status', sub:`${s.id} is ${s.status}.`, size: st ? 'wide' : '',
    body:`<div class="stack"><div class="sh-st-grid ${st && activating(next[0]) ? 'two' : ''}" id="sh-st-grid">
        <div class="field"><label for="sh-st">New status</label><select class="select" id="sh-st">${OP.options(next, next[0])}</select><span class="hint" id="sh-st-hint" ${what(next[0]) ? '' : 'hidden'}>${what(next[0])}</span></div>
        ${st ? `<div class="field sh-cc" id="sh-cc" ${activating(next[0]) ? '' : 'hidden'}></div>` : ''}</div>
      ${st ? `<div id="sh-cc-pick" ${activating(next[0]) ? '' : 'hidden'}></div>` : ''}
      <div class="field"><label for="sh-st-note">Note (optional)</label><textarea class="textarea" id="sh-st-note" rows="3" placeholder="Add context for this status change…"></textarea></div></div>`,
    onOpen(root){
      const cc = root.querySelector('#sh-cc'), pk = root.querySelector('#sh-cc-pick'); if (cc) bindComboBox(cc, pk, st);
      root.querySelector('#sh-st').onchange = e => { const a = activating(e.target.value), h = root.querySelector('#sh-st-hint'); h.textContent = what(e.target.value); h.hidden = !h.textContent;
        if (cc){ cc.hidden = pk.hidden = !a; root.querySelector('#sh-st-grid').classList.toggle('two', a); } };
    },
    actions:[{ label:'Cancel' }, { label:'Update status', kind:'primary', onClick:(close, root) => {
      const v = root.querySelector('#sh-st').value, note = root.querySelector('#sh-st-note').value.trim();
      if (activating(v)){
        if (!(st.v.F || st.v.H || st.v.C) || !COMBOS[comboIdOf(st.v)]) return OP.toast('Select at least one service', 'error');
        close(); return activate(ctx, st, note);
      }
      const today = OP.fmt.iso(new Date());
      s.status = v;
      if (v === 'Active'){ s.startDate = today; s.activatedAt = now(); if (s.tracking && s.tracking[0] && !s.tracking.some(t => t.done)) Object.assign(s.tracking[0], { done:true, at:now(), auto:true }); autoOpenJob(s); }
      if (v === 'Pending'){
        // keep the old dates on record, but hide them from the table and detail page
        (s.previousDates ||= []).push({ startDate: s.startDate || null, actualDeliveryDate: s.actualDeliveryDate || null, resetAt: new Date(), by: OP.me().name });
        s.startDate = null; s.actualDeliveryDate = null; s.activatedAt = null;
        (s.tracking || []).forEach(t => { if (t.auto) { t.done = false; t.at = null; delete t.auto; } });
        undoAutoOpenJob(s);
      }
      if (v === 'Delivered'){ s.actualDeliveryDate = today; if (!s.startDate) s.startDate = today; }
      s.statusLog.push({ status:v, note, by:OP.me().name, at:new Date() });
      if (v === 'Delivered' && OP.surveys) OP.surveys.onDelivered(s);   // customer survey: once per shipment
      close(); emitShip(s.id); refreshDetail(ctx);
      OP.notify({ text:`${s.id} (${s.customer}) is now ${v}.`, href:OP.link('shipments', s.id) });
      OP.toast(v === 'Active' ? `${s.id} is Active — start date ${dmy(today)}` : v === 'Delivered' ? `${s.id} delivered on ${dmy(today)}` : v === 'Pending' ? `${s.id} is back to Pending — start date cleared` : `Shipment status updated to ${v}`);
    } }] });
}

/* ---------------- Edit ---------------- */
function openEdit(ctx){
  const s = ctx.s;
  const quotes = D.quotes.filter(q => q.companyId === s.companyId || q.id === s.quoteId);
  OP.modal({ title:'Edit Shipment', sub:'Update the core reference details for this job.', size:'wide',
    body:`<div class="form-grid">
      <div class="field"><label>Customer <span class="req">*</span></label><select class="select" name="companyId" required>${OP.options(D.companies.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(c => ({ value:c.id, label:c.name })), s.companyId, 'Select…')}</select></div>
      <div class="field"><label>Quote reference</label><select class="select" name="quoteId">${OP.options(quotes.map(q => ({ value:q.id, label:`${q.id} · ${q.status}` })), s.quoteId || '', 'Not linked')}</select><span class="hint">Linking a quote also links its deal.</span></div>
      <div class="field"><label>Bill of Lading (B/L)</label><input class="input" name="bl" value="${esc(s.bl || '')}"></div>
      <div class="field"><label>Transport mode</label><select class="select" name="mode">${OP.options(TRANSPORT_MODES, s.mode)}</select></div>
      <div class="field"><label>Service type</label><select class="select" name="serviceType">${OP.options(SERVICE_TYPES, s.serviceType)}</select></div>
      <div class="field"><label>Incoterm</label><select class="select" name="incoterm">${OP.options(INCOTERMS, s.incoterm)}</select></div>
      <div class="field"><label>Origin <span class="req">*</span></label><input class="input" name="origin" list="sh-dl-locs" value="${esc(s.origin || '')}" required></div>
      <div class="field"><label>Destination <span class="req">*</span></label><input class="input" name="destination" list="sh-dl-locs" value="${esc(s.destination || '')}" required></div>
      <div class="field"><label>Port of loading</label><input class="input" name="pol" list="sh-dl-ports" value="${esc(portLabel(s.pol))}"></div>
      <div class="field"><label>Port of discharge</label><input class="input" name="pod" list="sh-dl-ports" value="${esc(portLabel(s.pod))}"></div>
      <div class="field"><label>Carrier</label><input class="input" name="carrier" value="${esc(s.carrier || '')}"></div>
      <div class="field"><label>Vessel / flight</label><input class="input" name="vessel" value="${esc(s.vessel || '')}"></div>
      <div class="field"><label>ETD</label><input class="input" type="date" name="etd" value="${esc(s.etd || '')}"></div>
      <div class="field"><label>ETA</label><input class="input" type="date" name="eta" value="${esc(s.eta || '')}"></div>
    </div>${dataLists()}`,
    actions:[{ label:'Cancel' }, { label:'Save Changes', kind:'primary', onClick:(close, root) => {
      if (!OP.validate(root)) return;
      const v = OP.formData(root);
      if (v.etd && v.eta && v.eta < v.etd){ root.querySelector('[name="eta"]').closest('.field').classList.add('err'); return OP.toast('ETA must be on or after ETD', 'error'); }
      const co = OP.company(v.companyId), q = v.quoteId ? OP.quote(v.quoteId) : null;
      Object.assign(s, { companyId:v.companyId, customer:co ? co.name : s.customer, quoteId:q ? q.id : null, dealId:q ? q.dealId : (v.quoteId ? s.dealId : (s.quoteId ? null : s.dealId)),
        bl:v.bl || null, mode:v.mode, serviceType:v.serviceType, incoterm:v.incoterm, origin:v.origin, destination:v.destination, pol:portFromLabel(v.pol), pod:portFromLabel(v.pod),
        carrier:v.carrier || null, vessel:v.vessel || null, etd:v.etd || null, eta:v.eta || null, route:`${cityOf(v.origin)} → ${cityOf(v.destination)}` });
      close(); emitShip(s.id); refreshDetail(ctx); OP.toast('Shipment details saved');
    } }] });
}

/* ---------------- Containers ---------------- */
function openContainer(ctx, cid){
  const s = ctx.s, c = cid ? s.containerList.find(x => x.id === cid) : null;
  OP.modal({ title: c ? 'Edit Container' : 'Add Container', sub:'Single-step entry — no assignment workflow.',
    body:`<div class="form-grid">
      <div class="field full"><label>Container number <span class="req">*</span></label><input class="input" name="number" required placeholder="e.g. OOCU7452209" value="${esc(c ? c.number : '')}"><span class="hint">Four-letter owner code followed by seven digits.</span></div>
      <div class="field"><label>Size</label><select class="select" name="size">${OP.options(CONTAINER_SIZES, c ? c.size : '20ft')}</select></div>
      <div class="field"><label>Type</label><select class="select" name="type">${OP.options(CONTAINER_TYPES, c ? c.type : 'Dry')}</select></div>
      <div class="field"><label>Seal number (optional)</label><input class="input" name="seal" placeholder="e.g. SL-88213" value="${esc(c ? c.seal : '')}"></div>
      <div class="field"><label>Weight (optional)</label><input class="input" name="weight" placeholder="e.g. 18,200 kg" value="${esc(c ? c.weight : '')}"></div>
    </div>`,
    actions:[{ label:'Cancel' }, { label: c ? 'Save Container' : 'Add Container', kind:'primary', onClick:(close, root) => {
      if (!OP.validate(root)) return OP.toast('Container number is required', 'error');
      const v = OP.formData(root); v.number = v.number.toUpperCase().replace(/\s+/g, '');
      if (!/^[A-Z]{4}\d{6,7}$/.test(v.number)){ root.querySelector('[name="number"]').closest('.field').classList.add('err'); return OP.toast('Use four letters and seven digits, e.g. OOCU7452209', 'error'); }
      if (s.containerList.some(x => x.number === v.number && x !== c)){ root.querySelector('[name="number"]').closest('.field').classList.add('err'); return OP.toast(`${v.number} is already on this shipment`, 'error'); }
      if (c) Object.assign(c, v); else s.containerList.push(Object.assign({ id:makeId('cnt') }, v));
      if (/Ocean/.test(s.mode)) s.containers = containerSummary(s.containerList);
      close(); emitShip(s.id); drawPane(ctx); OP.toast(c ? 'Container updated' : 'Container added');
    } }] });
}

/* ==========================================================================
   Register
   ========================================================================== */
OP.register('shipments', {
  title:'Shipments', icon:'ship',
  render(el, parts){
    const root = OP.h('<div class="sh-root"></div>'); el.append(root);
    if (!OP.can('shipments.view')){ root.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('lock', 24)}</div><h3>No access to Shipments</h3><p>Your role can't view shipments. Ask an admin to add the Shipments permission.</p></div>`; return; }
    if (parts[0]) renderDetail(root, parts[0], parts[1]); else renderList(root);
  },
});
})();
