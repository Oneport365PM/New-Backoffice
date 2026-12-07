/* ==========================================================================
   My Tasks — one place for each person to see what they need to work on
   Sources (v1):
     · Process steps — the 10 SLA steps from js/escalations.js (deal → quote →
       booking). Escalation: On time · L1 At risk · L2 Breached.
     · Shipment tasks — Booking / Post-Booking milestones from the Service
       Workbook (modules/shipments.js). Assigned to a role, matched to a person
       through the shipment team. No L1/L2 yet: shows due-date health instead.
   Kanban board: Not started · In progress · Escalated (open L1/L2) · Done (last 30 days).
   Overdue cards are red, at-risk amber. Unassigned view (Heads only:
   shipment tasks in their department with nobody on the team holding the role).
   Clicking a task opens where the work is done; this page does not complete tasks.
   ========================================================================== */
(function(){
const D = OP.data, esc = OP.esc, DAY = 864e5;
const ui = { view: 'mine', q: '' };

const HEADS = { hos: 'Sales', hof: 'Finance', hoc: 'Commercial', hoo: 'Operations' };
/* department of a workbook role, for Unassigned routing */
function deptOf(role){
  const r = String(role || '');
  if (/finance|account/i.test(r)) return 'Finance';
  if (/pricing|commercial/i.test(r)) return 'Commercial';
  if (/sales/i.test(r)) return 'Sales';
  return 'Operations';
}
const SRC = { step: 'Process step', ship: 'Shipment task' };
const ESC = {
  ok: ['On time', 'green', 'check'], l1: ['L1 · At risk', 'gold', 'alert'], l2: ['L2 · Breached', 'red', 'alert'],
  risk: ['At risk', 'gold', 'clock'], over: ['Overdue', 'red', 'clock'], none: ['—', 'grey', ''],
};
const customerOf = (step, id) => {
  if (step === 'quote') { const r = OP.rfq(id); return r ? (OP.company(r.companyId) || {}).name || '' : ''; }
  if (['margin', 'approve', 'accept', 'credit'].includes(step)) { const q = OP.quote(id); return q ? (OP.company(q.companyId) || {}).name || '' : ''; }
  if (step === 'booking') { const s = OP.shipment(id); return s ? s.customer : ''; }
  const d = OP.deal(id); return d ? d.name : '';
};

/* ---------- build the task list for everyone ---------- */
function allTasks(){
  const out = [], now = Date.now(), steps = Object.fromEntries((OP.SLA_STEPS || []).map(s => [s.id, s]));
  const openEsc = key => (D.escalations || []).filter(e => e.key === key && e.status === 'open').reduce((m, e) => Math.max(m, e.level), 0);
  /* process steps that are open now */
  (OP.pendingTasks ? OP.pendingTasks() : []).forEach(p => {
    const st = steps[p.step] || {}, w = (D.slaWatches || []).find(x => x.id === p.key), lvl = openEsc(p.key);
    out.push({ id: 'p:' + p.key, src: 'step', title: `${st.no}. ${st.title}`, record: p.entityId, href: p.href, customer: customerOf(p.step, p.entityId),
      owner: p.ownerUserId || null, due: st.sla ? `SLA: ${st.sla}` : '—', dueAt: null, started: w && w.startedAt ? new Date(w.startedAt) : null,
      timer: w && !w.baseline && !w.resolvedAt && st.t1 ? Object.assign({ start: +w.startedAt }, OP.stepTimes(w)) : null,
      key: p.key, step: p.step, label: p.label, extensions: (w && w.extensions) || 0,
      status: 'Not started', esc: lvl === 2 ? 'l2' : lvl === 1 ? 'l1' : 'ok', done: false, recipient: lvl ? ((D.escalations || []).find(e => e.key === p.key && e.status === 'open' && e.level === lvl) || {}).recipient : '' });
  });
  /* process steps finished in the last 30 days */
  (D.slaWatches || []).forEach(w => {
    if (!w.resolvedAt || !w.ownerUserId || now - w.resolvedAt > 30 * DAY) return;
    const st = steps[w.step] || {}, lvl = (D.escalations || []).filter(e => e.key === w.id && e.cycle === (w.cycle || 1)).reduce((m, e) => Math.max(m, e.level), 0);
    out.push({ id: 'pd:' + w.id + ':' + (w.cycle || 1), src: 'step', title: `${st.no}. ${st.title}`, record: w.entityId, href: w.href || '', customer: customerOf(w.step, w.entityId),
      owner: w.ownerUserId, due: st.sla ? `SLA: ${st.sla}` : '—', dueAt: null, doneAt: new Date(w.resolvedAt), status: 'Done', esc: lvl === 2 ? 'l2' : lvl === 1 ? 'l1' : 'ok', done: true });
  });
  /* shipment tasks */
  const S = OP.ship;
  if (S) (D.shipments || []).forEach(s => {
    S.ensure && S.ensure(s);
    const live = ['Pending', 'Active'].includes(s.status);
    S.progress(s).forEach(m => {
      const isDone = m.status === 'Completed';
      if (!isDone && !live) return;
      if (isDone && (!m.completedAt || now - new Date(m.completedAt).getTime() > 30 * DAY)) return;
      if (S.isExternal && S.isExternal(m.responsibility)) return;
      const owners = isDone && m.completedById ? [OP.user(m.completedById)].filter(Boolean) : S.resolveOwners(s, m.responsibility);
      const due = m.dueDate ? new Date(m.dueDate) : null, h = !isDone && due ? S.liveHealth(due) : 'Healthy';
      const base = { src: 'ship', title: m.name, record: s.id, href: OP.link('shipments', s.id, 'progress'), customer: s.customer, role: m.responsibility,
        due: due ? S.fmtDT(due) : '—', dueAt: due, status: isDone ? 'Done' : m.status === 'In Progress' ? 'In progress' : 'Not started',
        esc: isDone ? 'none' : (h === 'Breached' ? 'over' : (h === 'At-Risk' || m.flagged) ? 'risk' : 'ok'), done: isDone, doneAt: isDone ? new Date(m.completedAt) : null };
      if (!owners.length) out.push(Object.assign({ id: `s:${s.id}:${m.id || m.name}:u`, owner: null, unassignedDept: deptOf(m.responsibility) }, base));
      owners.forEach(u => out.push(Object.assign({ id: `s:${s.id}:${m.id || m.name}:${u.id}`, owner: u.id }, base)));
    });
  });
  return out;
}

const SEV = { l2: 0, over: 1, l1: 2, risk: 3, ok: 4, none: 5 };
const sortOpen = (a, b) => (SEV[a.esc] - SEV[b.esc]) || ((a.dueAt ? a.dueAt.getTime() : 9e15) - (b.dueAt ? b.dueAt.getTime() : 9e15)) || String(a.record).localeCompare(String(b.record));
const sortDone = (a, b) => (b.doneAt || 0) - (a.doneAt || 0);

/* ---------- escalation countdown on process-step cards ----------
   Counts down to the next level: L1 first, then L2. Uses the same clock and
   timings as js/escalations.js, so the card moves to Escalated when it hits 0. */
function left(ms){
  const s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m ${String(x).padStart(2, '0')}s` : `${x}s`;
}
function timerText(tm){
  const age = Date.now() - tm.start;
  return left(age < tm.t1 ? tm.t1 - age : tm.t2 - age);
}
let tick = null;
function startTicker(){
  if (tick) return;
  tick = setInterval(() => {
    const els = document.querySelectorAll('.tk-timer');
    if (!els.length) { clearInterval(tick); tick = null; return; }
    els.forEach(e => { const tm = { start: +e.dataset.start, t1: +e.dataset.t1, t2: +e.dataset.t2 }, age = Date.now() - tm.start;
      e.querySelector('b').textContent = timerText(tm);
      e.classList.toggle('soon', age < tm.t1 ? tm.t1 - age < (tm.t1) * 0.25 : age < tm.t2 && tm.t2 - age < (tm.t2 - tm.t1) * 0.25);
      e.classList.toggle('l1', age >= tm.t1); });
  }, 1000);
}

/* ---------- extra time on escalated process steps ----------
   The owner of an escalated step asks for more time with a reason. The request
   goes to whoever the task is escalated to (L1: the step's Head, L2: CEO).
   Approved: the escalation is resolved and the step gets a new clock of the
   approved time; if that runs out it escalates again from L1. One open request
   per task, at most 2 approved extensions per task.
   Real-life options are compressed for the demo, like the SLA clocks. */
const PRESETS = [
  { id: '4h', label: '4 hrs',  ms: 60e3,  demo: '1 min' },
  { id: '1d', label: '1 day',  ms: 120e3, demo: '2 min' },
  { id: '2d', label: '2 days', ms: 180e3, demo: '3 min' },
];
const MAX_EXT = 2;
const APPROVERS = ['hos', 'hof', 'hoc', 'hoo', 'ceo'];
const isApprover = () => APPROVERS.includes((OP.persona() || {}).id);
const reqs = () => (D.timeRequests = D.timeRequests || []);
const openReq = key => reqs().find(r => r.key === key && r.status === 'pending');
const myApprovals = () => reqs().filter(r => r.approver === (OP.persona() || {}).id);
const watchOf = key => (D.slaWatches || []).find(w => w.id === key);
const fmtAt = d => d ? OP.ship.fmtDT(new Date(d)) : '—';

function reqLine(t){
  if (t.src !== 'step' || t.done || !(t.esc === 'l1' || t.esc === 'l2')) return '';
  const me = (OP.me() || {}).id; if (t.owner !== me) return '';
  const r = openReq(t.key);
  if (r) return `<div class="tk-req pending">${OP.icon('clock', 12)} Extra time requested · ${esc(r.optionLabel)} · waiting for ${esc(r.approverLabel)}</div>`;
  const last = reqs().filter(x => x.key === t.key && x.cycleAt === t.timer?.start && x.status === 'rejected')[0];
  if (t.extensions >= MAX_EXT) return `<div class="tk-req muted">No more extensions (${MAX_EXT} used)</div>`;
  return `${last ? `<div class="tk-req bad" title="${esc(last.decisionReason || '')}">Declined: ${esc(last.decisionReason || '')}</div>` : ''}
    <button type="button" class="tk-req-btn" data-req="${esc(t.id)}">${OP.icon('clock', 12)} Request extra time</button>`;
}

function requestModal(t){
  const lvl = t.esc === 'l2' ? 2 : 1, step = (OP.SLA_STEPS || []).find(s => s.id === t.step) || {};
  const approver = lvl === 2 ? 'ceo' : step.l1, approverLabel = (OP.ESC_ROLE || {})[approver] || approver;
  const left = MAX_EXT - t.extensions;
  const ov = OP.modal({ title: 'Request extra time', sub: `${t.title} · ${t.record}`, body: `
    <div class="tk-rq">
      <p class="tk-rq-to">${OP.icon('info', 14)}<span>Goes to <b>${esc(approverLabel)}</b> (L${lvl}). If approved, the escalation is cleared and a new clock starts for the time approved. ${left === 1 ? 'This is the last extension allowed on this task.' : `Up to ${MAX_EXT} extensions per task.`}</span></p>
      <div class="field"><label>How much extra time? <span class="req">*</span></label>
        <div class="tk-rq-opts" role="radiogroup">${PRESETS.map(o => `<label class="tk-rq-opt"><input type="radio" name="tk-rq-o" value="${o.id}"><span><b>${o.label}</b><small>Demo: ${o.demo}</small></span></label>`).join('')}</div>
        <div class="tk-rq-err" id="tk-rq-e1" hidden>Choose how much time you need.</div></div>
      <div class="field"><label for="tk-rq-r">Reason <span class="req">*</span></label>
        <textarea class="textarea" id="tk-rq-r" rows="3" placeholder="Why do you need more time?"></textarea>
        <div class="tk-rq-err" id="tk-rq-e2" hidden>Enter a reason.</div></div>
    </div>`,
    actions: [{ label: 'Cancel' }, { label: 'Send request', kind: 'primary', onClick: (close, box) => {
      const o = PRESETS.find(x => x.id === (box.querySelector('input[name=tk-rq-o]:checked') || {}).value), reason = box.querySelector('#tk-rq-r').value.trim();
      box.querySelector('#tk-rq-e1').hidden = !!o; box.querySelector('#tk-rq-e2').hidden = !!reason;
      if (!o || !reason) return false;
      if (openReq(t.key)) { OP.toast('A request is already waiting on this task.', 'error'); close(); return; }
      const me = OP.me() || {};
      reqs().unshift({ id: OP.uid('TR'), key: t.key, step: t.step, entityId: t.record, title: t.title, label: t.label || t.record, customer: t.customer, href: t.href,
        level: lvl, approver, approverLabel, requesterId: me.id, requesterName: me.name, option: o.id, optionLabel: o.label, ms: o.ms, reason,
        cycleAt: t.timer ? t.timer.start : null, status: 'pending', createdAt: new Date().toISOString() });
      OP.notify({ text: `${me.name} asked for ${o.label} extra time on ${t.title} · ${t.record}: “${reason}”`, href: OP.link('tasks'), module: 'tasks', forPersona: approver });
      OP.queueSave && OP.queueSave(); OP.toast(`Request sent to ${approverLabel}`);
      close(); OP.refresh();
    } }] });
  return ov;
}

function decide(id, approve){
  const r = reqs().find(x => x.id === id); if (!r || r.status !== 'pending') return;
  const finish = (reason) => {
    const me = OP.me() || {}, w = watchOf(r.key);
    if (approve) {
      if (!w || w.resolvedAt) { Object.assign(r, { status: 'closed', decidedAt: new Date().toISOString() }); OP.toast('That step is already done. Nothing to approve.', 'error'); }
      else {
        OP.extendStep(r.key, r.ms);
        Object.assign(r, { status: 'approved', decidedAt: new Date().toISOString(), decidedBy: me.name, decisionReason: reason || '' });
        OP.notify({ text: `${me.name} approved ${r.optionLabel} extra time on ${r.title} · ${r.entityId}. The new clock has started.`, href: r.href, module: 'tasks', forUser: r.requesterId });
        OP.toast('Extra time approved');
      }
    } else {
      Object.assign(r, { status: 'rejected', decidedAt: new Date().toISOString(), decidedBy: me.name, decisionReason: reason });
      OP.notify({ text: `${me.name} declined your extra-time request on ${r.title} · ${r.entityId}: “${reason}”`, href: r.href, module: 'tasks', forUser: r.requesterId });
      OP.toast('Request declined');
    }
    OP.queueSave && OP.queueSave(); OP.refresh();
  };
  const sum = `<div class="tk-rq-sum"><div><span>Task</span><b>${esc(r.title)} · ${esc(r.entityId)}</b></div><div><span>Asked by</span><b>${esc(r.requesterName || '')}</b></div>
    <div><span>Extra time</span><b>${esc(r.optionLabel)}</b></div><div><span>Reason</span><b>${esc(r.reason)}</b></div></div>`;
  if (approve) OP.modal({ title: 'Approve extra time?', body: `${sum}<p class="tk-rq-to">${OP.icon('info', 14)}<span>The L${r.level} escalation is cleared and a new ${esc(r.optionLabel)} clock starts. If it runs out, the task escalates again from L1.</span></p>
      <div class="field"><label for="tk-ap-n">Note (optional)</label><textarea class="textarea" id="tk-ap-n" rows="2"></textarea></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Approve', kind: 'primary', onClick: (close, box) => { const n = box.querySelector('#tk-ap-n').value.trim(); close(); finish(n); } }] });
  else OP.modal({ title: 'Decline request', body: `${sum}<div class="field"><label for="tk-rj-r">Reason <span class="req">*</span></label><textarea class="textarea" id="tk-rj-r" rows="3" placeholder="Tell them why"></textarea><div class="tk-rq-err" id="tk-rj-e" hidden>Enter a reason.</div></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Decline', kind: 'danger', onClick: (close, box) => { const n = box.querySelector('#tk-rj-r').value.trim(); box.querySelector('#tk-rj-e').hidden = !!n; if (!n) return false; close(); finish(n); } }] });
}

function approvalsHTML(q){
  /* a step finished while its request waited: nothing left to approve */
  myApprovals().forEach(r => { if (r.status === 'pending') { const w = watchOf(r.key); if (!w || w.resolvedAt) { r.status = 'closed'; r.decidedAt = new Date().toISOString(); OP.queueSave && OP.queueSave(); } } });
  const match = r => !q || [r.title, r.entityId, r.customer, r.requesterName, r.reason].join(' ').toLowerCase().includes(q);
  const list = myApprovals().filter(match);
  const pend = list.filter(r => r.status === 'pending'), past = list.filter(r => r.status !== 'pending' && Date.now() - new Date(r.decidedAt || r.createdAt) < 30 * DAY);
  const ST = { approved: ['Approved', 'green'], rejected: ['Declined', 'red'], closed: ['Step done', 'grey'] };
  const row = (r, open) => `<article class="tk-ap ${r.level === 2 ? 'l2' : 'l1'}">
      <div class="tk-ap-main">
        <div class="tk-ap-top"><span class="tk-b tk-b-${r.level === 2 ? 'red' : 'gold'}">L${r.level}</span><b>${esc(r.title)}</b></div>
        <div class="tk-c-meta">${esc(r.entityId)}${r.customer ? ` · ${esc(r.customer)}` : ''} · asked by ${esc(r.requesterName || '')} · ${esc(fmtAt(r.createdAt))}</div>
        <div class="tk-ap-reason"><span>${esc(r.optionLabel)} extra</span> “${esc(r.reason)}”</div>
        ${!open && r.decisionReason ? `<div class="tk-c-meta">${r.status === 'rejected' ? 'Reason' : 'Note'}: ${esc(r.decisionReason)}</div>` : ''}
      </div>
      <div class="tk-ap-act">${open ? `<button type="button" class="btn btn-outline btn-sm" data-reject="${r.id}">Decline</button><button type="button" class="btn btn-primary btn-sm" data-approve="${r.id}">Approve</button>`
        : `${OP.chip(ST[r.status][0], ST[r.status][1])}<small>${esc(fmtAt(r.decidedAt))}</small>`}</div>
    </article>`;
  return `<div class="tk-aps">
    <section class="tk-col tk-ap-col"><header><span class="tk-dot" style="background:var(--gold-ink)"></span>Waiting for you<span class="count-badge">${pend.length}</span></header>
      <div class="tk-list">${pend.length ? pend.map(r => row(r, true)).join('') : `<div class="tk-empty">No requests waiting</div>`}</div></section>
    <section class="tk-col tk-ap-col"><header><span class="tk-dot tk-dot-g"></span>Decided<span class="count-badge">${past.length}</span><small>Last 30 days</small></header>
      <div class="tk-list">${past.length ? past.map(r => row(r, false)).join('') : `<div class="tk-empty">Nothing decided yet</div>`}</div></section></div>`;
}

function render(el){
  OP.setCrumbs([{ label: 'My Tasks' }]);
  const root = OP.h('<div class="tk"></div>'); el.append(root);
  const me = OP.me() || {}, persona = OP.persona && OP.persona(), headDept = persona && HEADS[persona.id];
  const all = allTasks();
  const mine = all.filter(t => t.owner === me.id);
  const unassigned = headDept ? all.filter(t => !t.owner && !t.done && t.unassignedDept === headDept) : [];
  if (!headDept && ui.view === 'unassigned') ui.view = 'mine';
  const approver = isApprover();
  if (!approver && ui.view === 'approvals') ui.view = 'mine';
  const pendingMine = approver ? myApprovals().filter(r => r.status === 'pending') : [];
  const views = [['mine', 'My tasks', mine.length]].concat(headDept ? [['unassigned', 'Unassigned', unassigned.length]] : []).concat(approver ? [['approvals', 'Time requests', pendingMine.length]] : []);
  root.innerHTML = `
    <div class="tk-bar">
      ${views.length > 1 ? `<div class="tk-seg" role="tablist">${views.map(([k, l, n]) => `<button type="button" role="tab" class="${ui.view === k ? 'on' : ''}" aria-selected="${ui.view === k}" data-view="${k}">${l} <span class="count-badge">${n}</span></button>`).join('')}</div>` : '<span></span>'}
      <label class="search tk-search">${OP.icon('search', 17)}<input class="input" id="tk-q" placeholder="Search task, record or customer" value="${esc(ui.q)}"></label>
    </div>
    ${ui.view === 'unassigned' ? `<p class="tk-note">${OP.icon('info', 14)} Shipment tasks in ${esc(headDept)} where nobody on the shipment team holds the role. Assign someone from the shipment's team.</p>` : ''}
    <div id="tk-board" class="tk-board"></div>`;
  /* each card sits in one column: open L1/L2 tasks move to Escalated */
  const isEsc = t => !t.done && (t.esc === 'l1' || t.esc === 'l2');
  const COLS = [
    ['Not started', 'grey', t => !isEsc(t) && t.status === 'Not started'],
    ['In progress', 'blue', t => !isEsc(t) && t.status === 'In progress'],
    ['Escalated', 'red', isEsc],
    ['Done', 'green', t => t.done],
  ];
  const badge = t => { if (t.esc === 'none' || t.esc === 'ok') return ''; const [l, c] = ESC[t.esc]; return `<span class="tk-b tk-b-${c}" title="${esc(t.recipient ? `Escalated to ${t.recipient}` : '')}">${l}</span>`; };
  const card = t => `<article class="tk-card ${{ l2: 'l2', l1: 'l1', over: 'over', risk: 'risk' }[t.esc] || ''}" tabindex="0" role="link" data-href="${esc(t.href)}" title="${esc(t.title + (t.role ? ' · ' + t.role : ''))}">
      <div class="tk-c-t">${esc(t.title)}</div>
      <div class="tk-c-meta">${esc(t.record)}${t.customer ? ` · ${esc(t.customer)}` : ''}</div>
      ${reqLine(t)}
      <div class="tk-c-foot">${!t.done && t.timer ? `<span class="tk-timer" data-start="${t.timer.start}" data-t1="${t.timer.t1}" data-t2="${t.timer.t2}">${OP.icon('clock', 12)}<b>${timerText(t.timer)}</b></span>` : `<span>${t.done ? `Done ${esc(t.doneAt ? OP.ship.fmtDT(t.doneAt) : '—')}` : esc(t.due)}</span>`}${badge(t)}</div>
    </article>`;
  const paint = () => {
    const q = ui.q.trim().toLowerCase();
    if (ui.view === 'approvals') { root.querySelector('#tk-board').innerHTML = approvalsHTML(q); return; }
    const base = (ui.view === 'unassigned' ? unassigned : mine).filter(t => !q || [t.title, t.record, t.customer, t.role].join(' ').toLowerCase().includes(q));
    root.querySelector('#tk-board').innerHTML = COLS.map(([st, c, test]) => {
      if (ui.view === 'unassigned' && st === 'Done') return '';
      const list = base.filter(test).sort(st === 'Done' ? sortDone : sortOpen);
      return `<section class="tk-col tk-col-${c}"><header><span class="tk-dot"></span>${st}<span class="count-badge">${list.length}</span>${st === 'Done' ? '<small>Last 30 days</small>' : ''}</header>
        <div class="tk-list">${list.length ? list.map(card).join('') : `<div class="tk-empty">${q ? 'No matching tasks' : 'Nothing here'}</div>`}</div></section>`;
    }).join('');
    startTicker();
  };
  paint(); startTicker();
  root.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { ui.view = b.dataset.view; el.innerHTML = ''; render(el); });
  const qi = root.querySelector('#tk-q'); qi.addEventListener('input', OP.debounce(() => { ui.q = qi.value; paint(); }, 120));
  root.addEventListener('click', e => {
    const rq = e.target.closest('[data-req]'); if (rq) { e.stopPropagation(); const t = all.find(x => x.id === rq.dataset.req); if (t) requestModal(t); return; }
    const ap = e.target.closest('[data-approve]'); if (ap) { e.stopPropagation(); decide(ap.dataset.approve, true); return; }
    const rj = e.target.closest('[data-reject]'); if (rj) { e.stopPropagation(); decide(rj.dataset.reject, false); return; } const r = e.target.closest('.tk-card[data-href]'); if (r && r.dataset.href) location.hash = r.dataset.href; });
  root.addEventListener('keydown', e => { const r = e.target.closest && e.target.closest('.tk-card[data-href]'); if (r && e.key === 'Enter' && r.dataset.href) location.hash = r.dataset.href; });
}

OP.register('tasks', { title: 'My Tasks', icon: 'check', render(el){ if (!OP.can('tasks.view')) { el.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('lock', 24)}</div><h3>No access to My Tasks</h3></div>`; return; } render(el); } });
/* keep the page current as work moves (escalations fire, tasks complete) */
OP.on('data', p => { if (OP.current && OP.current.mod === 'tasks' && !document.querySelector('.op-overlay,.op-drawer-wrap')) { const a = document.activeElement; if (!(a && a.id === 'tk-q')) OP.refresh(); } });
})();
