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
  { id:'invoice', stage:'Post-Booking', no:13, label:'Invoice & collect', short:'Invoice', trigger:{ kind:'task', missing:'unset', tasks:['Final invoice','Issue customer invoice','Issue final invoice'] } },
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

function glyph(state, flagged){
  if (state === 'na') return '<span class="ld-glyph ld-g-na" aria-hidden="true">–</span>';
  if (state === 'unset') return '<span class="ld-glyph ld-g-unset" aria-hidden="true">?</span>';
  const inner = { done:G.check, late:G.check, breached:G.bang, atrisk:G.clock }[state] || '';
  return `<span class="ld-glyph ld-g-${state}" aria-hidden="true">${inner}${flagged ? `<span class="ld-flagmark">${G.flag}</span>` : ''}</span>`;
}
function cellLabel(ev){
  if (ev.state === 'na') return 'N/A';
  if (ev.state === 'unset') return 'Not set';
  if (ev.state === 'done') return dayLbl(ev.completedAt);
  if (ev.state === 'late') return dayLbl(ev.completedAt) + ' · late';
  if (ev.state === 'breached') return dur(ev.overdueBy) + ' over';
  return dayLbl(ev.due);
}
const colFlag = c => (c.tasks || []).some(m => !done(m) && m.flagged);
const chip = (st, map) => `<span class="chip chip-${map[st].chip}">${map[st].label}</span>`;

const ui = { q:'', group:'health', view:'stages' };
try { const v = localStorage.getItem('ld-view'); if (v === 'stages' || v === 'milestones') ui.view = v; const g = localStorage.getItem('ld-group'); if (g) ui.group = g; } catch(e){}
const savePref = () => { try { localStorage.setItem('ld-view', ui.view); localStorage.setItem('ld-group', ui.group); } catch(e){} };

function rowsFor(q){
  const order = { breached:0, atrisk:1, ontrack:2, complete:3 };
  S().ensureAll && S().ensureAll();
  return D.shipments.filter(s => (s.status === 'Active' || s.status === 'Pending') && s.milestones && (!q || s.id.toLowerCase().includes(q) || String(s.customer).toLowerCase().includes(q) || String(s.route).toLowerCase().includes(q)))
    .map(s => ({ s, a:analyse(s) })).sort((x, y) => order[x.a.health] - order[y.a.health] || x.s.id.localeCompare(y.s.id));
}

function drawKpis(root){
  const all = rowsFor('');
  const n = h => all.filter(r => r.a.health === h).length;
  const breached = n('breached'), risk = n('atrisk'), ok = n('ontrack') + n('complete');
  const pct = v => all.length ? Math.round(v / all.length * 100) + '% of active' : '—';
  root.querySelector('#ld-kpis').innerHTML = `
    <div class="kpi tint"><div class="k-label">Active shipments</div><div class="k-value">${all.length}</div><div class="k-meta">${D.shipments.filter(s => s.status === 'Pending').length} pending · ${D.shipments.filter(s => s.status === 'Completed').length} completed · ${D.shipments.filter(s => s.status === 'Cancelled').length} cancelled</div><span class="k-ico">${OP.icon('ship', 18)}</span></div>
    <div class="kpi"><div class="k-label">On track</div><div class="k-value green">${ok}</div><div class="k-meta">${pct(ok)}</div><span class="k-ico">${OP.icon('check', 18)}</span></div>
    <div class="kpi"><div class="k-label">At risk</div><div class="k-value gold">${risk}</div><div class="k-meta">Flagged or due within 2 days</div><span class="k-ico ld-ico-gold">${OP.icon('clock', 18)}</span></div>
    <div class="kpi"><div class="k-label">Breached</div><div class="k-value red">${breached}</div><div class="k-meta">An open task is past its SLA</div><span class="k-ico ld-ico-red">${OP.icon('alert', 18)}</span></div>`;
}

function table(rows){
  const cols = ui.view === 'stages' ? rows[0].a.stages : rows[0].a.indCols;
  const keyHead = c => `<th class="key">${c.ind && c.ind.no ? `<small>${c.ind.no}</small>` : c.ind ? '<small>&nbsp;</small>' : ''}${esc(c.label)}</th>`;
  return `<div class="ld-tbl-wrap"><table class="ld-matrix ${ui.view === 'milestones' ? 'wide' : ''}">
    <thead><tr><th>Shipment</th><th>Product</th><th>Owner</th>${cols.map(keyHead).join('')}<th>Indicators</th><th>Health</th></tr></thead>
    <tbody>${rows.map(({ s, a }) => { const lead = OP.user(s.ownerId), p = S().productOf(s); const cs = ui.view === 'stages' ? a.stages : a.indCols;
      return `<tr class="ld-row" data-ref="${s.id}" tabindex="0" aria-label="Open ${esc(s.id)} milestones">
        <td><div class="ld-ref">${esc(s.id)}</div><div class="ld-cust">${esc(s.customer)}</div><div class="ld-route">${esc(s.route)}</div></td>
        <td><div class="ld-tier1">${esc(p.tier1)}</div><div class="ld-tier2">${esc(p.tier2)}</div></td>
        <td>${lead ? `<span class="who">${OP.avatar(lead)}<span class="nm">${esc(lead.name)}</span></span>` : '<span class="muted">Unassigned</span>'}</td>
        ${cs.map((c, i) => `<td class="${i === 0 ? 'ld-first' : ''}" title="${esc(c.label)}: ${STATE[c.ev.state].label}${c.ev.reason ? ' — ' + esc(c.ev.reason) : ''}"><div class="ld-ms ${c.ev.state}">${glyph(c.ev.state, colFlag(c))}<span class="lbl">${cellLabel(c.ev)}</span></div></td>`).join('')}
        <td class="ld-tasks" title="${a.done} of ${a.total} indicators complete">${a.done} / ${a.total}<div class="ld-bar"><i style="width:${a.total ? a.done / a.total * 100 : 0}%"></i></div></td>
        <td>${chip(a.health, HEALTH)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function drawMatrix(root){
  const q = ui.q.trim().toLowerCase();
  const rows = rowsFor(q);
  const box = root.querySelector('#ld-pipeline');
  if (!rows.length){ box.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('search', 22)}</div><h3>No active shipments match “${esc(ui.q)}”</h3><p>Try a shipment number, customer or route.</p></div>`; return; }
  let groups;
  if (ui.group === 'none') groups = [{ title:'All active shipments', rows }];
  else {
    const keyOf = ui.group === 'health' ? r => HEALTH[r.a.health].label : ui.group === 'product' ? r => S().productOf(r.s).tier1 : r => (OP.user(r.s.ownerId) || { name:'Unassigned' }).name;
    const order = ui.group === 'health' ? ['Breached','At risk','On track','Complete'] : null;
    const map = new Map(); rows.forEach(r => { const k = keyOf(r); if (!map.has(k)) map.set(k, []); map.get(k).push(r); });
    groups = [...map.entries()].sort((a, b) => order ? order.indexOf(a[0]) - order.indexOf(b[0]) : a[0].localeCompare(b[0])).map(([title, rs]) => ({ title, rows:rs }));
  }
  box.innerHTML = groups.map(g => `<section class="ld-group"><div class="ld-group-head"><h3>${esc(g.title)}</h3><span>${g.rows.length} shipment${g.rows.length === 1 ? '' : 's'}</span></div>${table(g.rows)}</section>`).join('');
}

function legend(){
  const items = [['done','Hit SLA'],['late','Done after breach'],['breached','Breached'],['atrisk','At risk'],['ontrack','In progress'],['upcoming','Not started'],['na','Not applicable'],['unset','Trigger not set']];
  return `<div class="ld-legend">${items.map(([k, l]) => `<span class="ld-leg">${glyph(k)}${l}</span>`).join('')}<span class="ld-leg"><span class="ld-glyph ld-g-ontrack"><span class="ld-flagmark">${G.flag}</span></span>Blocker flagged</span></div>`;
}

/* ---------------- drawer ---------------- */
function openDrawer(id, root){
  const s = OP.ship.ensure(OP.shipment(id)); if (!s) return;
  const dr = OP.drawer({ eyebrow:'', title:'', width:600, body:'<div class="ld-dbody"></div>', foot:`<div class="ld-dfoot"><span class="small muted ld-updated"></span><a class="btn btn-dark btn-sm" href="${OP.link('shipments', s.id, 'progress')}">Open Progress tab${OP.icon('arrowRight', 15)}</a></div>`,
    onOpen(w){ w.querySelector('.op-drawer').classList.add('ld-drawer'); } });
  const draw = () => {
    const a = analyse(s), p = S().productOf(s), w = dr.root;
    w.querySelector('.op-drawer-head > div').innerHTML = `<div class="eyebrow">${esc(p.tier1)} · ${esc(p.tier2)}</div><h3>${esc(s.id)} · ${esc(s.customer)}</h3>
      <div class="ld-facts"><div><div class="k">Route</div><div class="v">${esc(s.route)}</div></div><div><div class="k">Primary owner</div><div class="v">${esc((OP.user(s.ownerId) || {}).name || '—')}</div></div>
      <div><div class="k">Health</div><div class="v">${chip(a.health, HEALTH)}</div></div><div><div class="k">ETD</div><div class="v">${OP.fmt.date(s.etd)}</div></div></div>`;
    const taskRow = m => {
      const dn = done(m), over = !dn && m.dueDate && m.dueDate.getTime() < nowMs(), owner = S().resolveOwners(s, m.responsibility)[0], f = lastFlag(m);
      const right = dn ? `<div class="td ${m.completedSlaHealth === 'Breached' ? 'bad' : 'ok'}">${m.completedSlaHealth === 'Breached' ? 'After breach' : 'Done'}<br><span>${m.completedAt ? dayLbl(m.completedAt) : ''}</span></div>`
        : `<div class="td ${over ? 'bad' : ''}">${over ? dur(nowMs() - m.dueDate) + ' over' : 'Due'}<br><span>${when(m.dueDate)}</span></div>`;
      return `<div class="ld-task"><span class="tick ${dn ? 'on' : ''}">${dn ? G.check : ''}</span>
        <div><div class="tn">${esc(m.name)}</div><div class="tm">${owner ? esc(owner.name) + ' · ' : ''}${esc(m.responsibility)}</div>
        ${!dn && m.flagged && f ? `<div class="tf">${OP.icon('flag', 11)} ${esc(f.note)} <span class="muted">— ${esc(f.by)}, ${S().fmtDT(new Date(f.at))}</span></div>` : ''}</div>${right}</div>`;
    };
    const whenLine = e => (e.state === 'done' || e.state === 'late') ? `Completed ${S().fmtDT(e.completedAt)}` : e.due ? `Due ${when(e.due)}` : '';
    const indRow = c => { const e = c.ev, st = e.state, ind = c.ind;
      const sub = e.note ? esc(e.note) : st === 'unset' ? `Trigger not set · ${esc(ind.trigger.note || 'to be defined')}` : st === 'na' ? `Not part of ${esc(p.tier2)}` : whenLine(e);
      return `<div class="ld-ind ${st}"><div class="ld-ind-top">${glyph(st, colFlag(c))}
        <div class="ld-ind-name"><b>${ind.no ? `<span class="ld-ind-no">${ind.no}</span>` : ''}${esc(ind.label)}</b><span>${sub}</span></div>${chip(st, STATE)}</div>
        ${e.reason ? `<div class="ld-ind-body"><div class="ld-reason ${st === 'breached' ? 'bad' : 'warn'}">${esc(e.reason)}</div></div>` : ''}
        ${ind.id === 'survey' && e.sentAt && st !== 'done' ? `<div class="ld-ind-body"><button class="btn btn-outline btn-xs" data-survey="1">Demo: record customer survey response</button></div>` : ''}
        ${c.tasks.length && ind.trigger.kind !== 'system' ? `<details class="ld-team"><summary><span>Team tasks</span><span class="muted">${c.tasks.filter(done).length}/${c.tasks.length} done</span></summary>${c.tasks.map(taskRow).join('')}</details>` : ''}
      </div>`; };
    const stageBlock = c => { const e = c.ev, st = e.state;
      const sub = c.indicators ? `${e.doneCount} of ${e.total} indicators complete${whenLine(e) ? ' · ' + whenLine(e) : ''}` : whenLine(e);
      return `<div class="ld-stage"><div class="ld-spine">${glyph(st, colFlag(c))}<span class="line"></span></div><div class="ld-sbody">
        <div class="ld-stop"><h4>${esc(c.label)}</h4>${chip(st, STATE)}</div><div class="ld-ssub">${sub}</div>
        ${c.indicators ? `<div class="ld-ind-list">${c.indicators.filter(i => i.ev.state !== 'na').map(indRow).join('')}</div>`
          : `<details class="ld-team"><summary><span>Tasks in this stage</span><span class="muted">${e.doneCount}/${e.total} done</span></summary>${c.tasks.map(taskRow).join('')}</details>`}
      </div></div>`; };
    w.querySelector('.ld-dbody').innerHTML = a.stages.map(stageBlock).join('');
    w.querySelector('.ld-updated').textContent = `${a.done} of ${a.total} indicators complete`;
  };
  draw();
  dr.root.querySelector('.op-drawer-body').addEventListener('click', e => {
    if (e.target.closest('[data-survey]')){ s.surveyResponse = { at:S().now() }; OP.emit('data', { type:'shipment', id:s.id }); draw(); drawKpis(root); drawMatrix(root); OP.toast('Survey response recorded'); }
  });
  ui.drawer = { draw, close:dr.close };
}

let timer = null;
OP.register('leadership', {
  title:'Leadership View', icon:'brain',
  render(el){
    const root = OP.h('<div class="ld-root"></div>'); el.append(root);
    OP.setCrumbs([{ label:'Leadership View' }]);
    if (!OP.can('leadership.view')){ root.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('lock', 24)}</div><h3>No access to Leadership View</h3><p>Your role can't view leadership dashboards. Switch to a Leadership or Super Admin user to see it.</p></div>`; return; }
    if (!OP.ship){ root.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('brain', 24)}</div><h3>Milestone data isn't loaded</h3><p>The Shipments module provides the task data this view reads.</p></div>`; return; }
    root.innerHTML = `
      <div class="ld-intro"><div><h2 class="ld-title">Key SLA Milestones</h2><p class="small muted">Leadership progress indicators for every active shipment, updated live from the Ops team's work in each shipment's Progress tab.</p></div></div>
      <div class="kpis k4" id="ld-kpis"></div>
      <div class="toolbar">
        <label class="search">${OP.icon('search', 18)}<input class="input" id="ld-q" placeholder="Search shipment, customer or route…" value="${esc(ui.q)}"></label>
        <select class="select" id="ld-group" aria-label="Group by">${OP.options([{value:'health',label:'Group by health'},{value:'product',label:'Group by product'},{value:'owner',label:'Group by owner'},{value:'none',label:'No grouping'}], ui.group)}</select>
        <div class="seg" role="tablist" aria-label="Columns"><button class="${ui.view === 'stages' ? 'on' : ''}" data-view="stages">Stages</button><button class="${ui.view === 'milestones' ? 'on' : ''}" data-view="milestones">Milestones</button></div>
      </div>
      ${legend()}
      <div class="card ld-card" id="ld-pipeline"></div>`;
    drawKpis(root); drawMatrix(root);
    root.querySelector('#ld-q').oninput = e => { ui.q = e.target.value; drawMatrix(root); };
    root.querySelector('#ld-group').onchange = e => { ui.group = e.target.value; savePref(); drawMatrix(root); };
    root.addEventListener('click', e => {
      const v = e.target.closest('[data-view]');
      if (v){ ui.view = v.dataset.view; savePref(); root.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b === v)); drawMatrix(root); return; }
      const r = e.target.closest('tr[data-ref]'); if (r) openDrawer(r.dataset.ref, root);
    });
    root.addEventListener('keydown', e => { const r = e.target.closest && e.target.closest('tr[data-ref]'); if (r && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); openDrawer(r.dataset.ref, root); } });
    clearInterval(timer);
    timer = setInterval(() => { if (!document.body.contains(root)){ clearInterval(timer); return; } drawKpis(root); drawMatrix(root); }, 60000);
  },
});
OP.on('data', p => { if (p && p.type === 'shipment' && OP.current && OP.current.mod === 'leadership' && !document.querySelector('.op-drawer-wrap,.op-overlay')) OP.refresh(); });
})();
