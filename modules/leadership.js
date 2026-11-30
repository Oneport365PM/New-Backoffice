/* ==========================================================================
   Leadership View — Key SLA Milestones
   Ported from the Freight Operations Workspace. Every indicator reads the
   same shipment.milestones that the Shipments Progress tab completes and
   flags (OP.ship, set up by modules/shipments.js), so a Mark Complete or a
   blocker flag there shows up here on the next render.
   ========================================================================== */
(function(){
const D = OP.data;
const esc = OP.esc;
const DAY = 864e5;

/* Leadership indicators for Booking and Post-Booking (numbers = steps on the
   leadership process map). Trigger kinds: system event · whole stage · first
   matching Progress task (missing → 'na' not part of service, or 'unset'). */
const INDICATORS = [
  { id:'job-opened', stage:'Booking', no:8, label:'Job opened', short:'Opened', trigger:{ kind:'system', event:'activated', note:'First time the shipment status is set to Active' } },
  { id:'booking', stage:'Booking', no:9, label:'Booking', short:'Booking', trigger:{ kind:'stage', stage:'Booking', note:'Every Booking-stage task complete (ends at Gate 1)' } },
  { id:'origin', stage:'Post-Booking', no:10, label:'Origin & sailing', short:'Origin', trigger:{ kind:'task', missing:'na', tasks:['Loading on vessel','Confirm flight departure to customer','Track flight; send ETA to customer','Track vessel; send ETA updates to customer','Exit warehouse or terminal; gate in to port','Pick up cargo; deliver to airport export warehouse','Load trucks at origin terminal'] } },
  { id:'clearing', stage:'Post-Booking', no:11, label:'Pre-arrival & clearing', short:'Clearing', trigger:{ kind:'task', missing:'na', tasks:['Obtain exit and gate pass','Clear cargo: FA, IA, exit note, gate pass','Get Inspection Act; submit export documents to the shipping line','Export customs processing and inspection at the airport','Arrival notice to consignee','Clear border at Kraké / Seme'] } },
  { id:'cost', stage:'Post-Booking', no:12, label:'Cost capture & check', short:'Cost', trigger:{ kind:'task', missing:'unset', note:'No cost task in the workbook for this service yet', tasks:['Reconcile costs against quote','Reconcile vendor costs against quote','Obtain airline invoice and pay','Obtain and pay freight invoice'] } },
  { id:'invoice', stage:'Post-Booking', no:13, label:'Invoicing & collection', short:'Invoice', trigger:{ kind:'task', missing:'unset', tasks:['Final invoice','Issue customer invoice','Issue final invoice'] } },
  { id:'paid', stage:'Post-Booking', no:null, label:'Paid · docs released', short:'Paid', trigger:{ kind:'task', missing:'unset', note:'No document release task in the workbook for this service yet', tasks:['Release original documents after full payment or agreed terms','Approve and dispatch OBL / FECD to shipper','Approve dispatch of documents to customer','FECD closure; approve delivery of documents to customer','Release OBL or telex release to customer'] } },
  { id:'delivery', stage:'Post-Booking', no:14, label:'Delivery & handover', short:'Delivery', trigger:{ kind:'task', missing:'na', skip:['VA-AFCBT-IMPORT'], tasks:['Return empty; get EIR; claim deposit refund','Obtain waybill from driver','Obtain Terminal Delivery Order','Pay air freight (prepaid or collect); release AWB','Approve and dispatch OBL / FECD to shipper','Deliver closing documents to shipper','Release OBL or telex release to customer'] } },
  { id:'ack', stage:'Post-Booking', no:null, label:'Handover acknowledged', short:'Ack.', trigger:{ kind:'task', missing:'unset', note:'Customer portal click or signed form (not built yet)', tasks:['Dispatch documents; file customer acknowledgement','Deliver closing documents to shipper'] } },
  { id:'survey', stage:'Post-Booking', no:null, label:'Survey answered', short:'Survey', trigger:{ kind:'system', event:'survey', note:'Auto-sent at handover; reminder at +3 days; closes at +7 days with no response' } },
];
const PRE_COLUMNS = [{ stage:'Prospecting', label:'Prospect' }, { stage:'Pre-Booking', label:'Pre-Booking' }];
const STAGE_LABEL = { 'Booking':'Booking', 'Post-Booking':'Post Booking' };
const SURVEY_REMIND = 3, SURVEY_CLOSE = 7;
const SEV = { breached:4, atrisk:3, ontrack:2, upcoming:1, late:0, done:0, na:0, unset:0 };
const STATE = {
  done:{ label:'Hit SLA', chip:'green' }, late:{ label:'Completed after breach', chip:'red' }, breached:{ label:'Breached', chip:'red' }, atrisk:{ label:'At risk', chip:'gold' },
  ontrack:{ label:'In progress', chip:'grey' }, upcoming:{ label:'Not started', chip:'grey' }, na:{ label:'Not applicable', chip:'grey' }, unset:{ label:'Trigger not set', chip:'grey' },
};
const HEALTH = { breached:{ label:'Breached', chip:'red' }, atrisk:{ label:'At risk', chip:'gold' }, ontrack:{ label:'On track', chip:'green' }, complete:{ label:'Complete', chip:'green' } };
const G = {
  check:'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2"><path d="M20 6L9 17l-5-5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bang:'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2"><path d="M12 6v8M12 18.5v.5" stroke-linecap="round"/></svg>',
  clock:'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><path d="M12 7v5l3 2" stroke-linecap="round"/></svg>',
  flag:'<svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor"><path d="M5 3v18h2v-7h9l-1.5-3.5L16 7H7V3z"/></svg>',
};

const S = () => OP.ship;
const nowMs = () => S().nowMs();
const done = m => m.status === 'Completed';
function dur(ms){ const m = Math.max(1, Math.round(ms / 60000)); if (m < 60) return m + 'm'; const h = Math.round(m / 60); if (h < 24) return h + 'h'; const d = Math.floor(h / 24), rh = h % 24; return rh ? `${d}d ${rh}h` : `${d}d`; }
const dayLbl = d => d ? d.toLocaleDateString('en-GB', { day:'2-digit', month:'short' }) : '—';
const when = d => d ? S().fmtDue(d) : 'No due date';
const lastFlag = m => { const h = m.flagHistory || []; return h.length ? h[h.length - 1] : null; };

function triggerTasks(s, ind){
  const tr = ind.trigger;
  if (tr.kind === 'stage') return s.milestones.filter(m => m.stage === tr.stage);
  if (tr.kind !== 'task' || (tr.skip || []).includes(s.serviceId)) return [];
  for (const name of tr.tasks){ const m = s.milestones.find(x => x.name === name && S().isProgressStage(x.stage)); if (m) return [m]; }
  return [];
}
/* One rule for every column: complete when all tasks are complete; breached as
   soon as an open task is overdue; at risk when flagged or due within 2 days. */
function evalGroup(tasks, prevDone){
  const now = nowMs();
  if (!tasks.length) return { state:'na', doneCount:0, total:0 };
  const doneCount = tasks.filter(done).length, base = { doneCount, total:tasks.length };
  const last = [...tasks].sort((a, b) => (a.dueDate || 0) - (b.dueDate || 0))[tasks.length - 1];
  const due = last.dueDate || null;
  if (doneCount === tasks.length){
    const lastDone = [...tasks].sort((a, b) => a.completedAt - b.completedAt)[tasks.length - 1];
    return { ...base, state: tasks.some(m => m.completedSlaHealth === 'Breached') ? 'late' : 'done', completedAt:lastDone.completedAt, due };
  }
  const open = tasks.filter(m => !done(m));
  const overdue = open.filter(m => m.dueDate && m.dueDate.getTime() < now).sort((a, b) => a.dueDate - b.dueDate)[0];
  const flagged = open.find(m => m.flagged);
  if (overdue) return { ...base, state:'breached', due, overdueBy: now - overdue.dueDate, reason:`${overdue.name}: overdue by ${dur(now - overdue.dueDate)}`, flag:flagged };
  if (flagged){ const f = lastFlag(flagged); return { ...base, state:'atrisk', due, reason:`Blocker flagged${f ? ': ' + f.note : ''}`, flag:flagged }; }
  const soon = open.find(m => S().liveHealth(m.dueDate) === 'At-Risk');
  if (soon) return { ...base, state:'atrisk', due, reason:`${soon.name}: due ${when(soon.dueDate)}` };
  return { ...base, state: (prevDone || doneCount > 0) ? 'ontrack' : 'upcoming', due };
}
function evalActivated(s){ return s.activatedAt ? { state:'done', doneCount:1, total:1, completedAt:s.activatedAt, due:s.activatedAt } : { state:'upcoming', doneCount:0, total:1, due:null }; }
function surveySentAt(evById){ const h = ['delivery','paid','invoice'].map(id => evById[id]).find(e => e && e.state !== 'na' && e.state !== 'unset'); return h && (h.state === 'done' || h.state === 'late') ? h.completedAt : null; }
function evalSurvey(s, evById){
  const sentAt = surveySentAt(evById);
  if (!sentAt) return { state:'upcoming', doneCount:0, total:1, due:null, note:'Sent automatically at handover' };
  const due = new Date(sentAt.getTime() + SURVEY_CLOSE * DAY), now = nowMs();
  if (s.surveyResponse) return { state:'done', doneCount:1, total:1, completedAt:s.surveyResponse.at, due, note:`Customer responded · survey sent ${dayLbl(sentAt)}` };
  if (now >= due.getTime()) return { state:'done', doneCount:1, total:1, completedAt:due, due, noResponse:true, note:`Closed with no response · survey sent ${dayLbl(sentAt)}` };
  const age = (now - sentAt) / DAY;
  if (age >= SURVEY_REMIND) return { state:'atrisk', doneCount:0, total:1, due, sentAt, reason:`No response ${Math.floor(age)} days after sending · reminder sent` };
  return { state:'ontrack', doneCount:0, total:1, due, sentAt, note:`Survey sent ${S().fmtDT(sentAt)} · closes ${dayLbl(due)} if unanswered` };
}
function rollUp(inds){
  const live = inds.filter(i => i.ev.state !== 'na' && i.ev.state !== 'unset');
  const doneCount = live.filter(i => i.ev.state === 'done' || i.ev.state === 'late').length, base = { doneCount, total:live.length };
  if (!live.length) return { ...base, state:'na' };
  const dues = live.map(i => i.ev.due).filter(Boolean);
  const due = dues.length ? new Date(Math.max(...dues)) : null;
  if (doneCount === live.length) return { ...base, state: live.some(i => i.ev.state === 'late') ? 'late' : 'done', due, completedAt:new Date(Math.max(...live.map(i => i.ev.completedAt))) };
  const br = live.filter(i => i.ev.state === 'breached').sort((x, y) => y.ev.overdueBy - x.ev.overdueBy)[0];
  if (br) return { ...base, state:'breached', due, overdueBy:br.ev.overdueBy, reason:`${br.label}: ${br.ev.reason}` };
  const risk = live.find(i => i.ev.state === 'atrisk');
  if (risk) return { ...base, state:'atrisk', due, reason:`${risk.label}: ${risk.ev.reason}` };
  return { ...base, state: live.some(i => i.ev.state === 'ontrack') || doneCount > 0 ? 'ontrack' : 'upcoming', due };
}
function analyse(s){
  const evById = {}; let prevDone = true; const stages = [];
  PRE_COLUMNS.forEach(c => { const tasks = s.milestones.filter(m => m.stage === c.stage); const ev = evalGroup(tasks, prevDone);
    if (ev.state !== 'na') prevDone = ev.state === 'done' || ev.state === 'late'; stages.push({ label:c.label, stage:c.stage, tasks, indicators:null, ev }); });
  ['Booking','Post-Booking'].forEach(stage => {
    const indicators = INDICATORS.filter(i => i.stage === stage).map(ind => {
      const tasks = triggerTasks(s, ind), tr = ind.trigger;
      const ev = tr.event === 'activated' ? evalActivated(s) : tr.event === 'survey' ? evalSurvey(s, evById) : !tasks.length ? { state: tr.missing || 'na', doneCount:0, total:0 } : evalGroup(tasks, prevDone);
      evById[ind.id] = ev;
      if (ev.state !== 'na' && ev.state !== 'unset') prevDone = ev.state === 'done' || ev.state === 'late';
      return { ind, label:ind.label, stage, tasks, ev };
    });
    stages.push({ label:STAGE_LABEL[stage], stage, tasks:indicators.flatMap(i => i.tasks), indicators, ev:rollUp(indicators) });
  });
  const tracked = stages.filter(c => c.ev.state !== 'na' && c.ev.state !== 'unset');
  const worst = tracked.reduce((w, c) => SEV[c.ev.state] > SEV[w] ? c.ev.state : w, 'done');
  const health = worst === 'breached' ? 'breached' : worst === 'atrisk' ? 'atrisk' : tracked.every(c => c.ev.state === 'done' || c.ev.state === 'late') ? 'complete' : 'ontrack';
  const live = stages.filter(c => c.indicators).flatMap(c => c.indicators).filter(i => i.ev.state !== 'na' && i.ev.state !== 'unset');
  const indCols = [...stages.slice(0, 2).map(c => ({ label:c.label, ev:c.ev, tasks:c.tasks })), ...stages.slice(2).flatMap(c => c.indicators.map(i => ({ label:i.label, ind:i.ind, ev:i.ev, tasks:i.tasks })))];
  return { stages, indCols, health, done: live.filter(i => i.ev.state === 'done' || i.ev.state === 'late').length, total: live.length };
}


/* ==========================================================================
   View model: every row (shipment or pre-shipment deal) becomes four stages
   of steps with one status each:
   done · late (done after breach) · progress · soon (due within 2 days) ·
   overdue · waiting (blocker / someone else) · todo · unset (trigger not set)
   ========================================================================== */
const STAGES = ['Prospect','Pre-Booking','Booking','Post Booking'];
const SEG_W = [16, 23, 23, 38];
const DONE_ST = st => st === 'done' || st === 'late';
const teamOf = role => /Sales/.test(role || '') ? 'Sales' : /Pricing|Commercial/.test(role || '') ? 'Commercial' : /Finance/.test(role || '') ? 'Finance' : (role === 'Customer' || /external/.test(role || '')) ? 'Customer' : 'Operations';
const PRE_SHORT = { 'Log enquiry and qualify the lead':'Customer contacted', 'Run customer finance review':'Finance review', 'Request rates from pricing':'RFQ', 'Issue quote to customer':'Quote issued', 'Receive quote acceptance and hand over to Ops':'Quote accepted' };
const pad2 = n => String(n).padStart(2, '0');
function stamp(d){ d = OP.fmt.toDate(d); if (!d || isNaN(d)) return '—'; const t = d.getHours() || d.getMinutes() ? `, ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : ''; return d.toLocaleDateString('en-GB', { day:'numeric', month:'short' }) + t; }
const uname = id => (OP.user(id) || {}).name || '—';
const modeWord = s => /Ocean/.test(s.mode) ? 'ocean' : /Air/.test(s.mode) ? 'air' : 'road';

function evStatus(ev, flagged){
  switch (ev.state){
    case 'done': return 'done'; case 'late': return 'late'; case 'breached': return 'overdue';
    case 'atrisk': return flagged || /Blocker|No response/.test(ev.reason || '') ? 'waiting' : 'soon';
    case 'ontrack': return 'progress'; case 'unset': return 'unset'; case 'na': return 'na';
    default: return 'todo';
  }
}
/* ---------------- SLA escalations (js/escalations.js) ----------------
   A mapped step is On time while no escalation fired for its key, At risk once
   an L1 fired and Breached once an L2 fired (any cycle, up to completion). */
function recordsFor(deal, s){
  const ids = { deal: deal ? [deal.id] : [], rfq: [], quote: [], ship: [] };
  const add = (k, v) => { if (v && !ids[k].includes(v)) ids[k].push(v); };
  if (deal){
    (deal.rfqIds || []).forEach(x => add('rfq', x)); (D.rfqs || []).filter(r => r.dealId === deal.id).forEach(r => add('rfq', r.id));
    (deal.quoteIds || []).forEach(x => add('quote', x)); (D.quotes || []).filter(q => q.dealId === deal.id || ids.rfq.includes(q.rfqId)).forEach(q => add('quote', q.id));
  }
  if (s){ add('ship', s.id); if (s.quoteId){ add('quote', s.quoteId); const q = OP.quote(s.quoteId); if (q) add('rfq', q.rfqId); } }
  return ids;
}
const ESC_MAP = {
  'Customer contacted': [['opp','deal']], 'Qualified': [['qualify','deal'],['review','deal']], 'Finance review': [['qualify','deal'],['review','deal']],
  'RFQ': [['rfq','deal']], 'Rate request': [['quote','rfq']], 'Margin gate': [['margin','quote']], 'Quote issued': [['quote','rfq'],['approve','quote']],
  'Quote accepted': [['accept','quote']], 'Credit & payment terms': [['credit','quote']], 'Job opened': [['booking','ship']], 'Booking': [['booking','ship']],
};
function escInfo(name, ids){
  const pairs = ESC_MAP[name]; if (!pairs) return null;
  const list = (D.escalations || []).filter(e => pairs.some(([step, k]) => e.step === step && ids[k].includes(e.entityId)));
  if (!list.length) return { level:0, open:false };
  const level = Math.max(...list.map(e => e.level));
  const top = list.filter(e => e.level === level).sort((a, b) => new Date(b.at) - new Date(a.at))[0];
  return { level, open: list.some(e => e.status === 'open'), recipient: top.recipient, at: new Date(top.at) };
}
function applyEsc(steps, ids){
  steps.forEach(x => {
    const info = escInfo(x.name, ids); if (!info) return;
    x.esc = info; x.mapped = true;
    if (DONE_ST(x.status)) x.status = 'done';
    else x.status = info.level === 2 ? 'breached' : info.level === 1 ? 'atrisk' : 'todo';
  });
}
function finish(r){
  const steps = r.stages.flatMap((st, si) => st.steps.map(x => Object.assign(x, { si })));
  const cur = steps.find(x => !DONE_ST(x.status) && x.status !== 'unset' && x.status !== 'na');
  if (cur){ cur.current = true; if (cur.status === 'todo') cur.status = 'progress'; }
  r.curStage = cur ? cur.si : (r.lost ? 0 : 4);
  r.curStep = cur ? cur.short || cur.name : 'Complete';
  r.stages.forEach((st, si) => { st.state = r.lost ? 'lost' : si < r.curStage ? 'done' : si === r.curStage ? 'progress' : 'todo'; st.done = st.steps.filter(x => DONE_ST(x.status)).length; st.total = st.steps.filter(x => x.status !== 'unset').length; });
  const live = r.lost ? [] : steps;
  const lvl = x => x.esc ? x.esc.level : 0;
  r.dot = live.some(x => lvl(x) === 2 || x.status === 'overdue') ? 'red' : live.some(x => lvl(x) === 1 || x.status === 'waiting') ? 'gold' : null;
  r.doneCount = steps.filter(x => DONE_ST(x.status)).length; r.total = steps.filter(x => x.status !== 'unset').length;
  r.isDone = !r.lost && (r.complete || !cur);
  r.health = r.lost ? 'lost' : r.dot === 'red' ? 'breached' : r.dot === 'gold' ? 'atrisk' : r.isDone ? 'complete' : 'ontrack';
  return r;
}

function shipmentModel(s){
  S().ensure && S().ensure(s);
  const a = analyse(s), deal = s.dealId && OP.deal(s.dealId), q = s.quoteId && OP.quote(s.quoteId), rfqId = q && q.rfqId;
  const ops = OP.user(s.ownerId);
  const taskStep = m => {
    const short = PRE_SHORT[m.name] || m.name, isSales = /Sales/.test(m.responsibility);
    const owner = isSales && deal ? uname(deal.ownerId) : /Pricing/.test(m.responsibility) && q ? uname(q.preparedById) : ((S().resolveOwners(s, m.responsibility)[0] || {}).name || '—');
    const st = done(m) ? (m.completedSlaHealth === 'Breached' ? 'late' : 'done') : m.dueDate && m.dueDate.getTime() < nowMs() ? 'overdue' : m.flagged ? 'waiting' : 'todo';
    const href = short === 'RFQ' && rfqId ? OP.link('rfq', rfqId) : short === 'Quote issued' && q ? OP.link('quotes', q.id) : short === 'Customer contacted' && deal ? OP.link('crm', 'deal', deal.id) : null;
    return { name: short, full: m.name, team: teamOf(m.responsibility), owner, status: st, at: done(m) ? m.completedAt : null, due: m.dueDate, href, flag: m.flagged && !done(m) ? lastFlag(m) : null, tasks: [] };
  };
  const indStep = i => {
    const t0 = i.tasks[0], flagged = i.tasks.some(m => !done(m) && m.flagged);
    const owner = i.ind.trigger.kind === 'system' ? (i.ind.id === 'survey' ? 'Customer' : ops ? ops.name : '—') : ((t0 && (S().resolveOwners(s, t0.responsibility)[0] || {}).name) || (ops ? ops.name : '—'));
    const team = i.ind.id === 'survey' ? 'Commercial' : ['cost','invoice','paid'].includes(i.ind.id) ? 'Finance' : t0 ? teamOf(t0.responsibility) : 'Operations';
    const f = flagged ? lastFlag(i.tasks.find(m => !done(m) && m.flagged)) : null;
    return { name: i.label, team, owner, status: evStatus(i.ev, flagged), ev: i.ev, at: i.ev.completedAt, due: i.ev.due, reason: i.ev.reason, note: i.ev.note, unsetNote: i.ind.trigger.note,
      href: i.ind.id === 'job-opened' ? OP.link('shipments', s.id) : i.ind.id === 'booking' ? OP.link('shipments', s.id, 'progress') : ['cost','paid'].includes(i.ind.id) ? OP.link('shipments', s.id, 'propay') : null,
      flag: f, tasks: i.ind.trigger.kind === 'system' ? [] : i.tasks, survey: i.ind.id === 'survey' && i.ev.sentAt && i.ev.state !== 'done' };
  };
  const stages = a.stages.map((c, si) => ({ label: STAGES[si], steps: si < 2 ? c.tasks.map(taskStep) : c.indicators.filter(i => i.ev.state !== 'na').map(indStep),
    href: si === 0 ? (deal ? OP.link('crm', 'deal', deal.id) : null) : si === 1 ? (q ? OP.link('quotes', q.id) : null) : OP.link('shipments', s.id, 'progress') }));
  // credit & payment terms: done once the shipment exists (between acceptance and job opened)
  const preSteps = stages[1].steps, lastPre = preSteps.length ? preSteps[preSteps.length - 1].at : null;
  const opened = s.activatedAt || OP.fmt.toDate(s.created);
  const creditAt = lastPre && opened ? new Date(lastPre.getTime() + Math.max(0, opened - lastPre) / 2) : opened;
  preSteps.push({ name:'Credit & payment terms', team:'Finance', owner:'Finance', status:'done', at:creditAt, href: deal ? OP.link('crm', 'deal', deal.id) : null, tasks:[] });
  const ids = recordsFor(deal, s);
  stages.forEach(st => applyEsc(st.steps, ids));
  const rfqRec = rfqId ? OP.rfq(rfqId) : deal && (deal.rfqIds || []).map(OP.rfq).filter(Boolean).slice(-1)[0];
  const qRec = q || (deal && (deal.quoteIds || []).map(OP.quote).filter(Boolean).slice(-1)[0]);
  return finish({ kind:'shipment', key:'s:' + s.id, id:s.id, primary: deal ? deal.id : s.id, child: deal ? s.id : 'No deal', noDeal: !deal,
    linked: [rfqRec && ['RFQ', rfqRec.id, OP.link('rfq', rfqRec.id)], qRec && ['Quote', qRec.id, OP.link('quotes', qRec.id)], ['Shipment', s.id, OP.link('shipments', s.id)]].filter(Boolean), ref:s, customer:s.customer, route:`${s.route} (${modeWord(s)})`, value:s.sell, currency:s.currency || 'USD',
    owner: deal ? uname(deal.ownerId) : (ops ? ops.name : '—'), ownerLabel: deal ? 'Deal owner' : 'Ops owner', ownerId: deal ? deal.ownerId : s.ownerId, created: deal ? deal.created : s.created, createdAt: deal ? S().dealTimeline(deal, null, null).created : null,
    lost: s.status === 'Cancelled', lostLabel:'Cancelled', complete: s.status === 'Completed' || s.status === 'Delivered', stages, status: s.status });
}

const DEAL_ORDER = { prospect:0, contacted:1, qualified:2, quote:3, closed:4 };
function dealModel(d){
  const lvl = DEAL_ORDER[d.stage] || 0, won = d.outcome === 'won';
  const rfq = (d.rfqIds || []).map(OP.rfq).filter(Boolean).slice(-1)[0];
  const qs = (d.quoteIds || []).map(OP.quote).filter(Boolean), q = qs.slice(-1)[0];
  const tl = S().dealTimeline(d, q, rfq);
  const owner = uname(d.ownerId), pricer = rfq ? uname(rfq.pricingOwnerId) : '—';
  const H = 36e5;
  const st = (key, extra) => Object.assign({ status: tl[key] ? 'done' : 'todo', at: tl[key] }, extra);
  const P = [
    st('created', { name:'Deal created', team:'Sales', owner, href:OP.link('crm','deal',d.id) }),
    st('contacted', { name:'Customer contacted', team:'Sales', owner, target:24 * H }),
    st('qualified', { name:'Qualified', team:'Sales', owner, target:72 * H, waiting: d.readyForQualified && !tl.qualified ? 'Waiting on Finance review' : null }),
    st('rfq', { name:'RFQ', team:'Sales', owner, href: rfq ? OP.link('rfq', rfq.id) : null, target:72 * H }),
  ];
  const B = [
    st('rate', { name:'Rate request', team:'Commercial', owner:pricer, target:48 * H, overdueFlag: rfq && rfq.status === 'Expired' }),
    st('margin', { name:'Margin gate', team:'Commercial', owner: q ? uname(q.preparedById) : '—', target:24 * H, waiting: q && q.belowMargin && !tl.margin ? 'Waiting on margin approval' : null }),
    st('quote', { name:'Quote issued', team:'Sales', owner, href: q ? OP.link('quotes', q.id) : null, target:24 * H }),
    st('accepted', { name:'Quote accepted', team:'Sales', owner, target:7 * 24 * H, waiting: q && q.status === 'Sent' ? 'Waiting on the customer' : null }),
    { name:'Credit & payment terms', team:'Finance', owner: uname((D.users || []).find(u => u.role === 'Finance' && u.status === 'Active')?.id), status:'todo', at:null, href:OP.link('crm','deal',d.id) },
  ];
  const later = stage => INDICATORS.filter(i => i.stage === stage).map(i => ({ name:i.label, team: ['cost','invoice','paid'].includes(i.id) ? 'Finance' : i.id === 'survey' ? 'Commercial' : 'Operations', owner:'—', status:'todo' }));
  const stages = [{ label:STAGES[0], steps:P, href:OP.link('crm','deal',d.id) }, { label:STAGES[1], steps:B, href: q ? OP.link('quotes', q.id) : rfq ? OP.link('rfq', rfq.id) : null },
    { label:STAGES[2], steps:later('Booking') }, { label:STAGES[3], steps:later('Post-Booking') }];
  const lost = d.outcome === 'lost';
  const ids = recordsFor(d, null);
  stages.forEach(st => applyEsc(st.steps, ids));
  return finish({ kind:'deal', key:'d:' + d.id, id:d.id, primary:d.id, child: q ? q.id : rfq ? rfq.id : '',
    linked: [rfq && ['RFQ', rfq.id, OP.link('rfq', rfq.id)], q && ['Quote', q.id, OP.link('quotes', q.id)]].filter(Boolean), ref:d, customer:d.name, route: d.route || (rfq ? `${(rfq.origin || '').split(/[,(]/)[0].trim()} → ${(rfq.destination || '').split(/[,(]/)[0].trim()}` : d.product), value:d.amount, currency:d.currency || 'USD',
    owner, ownerLabel:'Deal owner', ownerId:d.ownerId, created:d.created, createdAt:tl.created, lost, lostLabel: d.lostReason ? 'Lost · ' + d.lostReason : 'Lost', complete:false, stages, status: lost ? 'Lost' : d.stage });
}

function allRows(){
  S().ensureAll && S().ensureAll();
  const ships = D.shipments.map(shipmentModel);
  const shipDeals = new Set(D.shipments.map(s => s.dealId).filter(Boolean));
  const deals = (D.deals || []).filter(d => !shipDeals.has(d.id) && !(d.shipmentIds || []).length).map(dealModel);
  return [...ships, ...deals].sort((a, b) => String(b.created).localeCompare(String(a.created)) || b.id.localeCompare(a.id));
}

/* ---------------- list ---------------- */
const ui = { q:'', show:'open', group:'none' };
try { const g = localStorage.getItem('ld-group2'); if (g) ui.group = g; const s = localStorage.getItem('ld-show'); if (s) ui.show = s; } catch(e){}
const savePref = () => { try { localStorage.setItem('ld-group2', ui.group); localStorage.setItem('ld-show', ui.show); } catch(e){} };
const SHOW = [['open','In flight'],['all','All rows'],['breached','Breached (L2)'],['atrisk','At risk (L1)'],['complete','Completed'],['lost','Lost or cancelled']];
function filtered(rows){
  const q = ui.q.trim().toLowerCase();
  return rows.filter(r => {
    if (ui.show === 'open' && (r.lost || r.isDone)) return false;
    if (ui.show === 'complete' && !r.isDone) return false;
    if (['breached','atrisk','lost'].includes(ui.show) && r.health !== ui.show) return false;
    return !q || [r.primary, r.id, ...(r.linked || []).map(x => x[1]), r.customer, r.route, r.owner].some(v => String(v || '').toLowerCase().includes(q));
  });
}
function track(r){
  if (r.lost) return `<div class="ld-track lost">${SEG_W.map((w, i) => `<span class="ld-seg" style="flex:${w}">${i === 0 ? `<span class="ld-lostchip">${OP.icon('x', 12, 2.6)}${esc(r.kind === 'deal' ? 'Lost' : r.lostLabel)}</span>` : ''}</span>`).join('')}</div>`;
  return `<div class="ld-track">${r.stages.map((st, i) => `<span class="ld-seg ${st.state}" style="flex:${SEG_W[i]}">${st.state === 'progress' ? `<span class="ld-stepchip" title="${esc(r.curStep)}">${esc(r.curStep)}</span>` : ''}</span>`).join('')}</div>`;
}
function rowHtml(r){
  return `<div class="ld-row" data-key="${esc(r.key)}" tabindex="0" role="button" aria-label="Open ${esc(r.primary)}${r.kind === 'shipment' ? ' · ' + esc(r.id) : ''}">
    <div class="ld-who"><div class="ld-id"><span class="ld-pid">${esc(r.primary)}</span>${r.child ? `<span class="ld-child ${r.noDeal ? 'nodeal' : ''}">· ${esc(r.child)}</span>` : ''}${r.dot ? `<span class="ld-dot ${r.dot}" title="${r.dot === 'red' ? 'Breached (L2)' : 'At risk (L1)'}"></span>` : ''}</div><div class="ld-cust">${esc(r.customer)}</div></div>
    ${track(r)}</div>`;
}
function drawList(root){
  const rows = allRows();
  const list = filtered(rows);
  const box = root.querySelector('#ld-list');
  if (!list.length){ box.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('search', 22)}</div><h3>Nothing matches${ui.q ? ` “${esc(ui.q)}”` : ''}</h3><p>Try another search or show all rows.</p></div>`; return; }
  let groups = [{ title:null, rows:list }];
  if (ui.group !== 'none'){
    const key = ui.group === 'stage' ? r => r.lost ? 'Lost or cancelled' : r.curStage > 3 ? 'Complete' : STAGES[r.curStage] : ui.group === 'type' ? r => r.kind === 'deal' ? 'Deals (pre-shipment)' : 'Shipments' : r => r.owner;
    const order = ui.group === 'stage' ? [...STAGES, 'Complete', 'Lost or cancelled'] : null;
    const m = new Map(); list.forEach(r => { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    groups = [...m.entries()].sort((a, b) => order ? order.indexOf(a[0]) - order.indexOf(b[0]) : a[0].localeCompare(b[0])).map(([title, rows]) => ({ title, rows }));
  }
  box.innerHTML = `<div class="ld-scroll"><div class="ld-grid">
    <div class="ld-headrow"><div class="ld-h0">Shipment</div><div class="ld-hstages">${STAGES.map((s, i) => `<span style="flex:${SEG_W[i]}">${s}</span>`).join('')}</div></div>
    ${groups.map(g => `${g.title ? `<div class="ld-ghead">${esc(g.title)} <span>${g.rows.length}</span></div>` : ''}${g.rows.map(rowHtml).join('')}`).join('')}
  </div></div>`;
}
const legend = () => `<div class="ld-legend">
  <span><i class="ld-sw done"></i>Completed</span><span><i class="ld-sw progress"></i>In progress</span><span><i class="ld-sw todo"></i>Not started</span><span><i class="ld-sw lost"></i>Lost</span>
  <span><span class="ld-dot red"></span>Breached (L2)</span><span><span class="ld-dot gold"></span>At risk (L1)</span></div>`;

/* ---------------- drawer ---------------- */
const CHIP = {
  done:['Done','ld-c-done'], late:['Done late','ld-c-late'], progress:['On time','ld-c-ontime'], soon:['Due soon','ld-c-soon'], overdue:['Overdue','ld-c-over'],
  waiting:['Waiting','ld-c-wait'], todo:['Not started','ld-c-todo'], unset:['Not set','ld-c-todo'],
  breached:['Breached','ld-c-over'], atrisk:['At risk','ld-c-wait'],
};
const escAgo = d => { const sec = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000)); return sec < 60 ? sec + 's ago' : sec < 3600 ? Math.floor(sec / 60) + 'm ago' : sec < 86400 ? Math.floor(sec / 3600) + 'h ago' : Math.floor(sec / 86400) + 'd ago'; };
function stepTime(x){
  if (DONE_ST(x.status)) return x.at ? stamp(x.at) : '—';
  if (x.mapped) return '—';
  if (x.current || x.status === 'overdue' || x.status === 'soon' || x.status === 'waiting') return x.due ? 'Due ' + stamp(x.due) : '—';
  return '—';
}
function stepSub(x){
  if (x.mapped && !DONE_ST(x.status)) return x.esc && x.esc.level ? `L${x.esc.level} → ${x.esc.recipient} · ${escAgo(x.esc.at)}` : '';
  if (x.mapped) return x.esc && x.esc.level ? `escalated to ${x.esc.recipient}` : '';
  if (x.status === 'late') return 'after breach';
  if (x.status === 'overdue'){ const over = x.overBy || (x.due ? nowMs() - x.due.getTime() : 0); return over > 0 ? dur(over) + ' over' : ''; }
  if ((x.status === 'progress' || x.status === 'soon') && x.due){ const left = x.due.getTime() - nowMs(); return left > 0 ? 'due in ' + dur(left) : ''; }
  if (x.status === 'waiting') return x.waiting || (x.flag ? 'blocker flagged' : x.reason ? 'reminder sent' : '');
  if (x.status === 'unset') return 'trigger not set';
  return '';
}
function stepRow(r, x){
  const lv = x.esc ? x.esc.level : 0, isDone = DONE_ST(x.status);
  const [lbl, cls] = isDone && x.mapped && lv === 2 ? ['Done · breached (L2)', 'ld-c-late'] : isDone && x.mapped && lv === 1 ? ['Done · at risk (L1)', 'ld-c-wait'] : (CHIP[x.status] || CHIP.todo);
  const circle = isDone ? `<span class="ld-circ done ${x.status === 'late' || lv === 2 ? 'late' : lv === 1 ? 'l1' : ''}">${OP.icon('check', 13, 3)}</span>` : `<span class="ld-circ ${x.status}"></span>`;
  const sub = stepSub(x);
  const s = r.kind === 'shipment' ? r.ref : null;
  const tasks = x.tasks && x.tasks.length ? `<details class="ld-tasks"><summary>${x.tasks.filter(done).length}/${x.tasks.length} team tasks</summary>${x.tasks.map(m => {
    const dn = done(m), over = !dn && m.dueDate && m.dueDate.getTime() < nowMs(), o = S().resolveOwners(s, m.responsibility)[0];
    return `<div class="ld-task"><span class="ld-tick ${dn ? 'on' : ''}">${dn ? OP.icon('check', 10, 3) : ''}</span><div><div class="ld-tn">${esc(m.name)}</div><div class="ld-tm">${o ? esc(o.name) + ' · ' : ''}${esc(m.responsibility)}</div></div><div class="ld-td ${over ? 'bad' : ''}">${dn ? (m.completedAt ? stamp(m.completedAt) : 'Done') : over ? dur(nowMs() - m.dueDate) + ' over' : m.dueDate ? 'Due ' + stamp(m.dueDate) : '—'}</div></div>`; }).join('')}</details>` : '';
  return `<div class="ld-step ${x.current ? 'current' : ''} ${x.status === 'unset' || (x.status === 'todo' && !x.current) ? 'dim' : ''}">
    ${circle}
    <div class="ld-sname"><div class="ld-sn">${x.href ? `<a href="${x.href}">${esc(x.name)} ${OP.icon('chevRight', 13, 2.4)}</a>` : `<span title="${esc(x.full || x.name)}">${esc(x.name)}</span>`}</div>
      <span class="ld-team">${esc(x.team)}</span>
      ${x.flag ? `<div class="ld-flagnote">${OP.icon('flag', 11)} ${esc(x.flag.note)} <span class="muted">— ${esc(x.flag.by)}</span></div>` : ''}
      ${x.status === 'unset' && x.unsetNote ? `<div class="xs muted">${esc(x.unsetNote)}</div>` : ''}
      ${x.survey ? `<button class="link xs" data-survey="1">Record customer survey response (demo)</button>` : ''}
      ${tasks}</div>
    <div class="ld-sowner">${esc(x.owner || '—')}</div>
    <div class="ld-stime">${stepTime(x)}</div>
    <div class="ld-schip"><span class="ld-chip ${cls}">${lbl}</span>${sub ? `<div class="xs muted">${esc(sub)}</div>` : ''}</div>
  </div>`;
}
function openDrawer(key, root){
  let r = allRows().find(x => x.key === key); if (!r) return;
  const dr = OP.drawer({ title:'', width:600, onClose(){ if (live.drawer && live.drawer.key === key) live.drawer = null; }, body:'<div class="ld-dbody"></div>', foot:'<div class="ld-dfoot small muted">Times in Lagos time (WAT). Sales-to-booking steps follow the SLA escalation engine: L1 → Head of …, L2 → CEO.</div>',
    onOpen(w){ w.querySelector('.op-drawer').classList.add('ld-drawer'); } });
  const draw = () => {
    r = allRows().find(x => x.key === key) || r;
    const w = dr.root, cur = r.stages[Math.min(r.curStage, 3)];
    w.querySelector('.op-drawer-head > div').innerHTML = `<h3 class="ld-dtitle">${esc(r.primary)}</h3><div class="ld-dsub">${esc(r.customer)}${r.noDeal ? ' · <span class="ld-nodeal">No deal linked</span>' : ''}</div>
      ${(() => { const deal = r.kind === 'deal' ? r.ref : (r.ref.dealId && OP.deal(r.ref.dealId)); const sibs = deal ? (deal.shipmentIds || []).filter(x => x !== r.id && OP.shipment(x)) : [];
        const items = r.linked.concat(r.kind === 'deal' ? (deal.shipmentIds || []).filter(x => OP.shipment(x)).map(x => ['Shipment', x, OP.link('shipments', x)]) : []);
        return items.length ? `<div class="ld-linked"><span class="ld-lk">Linked records</span>${items.map(([t, id, h], i) => `${i ? `<span class="ld-arrow">→</span>` : ''}<a href="${h}" title="${t}">${esc(id)}</a>`).join('')}${sibs.length ? `<span class="ld-sibs">also ${sibs.map(x => `<a href="${OP.link('shipments', x)}">${esc(x)}</a>`).join(', ')}</span>` : ''}</div>` : ''; })()}`;
    const curLabel = r.lost ? r.lostLabel : r.curStage > 3 ? 'Complete' : `${cur.label} · ${r.curStep}`;
    w.querySelector('.ld-dbody').innerHTML = `
      <div class="ld-facts">
        <div><div class="k">Route</div><div class="v">${esc(r.route || '—')}</div></div>
        <div><div class="k">${r.kind === 'deal' ? 'Deal value' : 'Sell value'}</div><div class="v gold strong">${r.value ? OP.fmt.money(r.value, r.currency) : '—'}</div></div>
        <div><div class="k">${esc(r.ownerLabel)}</div><div class="v">${esc(r.owner)}</div></div>
        <div><div class="k">Created</div><div class="v">${stamp(r.createdAt || r.created)}</div></div>
      </div>
      <div class="ld-pills"><span class="ld-pill ${r.lost ? 'lost' : 'dark'}">${esc(curLabel)}</span><span class="ld-pill soft">${r.doneCount} of ${r.total} done</span>
        ${r.kind === 'shipment' ? `<a class="ld-pill link-pill" href="${OP.link('shipments', r.id, 'progress')}">Open shipment ${OP.icon('arrowRight', 13)}</a>` : `<a class="ld-pill link-pill" href="${OP.link('crm', 'deal', r.id)}">Open deal ${OP.icon('arrowRight', 13)}</a>`}</div>
      <div class="ld-dlegend"><span><i class="ld-circ done sm"></i>Completed</span><span><i class="ld-circ progress sm"></i>In progress</span><span><i class="ld-circ breached sm"></i>Breached (L2)</span><span><i class="ld-circ atrisk sm"></i>At risk (L1)</span><span><i class="ld-circ todo sm"></i>Not started</span></div>
      ${r.stages.map(st => `<section class="ld-stage">
        <div class="ld-stagehead">${st.href ? `<a class="ld-stagelink" href="${st.href}">${esc(st.label)} ${OP.icon('chevRight', 15, 2.4)}</a>` : `<span class="ld-stagelink">${esc(st.label)}</span>`}
          <span class="ld-pbar"><i style="width:${st.total ? st.done / st.total * 100 : 0}%"></i></span><span class="small ink2 nowrap">${st.done} of ${st.total}</span></div>
        ${st.steps.map(x => stepRow(r, x)).join('')}</section>`).join('')}`;
  };
  draw();
  live.drawer = { key, draw };
  dr.root.querySelector('.op-drawer-body').addEventListener('click', e => {
    if (e.target.closest('[data-survey]') && r.kind === 'shipment'){ r.ref.surveyResponse = { at:S().now() }; OP.emit('data', { type:'shipment', id:r.id }); draw(); drawList(root); OP.toast('Survey response recorded'); }
  });
}

let timer = null;
const live = { root:null, drawer:null };
OP.register('leadership', {
  title:'Leadership View', icon:'brain',
  render(el){
    const root = OP.h('<div class="ld-root"></div>'); el.append(root);
    OP.setCrumbs([{ label:'Leadership View' }]);
    if (!OP.can('leadership.view')){ root.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('lock', 24)}</div><h3>No access to Leadership View</h3><p>Your role can't view leadership dashboards. Switch to a Leadership or Super Admin user to see it.</p></div>`; return; }
    if (!OP.ship){ root.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('brain', 24)}</div><h3>Milestone data isn't loaded</h3><p>The Shipments module provides the task data this view reads.</p></div>`; return; }
    root.innerHTML = `
      <div class="card ld-card">
        <div class="ld-cardhead"><h2>Shipments</h2>
          <div class="ld-tools">
            <label class="search">${OP.icon('search', 17)}<input class="input" id="ld-q" placeholder="Search job, deal, customer…" value="${esc(ui.q)}"></label>
            <select class="select" id="ld-show" aria-label="Show">${OP.options(SHOW.map(([value, label]) => ({ value, label })), ui.show)}</select>
            <select class="select" id="ld-group" aria-label="Group by">${OP.options([{value:'none',label:'No grouping'},{value:'stage',label:'Group by stage'},{value:'type',label:'Deals vs shipments'},{value:'owner',label:'Group by owner'}], ui.group)}</select>
          </div></div>
        ${legend()}
        <div id="ld-list"></div>
      </div>`;
    live.root = root; live.drawer = null;
    drawList(root);
    root.querySelector('#ld-q').oninput = e => { ui.q = e.target.value; drawList(root); };
    root.querySelector('#ld-show').onchange = e => { ui.show = e.target.value; savePref(); drawList(root); };
    root.querySelector('#ld-group').onchange = e => { ui.group = e.target.value; savePref(); drawList(root); };
    root.addEventListener('click', e => { const r = e.target.closest('.ld-row[data-key]'); if (r) openDrawer(r.dataset.key, root); });
    root.addEventListener('keydown', e => { const r = e.target.closest && e.target.closest('.ld-row[data-key]'); if (r && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); openDrawer(r.dataset.key, root); } });
    clearInterval(timer);
    timer = setInterval(() => { if (!document.body.contains(root)){ clearInterval(timer); return; } if (!document.querySelector('.op-drawer-wrap,.op-overlay')) drawList(root); }, 60000);
  },
});
// live: escalations firing (and shipment/deal changes) update the list and an open drawer in place
OP.on('data', p => {
  if (!p || !OP.current || OP.current.mod !== 'leadership' || !live.root || !document.body.contains(live.root)) return;
  if (live.drawer){ try { live.drawer.draw(); } catch(e){ console.error(e); } }
  const a = document.activeElement;
  if (a && live.root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  if (!document.querySelector('.op-overlay')) drawList(live.root);
});
})();
