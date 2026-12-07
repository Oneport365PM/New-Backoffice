/* ==========================================================================
   My Tasks — one place for each person to see what they need to work on
   Sources (v1):
     · Process steps — the 10 SLA steps from js/escalations.js (deal → quote →
       booking). Escalation: On time · L1 At risk · L2 Breached.
     · Shipment tasks — Booking / Post-Booking milestones from the Service
       Workbook (modules/shipments.js). Assigned to a role, matched to a person
       through the shipment team. No L1/L2 yet: shows due-date health instead.
   Tabs: To do · Escalated (L1/L2) · Done (last 30 days) · Unassigned (Heads only:
   shipment tasks in their department with nobody on the team holding the role).
   Clicking a task opens where the work is done; this page does not complete tasks.
   ========================================================================== */
(function(){
const D = OP.data, esc = OP.esc, DAY = 864e5;
const ui = { tab: 'todo', q: '' };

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

function render(el){
  OP.setCrumbs([{ label: 'My Tasks' }]);
  const root = OP.h('<div class="tk"></div>'); el.append(root);
  const me = OP.me() || {}, persona = OP.persona && OP.persona(), headDept = persona && HEADS[persona.id];
  const all = allTasks();
  const mine = all.filter(t => t.owner === me.id);
  const lists = {
    todo: mine.filter(t => !t.done).sort(sortOpen),
    escalated: mine.filter(t => !t.done && (t.esc === 'l1' || t.esc === 'l2')).sort(sortOpen),
    done: mine.filter(t => t.done).sort(sortDone),
    unassigned: headDept ? all.filter(t => !t.owner && !t.done && t.unassignedDept === headDept).sort(sortOpen) : [],
  };
  const tabs = [['todo', 'To do'], ['escalated', 'Escalated'], ['done', 'Done']].concat(headDept ? [['unassigned', 'Unassigned']] : []);
  if (!tabs.some(t => t[0] === ui.tab)) ui.tab = 'todo';
  const counts = { l2: lists.todo.filter(t => t.esc === 'l2').length, l1: lists.todo.filter(t => t.esc === 'l1').length, over: lists.todo.filter(t => t.esc === 'over').length };
  root.innerHTML = `
    <div class="tk-head"><div><h1>My Tasks</h1><p>${esc(me.name || '')}${persona ? ` · ${esc(persona.label)}` : ''}</p></div>
      <div class="tk-sum">
        <div><b>${lists.todo.length}</b><span>To do</span></div>
        <div class="${counts.l1 ? 'warn' : ''}"><b>${counts.l1}</b><span>L1 · At risk</span></div>
        <div class="${counts.l2 ? 'bad' : ''}"><b>${counts.l2}</b><span>L2 · Breached</span></div>
        <div class="${counts.over ? 'bad' : ''}"><b>${counts.over}</b><span>Overdue</span></div>
      </div></div>
    <div class="card tk-card">
      <div class="tk-bar">
        <nav class="tabs tk-tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" class="tab ${ui.tab === k ? 'on' : ''}" aria-selected="${ui.tab === k}" data-tab="${k}">${l} <span class="count-badge">${lists[k].length}</span></button>`).join('')}</nav>
        <label class="search tk-search">${OP.icon('search', 17)}<input class="input" id="tk-q" placeholder="Search task, record or customer" value="${esc(ui.q)}"></label>
      </div>
      ${ui.tab === 'unassigned' ? `<p class="tk-note">${OP.icon('info', 14)} Shipment tasks in ${esc(headDept)} where nobody on the shipment team holds the role. Assign someone from the shipment's team.</p>` : ''}
      <div id="tk-res"></div>
    </div>`;
  const paint = () => {
    const q = ui.q.trim().toLowerCase();
    const list = lists[ui.tab].filter(t => !q || [t.title, t.record, t.customer, t.role].join(' ').toLowerCase().includes(q));
    const escChip = t => { const [l, c, ic] = ESC[t.esc]; return t.esc === 'none' ? '<span class="muted">—</span>' : `<span title="${esc(t.recipient ? `Escalated to ${t.recipient}` : t.src === 'ship' && t.esc !== 'ok' ? 'Due-date health (shipment tasks have no L1/L2 yet)' : '')}">${OP.chip(l, c, ic)}</span>`; };
    const stChip = t => OP.chip(t.status, t.status === 'Done' ? 'green' : t.status === 'In progress' ? 'blue' : 'grey', t.status === 'Done' ? 'check' : '');
    const cols = ui.tab === 'done' ? ['Task', 'Record', 'Customer', 'Completed', 'Status', 'Escalation'] : ['Task', 'Record', 'Customer', 'Due', 'Status', 'Escalation'];
    root.querySelector('#tk-res').innerHTML = list.length ? `<div class="table-wrap tk-tw"><table class="tbl tk-tbl">
      <thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead>
      <tbody>${list.map(t => `<tr class="click ${t.esc === 'l2' || t.esc === 'over' ? 'tk-hot' : ''}" tabindex="0" data-href="${esc(t.href)}">
        <td><div class="tk-t">${esc(t.title)}</div><div class="tk-s">${SRC[t.src]}${t.role ? ` · ${esc(t.role)}` : ''}</div></td>
        <td class="nowrap"><span class="t-main">${esc(t.record)}</span></td>
        <td>${esc(t.customer || '—')}</td>
        <td class="nowrap">${ui.tab === 'done' ? esc(t.doneAt ? OP.ship.fmtDT(t.doneAt) : '—') : esc(t.due)}</td>
        <td>${stChip(t)}</td><td>${escChip(t)}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty"><div class="e-ico">${OP.icon('check', 22)}</div><h3>${{ todo: 'Nothing to do right now', escalated: 'Nothing escalated', done: 'Nothing completed in the last 30 days', unassigned: 'No unassigned tasks' }[ui.tab]}</h3><p>${q ? 'Try another search.' : 'Tasks appear here as work is assigned to you.'}</p></div>`;
  };
  paint();
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; el.innerHTML = ''; render(el); });
  const qi = root.querySelector('#tk-q'); qi.addEventListener('input', OP.debounce(() => { ui.q = qi.value; paint(); }, 120));
  root.addEventListener('click', e => { const r = e.target.closest('tr[data-href]'); if (r && r.dataset.href) location.hash = r.dataset.href; });
  root.addEventListener('keydown', e => { const r = e.target.closest && e.target.closest('tr[data-href]'); if (r && e.key === 'Enter' && r.dataset.href) location.hash = r.dataset.href; });
}

OP.register('tasks', { title: 'My Tasks', icon: 'check', render(el){ if (!OP.can('tasks.view')) { el.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('lock', 24)}</div><h3>No access to My Tasks</h3></div>`; return; } render(el); } });
/* keep the page current as work moves (escalations fire, tasks complete) */
OP.on('data', p => { if (OP.current && OP.current.mod === 'tasks' && !document.querySelector('.op-overlay,.op-drawer-wrap')) { const a = document.activeElement; if (!(a && a.id === 'tk-q')) OP.refresh(); } });
})();
