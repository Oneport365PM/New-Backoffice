/* ==========================================================================
   Rates — carrier rate sheets (ocean FCL/LCL, air, haulage, other charges)
   Seeds OP.data.rates (contract in AGENT_BRIEF.md). Prefix: rt-
   ========================================================================== */
(function(){
const D = OP.data;
const esc = OP.esc;

/* ---------- reference data ---------- */
// kind: sea | air | town ; ng = Nigerian location
const LOC = {};
const addLoc = (kind, code, name, country) => LOC[code] = { code, name, country, kind };
[['NGAPP','Apapa','Nigeria'],['NGTIN','Tin Can Island','Nigeria'],['NGLOS','Lagos','Nigeria'],['NGONN','Onne','Nigeria'],
 ['BEANR','Antwerp','Belgium'],['ESBCN','Barcelona','Spain'],['ESVLC','Valencia','Spain'],['CIABJ','Abidjan',"Côte d'Ivoire"],
 ['CNSHA','Shanghai','China'],['CNNGB','Ningbo','China'],['CNYTN','Yantian','China'],['DEHAM','Hamburg','Germany'],
 ['NLRTM','Rotterdam','Netherlands'],['DKAAR','Aarhus','Denmark'],['AEJEA','Jebel Ali','UAE'],['INNSA','Nhava Sheva','India'],
 ['TRMER','Mersin','Turkey'],['USBAL','Baltimore','USA'],['USHOU','Houston','USA'],['GBFXT','Felixstowe','UK'],
 ['TGLFW','Lomé','Togo'],['GHTEM','Tema','Ghana'],['SGSIN','Singapore','Singapore']].forEach(a => addLoc('sea', ...a));
[['LOS','Lagos (Murtala Muhammed)','Nigeria'],['ABV','Abuja','Nigeria'],['PHC','Port Harcourt','Nigeria'],['KAN','Kano','Nigeria'],
 ['LHR','London Heathrow','UK'],['CDG','Paris Charles de Gaulle','France'],['AMS','Amsterdam Schiphol','Netherlands'],['DXB','Dubai','UAE'],
 ['FRA','Frankfurt','Germany'],['PVG','Shanghai Pudong','China'],['JFK','New York JFK','USA'],['ABZ','Aberdeen','UK'],
 ['IST','Istanbul','Turkey'],['ADD','Addis Ababa','Ethiopia'],['DOH','Doha','Qatar']].forEach(a => addLoc('air', ...a));
[['IKEJA','Ikeja'],['AGBARA','Agbara'],['OTA','Ota'],['SAGAMU','Sagamu'],['IBADAN','Ibadan'],['ABUJA','Abuja'],['KANO','Kano'],
 ['ONITSHA','Onitsha'],['ABA','Aba'],['TRANSAMADI','Trans-Amadi, Port Harcourt']].forEach(a => addLoc('town', a[0], a[1], 'Nigeria'));
const isNg = c => LOC[c]?.country === 'Nigeria';
const locObj = c => { const l = LOC[c]; return l ? { code:l.code, name:l.name, country:l.country } : null; };
const findLoc = (s, kinds) => { s = String(s||'').trim().toUpperCase(); if (!s) return null;
  return Object.values(LOC).find(l => kinds.includes(l.kind) && (l.code === s || l.name.toUpperCase() === s)) || null; };
const locsOf = (kinds, ngOnly) => Object.values(LOC).filter(l => kinds.includes(l.kind) && (!ngOnly || l.country === 'Nigeria'));

// carriers / airlines / hauliers / providers — logo = coloured initials square (brand-ish colours, no images)
const CARRIERS = [
  { name:'Maersk', code:'MAEU', ini:'MK', bg:'#42b0d5', fg:'#fff', kind:'sea' },
  { name:'MSC', code:'MSCU', ini:'MSC', bg:'#1d1d1b', fg:'#f4e4a6', kind:'sea' },
  { name:'CMA CGM', code:'CMDU', ini:'CMA', bg:'#e2231a', fg:'#fff', kind:'sea' },
  { name:'Cosco', code:'COSU', ini:'CO', bg:'#1d4f91', fg:'#fff', kind:'sea' },
  { name:'Hapag-Lloyd', code:'HLCU', ini:'HL', bg:'#f26522', fg:'#fff', kind:'sea' },
  { name:'ONE', code:'ONEY', ini:'ONE', bg:'#c3006b', fg:'#fff', kind:'sea' },
  { name:'Grimaldi', code:'GRIM', ini:'GR', bg:'#f2c200', fg:'#14325c', kind:'sea' },
  { name:'Emirates SkyCargo', code:'EK', ini:'EK', bg:'#c8102e', fg:'#fff', kind:'air' },
  { name:'KLM Cargo', code:'KL', ini:'KL', bg:'#00a1de', fg:'#fff', kind:'air' },
  { name:'Air France Cargo', code:'AF', ini:'AF', bg:'#002157', fg:'#fff', kind:'air' },
  { name:'Turkish Cargo', code:'TK', ini:'TK', bg:'#c70a0c', fg:'#fff', kind:'air' },
  { name:'Qatar Airways Cargo', code:'QR', ini:'QR', bg:'#5c0632', fg:'#fff', kind:'air' },
  { name:'Ethiopian Cargo', code:'ET', ini:'ET', bg:'#0b7a3b', fg:'#ffd200', kind:'air' },
  { name:'OnePort Haulage', code:'OPH', ini:'OP', bg:'var(--rail)', fg:'var(--lime)', kind:'truck' },
  { name:'Lagoon Trucking', code:'LGT', ini:'LT', bg:'var(--info)', fg:'#fff', kind:'truck' },
  { name:'Sahel Freightways', code:'SHF', ini:'SF', bg:'var(--gold-ink)', fg:'#fff', kind:'truck' },
  { name:'Eko Haulage', code:'EKH', ini:'EH', bg:'var(--ink-2)', fg:'#fff', kind:'truck' },
  { name:'OnePort 365', code:'OP365', ini:'OP', bg:'var(--lime)', fg:'var(--rail)', kind:'provider' },
  { name:'Apapa Terminal', code:'APT', ini:'AT', bg:'var(--ink-2)', fg:'#fff', kind:'provider' },
  { name:'Lagos Airport Handling', code:'LAH', ini:'LA', bg:'var(--info)', fg:'#fff', kind:'provider' },
];
const carrierBy = n => CARRIERS.find(c => c.name === n || c.code === n) || { name:n, code:String(n||'').slice(0,4).toUpperCase(), ini:OP.fmt.initials(n)||'?', bg:'var(--muted)', fg:'#fff' };
const carriersFor = mode => { const k = mode === 'air' ? ['air'] : mode === 'ocean' ? ['sea'] : mode === 'other' ? ['sea','air','provider'] : ['truck']; return CARRIERS.filter(c => k.includes(c.kind)); };
const logo = (name, sz='') => { const c = carrierBy(name); return `<span class="rt-logo ${sz}" style="background:${c.bg};color:${c.fg}" aria-hidden="true">${esc(c.ini)}</span>`; };

const MODES = [
  { key:'ocean', label:'Ocean Freight', icon:'ship', slug:'ocean' },
  { key:'air', label:'Air Freight', icon:'plane', slug:'air' },
  { key:'exportHaulage', label:'Export Haulage', icon:'truck', slug:'export-haulage' },
  { key:'importHaulage', label:'Import Haulage', icon:'truckIn', slug:'import-haulage' },
  { key:'other', label:'Other Charges', icon:'charges', slug:'other' },
];
const modeBy = k => MODES.find(m => m.key === k || m.slug === k);
const CLASSES = { ocean:['FAK','Hazardous','Reefer','Out of gauge'], air:['General','Perishable','Dangerous goods','Valuable'], exportHaulage:['Dry','Reefer','Hazardous'], importHaulage:['Dry','Reefer','Hazardous'], other:['General'] };
const BASES = ['Per container','Per BL','Per shipment','Per kg','Per AWB','Per container per day','Per CBM','% of cargo value'];
const APPLIES = ['Ocean import','Ocean export','Air import','Air export','Haulage','All shipments'];
const FX = { USD:1, EUR:1.08, NGN:1/1550 };

/* ---------- seed OP.data.rates (top-level, before boot) ---------- */
let seed = 365;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
const between = (a, b, step=1) => Math.round((a + rnd() * (b - a)) / step) * step;
const addDays = (iso, n) => { const d = OP.fmt.toDate(iso); d.setDate(d.getDate() + n); return OP.fmt.iso(d); };
const T = OP.fmt.iso(OP.TODAY);
const UPLOADERS = ['u-ea','u-se','u-ea','u-se','u-fu'];
let seq = 1;
const nid = (mode) => 'RT-' + { ocean:'OC', air:'AF', exportHaulage:'EH', importHaulage:'IH', other:'OT' }[mode] + '-' + String(seq++).padStart(4, '0');
// validity pattern: mostly active, some expired, a few expiring inside 7 days
function validity(i, expiredEvery, soonIdx){
  let to;
  if (soonIdx.includes(i)) to = addDays(T, [2, 4, 6, 3][soonIdx.indexOf(i) % 4]);
  else if (i % expiredEvery === expiredEvery - 1) to = addDays(T, -between(4, 70));
  else to = pick(['2026-12-15','2026-12-31','2027-01-15','2027-01-30','2027-02-28','2027-03-31','2026-12-20']);
  const from = addDays(to, -pick([30, 45, 60, 90]));
  return { validFrom: from, validTo: to };
}
function mk(mode, o){
  const up = o.uploadedBy || pick(UPLOADERS);
  const at = o.uploadedAt || (addDays(o.validFrom, -between(1, 6)) + 'T' + String(between(8, 17)).padStart(2, '0') + ':' + pick(['05','20','35','50']));
  const c = carrierBy(o.carrier);
  return Object.assign({ id:nid(mode), mode, load:null, carrierCode:c.code, type:'Spot', cls:'FAK', currency:'USD', transitDays:null, freeDays:null,
    uploadedBy:up, uploadedAt:at, source:'Upload', sheet:o.sheet || null,
    history:[{ at, by:up, action: o.sheet ? `Uploaded from ${o.sheet}` : 'Created rate' }] }, o);
}
const R = [];
// --- Ocean FCL (32) ---
const IMPORT_LANES = ['BEANR','ESBCN','CIABJ','ESVLC','CNSHA','CNNGB','CNYTN','DEHAM','NLRTM','DKAAR','AEJEA','INNSA','TRMER','USBAL','GBFXT','SGSIN'];
const EXPORT_LANES = ['BEANR','NLRTM','CIABJ','AEJEA','USHOU','GHTEM','TGLFW'];
const NGP = ['NGAPP','NGTIN','NGLOS','NGONN'];
const SEA_CARRIERS = CARRIERS.filter(c => c.kind === 'sea').map(c => c.name);
// first rows mirror the live Backoffice
R.push(mk('ocean', { load:'FCL', carrier:'Maersk', origin:locObj('NGAPP'), destination:locObj('BEANR'), prices:{'20':2000,'40':4000,'40HC':3000}, transitDays:5, freeDays:2, validFrom:'2026-11-01', validTo:'2026-11-30', sheet:'Maersk_Nov_export.csv' }));
R.push(mk('ocean', { load:'FCL', carrier:'MSC', origin:locObj('ESBCN'), destination:locObj('NGAPP'), prices:{'20':2000,'40':3500,'40HC':4000}, transitDays:10, freeDays:0, validFrom:'2026-11-01', validTo:'2026-12-31', sheet:'MSC_Q4_WAF.csv' }));
R.push(mk('ocean', { load:'FCL', carrier:'Cosco', currency:'NGN', origin:locObj('CIABJ'), destination:locObj('NGLOS'), prices:{'20':2850000,'40':4960000,'40HC':5270000}, transitDays:40, freeDays:14, validFrom:'2026-12-01', validTo:'2027-01-30' }));
R.push(mk('ocean', { load:'FCL', carrier:'CMA CGM', origin:locObj('ESBCN'), destination:locObj('NGAPP'), prices:{'20':1300,'40':2500,'40HC':2550}, transitDays:5, freeDays:0, validFrom:'2026-09-24', validTo:'2026-10-24' }));
R.push(mk('ocean', { load:'FCL', carrier:'Maersk', origin:locObj('NGLOS'), destination:locObj('CIABJ'), prices:{'20':1010,'40':1515,'40HC':1630}, transitDays:30, freeDays:8, validFrom:'2026-09-01', validTo:'2026-10-01' }));
for (let i = 0; i < 27; i++){
  const exp = i % 5 === 2;
  const far = exp ? pick(EXPORT_LANES) : pick(IMPORT_LANES), ng = pick(NGP);
  const carrier = SEA_CARRIERS[i % SEA_CARRIERS.length];
  const asia = /^(CN|IN|SG)/.test(far);
  const p20 = between(asia ? 2200 : 1100, asia ? 3600 : 2400, 50);
  const ngn = i % 9 === 4;
  const k = ngn ? 1550 : 1, r50 = v => Math.round(v * k / (ngn ? 10000 : 50)) * (ngn ? 10000 : 50);
  const cls = i % 11 === 6 ? 'Hazardous' : i % 13 === 7 ? 'Reefer' : 'FAK';
  const mult = cls === 'Hazardous' ? 1.35 : cls === 'Reefer' ? 1.6 : 1;
  R.push(mk('ocean', Object.assign({ load:'FCL', carrier, currency: ngn ? 'NGN' : 'USD', type: i % 4 === 1 ? 'Contract' : 'Spot', cls,
    origin: locObj(exp ? ng : far), destination: locObj(exp ? far : ng),
    prices:{ '20': r50(p20 * mult), '40': r50(p20 * 1.62 * mult), '40HC': r50(p20 * 1.7 * mult) },
    transitDays: asia ? between(32, 45) : between(9, 26), freeDays: pick([0, 7, 10, 14, 21]) }, validity(i, 7, [3, 10]))));
}
// --- Ocean LCL (8) ---
for (let i = 0; i < 8; i++){
  const far = pick(['CNSHA','CNNGB','DEHAM','NLRTM','GBFXT','AEJEA','INNSA']);
  R.push(mk('ocean', Object.assign({ load:'LCL', carrier: pick(['Maersk','MSC','CMA CGM','Hapag-Lloyd']), type: i % 3 ? 'Spot' : 'Contract', cls:'FAK',
    origin:locObj(far), destination:locObj(pick(['NGAPP','NGTIN'])), prices:{ perCbm: between(55, 140, 5), min: pick([1, 2]) * between(60, 140, 5) },
    transitDays: between(28, 48), freeDays: pick([5, 7, 10]) }, validity(i, 6, []))));
}
// --- Air (15) ---
const AIR_CARRIERS = CARRIERS.filter(c => c.kind === 'air').map(c => c.name);
const AIR_FAR = ['LHR','CDG','AMS','DXB','FRA','PVG','JFK','ABZ','IST','ADD','DOH'];
for (let i = 0; i < 15; i++){
  const exp = i % 3 === 0, far = pick(AIR_FAR), ng = pick(['LOS','LOS','ABV','PHC','KAN']);
  const cls = i % 5 === 3 ? 'Perishable' : i % 7 === 5 ? 'Dangerous goods' : 'General';
  R.push(mk('air', Object.assign({ load:null, carrier: AIR_CARRIERS[i % AIR_CARRIERS.length], type: i % 4 === 2 ? 'Contract' : 'Spot', cls,
    origin:locObj(exp ? ng : far), destination:locObj(exp ? far : ng), prices:{ perKg: +(between(22, 68) / 10).toFixed(2), min: between(75, 180, 5) },
    transitDays: between(1, 4), freeDays: pick([1, 2, 3]) }, validity(i, 6, [7]))));
}
// --- Export haulage (10): town -> port ---
const TOWNS = locsOf(['town']).map(l => l.code), TRUCKS = CARRIERS.filter(c => c.kind === 'truck').map(c => c.name);
const haulPrice = (town) => { const far = ['ABUJA','KANO','ONITSHA','ABA'].includes(town); const b = far ? between(1100000, 1800000, 25000) : between(280000, 650000, 25000); return { '20': b, '40': Math.round(b * 1.35 / 25000) * 25000 }; };
for (let i = 0; i < 10; i++){
  const town = TOWNS[i % TOWNS.length];
  R.push(mk('exportHaulage', Object.assign({ carrier: TRUCKS[i % TRUCKS.length], currency:'NGN', type: i % 3 ? 'Spot' : 'Contract', cls: i === 6 ? 'Reefer' : 'Dry',
    origin:locObj(town), destination:locObj(town === 'TRANSAMADI' || town === 'ABA' ? 'NGONN' : pick(['NGAPP','NGTIN'])), prices: haulPrice(town),
    transitDays: ['ABUJA','KANO'].includes(town) ? between(3, 5) : between(1, 2), freeDays: pick([1, 2]) }, validity(i, 5, []))));
}
// --- Import haulage (12): port -> town ---
for (let i = 0; i < 12; i++){
  const town = TOWNS[(i * 3) % TOWNS.length];
  R.push(mk('importHaulage', Object.assign({ carrier: TRUCKS[(i + 1) % TRUCKS.length], currency: i === 5 ? 'USD' : 'NGN', type: i % 4 ? 'Spot' : 'Contract', cls: i === 8 ? 'Hazardous' : 'Dry',
    origin:locObj(town === 'TRANSAMADI' || town === 'ABA' ? 'NGONN' : pick(['NGAPP','NGTIN','NGLOS'])), destination:locObj(town),
    prices: i === 5 ? { '20': 420, '40': 560 } : haulPrice(town), transitDays: ['ABUJA','KANO'].includes(town) ? between(3, 6) : between(1, 2), freeDays: pick([1, 2, 3]) }, validity(i, 6, [9]))));
}
// --- Other charges (20) ---
[
  ['Terminal handling (THC)','Apapa Terminal','NGAPP','Per container','Ocean import','NGN',185000],
  ['Documentation fee','Maersk','NGAPP','Per BL','Ocean import','USD',85],
  ['Delivery order fee','MSC','NGTIN','Per BL','Ocean import','NGN',45000],
  ['Container deposit','CMA CGM','NGAPP','Per container','Ocean import','NGN',500000],
  ['Customs clearance','OnePort 365','NGAPP','Per BL','Ocean import','NGN',250000],
  ['NAFDAC permit','OnePort 365','NGAPP','Per container','Ocean import','NGN',30000],
  ['SON inspection','OnePort 365','NGTIN','Per shipment','Ocean import','NGN',120000],
  ['NPA port charges','Apapa Terminal','NGAPP','Per container','All shipments','NGN',95000],
  ['Seal fee','Hapag-Lloyd','NGONN','Per container','Ocean export','USD',15],
  ['Demurrage','Maersk','NGAPP','Per container per day','Ocean import','USD',50],
  ['Storage','Apapa Terminal','NGAPP','Per container per day','Ocean import','NGN',8500],
  ['Airport handling','Lagos Airport Handling','LOS','Per kg','Air import','NGN',120],
  ['Security screening','Lagos Airport Handling','LOS','Per shipment','Air export','USD',35],
  ['AWB fee','Emirates SkyCargo','LOS','Per AWB','Air export','USD',45],
  ['Fumigation','OnePort 365','NGAPP','Per container','Ocean export','NGN',65000],
  ['Cargo insurance','OnePort 365','NGLOS','% of cargo value','All shipments','USD',0.35],
  ['Courier of documents','OnePort 365','NGLOS','Per shipment','All shipments','USD',60],
  ['CTN / ECTN certificate','OnePort 365','NGAPP','Per BL','Ocean export','USD',150],
  ['Agency fee','OnePort 365','NGONN','Per shipment','All shipments','NGN',75000],
  ['Late documentation fee','ONE','NGTIN','Per BL','Ocean export','USD',100],
].forEach((c, i) => {
  R.push(mk('other', Object.assign({ chargeName:c[0], carrier:c[1], origin:locObj(c[2]), destination:locObj(c[2]), currency:c[5], appliesTo:c[4], cls:'General',
    type: i % 3 ? 'Contract' : 'Spot', prices:{ amount:c[6], basis:c[3] } }, validity(i, 8, [12]))));
});
D.rates = (D.rates || []).concat(R);
D.auditLog = D.auditLog || [];

/* ---------- helpers ---------- */
const canUp = () => OP.can('rates.upload');
const canExp = () => OP.can('rates.export');
const days = r => OP.fmt.daysFromToday(r.validTo);
const statusOf = r => { const d = days(r); return d < 0 ? 'expired' : d <= 7 ? 'soon' : 'active'; };
const statusChip = r => { const s = statusOf(r), d = days(r);
  return s === 'expired' ? OP.chip('Expired', 'red') : s === 'soon' ? OP.chip(d === 0 ? 'Expires today' : `Expires in ${d}d`, 'gold', 'clock') : OP.chip('Active', 'green'); };
const money = (n, cur) => OP.fmt.money(n, cur);
const amountStr = r => r.prices.basis === '% of cargo value' ? r.prices.amount + '%' : money(r.prices.amount, r.currency);
const portCell = l => l ? `<div class="rt-port"><b>${esc(l.code)}</b><span>${esc(l.kind === 'town' || !LOC[l.code] || LOC[l.code].kind === 'town' ? l.country : l.country)}</span></div>` : '—';
const placeCell = l => l ? `<div class="rt-port"><b>${esc(l.name)}</b><span>${esc(l.country)}</span></div>` : '—';
const route = r => r.mode === 'other' ? (r.origin?.name || '') : `${r.origin?.code} → ${r.destination?.code}`;
const usd = (n, cur) => n == null ? -1 : n * (FX[cur] || 1);
const meName = () => OP.me()?.name || 'Someone';
const blocked = (what) => OP.toast(`Your role can't ${what}`, 'error');
function audit(action, target, detail){
  D.auditLog.unshift({ id: OP.uid('al'), at: nowStamp(), actorId: D.currentUserId, category:'Rates', action, targetType:'rate', targetId:null, targetLabel:target, detail: detail || '' });
}
const nowStamp = () => { const n = new Date(); return T + 'T' + String(n.getHours()).padStart(2,'0') + ':' + String(n.getMinutes()).padStart(2,'0'); };
const hist = (r, action) => (r.history ||= []).unshift({ at: nowStamp(), by: D.currentUserId, action });

/* ---------- columns per tab ---------- */
const C = {
  carrier: (label='Carrier') => ({ k:'carrier', label, v:r => r.carrier, html:r => `<div class="rt-carrier">${logo(r.carrier)}<span>${esc(r.carrier)}</span></div>` }),
  origin: (label='Origin Port', place) => ({ k:'origin', label, v:r => place ? r.origin?.name : r.origin?.code, html:r => (place ? placeCell : portCell)(r.origin) }),
  dest: (label='Destination Port', place) => ({ k:'destination', label, v:r => place ? r.destination?.name : r.destination?.code, html:r => (place ? placeCell : portCell)(r.destination) }),
  type: () => ({ k:'type', label:'Type', v:r => r.type, html:r => `<span class="chip ${r.type === 'Spot' ? 'chip-gold' : 'chip-green'} rt-type">${esc(r.type)}</span>` }),
  cls: () => ({ k:'cls', label:'Class', v:r => r.cls, html:r => `<span class="chip chip-grey chip-sq rt-cls">${esc(r.cls)}</span>` }),
  price: (key, label) => ({ k:'p' + key, label, v:r => usd(r.prices[key], r.currency), html:r => r.prices[key] == null ? '—' : `<span class="rt-price">${money(r.prices[key], r.currency)}</span>` }),
  transit: () => ({ k:'transitDays', label:'Transit Time', v:r => r.transitDays ?? -1, html:r => r.transitDays == null ? '—' : `<span class="ink2">${r.transitDays}d</span>` }),
  free: (label='Free Days') => ({ k:'freeDays', label, v:r => r.freeDays ?? -1, html:r => r.freeDays == null ? '—' : `<span class="ink2">${r.freeDays}d</span>` }),
  validity: () => ({ k:'validTo', label:'Validity', v:r => r.validTo, html:r => { const s = statusOf(r);
    return `<span class="rt-valid ${s}">${OP.fmt.dateLong(r.validTo)}</span>${s === 'soon' ? `<div class="rt-soon">${days(r) === 0 ? 'Expires today' : `${days(r)}d left`}</div>` : ''}`; } }),
};
function columns(){
  const m = S.tab;
  if (m === 'ocean' && S.load === 'LCL') return [C.carrier(), C.origin(), C.dest(), C.type(), C.cls(), C.price('perCbm', 'Per CBM'), C.price('min', 'Minimum'), C.transit(), C.free(), C.validity()];
  if (m === 'ocean') return [C.carrier(), C.origin(), C.dest(), C.type(), C.cls(), C.price('20', "20'"), C.price('40', "40'"), C.price('40HC', '40HC'), C.transit(), C.free(), C.validity()];
  if (m === 'air') return [C.carrier('Airline'), C.origin('Origin Airport'), C.dest('Destination Airport'), C.type(), C.cls(), C.price('perKg', 'Per kg'), C.price('min', 'Minimum'), C.transit(), C.validity()];
  if (m === 'exportHaulage') return [C.carrier('Haulier'), C.origin('Pickup Town', true), C.dest('Port'), C.type(), C.cls(), C.price('20', "20' truck"), C.price('40', "40' truck"), C.transit(), C.free('Free Days'), C.validity()];
  if (m === 'importHaulage') return [C.carrier('Haulier'), C.origin('Port'), C.dest('Delivery Town', true), C.type(), C.cls(), C.price('20', "20' truck"), C.price('40', "40' truck"), C.transit(), C.free('Free Days'), C.validity()];
  return [
    { k:'chargeName', label:'Charge', v:r => r.chargeName, html:r => `<span class="rt-charge">${esc(r.chargeName)}</span>` },
    C.carrier('Provider'),
    { k:'origin', label:'Location', v:r => r.origin?.code, html:r => portCell(r.origin) },
    { k:'basis', label:'Basis', v:r => r.prices.basis, html:r => `<span class="ink2">${esc(r.prices.basis)}</span>` },
    { k:'amount', label:'Amount', v:r => usd(r.prices.amount, r.currency), html:r => `<span class="rt-price">${amountStr(r)}</span>` },
    { k:'appliesTo', label:'Applies To', v:r => r.appliesTo, html:r => `<span class="chip chip-grey chip-sq rt-cls">${esc(r.appliesTo)}</span>` },
    C.type(), C.validity(),
  ];
}

/* ---------- view state ---------- */
const S = { tab:'ocean', load:'FCL', q:'', carrier:'', type:'', validity:'', sort:null, page:1, per:10, bannerOff:false };
const inTab = (r, tab=S.tab) => r.mode === tab;
function rows(){
  const q = S.q.toLowerCase();
  let list = D.rates.filter(r => inTab(r) && (S.tab !== 'ocean' || r.load === S.load));
  if (S.carrier) list = list.filter(r => r.carrier === S.carrier);
  if (S.type) list = list.filter(r => r.type === S.type);
  if (S.validity) list = list.filter(r => statusOf(r) === S.validity || (S.validity === 'active' && statusOf(r) === 'soon'));
  if (q) list = list.filter(r => [r.carrier, r.carrierCode, r.origin?.code, r.origin?.name, r.origin?.country, r.destination?.code, r.destination?.name, r.destination?.country, r.cls, r.type, r.chargeName, r.appliesTo, r.id]
    .some(x => String(x || '').toLowerCase().includes(q)));
  if (S.sort){
    const col = columns().find(c => c.k === S.sort.k);
    if (col) list.sort((a, b) => { const x = col.v(a), y = col.v(b); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? '')); return S.sort.dir * c; });
  } else {
    // live default: valid rates first (soonest expiry on top), expired at the bottom
    list.sort((a, b) => { const ea = days(a) < 0, eb = days(b) < 0; if (ea !== eb) return ea ? 1 : -1; return ea ? b.validTo.localeCompare(a.validTo) : a.validTo.localeCompare(b.validTo); });
  }
  return list;
}

/* ---------- page ---------- */
let root;
function render(el, parts){
  root = el;
  if (parts[0] && modeBy(parts[0])) { const m = modeBy(parts[0]).key; if (m !== S.tab) resetFilters(m); }
  el.classList.add('rt-page');
  el.innerHTML = `
    <div class="rt-actions">
      <button class="btn btn-outline" id="rt-export" ${canExp() ? '' : 'aria-disabled="true" title="Your role can\'t export rates"'}>${OP.icon('download', 18)}Export Rates</button>
      <button class="btn btn-primary" id="rt-upload" ${canUp() ? '' : 'aria-disabled="true" title="Your role can\'t upload rates"'}>${OP.icon('upload', 18)}Upload rates</button>
    </div>
    <div id="rt-banner"></div>
    <div class="tabs-card rt-tabs"><div class="tabs" role="tablist" id="rt-tabs"></div></div>
    <div class="toolbar rt-toolbar" id="rt-toolbar"></div>
    <div class="table-wrap rt-table" id="rt-table"></div>`;
  el.querySelector('#rt-export').onclick = () => canExp() ? exportModal() : blocked('export rates');
  el.querySelector('#rt-upload').onclick = () => canUp() ? uploadModal() : blocked('upload rates');
  drawAll();
}
function resetFilters(tab){ Object.assign(S, { tab, carrier:'', type:'', q:'', sort:null, page:1, validity: S.validity === 'soon' ? 'soon' : '' }); }
function drawAll(){ drawBanner(); drawTabs(); drawToolbar(); drawTable(); }
function drawBanner(){
  const b = root.querySelector('#rt-banner');
  const soon = D.rates.filter(r => statusOf(r) === 'soon');
  if (!soon.length || S.bannerOff){ b.innerHTML = ''; return; }
  const by = MODES.map(m => [m, soon.filter(r => r.mode === m.key).length]).filter(x => x[1]);
  b.innerHTML = `<div class="rt-banner" role="status">
    <span class="rt-banner-ico">${OP.icon('clock', 18)}</span>
    <div class="rt-banner-text"><b>${soon.length} rate${soon.length > 1 ? 's' : ''} expire in the next 7 days.</b>
      <span>${by.map(([m, n]) => `${n} ${m.label}`).join(' · ')}. Renew them before they're used in quotes.</span></div>
    <button class="btn btn-dark btn-sm" id="rt-review">Review expiring</button>
    <button class="op-x" id="rt-banner-x" aria-label="Dismiss">${OP.icon('x', 16)}</button></div>`;
  b.querySelector('#rt-review').onclick = () => { const first = by[0][0].key; resetFilters(first); S.validity = 'soon';
    if (first === 'ocean') S.load = soon.find(r => r.mode === 'ocean').load; drawAll(); };
  b.querySelector('#rt-banner-x').onclick = () => { S.bannerOff = true; drawBanner(); };
}
function drawTabs(){
  const t = root.querySelector('#rt-tabs');
  t.innerHTML = MODES.map(m => `<button class="tab ${S.tab === m.key ? 'on' : ''}" role="tab" aria-selected="${S.tab === m.key}" data-m="${m.key}">${OP.icon(m.icon, 17)}${m.label} <span class="count">(${D.rates.filter(r => r.mode === m.key).length})</span></button>`).join('');
  OP.qsa('.tab', t).forEach(b => b.onclick = () => { if (b.dataset.m === S.tab) return; resetFilters(b.dataset.m); S.validity = ''; drawAll(); });
}
function drawToolbar(){
  const tb = root.querySelector('#rt-toolbar');
  const carriers = [...new Set(D.rates.filter(r => inTab(r)).map(r => r.carrier))].sort();
  const noun = { ocean:'carriers', air:'airlines', exportHaulage:'hauliers', importHaulage:'hauliers', other:'providers' }[S.tab];
  tb.innerHTML = `
    ${S.tab === 'ocean' ? `<div class="seg light" role="group" aria-label="Load type"><button data-l="FCL" class="${S.load === 'FCL' ? 'on' : ''}">FCL</button><button data-l="LCL" class="${S.load === 'LCL' ? 'on' : ''}">LCL</button></div>` : ''}
    <label class="search">${OP.icon('search', 18)}<input class="input" id="rt-q" placeholder="Search rates..." value="${esc(S.q)}" aria-label="Search rates"></label>
    <select class="select" id="rt-carrier" aria-label="Carrier">${OP.options(carriers, S.carrier, 'All ' + noun)}</select>
    <select class="select" id="rt-type" aria-label="Rate type">${OP.options(['Spot', 'Contract'], S.type, 'All rate types')}</select>
    <select class="select" id="rt-valid" aria-label="Validity">${OP.options([{value:'active',label:'Valid'},{value:'soon',label:'Expiring in 7 days'},{value:'expired',label:'Expired'}], S.validity, 'Any validity')}</select>`;
  OP.qsa('.seg button', tb).forEach(b => b.onclick = () => { S.load = b.dataset.l; S.page = 1; S.sort = null; drawToolbar(); drawTable(); });
  const q = tb.querySelector('#rt-q');
  q.oninput = OP.debounce(() => { S.q = q.value.trim(); S.page = 1; drawTable(); }, 140);
  tb.querySelector('#rt-carrier').onchange = e => { S.carrier = e.target.value; S.page = 1; drawTable(); };
  tb.querySelector('#rt-type').onchange = e => { S.type = e.target.value; S.page = 1; drawTable(); };
  tb.querySelector('#rt-valid').onchange = e => { S.validity = e.target.value; S.page = 1; drawTable(); };
}
function drawTable(){
  const wrap = root.querySelector('#rt-table');
  const cols = columns(), list = rows();
  const pages = Math.max(1, Math.ceil(list.length / S.per));
  S.page = Math.min(S.page, pages);
  const slice = list.slice((S.page - 1) * S.per, S.page * S.per);
  const any = D.rates.some(r => inTab(r));
  const sortIco = c => S.sort?.k === c.k ? `<span class="rt-sort on">${OP.icon(S.sort.dir > 0 ? 'chevDown' : 'chevDown', 13, 2.2)}</span>` : `<span class="rt-sort">${OP.icon('chevDown', 13, 2)}</span>`;
  wrap.innerHTML = `<table class="tbl rt-tbl"><thead><tr>${cols.map(c => `<th aria-sort="${S.sort?.k === c.k ? (S.sort.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button class="rt-th ${S.sort?.k === c.k ? 'on' : ''} ${S.sort?.k === c.k && S.sort.dir < 0 ? 'desc' : ''}" data-k="${c.k}">${esc(c.label)}${sortIco(c)}</button></th>`).join('')}</tr></thead>
    <tbody>${slice.map(r => `<tr class="click ${statusOf(r) === 'expired' ? 'expired' : ''}" data-id="${r.id}" tabindex="0">${cols.map(c => `<td>${c.html(r)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${!list.length ? `<div class="empty"><div class="e-ico">${OP.icon(modeBy(S.tab).icon, 24)}</div><h3>${any ? 'No rates match these filters' : 'No ' + modeBy(S.tab).label.toLowerCase() + ' rates yet'}</h3>
      <p>${any ? 'Try a different search, carrier or validity.' : 'Upload a rate sheet to start quoting from it.'}</p>
      ${any ? '<button class="btn btn-outline btn-sm" id="rt-clear">Clear filters</button>' : `<button class="btn btn-primary btn-sm" id="rt-empty-up">${OP.icon('upload', 16)}Upload rates</button>`}</div>` : ''}
    <div class="tbl-foot"><span>${list.length ? `Showing ${(S.page - 1) * S.per + 1}–${Math.min(S.page * S.per, list.length)} of ${list.length} rates` : '0 rates'}</span>${pager(pages)}</div>`;
  OP.qsa('.rt-th', wrap).forEach(b => b.onclick = () => {
    const k = b.dataset.k;
    S.sort = S.sort?.k !== k ? { k, dir:1 } : S.sort.dir > 0 ? { k, dir:-1 } : null;
    drawTable();
  });
  OP.qsa('tbody tr', wrap).forEach(tr => { tr.onclick = () => openRate(tr.dataset.id); tr.onkeydown = e => { if (e.key === 'Enter') openRate(tr.dataset.id); }; });
  OP.qsa('.pager button[data-p]', wrap).forEach(b => b.onclick = () => { S.page = +b.dataset.p; drawTable(); wrap.scrollIntoView({ block:'nearest' }); });
  const clr = wrap.querySelector('#rt-clear'); if (clr) clr.onclick = () => { Object.assign(S, { q:'', carrier:'', type:'', validity:'', page:1 }); drawToolbar(); drawTable(); };
  const eu = wrap.querySelector('#rt-empty-up'); if (eu) eu.onclick = () => canUp() ? uploadModal() : blocked('upload rates');
}
function pager(pages){
  if (pages <= 1) return '';
  const p = S.page, nums = [];
  for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - p) <= 1) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…');
  return `<div class="pager"><button data-p="${p - 1}" ${p === 1 ? 'disabled' : ''} aria-label="Previous page">${OP.icon('chevLeft', 14)}</button>${nums.map(n => n === '…' ? '<button disabled>…</button>' : `<button data-p="${n}" class="${n === p ? 'on' : ''}">${n}</button>`).join('')}<button data-p="${p + 1}" ${p === pages ? 'disabled' : ''} aria-label="Next page">${OP.icon('chevRight', 14)}</button></div>`;
}
function afterChange(r, type='rate'){ OP.emit('data', { type:'rate', id: r?.id }); OP._renderRail?.(); if (root && root.isConnected && OP.current?.mod === 'rates') drawAll(); }

/* ---------- rate drawer ---------- */
function priceBlocks(r){
  const p = r.prices, m = r.mode;
  const blk = (label, v) => `<div class="rt-pblk"><div class="k">${label}</div><div class="v">${v}</div></div>`;
  if (m === 'other') return blk('Amount', amountStr(r)) + blk('Basis', esc(p.basis));
  if (m === 'air') return blk('Per kg', money(p.perKg, r.currency)) + blk('Minimum', money(p.min, r.currency));
  if (r.load === 'LCL') return blk('Per CBM', money(p.perCbm, r.currency)) + blk('Minimum', money(p.min, r.currency));
  if (m === 'ocean') return blk("20'", money(p['20'], r.currency)) + blk("40'", money(p['40'], r.currency)) + blk('40HC', money(p['40HC'], r.currency));
  return blk("20' truck", money(p['20'], r.currency)) + blk("40' truck", money(p['40'], r.currency));
}
function openRate(id){
  const r = D.rates.find(x => x.id === id); if (!r) return;
  const m = modeBy(r.mode), can = canUp(), st = statusOf(r);
  const tip = can ? '' : `aria-disabled="true" title="Your role can't edit rates"`;
  const title = r.mode === 'other' ? r.chargeName : `${r.origin.code} → ${r.destination.code}`;
  const body = `
    <div class="rt-dr">
      ${st === 'expired' ? `<div class="rt-note bad">${OP.icon('alert', 16)}This rate expired on ${OP.fmt.dateLong(r.validTo)}. It can't be used in new quotes until you extend it.</div>` : st === 'soon' ? `<div class="rt-note warn">${OP.icon('clock', 16)}This rate expires ${OP.fmt.rel(r.validTo)} (${OP.fmt.dateLong(r.validTo)}).</div>` : ''}
      <div class="card card-pad"><div class="rt-sec">Prices <span class="muted small">${esc(r.currency)}</span></div><div class="rt-pgrid">${priceBlocks(r)}</div></div>
      <div class="card card-pad"><div class="rt-sec">Rate details</div>
        <div class="kv c2">
          <div><div class="k">${r.mode === 'air' ? 'Airline' : r.mode.includes('Haulage') ? 'Haulier' : r.mode === 'other' ? 'Provider' : 'Carrier'}</div><div class="v rt-carrier">${logo(r.carrier, 'sm')}<span>${esc(r.carrier)} <span class="muted small">${esc(r.carrierCode)}</span></span></div></div>
          <div><div class="k">Service</div><div class="v">${esc(m.label)}${r.load ? ' · ' + r.load : ''}</div></div>
          ${r.mode === 'other' ? `<div><div class="k">Location</div><div class="v">${esc(r.origin.name)} (${esc(r.origin.code)})</div></div><div><div class="k">Applies to</div><div class="v">${esc(r.appliesTo)}</div></div>` :
          `<div><div class="k">Origin</div><div class="v">${esc(r.origin.name)}, ${esc(r.origin.country)} <span class="muted small">${esc(r.origin.code)}</span></div></div>
           <div><div class="k">Destination</div><div class="v">${esc(r.destination.name)}, ${esc(r.destination.country)} <span class="muted small">${esc(r.destination.code)}</span></div></div>
           <div><div class="k">Transit time</div><div class="v">${r.transitDays ?? '—'} days</div></div>
           <div><div class="k">Free days</div><div class="v">${r.freeDays ?? '—'} days</div></div>`}
          <div><div class="k">Valid from</div><div class="v">${OP.fmt.dateLong(r.validFrom)}</div></div>
          <div><div class="k">Valid to</div><div class="v ${st === 'expired' ? 'red' : ''}">${OP.fmt.dateLong(r.validTo)}</div></div>
          <div><div class="k">Uploaded by</div><div class="v">${OP.who(r.uploadedBy)}</div></div>
          <div><div class="k">Uploaded</div><div class="v">${OP.fmt.dateTime(r.uploadedAt)}</div></div>
          <div class="rt-span2"><div class="k">Source</div><div class="v">${r.sheet ? `${OP.icon('doc', 14)} ${esc(r.sheet)}` : esc(r.source || 'Manual entry')}</div></div>
        </div></div>
      <div class="card card-pad"><div class="rt-sec">History</div>
        <ol class="rt-hist">${(r.history || []).map(h => `<li><span class="rt-hist-dot"></span><div><div>${esc(h.action)}</div><div class="muted small">${esc(OP.user(h.by)?.name || 'System')} · ${OP.fmt.dateTime(h.at)}</div></div></li>`).join('') || '<li class="muted">No changes yet.</li>'}</ol></div>
    </div>`;
  const foot = OP.h(`<div class="rt-dr-foot">
    <button class="btn btn-danger-outline btn-sm" data-a="delete" ${tip}>${OP.icon('trash', 15)}Delete</button>
    <span class="spacer"></span>
    ${st === 'expired' || st === 'soon' ? `<button class="btn btn-outline btn-sm" data-a="extend" ${tip}>${OP.icon('calendar', 15)}Extend 30 days</button>` : `<button class="btn btn-outline btn-sm" data-a="expire" ${tip}>${OP.icon('clock', 15)}Expire now</button>`}
    <button class="btn btn-outline btn-sm" data-a="dup" ${tip}>${OP.icon('copy', 15)}Duplicate</button>
    <button class="btn btn-dark btn-sm" data-a="edit" ${tip}>${OP.icon('edit', 15)}Edit rate</button></div>`);
  const d = OP.drawer({ eyebrow: `${m.label}${r.load ? ' · ' + r.load : ''} · ${r.id}`, title,
    head:`<div class="row-tight rt-dr-chips">${logo(r.carrier, 'sm')}<span class="strong small">${esc(r.carrier)}</span><span class="chip ${r.type === 'Spot' ? 'chip-gold' : 'chip-green'}">${esc(r.type)}</span><span class="chip chip-grey chip-sq">${esc(r.cls)}</span>${statusChip(r)}</div>`,
    body, foot, width:600 });
  OP.qsa('[data-a]', foot).forEach(b => b.onclick = () => {
    if (!canUp()) return blocked('edit rates');
    const a = b.dataset.a;
    if (a === 'edit') { d.close(); rateForm({ rate:r }); }
    if (a === 'dup') { d.close(); rateForm({ rate:r, duplicate:true }); }
    if (a === 'expire') OP.confirm({ title:'Expire this rate?', message:`${esc(r.carrier)} ${esc(route(r))} will stop being offered in new quotes from today. You can extend it again later.`, confirmLabel:'Expire rate', danger:true,
      onConfirm(){ r.validTo = addDays(T, -1); hist(r, 'Expired manually'); audit('Expired rate', `${r.carrier} ${route(r)}`, r.id); d.close(); afterChange(r); OP.toast('Rate expired'); openRate(r.id); } });
    if (a === 'extend') { const base = days(r) < 0 ? T : r.validTo; const old = r.validTo; r.validTo = addDays(base, 30); hist(r, `Extended validity from ${OP.fmt.dateLong(old)} to ${OP.fmt.dateLong(r.validTo)}`); audit('Extended rate validity', `${r.carrier} ${route(r)}`, `to ${OP.fmt.dateLong(r.validTo)}`); d.close(); afterChange(r); OP.toast(`Rate valid until ${OP.fmt.dateLong(r.validTo)}`); openRate(r.id); }
    if (a === 'delete') OP.confirm({ title:'Delete this rate?', message:`This removes the ${esc(r.carrier)} ${esc(route(r))} rate for everyone. Quotes already sent keep their prices. This can't be undone.`, confirmLabel:'Delete rate', danger:true,
      onConfirm(){ D.rates.splice(D.rates.indexOf(r), 1); audit('Deleted rate', `${r.carrier} ${route(r)}`, r.id); d.close(); afterChange(r); OP.toast('Rate deleted'); } });
  });
}

/* ---------- add / edit form ---------- */
function rateForm({ rate, duplicate, mode } = {}){
  const editing = rate && !duplicate;
  let v = rate ? JSON.parse(JSON.stringify(rate)) : { mode: mode || S.tab, load: S.tab === 'ocean' ? S.load : null, type:'Spot', currency: (mode || S.tab).includes('Haulage') ? 'NGN' : 'USD', prices:{}, validFrom:T, validTo:addDays(T, 30) };
  if (duplicate) { v.validFrom = T; v.validTo = addDays(T, 30); }
  if (v.mode === 'ocean' && !v.load) v.load = 'FCL';
  const locKinds = (mode, which) => {
    if (mode === 'ocean') return locsOf(['sea']);
    if (mode === 'air') return locsOf(['air']);
    if (mode === 'exportHaulage') return which === 'o' ? locsOf(['town']) : locsOf(['sea'], true);
    if (mode === 'importHaulage') return which === 'o' ? locsOf(['sea'], true) : locsOf(['town']);
    return locsOf(['sea', 'air'], true);
  };
  const locOpts = (list, sel) => OP.options(list.map(l => ({ value:l.code, label: l.kind === 'town' ? l.name : `${l.code} — ${l.name}, ${l.country}` })), sel, 'Select…');
  const num = (name, label, val, step='any') => `<div class="field"><label>${label} <span class="req">*</span></label><input class="input" type="number" min="0" step="${step}" name="${name}" value="${val ?? ''}" required></div>`;
  function html(){
    const m = v.mode, p = v.prices || {};
    const priceFields = m === 'other' ? `<div class="field"><label>Basis <span class="req">*</span></label><select class="select" name="basis" required>${OP.options(BASES, p.basis, 'Select…')}</select></div>${num('amount', 'Amount', p.amount)}`
      : m === 'air' ? num('perKg', 'Rate per kg', p.perKg) + num('min', 'Minimum charge', p.min)
      : v.load === 'LCL' ? num('perCbm', 'Rate per CBM', p.perCbm) + num('min', 'Minimum charge', p.min)
      : m === 'ocean' ? num('p20', "20' container", p['20']) + num('p40', "40' container", p['40']) + num('p40HC', '40HC container', p['40HC'])
      : num('p20', "20' truck", p['20']) + num('p40', "40' truck", p['40']);
    return `<div class="form-grid">
      <div class="field"><label>Service</label><select class="select" name="mode" ${editing ? 'disabled' : ''}>${OP.options(MODES.map(x => ({ value:x.key, label:x.label })), m)}</select></div>
      ${m === 'ocean' ? `<div class="field"><label>Load</label><select class="select" name="load" ${editing ? 'disabled' : ''}>${OP.options(['FCL', 'LCL'], v.load)}</select></div>` : m === 'other' ? `<div class="field"><label>Charge name <span class="req">*</span></label><input class="input" name="chargeName" value="${esc(v.chargeName || '')}" required placeholder="e.g. Terminal handling (THC)"></div>` : '<div></div>'}
      <div class="field"><label>${m === 'air' ? 'Airline' : m.includes('Haulage') ? 'Haulier' : m === 'other' ? 'Provider' : 'Carrier'} <span class="req">*</span></label><select class="select" name="carrier" required>${OP.options(carriersFor(m).map(c => c.name), v.carrier, 'Select…')}</select></div>
      ${m === 'other' ? `<div class="field"><label>Applies to <span class="req">*</span></label><select class="select" name="appliesTo" required>${OP.options(APPLIES, v.appliesTo, 'Select…')}</select></div>
        <div class="field"><label>Location <span class="req">*</span></label><select class="select" name="origin" required>${locOpts(locKinds(m, 'o'), v.origin?.code)}</select></div>` :
      `<div class="field"><label>Class</label><select class="select" name="cls">${OP.options(CLASSES[m], v.cls)}</select></div>
       <div class="field"><label>${m === 'exportHaulage' ? 'Pickup town' : m === 'air' ? 'Origin airport' : 'Origin port'} <span class="req">*</span></label><select class="select" name="origin" required>${locOpts(locKinds(m, 'o'), v.origin?.code)}</select></div>
       <div class="field"><label>${m === 'importHaulage' ? 'Delivery town' : m === 'air' ? 'Destination airport' : 'Destination port'} <span class="req">*</span></label><select class="select" name="destination" required>${locOpts(locKinds(m, 'd'), v.destination?.code)}</select></div>`}
      <div class="field"><label>Rate type</label><select class="select" name="type">${OP.options(['Spot', 'Contract'], v.type)}</select></div>
      <div class="field"><label>Currency</label><select class="select" name="currency">${OP.options([{value:'USD',label:'USD ($)'},{value:'NGN',label:'NGN (₦)'},{value:'EUR',label:'EUR (€)'}], v.currency)}</select></div>
      ${priceFields}
      ${m !== 'other' ? `<div class="field"><label>Transit time (days)</label><input class="input" type="number" min="0" name="transitDays" value="${v.transitDays ?? ''}"></div>
        <div class="field"><label>Free days</label><input class="input" type="number" min="0" name="freeDays" value="${v.freeDays ?? ''}"></div>` : ''}
      <div class="field"><label>Valid from <span class="req">*</span></label><input class="input" type="date" name="validFrom" value="${v.validFrom}" required></div>
      <div class="field"><label>Valid to <span class="req">*</span></label><input class="input" type="date" name="validTo" value="${v.validTo}" required></div>
    </div>`;
  }
  const collect = (root) => { const f = OP.formData(root); return f; };
  const mo = OP.modal({ title: editing ? 'Edit rate' : duplicate ? 'Duplicate rate' : 'Add a rate', sub: editing ? `${rate.id} · ${rate.carrier} ${route(rate)}` : 'Enter one rate by hand. Use Upload rates for full sheets.', size:'wide',
    body:`<div class="rt-form">${html()}</div>`,
    actions:[{ label:'Cancel' }, { label: editing ? 'Save changes' : 'Add rate', kind:'dark', onClick:(close, ov) => save(close, ov) }],
    onOpen(ov){ bind(ov); } });
  function bind(ov){
    const f = ov.querySelector('.rt-form');
    const re = () => { const cur = collect(f); v.mode = cur.mode || v.mode; if (cur.load) v.load = v.mode === 'ocean' ? cur.load : null; if (v.mode === 'ocean' && !v.load) v.load = 'FCL'; v.carrier = carriersFor(v.mode).some(c => c.name === cur.carrier) ? cur.carrier : ''; v.origin = v.destination = null; v.prices = {}; v.cls = CLASSES[v.mode][0]; f.innerHTML = html(); bind(ov); };
    f.querySelector('[name=mode]').onchange = re;
    const l = f.querySelector('[name=load]'); if (l) l.onchange = re;
  }
  function save(close, ov){
    const f = ov.querySelector('.rt-form');
    OP.qsa('.field', f).forEach(x => { x.classList.remove('err'); x.querySelector('.err-msg')?.remove(); });
    if (!OP.validate(f)) return false;
    const x = collect(f); const m = v.mode;
    const err = (name, msg) => { const fl = f.querySelector(`[name=${name}]`).closest('.field'); fl.classList.add('err'); fl.append(OP.h(`<div class="err-msg">${esc(msg)}</div>`)); return false; };
    if (x.validTo < x.validFrom) return err('validTo', 'Valid to must be on or after valid from.');
    if (m !== 'other' && x.origin === x.destination) return err('destination', 'Destination must differ from origin.');
    const n = k => +x[k];
    for (const k of ['p20','p40','p40HC','perKg','perCbm','min','amount']) if (x[k] != null && x[k] !== '' && !(n(k) > 0)) return err(k, 'Enter an amount above zero.');
    const prices = m === 'other' ? { amount:n('amount'), basis:x.basis } : m === 'air' ? { perKg:n('perKg'), min:n('min') } : v.load === 'LCL' && m === 'ocean' ? { perCbm:n('perCbm'), min:n('min') }
      : m === 'ocean' ? { '20':n('p20'), '40':n('p40'), '40HC':n('p40HC') } : { '20':n('p20'), '40':n('p40') };
    const c = carrierBy(x.carrier);
    const data = { mode:m, load: m === 'ocean' ? v.load : null, carrier:x.carrier, carrierCode:c.code, origin:locObj(x.origin), destination: locObj(m === 'other' ? x.origin : x.destination),
      type:x.type, cls: m === 'other' ? 'General' : x.cls, currency:x.currency, prices, transitDays: x.transitDays === '' || x.transitDays == null ? null : +x.transitDays,
      freeDays: x.freeDays === '' || x.freeDays == null ? null : +x.freeDays, validFrom:x.validFrom, validTo:x.validTo };
    if (m === 'other') Object.assign(data, { chargeName:x.chargeName, appliesTo:x.appliesTo });
    if (editing){
      const changes = [];
      const fmtP = (o, cur) => Object.entries(o).filter(([k]) => k !== 'basis').map(([k, val]) => `${k === 'perKg' ? '/kg' : k === 'perCbm' ? '/CBM' : k === 'min' ? 'min' : k === 'amount' ? '' : k === '40HC' ? '40HC' : k + "'"} ${money(val, cur)}`.trim()).join(', ');
      if (JSON.stringify(rate.prices) !== JSON.stringify(prices) || rate.currency !== data.currency) changes.push(`prices ${fmtP(rate.prices, rate.currency)} → ${fmtP(prices, data.currency)}`);
      if (rate.validTo !== data.validTo || rate.validFrom !== data.validFrom) changes.push(`validity ${OP.fmt.dateLong(data.validFrom)} – ${OP.fmt.dateLong(data.validTo)}`);
      ['carrier','type','cls','transitDays','freeDays','chargeName','appliesTo'].forEach(k => { if ((rate[k] ?? '') !== (data[k] ?? '')) changes.push(`${k === 'cls' ? 'class' : k.replace(/([A-Z])/g, ' $1').toLowerCase()} → ${data[k] ?? '—'}`); });
      if (rate.origin?.code !== data.origin?.code || rate.destination?.code !== data.destination?.code) changes.push(`route → ${data.origin.code} → ${data.destination.code}`);
      Object.assign(rate, data);
      hist(rate, changes.length ? 'Edited: ' + changes.join('; ') : 'Saved without changes');
      audit('Edited rate', `${rate.carrier} ${route(rate)}`, changes.join('; '));
      close(); afterChange(rate); OP.toast('Rate updated'); openRate(rate.id);
    } else {
      const r = Object.assign({ id:nid(m), uploadedBy:D.currentUserId, uploadedAt:nowStamp(), source:'Manual entry', sheet:null, history:[] }, data);
      hist(r, duplicate ? `Duplicated from ${rate.id}` : 'Added manually');
      D.rates.unshift(r);
      audit(duplicate ? 'Duplicated rate' : 'Added rate', `${r.carrier} ${route(r)}`, r.id);
      if (S.tab !== m) resetFilters(m); if (m === 'ocean') S.load = r.load;
      close(); afterChange(r); OP.toast(duplicate ? 'Rate duplicated' : 'Rate added'); openRate(r.id);
    }
  }
  return mo;
}

/* ---------- upload ---------- */
const SHEETS = [
  { key:'ocean-fcl', mode:'ocean', load:'FCL', label:'Ocean FCL', icon:'ship', cols:['carrier','origin_code','destination_code','type','class','currency','price_20','price_40','price_40hc','transit_days','free_days','valid_from','valid_to'] },
  { key:'ocean-lcl', mode:'ocean', load:'LCL', label:'Ocean LCL', icon:'box', cols:['carrier','origin_code','destination_code','type','class','currency','per_cbm','min','transit_days','free_days','valid_from','valid_to'] },
  { key:'air', mode:'air', label:'Air freight', icon:'plane', cols:['airline','origin_code','destination_code','type','class','currency','per_kg','min','transit_days','free_days','valid_from','valid_to'] },
  { key:'export-haulage', mode:'exportHaulage', label:'Export haulage', icon:'truck', cols:['haulier','pickup_town','port_code','type','class','currency','price_20','price_40','transit_days','free_days','valid_from','valid_to'] },
  { key:'import-haulage', mode:'importHaulage', label:'Import haulage', icon:'truckIn', cols:['haulier','port_code','delivery_town','type','class','currency','price_20','price_40','transit_days','free_days','valid_from','valid_to'] },
  { key:'other', mode:'other', label:'Other charges', icon:'charges', cols:['charge_name','provider','location_code','basis','applies_to','currency','amount','type','valid_from','valid_to'] },
];
const SAMPLE = {
  'ocean-fcl': [['Maersk','CNNGB','NGAPP','Spot','FAK','USD',2650,4300,4450,38,14,T,'2027-01-31'],['MSC','DEHAM','NGTIN','Contract','FAK','USD',1750,2900,3000,21,10,T,'2027-02-28'],['Hapag-Lloyd','NLRTM','NGAPP','Spot','Reefer','USD',3100,5200,5350,19,7,T,'2027-01-15'],['CMA CGM','NGAPP','BEANR','Spot','FAK','USD',950,1500,1600,18,10,T,'2027-01-31'],['ONE','SGSIN','NGLOS','Spot','FAK','USD',2900,4700,4850,35,14,T,'2027-01-31'],['Cosco','CNSHA','NGXYZ','Spot','FAK','USD',2700,4400,4500,40,14,T,'2027-01-31'],['Maersk','ESVLC','NGAPP','Spot','FAK','USD','',2600,2700,12,10,T,'2027-01-31'],['MSC','TRMER','NGONN','Spot','Hazardous','NGN',3100000,5000000,5200000,20,7,'2027-01-31','2026-12-31']],
  'ocean-lcl': [['Maersk','CNSHA','NGAPP','Spot','FAK','USD',95,190,42,7,T,'2027-01-31'],['Hapag-Lloyd','DEHAM','NGTIN','Contract','FAK','USD',85,170,30,7,T,'2027-02-28'],['MSC','GBFXT','NGAPP','Spot','FAK','USD',0,150,28,5,T,'2027-01-31'],['CMA CGM','AEJEA','NGAPP','Spot','FAK','GBP',70,140,20,7,T,'2027-01-31']],
  'air': [['Emirates SkyCargo','DXB','LOS','Spot','General','USD',3.2,95,2,2,T,'2027-01-15'],['KLM Cargo','AMS','LOS','Spot','Perishable','USD',4.1,120,1,1,T,'2027-01-15'],['Turkish Cargo','IST','ABV','Contract','General','USD',2.9,85,2,2,T,'2027-02-28'],['Ethiopian Cargo','LOS','ADD','Spot','General','USD',2.4,80,1,2,T,'2027-01-15'],['Qatar Airways Cargo','DOH','LOS','Spot','General','USD','abc',90,2,2,T,'2027-01-15'],['Air France Cargo','CDG','LOS','Spot','Valuables','USD',3.8,110,1,2,T,'2027-01-15']],
  'export-haulage': [['OnePort Haulage','Ikeja','NGAPP','Spot','Dry','NGN',350000,475000,1,2,T,'2027-01-31'],['Lagoon Trucking','Agbara','NGTIN','Spot','Dry','NGN',420000,575000,1,2,T,'2027-01-31'],['Sahel Freightways','Kano','NGAPP','Contract','Dry','NGN',1650000,2200000,5,2,T,'2027-02-28'],['Eko Haulage','Lekki','NGAPP','Spot','Dry','NGN',300000,400000,1,1,T,'2027-01-31']],
  'import-haulage': [['OnePort Haulage','NGAPP','Ikeja','Spot','Dry','NGN',380000,500000,1,2,T,'2027-01-31'],['Lagoon Trucking','NGTIN','Ota','Spot','Dry','NGN',450000,600000,1,2,T,'2027-01-31'],['Sahel Freightways','NGAPP','Abuja','Contract','Dry','NGN',1500000,2050000,4,3,T,'2027-02-28'],['Eko Haulage','NGONN','Aba','Spot','Reefer','NGN','',950000,2,2,T,'2027-01-31']],
  'other': [['Terminal handling (THC)','Apapa Terminal','NGAPP','Per container','Ocean import','NGN',195000,'Contract',T,'2027-03-31'],['Documentation fee','MSC','NGTIN','Per BL','Ocean import','USD',90,'Spot',T,'2027-01-31'],['Airport handling','Lagos Airport Handling','LOS','Per kg','Air import','NGN',130,'Contract',T,'2027-03-31'],['Storage','Apapa Terminal','NGAPP','Per pallet','Ocean import','NGN',9000,'Spot',T,'2027-01-31']],
};
const toCsvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCsv = rowsArr => rowsArr.map(r => r.map(toCsvCell).join(',')).join('\n');
function parseCsv(text){
  const out = []; let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++){
    const ch = text[i];
    if (q){ if (ch === '"' && text[i + 1] === '"'){ cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r'){ if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out.filter(r => r.some(c => String(c).trim() !== ''));
}
const okDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(OP.fmt.toDate(s));
function validateRow(sheet, obj){
  const e = [], m = sheet.mode;
  const g = k => String(obj[k] ?? '').trim();
  const carrierName = g(sheet.cols[m === 'other' ? 1 : 0]);
  const known = carriersFor(m).find(c => c.name.toLowerCase() === carrierName.toLowerCase());
  if (!carrierName) e.push(`${m === 'air' ? 'Airline' : m.includes('Haulage') ? 'Haulier' : m === 'other' ? 'Provider' : 'Carrier'} is missing`);
  else if (!known) e.push(`Unknown ${m === 'air' ? 'airline' : m.includes('Haulage') ? 'haulier' : 'carrier'} "${carrierName}"`);
  let o, d;
  if (m === 'other'){ o = d = findLoc(g('location_code'), ['sea', 'air']); if (!o) e.push(`Unknown location "${g('location_code')}"`); }
  else if (m === 'exportHaulage'){ o = findLoc(g('pickup_town'), ['town']); d = findLoc(g('port_code'), ['sea']); if (!o) e.push(`Unknown town "${g('pickup_town')}"`); if (!d) e.push(`Unknown port code "${g('port_code')}"`); }
  else if (m === 'importHaulage'){ o = findLoc(g('port_code'), ['sea']); d = findLoc(g('delivery_town'), ['town']); if (!o) e.push(`Unknown port code "${g('port_code')}"`); if (!d) e.push(`Unknown town "${g('delivery_town')}"`); }
  else { const k = m === 'air' ? ['air'] : ['sea']; o = findLoc(g('origin_code'), k); d = findLoc(g('destination_code'), k); if (!o) e.push(`Unknown ${m === 'air' ? 'airport' : 'port'} code "${g('origin_code')}"`); if (!d) e.push(`Unknown ${m === 'air' ? 'airport' : 'port'} code "${g('destination_code')}"`); if (o && d && o.code === d.code) e.push('Origin and destination are the same'); }
  const type = g('type') ? g('type')[0].toUpperCase() + g('type').slice(1).toLowerCase() : 'Spot';
  if (!['Spot', 'Contract'].includes(type)) e.push(`Type must be Spot or Contract`);
  const cur = (g('currency') || 'USD').toUpperCase();
  if (!['USD', 'NGN', 'EUR'].includes(cur)) e.push(`Currency "${cur}" isn't supported (USD, NGN, EUR)`);
  let cls = m === 'other' ? 'General' : (g('class') || CLASSES[m][0]);
  if (m !== 'other'){ const hit = CLASSES[m].find(c => c.toLowerCase() === cls.toLowerCase()); if (!hit) e.push(`Class "${cls}" isn't one of ${CLASSES[m].join(', ')}`); else cls = hit; }
  const priceKeys = { 'ocean-fcl':[['price_20','20'],['price_40','40'],['price_40hc','40HC']], 'ocean-lcl':[['per_cbm','perCbm'],['min','min']], 'air':[['per_kg','perKg'],['min','min']],
    'export-haulage':[['price_20','20'],['price_40','40']], 'import-haulage':[['price_20','20'],['price_40','40']], 'other':[['amount','amount']] }[sheet.key];
  const prices = {};
  priceKeys.forEach(([col, key]) => { const raw = g(col).replace(/[,$₦€\s]/g, ''); const n = +raw; if (raw === '') e.push(`${col} is empty`); else if (isNaN(n) || n <= 0) e.push(`${col} must be a number above zero`); else prices[key] = n; });
  if (m === 'other'){ const b = BASES.find(x => x.toLowerCase() === g('basis').toLowerCase()); if (!b) e.push(`Basis "${g('basis')}" isn't recognised`); else prices.basis = b;
    const ap = APPLIES.find(x => x.toLowerCase() === g('applies_to').toLowerCase()); if (!ap) e.push(`Applies to "${g('applies_to')}" isn't recognised`); obj._applies = ap; if (!g('charge_name')) e.push('Charge name is missing'); }
  const vf = g('valid_from'), vt = g('valid_to');
  if (!okDate(vf)) e.push('valid_from must be YYYY-MM-DD'); if (!okDate(vt)) e.push('valid_to must be YYYY-MM-DD');
  if (okDate(vf) && okDate(vt) && vt < vf) e.push('valid_to is before valid_from');
  const ti = g('transit_days'), fd = g('free_days');
  if (ti && isNaN(+ti)) e.push('transit_days must be a number'); if (fd && isNaN(+fd)) e.push('free_days must be a number');
  const rate = e.length ? null : { mode:m, load: sheet.load || null, carrier: known.name, carrierCode: known.code, origin: locObj(o.code), destination: locObj(d.code), type, cls, currency:cur, prices,
    transitDays: ti === '' ? null : +ti, freeDays: fd === '' ? null : +fd, validFrom:vf, validTo:vt, ...(m === 'other' ? { chargeName:g('charge_name'), appliesTo:obj._applies } : {}) };
  return { errors:e, rate };
}
const sameLane = (a, b) => a.mode === b.mode && (a.load || null) === (b.load || null) && a.carrier === b.carrier && a.origin?.code === b.origin?.code && a.destination?.code === b.destination?.code && a.type === b.type && a.cls === b.cls && (a.chargeName || '') === (b.chargeName || '');

function uploadModal(){
  const st = { sheet: SHEETS.find(s => s.mode === S.tab && (!s.load || s.load === S.load)) || SHEETS[0], file:null, parsed:null, replace:true, step:1 };
  const mo = OP.modal({ title:'Upload rates', sub:'Import a CSV rate sheet. We check every row before anything goes live.', size:'xwide', sticky:true,
    body:'<div class="rt-up"></div>',
    actions:[{ label:'Cancel' }, { label:'Back', id:'rt-up-back', kind:'outline', onClick:() => { st.step = 1; st.parsed = null; draw(); return false; } },
      { label:'Import rates', id:'rt-up-go', kind:'primary', icon:'upload', onClick:(close) => doImport(close) }] });
  const ov = mo.root, body = ov.querySelector('.rt-up');
  function draw(){
    ov.querySelector('#rt-up-back').style.display = st.step === 2 ? '' : 'none';
    const go = ov.querySelector('#rt-up-go'); go.style.display = st.step === 2 ? '' : 'none';
    if (st.step === 1) return drawPick();
    drawPreview();
  }
  function drawPick(){
    const s = st.sheet;
    body.innerHTML = `
      <div class="rt-step"><span class="stage-no">1</span><b>Choose the rate sheet type</b></div>
      <div class="rt-sheets" role="radiogroup">${SHEETS.map(x => `<label class="rt-sheet ${x.key === s.key ? 'on' : ''}"><input type="radio" name="rt-sheet" value="${x.key}" ${x.key === s.key ? 'checked' : ''}>${OP.icon(x.icon, 18)}<span>${x.label}</span><em>${D.rates.filter(r => r.mode === x.mode && (!x.load || r.load === x.load)).length} live</em></label>`).join('')}</div>
      <div class="rt-tpl">
        <div class="rt-tpl-head"><div>${OP.icon('doc', 18)}<div><b>${esc(s.label)} template</b><span class="muted small">rates_${s.key}_template.csv · one row per lane, ${s.cols.length} columns, dates as YYYY-MM-DD</span></div></div>
          <button class="btn btn-outline btn-sm" id="rt-tpl-copy">${OP.icon('copy', 15)}Copy header row</button></div>
        <div class="rt-tpl-cols">${s.cols.map(c => `<code>${c}</code>`).join('')}</div>
        <div class="muted small">Example: <span class="rt-mono">${esc(toCsv([SAMPLE[s.key][0]]))}</span></div>
      </div>
      <div class="rt-step"><span class="stage-no">2</span><b>Add your file</b></div>
      <label class="rt-drop" id="rt-drop" tabindex="0">
        <input type="file" accept=".csv,text/csv" id="rt-file" hidden>
        <span class="rt-drop-ico">${OP.icon('upload', 22)}</span>
        <b>Drag and drop your CSV here, or <span class="link">browse files</span></b>
        <span class="muted small">CSV up to 5 MB. Saving from Excel? Use File → Save as → CSV (UTF-8).</span>
        <span class="rt-drop-err red small" id="rt-drop-err"></span>
      </label>
      <div class="rt-up-alt">
        <button class="btn btn-ghost btn-sm" id="rt-sample">${OP.icon('eye', 15)}Use sample sheet</button>
        <span class="muted small">No file handy? Load a sample ${esc(s.label.toLowerCase())} sheet with a couple of deliberate mistakes.</span>
        <span class="spacer"></span>
        <button class="link small" id="rt-manual">Only one rate? Add it manually</button>
      </div>`;
    OP.qsa('input[name=rt-sheet]', body).forEach(i => i.onchange = () => { st.sheet = SHEETS.find(x => x.key === i.value); drawPick(); });
    body.querySelector('#rt-tpl-copy').onclick = () => copyText(s.cols.join(','), 'Header row copied');
    body.querySelector('#rt-sample').onclick = () => ingest(`sample_${s.key}_rates.csv`, toCsv([s.cols, ...SAMPLE[s.key]]));
    body.querySelector('#rt-manual').onclick = () => { mo.close(); rateForm({ mode:s.mode }); };
    const drop = body.querySelector('#rt-drop'), file = body.querySelector('#rt-file');
    file.onchange = () => file.files[0] && readFile(file.files[0]);
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => { const f = e.dataTransfer?.files?.[0]; if (f) readFile(f); });
  }
  function readFile(f){
    const errEl = body.querySelector('#rt-drop-err');
    if (/\.(xlsx?|numbers)$/i.test(f.name)) { errEl.textContent = `${f.name} is a spreadsheet file. Save it as CSV first, then upload again.`; return; }
    if (!/\.csv$/i.test(f.name) && f.type !== 'text/csv') { errEl.textContent = `${f.name} isn't a CSV file.`; return; }
    if (f.size > 5 * 1024 * 1024) { errEl.textContent = 'That file is over 5 MB. Split it into smaller sheets.'; return; }
    const fr = new FileReader();
    fr.onload = () => ingest(f.name, String(fr.result));
    fr.onerror = () => { errEl.textContent = "We couldn't read that file. Try again."; };
    fr.readAsText(f);
  }
  function ingest(name, text){
    const s = st.sheet, grid = parseCsv(text);
    const errEl = body.querySelector('#rt-drop-err');
    if (grid.length < 2) { errEl.textContent = 'The file has no data rows.'; return; }
    const head = grid[0].map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
    const missing = s.cols.filter(c => !head.includes(c) && !['transit_days','free_days'].includes(c));
    if (missing.length) { errEl.textContent = `This doesn't look like a ${s.label} sheet. Missing columns: ${missing.join(', ')}.`; return; }
    const rowsP = grid.slice(1).map((cells, i) => { const obj = {}; head.forEach((h, j) => obj[h] = cells[j]); const v = validateRow(s, obj); return { line:i + 2, obj, ...v }; });
    rowsP.forEach(p => { if (p.rate) p.dupes = D.rates.filter(r => sameLane(r, p.rate) && statusOf(r) !== 'expired'); });
    st.file = name; st.parsed = rowsP; st.step = 2; draw();
  }
  function drawPreview(){
    const s = st.sheet, P = st.parsed, ok = P.filter(p => p.rate), bad = P.filter(p => !p.rate), dup = ok.filter(p => p.dupes.length).length;
    const show = s.cols.slice(0, s.cols.length);
    body.innerHTML = `
      <div class="rt-pv-sum">
        <div class="rt-pv-file">${OP.icon('doc', 20)}<div><b>${esc(st.file)}</b><span class="muted small">${esc(s.label)} · ${P.length} row${P.length === 1 ? '' : 's'}</span></div></div>
        <span class="chip chip-green">${OP.icon('check', 12)}${ok.length} ready</span>
        ${bad.length ? `<span class="chip chip-red">${OP.icon('alert', 12)}${bad.length} with errors</span>` : ''}
        ${dup ? `<span class="chip chip-gold">${dup} replace a live rate</span>` : ''}
      </div>
      ${bad.length ? `<div class="rt-note bad">${OP.icon('alert', 16)}Rows with errors are skipped. Fix them in your sheet and upload again, or import the ${ok.length} valid row${ok.length === 1 ? '' : 's'} now.</div>` : ''}
      ${dup ? `<label class="check rt-replace"><input type="checkbox" id="rt-replace" ${st.replace ? 'checked' : ''}> Expire the ${dup} live rate${dup === 1 ? '' : 's'} on the same carrier and lane when these go live</label>` : ''}
      <div class="table-wrap rt-pv"><table class="tbl"><thead><tr><th>Row</th><th>Status</th>${show.map(c => `<th>${c}</th>`).join('')}</tr></thead>
        <tbody>${P.map(p => `<tr class="${p.rate ? '' : 'expired'}"><td class="muted">${p.line}</td><td>${p.rate ? (p.dupes.length ? '<span class="chip chip-gold">Replaces</span>' : '<span class="chip chip-green">Ready</span>') : `<span class="chip chip-red">Error</span><div class="rt-errs">${p.errors.map(esc).join('<br>')}</div>`}</td>${show.map(c => `<td>${esc(p.obj[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    const rep = body.querySelector('#rt-replace'); if (rep) rep.onchange = () => st.replace = rep.checked;
    const go = ov.querySelector('#rt-up-go');
    go.lastChild.textContent = ok.length ? `Import ${ok.length} rate${ok.length === 1 ? '' : 's'}` : 'Nothing to import';
    go.disabled = !ok.length;
  }
  function doImport(close){
    const ok = st.parsed.filter(p => p.rate); if (!ok.length) return false;
    let expired = 0; const by = D.currentUserId, at = nowStamp();
    ok.forEach(p => {
      if (st.replace) p.dupes.forEach(o => { if (statusOf(o) !== 'expired') { o.validTo = addDays(T, -1); hist(o, `Replaced by upload ${st.file}`); expired++; } });
      const r = Object.assign({ id:nid(p.rate.mode), uploadedBy:by, uploadedAt:at, source:'Upload', sheet:st.file, history:[{ at, by, action:`Uploaded from ${st.file}` }] }, p.rate);
      D.rates.unshift(r);
    });
    const s = st.sheet;
    audit('Uploaded rate sheet', st.file, `${ok.length} ${s.label} rates${expired ? `, ${expired} replaced` : ''}`);
    OP.notify({ text:`${meName()} uploaded ${ok.length} ${s.label} rate${ok.length === 1 ? '' : 's'} from ${st.file}.`, href:'#rates' });
    resetFilters(s.mode); S.validity = ''; if (s.load) S.load = s.load;
    close(); afterChange(null);
    OP.toast(`${ok.length} ${s.label} rate${ok.length === 1 ? '' : 's'} imported${expired ? ` · ${expired} old rate${expired === 1 ? '' : 's'} expired` : ''}`);
  }
  draw();
}

/* ---------- export ---------- */
function copyText(text, msg){
  const done = () => OP.toast(msg || 'Copied to clipboard');
  const fallback = () => { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select(); try { document.execCommand('copy'); done(); } catch(e) { OP.toast("Couldn't copy. Select the text and copy it yourself.", 'error'); } t.remove(); };
  try { navigator.clipboard ? navigator.clipboard.writeText(text).then(done, fallback) : fallback(); } catch(e) { fallback(); }
}
function exportCsv(list){
  const head = ['id','service','load','carrier','origin_code','origin','destination_code','destination','type','class','currency','price_20','price_40','price_40hc','per_cbm','per_kg','min','charge','basis','amount','applies_to','transit_days','free_days','valid_from','valid_to','status'];
  return toCsv([head, ...list.map(r => [r.id, modeBy(r.mode).label, r.load || '', r.carrier, r.origin?.code, r.origin?.name, r.destination?.code, r.destination?.name, r.type, r.cls, r.currency,
    r.prices['20'] ?? '', r.prices['40'] ?? '', r.prices['40HC'] ?? '', r.prices.perCbm ?? '', r.prices.perKg ?? '', r.prices.min ?? '', r.chargeName || '', r.prices.basis || '', r.prices.amount ?? '', r.appliesTo || '',
    r.transitDays ?? '', r.freeDays ?? '', r.validFrom, r.validTo, statusOf(r) === 'expired' ? 'Expired' : 'Valid'])]);
}
function exportModal(){
  const view = rows(), tabAll = D.rates.filter(r => inTab(r));
  const scopes = [
    { key:'view', label:`Current view`, sub:`${modeBy(S.tab).label}${S.tab === 'ocean' ? ' ' + S.load : ''}${S.q || S.carrier || S.type || S.validity ? ', filtered' : ''}`, list:view },
    { key:'tab', label:`All ${modeBy(S.tab).label}`, sub:'Every load type and validity', list:tabAll },
    { key:'valid', label:'All valid rates', sub:'Every service, excluding expired', list:D.rates.filter(r => statusOf(r) !== 'expired') },
    { key:'all', label:'Everything', sub:'Every service, including expired', list:D.rates },
  ];
  let cur = scopes[0];
  OP.modal({ title:'Export rates', sub:'Copy the CSV and paste it into Excel or Google Sheets.', size:'wide',
    body:`<div class="rt-exp"><div class="rt-scopes">${scopes.map(s => `<label class="rt-sheet ${s === cur ? 'on' : ''}"><input type="radio" name="rt-scope" value="${s.key}" ${s === cur ? 'checked' : ''}><span><b>${esc(s.label)}</b><em>${esc(s.sub)} · ${s.list.length} rates</em></span></label>`).join('')}</div>
      <div class="field"><label for="rt-csv">CSV <span class="muted" id="rt-csv-n"></span></label><textarea class="textarea rt-csv" id="rt-csv" readonly spellcheck="false"></textarea>
      <div class="hint">File downloads are turned off in this preview, so the export opens here instead.</div></div></div>`,
    actions:[{ label:'Close' }, { label:'Copy CSV', kind:'dark', icon:'copy', onClick:(close, ov) => { copyText(ov.querySelector('#rt-csv').value, `${cur.list.length} rates copied as CSV`); audit('Exported rates', cur.label, `${cur.list.length} rates`); return false; } }],
    onOpen(ov){
      const ta = ov.querySelector('#rt-csv');
      const fill = () => { ta.value = exportCsv(cur.list); ov.querySelector('#rt-csv-n').textContent = `· ${cur.list.length} rows`; };
      OP.qsa('input[name=rt-scope]', ov).forEach(i => i.onchange = () => { cur = scopes.find(s => s.key === i.value); OP.qsa('.rt-sheet', ov).forEach(l => l.classList.toggle('on', l.contains(i))); fill(); });
      ta.onfocus = () => ta.select();
      fill();
    } });
}

OP.register('rates', {
  title:'Rates', icon:'rates',
  badge: () => D.rates.filter(r => statusOf(r) === 'soon').length || null,
  render,
});
})();
