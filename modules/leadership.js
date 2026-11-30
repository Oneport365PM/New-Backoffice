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
const PRE_SHORT = { 'Customer qualified (check 1)':'Finance review', 'Customer qualified (check 2)':'Qualified', 'RFQ logged':'RFQ', 'RFQ: confirm scope (compliant or controlled)':'RFQ',
  'Quote sent to customer':'Quote issued', 'Credit and terms':'Credit & payment terms',
  'Accept or reject quote; move accepted job to Ops stage':'Quote accepted', 'Accept or reject quote on Logitude / BO 2.0; move accepted job to Ops stage':'Quote accepted',
  'Accept or reject quote (compliant, benchmark or compromise); move accepted job to Ops stage':'Quote accepted' };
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
  'RFQ': [['rfq','deal']], 'Rate request': [['quote','rfq']], 'Quoting': [['quote','rfq']], 'Margin gate': [['margin','quote']], 'Quote issued': [['quote','rfq'],['approve','quote']],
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
  // 'Credit and terms' comes from the workbook's Pre-Booking list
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
ui.group = 'none'; ui.show = 'all';   // the live tracker has no show / grouping controls: every job, ungrouped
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
function rowDotTitle(r){
  const steps = r.stages.flatMap(st => st.steps);
  const open = steps.filter(x => !DONE_ST(x.status) && sevOf(x)).sort((a, b) => sevOf(b) - sevOf(a))[0];
  const hist = steps.filter(x => histLvl(x)).sort((a, b) => histLvl(b) - histLvl(a))[0];
  if (open) return `${sevOf(open) === 2 ? 'Breached' : 'At risk'} · ${open.name}`;
  if (hist) return `${hist.esc.level === 2 ? 'Breached' : 'At risk'} earlier · ${hist.name}`;
  return r.dot === 'red' ? 'Breached' : 'At risk';
}
function rowHtml(r){
  return `<div class="ld-row" data-key="${esc(r.key)}" tabindex="0" role="button" aria-label="Open ${esc(r.primary)}${r.kind === 'shipment' ? ' · ' + esc(r.id) : ''}">
    <div class="ld-who"><div class="ld-id"><span class="ld-pid">${esc(r.primary)}</span>${r.child ? `<span class="ld-child ${r.noDeal ? 'nodeal' : ''}">· ${esc(r.child)}</span>` : ''}${r.dot ? `<span class="ld-dot ${r.dot}" title="${esc(rowDotTitle(r))}"></span>` : ''}</div><div class="ld-cust">${esc(r.customer)}</div></div>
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
/* ==========================================================================
   Job scorecard (Phase 1, per job): gross profit & margin, quote turnaround,
   cost variance. Actual cost = Approved, Part paid and Paid payables only.
   ========================================================================== */
const Q_FX = { USD:1, EUR:0.92, GBP:0.79 };                       // per US$1, as in quotes.js; NGN uses the quote's own rate
const COUNTED = ['Approved','Part paid','Paid'];
const fxOf = q => +((q && q.fx) || D.fxNGNperUSD || 1550);
const toUsd = (amt, cur, q) => { const a = +amt || 0; if (!cur || cur === 'USD') return a; if (cur === 'NGN') return a / fxOf(q); return a / (Q_FX[cur] || 1); };
const usd = n => n == null || isNaN(n) ? '—' : OP.fmt.money(Math.round(n), 'USD');
const pctTxt = n => n == null || !isFinite(n) ? '—' : (n * 100).toFixed(1) + '%';
const tAt = v => { if (!v) return null; if (v instanceof Date) return v; const d = /T\d/.test(v) ? new Date(v) : OP.fmt.toDate(v); return d && !isNaN(d) ? d : null; };
const demoNow = () => { const n = new Date(), d = new Date(OP.TODAY); d.setHours(n.getHours(), n.getMinutes(), n.getSeconds(), 0); return d; };
function human(ms){ if (ms == null || ms < 0) return '—'; const m = Math.round(ms / 60000); if (m < 60) return m + 'm'; const h = Math.floor(m / 60), mm = m % 60; if (h < 24) return mm ? `${h}h ${mm}m` : `${h}h`; const d = Math.floor(h / 24), hh = h % 24; return hh ? `${d}d ${hh}h` : `${d}d`; }

function jobQuotes(r){
  const deal = r.kind === 'deal' ? r.ref : (r.ref.dealId && OP.deal(r.ref.dealId));
  const ids = recordsFor(deal, r.kind === 'shipment' ? r.ref : null);
  return (D.quotes || []).filter(q => ids.quote.includes(q.id) || (deal && q.dealId === deal.id));
}
function jobQuote(r){
  const qs = jobQuotes(r); if (!qs.length) return null;
  if (r.kind === 'shipment' && r.ref.quoteId){ const q = OP.quote(r.ref.quoteId); if (q) return q; }
  const t = q => String(q.sentAt || q.issued || '');
  const by = st => qs.filter(q => st.includes(q.status)).sort((a, b) => t(b).localeCompare(t(a)))[0];
  return by(['Accepted']) || by(['Sent']) || qs.find(q => q.approval && q.approval.status === 'Approved') || qs.slice().sort((a, b) => t(b).localeCompare(t(a)))[0];
}
function catOf(c, q){
  const sec = c.section || '', d = String(c.desc || '').toLowerCase();
  if (/ro-?ro/.test(d)) return 'Ro-Ro freight';
  if (sec === 'Ocean Freight') return 'Ocean freight'; if (sec === 'Air Freight') return 'Air freight'; if (sec === 'Haulage') return 'Haulage';
  if (/\bthc\b|terminal|port charge/.test(d)) return 'Terminal handling';
  if (/demurrage/.test(d)) return 'Demurrage'; if (/storage/.test(d)) return 'Storage';
  if (/nafdac|\bson\b|soncap|permit/.test(d)) return 'Regulatory permit';
  if (/custom|clearance|brokerage|paar|form m/.test(d)) return 'Customs clearance';
  if (/insurance/.test(d)) return 'Insurance';
  if (/doc|\bbl\b|bill of lading/.test(d)) return 'Documentation';
  if (/screening|ground handling|handling/.test(d)) return 'Ground handling';
  if (/haul|truck|delivery|pickup/.test(d)) return 'Haulage';
  if (/air freight|airfreight/.test(d)) return 'Air freight';
  if (/ocean freight|sea freight|freight/.test(d)) return 'Ocean freight';
  return 'Other';
}
const FREIGHT = ['Ocean freight','Air freight','Ro-Ro freight'];
function scoreData(r){
  const q = jobQuote(r), s = r.kind === 'shipment' ? r.ref : null;
  const out = { q, s, final: !!s && (s.status === 'Delivered' || s.status === 'Completed') };
  if (q){
    let sell = 0, cost = 0; const cats = {};
    (q.charges || []).forEach(c => { const cur = c.cur || q.currency, qty = +c.qty || 0;
      const cs = toUsd((+c.cost || 0) * qty, cur, q), sl = toUsd((+c.sell || 0) * qty, cur, q);
      cost += cs; sell += sl; const k = catOf(c, q), b = cats[k] = cats[k] || { quoted:0, lines:0, vendors:new Set(), actual:0, payVendors:new Set() };
      b.quoted += cs; b.lines++; if (FREIGHT.includes(k) && (c.carrier || q.carrier)) b.vendors.add(c.carrier || q.carrier); });
    sell -= toUsd(+q.discount || 0, q.currency, q);
    out.quoted = { sell, cost, gp: sell - cost, margin: sell > 0 ? (sell - cost) / sell : null };
    out.cats = cats;
  }
  if (s){
    const pays = (D.payables || []).filter(p => p.shipmentId === s.id && COUNTED.includes(p.status));
    const cats = out.cats = out.cats || {};
    let cost = 0;
    pays.forEach(p => { const v = toUsd(p.amount, p.currency, q); cost += v; const b = cats[p.category] = cats[p.category] || { quoted:0, lines:0, vendors:new Set(), actual:0, payVendors:new Set() }; b.actual += v; b.paid = true; b.payVendors.add(p.vendor); });
    out.payCount = pays.length;
    if (out.quoted && !pays.length){ out.actual = null; out.noCosts = true; out.lines = Object.values(cats).reduce((n, b) => n + b.lines, 0); out.unbilled = out.lines; }
    else if (out.quoted){ out.actual = { sell: out.quoted.sell, cost, gp: out.quoted.sell - cost, margin: out.quoted.sell > 0 ? (out.quoted.sell - cost) / out.quoted.sell : null };
      out.unbilled = Object.values(cats).filter(b => b.lines && !b.paid).reduce((n, b) => n + b.lines, 0);
      out.lines = Object.values(cats).reduce((n, b) => n + b.lines, 0); }
    else out.actual = { sell:null, cost, gp:null, margin:null };
  }
  // quote turnaround: RFQ created → submitted for approval → approved → sent
  const rfq = q ? OP.rfq(q.rfqId) : null;
  if (rfq){
    const sentAt = tAt(q.sentAt) || (['Sent','Accepted','Declined'].includes(q.status) ? tAt(((q.history || []).find(h => /^Sent/.test(h.text)) || {}).at) || tAt(q.issued) : null);
    const pts = [['RFQ created', tAt(rfq.created)], ['Submitted for approval', q.approval && tAt(q.approval.at)], ['Approved', q.approval && q.approval.status === 'Approved' && tAt(q.approval.decidedAt)], ['Sent to customer', sentAt]]
      .filter(([, d]) => d);
    const start = pts[0] && pts[0][1];
    const end = sentAt || new Date(Math.max(demoNow().getTime(), ...pts.map(p => p[1].getTime())));
    out.tat = start ? { start, end, open: !sentAt, total: end - start, legs: pts.slice(1).map((p, i) => ({ to:p[0], ms: p[1] - pts[i][1], at:p[1] })),
      runningMs: sentAt ? 0 : end - pts[pts.length - 1][1], lastLabel: pts[pts.length - 1][0],
      owner: (OP.user(rfq.pricingOwnerId || q.preparedById) || {}).name || '—', rfqId: rfq.id } : null;
  }
  const deal = r.kind === 'deal' ? r.ref : (r.ref.dealId && OP.deal(r.ref.dealId));
  const step = (OP.SLA_STEPS || []).find(x => x.id === 'quote');
  out.sla = step ? step.sla : '8 hrs';
  out.slaMs = (parseFloat(out.sla) || 8) * 3600e3;
  out.esc = escInfo('Quote issued', recordsFor(deal, s));
  return out;
}
function gpChart(d){
  const Q = d.quoted, A = d.actual && d.actual.sell != null ? d.actual : null;
  const rows = [['Sell', Q.sell, A && A.sell], ['Cost', Q.cost, A && A.cost], ['GP', Q.gp, A && A.gp]];
  const max = Math.max(1, ...rows.flatMap(r => [Math.abs(r[1] || 0), Math.abs(r[2] || 0)]));
  const W = 520, L = 64, R = 96, bw = W - L - R, h = 14, gap = 4, rowH = A ? h * 2 + gap + 16 : h + 16;
  const bar = (y, v, cls) => { const w = Math.max(1, Math.abs(v) / max * bw); return `<rect class="${cls}${v < 0 ? ' neg' : ''}" x="${L}" y="${y}" width="${w.toFixed(1)}" height="${h}" rx="3"></rect><text class="ld-sv" x="${(L + w + 6).toFixed(1)}" y="${y + h - 3}">${esc(usd(v))}</text>`; };
  return `<svg class="ld-svg" viewBox="0 0 ${W} ${rows.length * rowH + 4}" role="img" aria-label="Quoted versus actual sell, cost and gross profit in US dollars">
    ${rows.map(([lbl, qv, av], i) => { const y = i * rowH + 4; return `<text class="ld-sl" x="0" y="${y + h - 3}">${lbl}</text>${bar(y, qv, 'ld-b-q')}${A ? bar(y + h + gap, av, 'ld-b-a') : ''}`; }).join('')}</svg>`;
}
function tatChart(t, slaMs){
  const W = 520, H = 30, scale = Math.max(t.total, slaMs) * 1.08;
  let x = 0; const cls = ['ld-leg1','ld-leg2','ld-leg3'];
  const segs = t.legs.map((l, i) => { const w = l.ms / scale * W; const r = `<rect class="${cls[i % 3]}" x="${x.toFixed(1)}" y="6" width="${Math.max(1, w).toFixed(1)}" height="18" rx="2"></rect>`; x += w; return r; }).join('');
  const run = t.open ? `<rect class="ld-legrun" x="${x.toFixed(1)}" y="6" width="${Math.max(1, t.runningMs / scale * W).toFixed(1)}" height="18" rx="2"></rect>` : '';
  const sx = slaMs / scale * W;
  return `<svg class="ld-svg" viewBox="0 0 ${W} ${H + 14}" role="img" aria-label="Quote turnaround legs against the SLA">
    <rect class="ld-track0" x="0" y="6" width="${W}" height="18" rx="3"></rect>${segs}${run}
    <line class="ld-slaline" x1="${sx.toFixed(1)}" x2="${sx.toFixed(1)}" y1="0" y2="${H}"></line><text class="ld-slatext" x="${Math.min(sx + 4, W - 70).toFixed(1)}" y="${H + 11}">SLA ${esc(human(slaMs))}</text></svg>`;
}
function varChart(rows){
  const W = 520, L = 140, C = L + (W - L) / 2, half = (W - L) / 2 - 70, h = 16, rh = 24;
  const max = Math.max(1, ...rows.map(r => Math.abs(r.v || 0)));
  return `<svg class="ld-svg" viewBox="0 0 ${W} ${rows.length * rh + 6}" role="img" aria-label="Cost variance by category">
    <line class="ld-zero" x1="${C}" x2="${C}" y1="0" y2="${rows.length * rh + 6}"></line>
    ${rows.map((r, i) => { const y = i * rh + 4; const lbl = `<text class="ld-sl" x="0" y="${y + h - 3}">${esc(r.cat)}</text>`;
      if (r.state === 'unbilled') return lbl + `<text class="ld-sv muted" x="${C + 6}" y="${y + h - 3}">Not billed yet</text>`;
      if (Math.abs(r.v) < 0.5) return lbl + `<text class="ld-sv" x="${C + 6}" y="${y + h - 3}">$0 · on quote</text>`;
      const w = Math.max(1, Math.abs(r.v) / max * half), over = r.v > 0;
      return lbl + `<rect class="${over ? 'ld-over' : 'ld-under'}" x="${(over ? C : C - w).toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${h}" rx="3"></rect>
        <text class="ld-sv" x="${(over ? C + w + 5 : C - w - 5).toFixed(1)}" y="${y + h - 3}" text-anchor="${over ? 'start' : 'end'}">${over ? '+' : '−'}${esc(usd(Math.abs(r.v)))}</text>`; }).join('')}</svg>`;
}
function scorecard(r){
  const d = scoreData(r);
  const badge = r.kind !== 'shipment' ? '<span class="chip chip-grey ld-badge">Quote only</span>' : d.final ? '<span class="chip chip-green ld-badge">Final</span>' : '<span class="chip chip-gold ld-badge">Provisional</span>';
  // 1 · gross profit & margin
  let gp;
  if (!d.quoted) gp = `<p class="small muted">No quote on this job yet.</p>`;
  else {
    const A = d.actual && d.actual.sell != null ? d.actual : null;
    const complete = d.final || !d.unbilled;                       // every quoted line billed, or the job is closed
    const diff = A && A.margin != null && d.quoted.margin != null ? A.margin - d.quoted.margin : null;
    const cls = !complete || diff == null ? '' : diff < -0.02 ? 'bad' : diff >= 0 ? 'good' : '';
    const actLbl = complete || !A ? 'Actual' : 'Actual so far';
    gp = `<div class="ld-mg">Quoted <b>${pctTxt(d.quoted.margin)}</b>${r.kind === 'shipment' ? ` <span class="ld-arrow2">→</span> ${actLbl} <b class="${A ? cls : 'none'}">${A ? pctTxt(A.margin) : '—'}</b>${A && !complete ? ` <span class="small muted">(${d.unbilled} of ${d.lines} quoted line${d.lines === 1 ? '' : 's'} not billed yet)</span>` : ''}` : ''}</div>
      <div class="ld-mrow small"><span>Sell (quoted) <b>${usd(d.quoted.sell)}</b></span><span>Cost <b>${usd(d.quoted.cost)}</b>${A ? ` → <b>${usd(A.cost)}</b>` : ''}</span><span>GP <b>${usd(d.quoted.gp)}</b>${A ? ` → <b>${usd(A.gp)}</b>` : ''}</span></div>
      ${gpChart(d)}
      <div class="ld-key small"><span><i class="ld-k-q"></i>Quoted</span>${A ? `<span><i class="ld-k-a"></i>${actLbl}</span>` : ''}</div>
      <p class="xs muted">${r.kind !== 'shipment' ? 'Actual: no shipment yet.' : d.noCosts ? 'No approved costs yet — actual margin appears once Finance approves the first payable.' : `Actual cost = approved and paid payables (${d.payCount || 0}).${d.lines ? ` ${d.unbilled} of ${d.lines} quoted cost line${d.lines === 1 ? '' : 's'} have no approved payable yet.` : ''}`} USD at ₦${OP.fmt.num(fxOf(d.q))} = $1${d.q && d.q.discount ? ' · discount applied' : ''}.</p>`;
  }
  // 2 · quote turnaround
  let tat;
  if (!d.tat) tat = `<p class="small muted">No RFQ / quote on this job yet.</p>`;
  else {
    const t = d.tat, e = d.esc || { level:0 };
    const st = e.level === 2 ? OP.chip('Breached · L2', 'red') : e.level === 1 ? OP.chip('At risk · L1', 'gold') : OP.chip('On time', 'green');
    tat = `<div class="ld-mg">${t.open ? `Open for <b>${human(t.total)}</b>` : `<b>${human(t.total)}</b> RFQ → sent`} ${st}</div>
      ${tatChart(t, d.slaMs)}
      <ol class="ld-legs small">${t.legs.map((l, i) => `<li><i class="ld-leg${i % 3 + 1}"></i>${esc(l.to)} <b>${human(l.ms)}</b></li>`).join('')}${t.open ? `<li><i class="ld-legrun"></i>Since ${esc(t.lastLabel.toLowerCase())} <b>${human(t.runningMs)}</b> (running)</li>` : ''}</ol>
      <p class="xs muted">${esc(t.rfqId)} · ${esc(d.q.id)} · Pricing: ${esc(t.owner)} · SLA ${esc(d.sla)} (price & submit)</p>`;
  }
  // 3 · cost variance
  let cv, cvRows = null;
  if (!d.cats || !Object.keys(d.cats).length) cv = `<p class="small muted">No quoted costs or payables yet.</p>`;
  else {
    const rows = Object.entries(d.cats).map(([cat, b]) => {
      const state = !b.lines ? 'unquoted' : !b.paid ? 'unbilled' : 'ok';
      return { cat, b, state, v: state === 'unbilled' ? 0 : b.actual - b.quoted, pct: b.quoted ? (b.actual - b.quoted) / b.quoted : 1 };
    }).sort((a, b) => (a.state === 'unbilled') - (b.state === 'unbilled') || Math.abs(b.v) - Math.abs(a.v));
    cvRows = rows;
    const total = rows.filter(x => x.state !== 'unbilled').reduce((n, x) => n + x.v, 0);
    cv = (r.kind === 'shipment' ? varChart(rows) : '') + `<div class="ld-vtable"><table>
      <thead><tr><th>Category</th><th>Quoted</th><th>Actual</th><th>Variance</th><th>Vendor(s)</th></tr></thead>
      <tbody>${rows.map(x => `<tr class="${x.state}"><td>${esc(x.cat)}</td><td>${x.b.lines ? usd(x.b.quoted) : '—'}</td><td>${x.b.paid ? usd(x.b.actual) : '—'}</td>
        <td class="${x.state === 'unbilled' ? 'muted' : x.v > 0 ? 'red' : 'green'}">${x.state === 'unbilled' ? 'Not billed yet' : x.state === 'unquoted' ? `+${usd(x.v)} · Unquoted cost` : `${x.v > 0 ? '+' : x.v < 0 ? '−' : ''}${usd(Math.abs(x.v))} (${x.v >= 0 ? '+' : ''}${(x.pct * 100).toFixed(0)}%)`}</td>
        <td>${esc([...x.b.vendors].map(v => 'Quoted: ' + v).concat([...x.b.payVendors]).join(' · ') || '—')}</td></tr>`).join('')}</tbody></table></div>
      ${r.kind === 'shipment' ? `<div class="ld-vtotal small">${d.final || !d.unbilled ? 'Total variance' : 'Variance so far (billed categories only)'}: <b class="${!(d.final || !d.unbilled) ? '' : total > 0 ? 'red' : 'green'}">${total > 0 ? '+' : total < 0 ? '−' : ''}${usd(Math.abs(total))}</b></div>` : '<p class="xs muted">Actual: no shipment yet.</p>'}`;
  }
  // tile summaries for the redesigned drawer
  const A = d.actual && d.actual.sell != null ? d.actual : null;
  const complete = d.final || !d.unbilled;
  const mDiff = A && A.margin != null && d.quoted && d.quoted.margin != null ? A.margin - d.quoted.margin : null;
  const tiles = {
    margin: { big: A ? pctTxt(A.margin) : '—', small: d.quoted ? `Quoted ${pctTxt(d.quoted.margin)}${A && !complete ? ' · so far' : ''}` : 'No quote yet',
      status: !A || !complete || mDiff == null ? 'none' : mDiff < -0.02 ? 'bad' : mDiff >= 0 ? 'ok' : 'warn', tag: r.kind !== 'shipment' ? 'Quote only' : d.final ? 'Final' : 'Provisional' },
    tat: d.tat ? { big: human(d.tat.total), small: `SLA ${human(d.slaMs)} · ${(d.esc || {}).level === 2 ? 'Breached L2' : (d.esc || {}).level === 1 ? 'At risk L1' : 'On time'}${d.tat.open ? ' · still open' : ''}`,
      status: (d.esc || {}).level === 2 ? 'bad' : (d.esc || {}).level === 1 ? 'warn' : 'ok' } : { big:'—', small:'No RFQ yet', status:'none' },
    cv: { big:'—', small: r.kind === 'shipment' ? 'No approved costs yet' : 'No shipment yet', status:'none' },
  };
  if (cvRows && cvRows.some(x => x.state !== 'unbilled')){
    const tot = cvRows.filter(x => x.state !== 'unbilled').reduce((n, x) => n + x.v, 0), unq = cvRows.filter(x => x.state === 'unquoted').length;
    tiles.cv = { big: `${tot > 0 ? '+' : tot < 0 ? '−' : ''}${usd(Math.abs(tot))}`, small: `${complete ? 'total' : 'so far'}${unq ? ` · ${unq} unquoted cost${unq === 1 ? '' : 's'}` : ''}`,
      status: complete ? (tot > 0.5 ? 'bad' : 'ok') : 'none', sign: tot > 0.5 ? 'over' : tot < -0.5 ? 'under' : '' };
  }
  return { d, badge, gp, tat, cv, tiles, cvRows: cvRows || [], A, complete };
}

/* ---------------- drawer: 5-second read, details on demand ---------------- */
const DUI = new Map();                                   // per job: which tile / expansions are open (survives live redraws)
const dui = key => { if (!DUI.has(key)) DUI.set(key, { tile:null, steps:false, legend:false, more:false }); return DUI.get(key); };
const BAD = ['breached','overdue'], WARN = ['atrisk','waiting','soon'];
const sevOf = x => BAD.includes(x.status) ? 2 : WARN.includes(x.status) ? 1 : 0;
const histLvl = x => DONE_ST(x.status) && x.esc ? x.esc.level : 0;
function issueText(x){
  if (x.esc && x.esc.level && !DONE_ST(x.status)) return `${x.esc.level === 2 ? 'breached' : 'at risk'} (L${x.esc.level} → ${x.esc.recipient}, ${escAgo(x.esc.at).replace(' ago', '')})`;
  if (x.status === 'overdue') return `overdue${x.due ? ' by ' + dur(nowMs() - x.due.getTime()) : x.overBy ? ' by ' + dur(x.overBy) : ''}`;
  if (x.status === 'waiting') return `waiting on someone${x.flag ? ` (${x.flag.note})` : x.waiting ? ` (${x.waiting})` : ''}`;
  if (x.status === 'soon') return `due ${x.due ? when(x.due) : 'soon'}`;
  if (x.status === 'breached') return 'breached'; if (x.status === 'atrisk') return 'at risk';
  return x.status;
}
function analyseDrawer(r, sc){
  const steps = r.stages.flatMap(st => st.steps);
  // one entry per escalation (two steps can share one engine step, e.g. Job opened + Booking)
  const uniq = list => { const seen = new Set(); return list.filter(x => { const k = x.esc && x.esc.level ? `${x.esc.level}|${x.esc.recipient}|${+x.esc.at}` : 'n:' + x.name; if (seen.has(k)) return false; seen.add(k); return true; }); };
  const open = r.lost ? [] : uniq(steps.filter(x => !DONE_ST(x.status) && sevOf(x)).sort((a, b) => sevOf(b) - sevOf(a)));
  const earlier = r.lost ? [] : uniq(steps.filter(x => histLvl(x)).sort((a, b) => histLvl(b) - histLvl(a)));
  const s = r.kind === 'shipment' ? r.ref : null;
  const delivered = !!s && (s.status === 'Delivered' || s.status === 'Completed');
  const health = r.lost ? ['lost', r.kind === 'deal' ? 'Lost' : 'Cancelled'] : delivered ? ['done', 'Delivered']
    : open.some(x => sevOf(x) === 2) ? ['bad', 'Breached'] : open.length ? ['warn', 'At risk'] : ['ok', 'On track'];
  // one-sentence verdict, worst issue first
  const parts = [];
  if (r.lost) parts.push(`${r.lostLabel}.`);
  else if (open.length) parts.push(`${open[0].name} is ${issueText(open[0])}.${open.length > 1 ? ` ${open.length - 1} more open issue${open.length > 2 ? 's' : ''}.` : ''}`);
  if (earlier.length) parts.push(`${earlier[0].name} ${earlier[0].esc.level === 2 ? 'breached' : 'was at risk'} earlier${earlier.length > 1 ? ` (+${earlier.length - 1} more)` : ''}.`);
  const q = sc.d.quoted;
  const mTxt = !q ? 'No quote yet.' : `Margin ${pctTxt(q.margin)} quoted; ${sc.A ? `${pctTxt(sc.A.margin)} ${sc.complete ? 'actual' : 'so far'}` : r.kind === 'shipment' ? 'no approved costs yet' : 'no shipment yet'}.`;
  let verdict;
  if (!parts.length && !r.lost) verdict = `${delivered ? 'Delivered' : 'On track'} — no escalations; ${!q ? 'no quote yet.' : `margin ${pctTxt(q.margin)} quoted${sc.A ? `, ${pctTxt(sc.A.margin)} ${sc.complete ? 'actual' : 'so far'}` : r.kind === 'shipment' ? ', no approved costs yet' : ''}.`}`;
  else verdict = `${delivered ? 'Delivered. ' : ''}${parts.join(' ')} ${mTxt}`;
  // needs attention
  const att = [];
  open.forEach(x => att.push({ sev: sevOf(x), text: `${x.name} — ${issueText(x)}`, href: x.href || null, act: x.href ? null : 'steps' }));
  earlier.forEach(x => att.push({ sev: x.esc.level === 2 ? 2 : 1, text: `${x.name} — ${x.esc.level === 2 ? 'breached' : 'at risk'} earlier (L${x.esc.level}), now done`, href: x.href || null, act: x.href ? null : 'steps' }));
  if (s && !r.lost){
    const names = new Set(open.map(x => x.name));
    S().progress(s).filter(m => m.status !== 'Completed' && m.dueDate && m.dueDate.getTime() < nowMs() && !names.has(m.name))
      .forEach(m => att.push({ sev:2, text:`Task overdue ${dur(nowMs() - m.dueDate.getTime())}: ${m.name}`, href: OP.link('shipments', s.id, 'progress') }));
  }
  sc.cvRows.filter(x => x.state === 'unquoted' && x.v > 0.5).forEach(x => att.push({ sev:1, text:`Unquoted cost: ${x.cat} +${usd(x.v)}`, act:'tile:cv' }));
  if (delivered) sc.cvRows.filter(x => x.state === 'unbilled').forEach(x => att.push({ sev:1, text:`Not billed after delivery: ${x.cat}`, act:'tile:cv' }));
  return { health, verdict: verdict.trim(), att, open, delivered };
}
function stepper(r){
  return `<ol class="ld-stepper">${r.stages.map((st, i) => {
    const sev = st.steps.reduce((m, x) => Math.max(m, !DONE_ST(x.status) ? sevOf(x) : histLvl(x)), 0);
    const all = st.total && st.done >= st.total;
    const cls = r.lost ? 'lost' : sev === 2 ? 'bad' : sev === 1 ? 'warn' : all ? 'ok' : st.done ? 'part' : 'todo';
    return `<li class="ld-sp ${cls} ${!r.lost && i === r.curStage ? 'cur' : ''}"><span class="ld-sp-bar"></span><span class="ld-sp-l">${esc(st.label)}</span><span class="ld-sp-n">${st.done}/${st.total}</span></li>`; }).join('')}</ol>`;
}
function openDrawer(key, root){
  let r = allRows().find(x => x.key === key); if (!r) return;
  const dr = OP.drawer({ title:'', width:560, onClose(){ if (live.drawer && live.drawer.key === key) live.drawer = null; }, body:'<div class="ld-dbody ld-v2"></div>', foot:'<div class="ld-dfoot">Times in WAT · demo SLAs run in minutes</div>',
    onOpen(w){ w.querySelector('.op-drawer').classList.add('ld-drawer'); } });
  let att = [];
  const draw = () => {
    r = allRows().find(x => x.key === key) || r;
    const u = dui(key), sc = scorecard(r), A = analyseDrawer(r, sc); att = A.att;
    const w = dr.root;
    const deal = r.kind === 'deal' ? r.ref : (r.ref.dealId && OP.deal(r.ref.dealId));
    const links = r.linked.map(([t, id, h]) => [t === 'Shipment' ? 'Job' : t, id, h]).concat(r.kind === 'deal' && deal ? (deal.shipmentIds || []).filter(x => OP.shipment(x)).map(x => ['Job', x, OP.link('shipments', x)]) : []);
    const mm = String(r.route || '').match(/^(.*?)\s*\((ocean|air|road)\)$/);
    const route = mm ? mm[1] : (r.route || '—'), mode = mm ? mm[2][0].toUpperCase() + mm[2].slice(1) : '';
    w.querySelector('.op-drawer-head > div').innerHTML = `
      <div class="ld-h1row"><h3 class="ld-dtitle">${esc(r.primary)}</h3><span class="ld-health h-${A.health[0]}">${esc(A.health[1])}</span></div>
      <div class="ld-dsub">${esc(r.customer)}${r.noDeal ? ' · No deal linked' : ''}</div>
      <div class="ld-meta">${[esc(route), mode, `Owner ${esc(r.owner)}`, `Opened ${(OP.fmt.toDate(r.createdAt || r.created) || new Date()).toLocaleDateString('en-GB', { day:'numeric', month:'short' })}`].filter(Boolean).join(' · ')}${links.length ? ` · <span class="ld-mlinks">${links.map(([t, id, h]) => `<a href="${h}" title="${esc(id)}">${t}</a>`).join(' · ')} ↗</span>` : ''}</div>`;
    const tiles = [['margin','Margin', sc.tiles.margin], ['tat','Quote turnaround', sc.tiles.tat], ['cv','Cost variance', sc.tiles.cv]];
    const panel = u.tile === 'margin' ? sc.gp : u.tile === 'tat' ? sc.tat : u.tile === 'cv' ? sc.cv : '';
    const nAtt = A.att.length, shown = u.more ? A.att : A.att.slice(0, 3);
    const curStep = r.stages.flatMap(st => st.steps).find(x => x.current);
    const total = r.stages.reduce((n, st) => n + st.steps.length, 0);
    w.querySelector('.ld-dbody').innerHTML = `
      <p class="ld-verdict">${esc(A.verdict)}</p>
      <div class="ld-tiles" role="group" aria-label="Job scorecard">${tiles.map(([k, lbl, t]) => `
        <button class="ld-tile ${u.tile === k ? 'on' : ''}" data-tile="${k}" aria-expanded="${u.tile === k}" aria-controls="ld-tilepanel">
          <span class="ld-tl">${lbl}${k === 'margin' ? ` <span class="ld-tag">${esc(t.tag)}</span>` : ''}<i class="ld-sdot s-${t.status}"></i></span>
          <span class="ld-tb ${k === 'cv' && t.status !== 'none' ? 'c-' + (t.status === 'bad' ? 'bad' : 'ok') : ''}">${esc(t.big)}</span>
          <span class="ld-ts">${esc(t.small)}</span></button>`).join('')}</div>
      ${u.tile ? `<div class="ld-tilepanel" id="ld-tilepanel">${panel}</div>` : ''}
      ${nAtt ? `<section class="ld-att" aria-label="Needs attention"><div class="ld-sech">Needs attention</div><ul>${shown.map((x, i) => `<li>${x.href ? `<a href="${x.href}"` : `<button data-att="${i}"`} class="ld-attrow"><i class="ld-sdot s-${x.sev === 2 ? 'bad' : 'warn'}"></i><span>${esc(x.text)}</span>${x.href ? '</a>' : '</button>'}</li>`).join('')}</ul>
        ${nAtt > 3 ? `<button class="ld-textbtn" data-more>${u.more ? 'Show less' : `+${nAtt - 3} more`}</button>` : ''}</section>` : ''}
      <section class="ld-prog" aria-label="Progress"><div class="ld-sech">Progress</div>
        ${stepper(r)}
        <div class="ld-now">${r.lost ? esc(r.lostLabel) : A.delivered ? `Delivered${curStep ? ` · ${r.stages.flatMap(st => st.steps).filter(x => !DONE_ST(x.status) && x.status !== 'unset').length} step(s) still open` : ''}` : curStep ? `Now: ${esc(r.stages[curStep.si].label)} · ${esc(curStep.name)}${curStep.owner && curStep.owner !== '—' ? ` · ${esc(curStep.owner)}` : ''}` : 'All steps complete'}</div>
        <div class="ld-progbtns"><button class="ld-textbtn" data-steps aria-expanded="${u.steps}">${u.steps ? 'Hide steps' : `Show all steps (${total})`}</button><button class="ld-textbtn" data-legend aria-expanded="${u.legend}">ⓘ Key</button></div>
        ${u.legend ? `<div class="ld-dlegend"><span><i class="ld-circ done sm"></i>Completed</span><span><i class="ld-circ progress sm"></i>In progress</span><span><i class="ld-circ breached sm"></i>Breached (L2)</span><span><i class="ld-circ atrisk sm"></i>At risk (L1)</span><span><i class="ld-circ todo sm"></i>Not started</span></div>` : ''}
        ${u.steps ? `<div class="ld-allsteps">${r.stages.map(st => `<section class="ld-stage">
          <div class="ld-stagehead">${st.href ? `<a class="ld-stagelink" href="${st.href}">${esc(st.label)} ${OP.icon('chevRight', 15, 2.4)}</a>` : `<span class="ld-stagelink">${esc(st.label)}</span>`}
            <span class="ld-pbar"><i style="width:${st.total ? st.done / st.total * 100 : 0}%"></i></span><span class="small ink2 nowrap">${st.done} of ${st.total}</span></div>
          ${st.steps.map(x => stepRow(r, x)).join('')}</section>`).join('')}</div>` : ''}
      </section>`;
  };
  draw();
  live.drawer = { key, draw };
  dr.root.querySelector('.op-drawer-body').addEventListener('click', e => {
    const u = dui(key);
    if (e.target.closest('[data-survey]') && r.kind === 'shipment'){ r.ref.surveyResponse = { at:S().now() }; OP.emit('data', { type:'shipment', id:r.id }); draw(); drawList(root); OP.toast('Survey response recorded'); return; }
    const t = e.target.closest('[data-tile]'); if (t){ u.tile = u.tile === t.dataset.tile ? null : t.dataset.tile; draw(); return; }
    if (e.target.closest('[data-more]')){ u.more = !u.more; draw(); return; }
    if (e.target.closest('[data-steps]')){ u.steps = !u.steps; draw(); return; }
    if (e.target.closest('[data-legend]')){ u.legend = !u.legend; draw(); return; }
    const a = e.target.closest('[data-att]');
    if (a){ const x = att[+a.dataset.att]; if (!x) return;
      if (x.act === 'steps'){ u.steps = true; draw(); dr.root.querySelector('.ld-allsteps')?.scrollIntoView({ block:'start', behavior:'smooth' }); }
      else if (x.act && x.act.startsWith('tile:')){ u.tile = x.act.slice(5); draw(); } }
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
          </div></div>
        ${legend()}
        <div id="ld-list"></div>
      </div>`;
    live.root = root; live.drawer = null;
    drawList(root);
    root.querySelector('#ld-q').oninput = e => { ui.q = e.target.value; drawList(root); };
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
