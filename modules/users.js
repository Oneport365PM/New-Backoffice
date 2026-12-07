/* ==========================================================================
   Users — team members, module permissions, audit log. Prefix: um-
   Routes: #users · #users--permissions · #users--audit · #users--user--<userId>
           (#users--roles and #users--role--<id> redirect to #users--permissions)
   Access model (matches the live product):
     user.access      'Super Admin' | 'Admin'  (shown as "Role")
     user.permissions explicit permission strings, or ['*'] for Super Admin
     user.role        unchanged job function (other modules use it to pick Pricing/Ops people)
   ========================================================================== */
(function(){
const D = OP.data;
const esc = OP.esc;
const T = OP.fmt.iso(OP.TODAY);

/* ---------- permission groups: live labels ---------- */
D.permissionGroups.forEach(g => { if (g.module === 'Expense & Payables') g.module = 'Finance'; });
const ALL = () => D.permissionGroups.flatMap(g => g.perms.map(p => p[0]));
const expandList = list => { const s = new Set(); (list || []).forEach(p => { if (p === '*') ALL().forEach(x => s.add(x)); else if (p.endsWith('.*')) ALL().filter(x => x.startsWith(p.slice(0, -1))).forEach(x => s.add(x)); else s.add(p); }); return s; };
const roleBy = name => D.roles.find(r => r.name === name);

/* modules × access levels, mapped onto the permission strings */
const MODS = [
  { key:'crm', label:'CRM', levels:{ View:['crm.view'], Edit:['crm.view','crm.edit'], Approve:['crm.view','crm.edit','crm.finance'] }, hint:{ Approve:'Finance customer review' } },
  { key:'rates', label:'Rates', levels:{ View:['rates.view'], Edit:['rates.view','rates.upload','rates.export'] } },
  { key:'users', label:'Users', levels:{ View:['users.view'], Edit:['users.view','users.manage','roles.manage'] } },
  { key:'shipments', label:'Shipments', levels:{ View:['shipments.view'], Edit:['shipments.view','shipments.edit'] } },
  { key:'rfq', label:'RFQ', levels:{ View:['rfq.view'], Edit:['rfq.view','rfq.create'] } },
  { key:'quotes', label:'Quotes', levels:{ View:['quotes.view'], Edit:['quotes.view','quotes.create'], Approve:['quotes.view','quotes.create','quotes.approve'] }, hint:{ Approve:'Approve below-margin quotes' } },
  { key:'finance', label:'Finance', levels:{ View:['expenses.view'], Edit:['expenses.view','expenses.request'], Approve:['expenses.view','expenses.request','expenses.approve','expenses.pay'] }, hint:{ Edit:'Raise payment requests', Approve:'Approve & pay payables' } },
  { key:'leadership', label:'Leadership', levels:{ View:['leadership.view'] } },
];
const modPerms = m => [...new Set(Object.values(m.levels).flat())];
const LEVELS = ['No access', 'View', 'Edit', 'Approve'];
const isSuper = u => u.access === 'Super Admin';
const permSet = u => isSuper(u) ? new Set(ALL()) : expandList(u.permissions);
const levelOf = (u, m) => { if (isSuper(u)) return Object.keys(m.levels).pop(); const s = permSet(u); let lv = 'No access'; Object.entries(m.levels).forEach(([k, ps]) => { if (ps.every(p => s.has(p))) lv = k; }); return lv; };
const setLevel = (u, m, lv) => { const own = new Set(modPerms(m)); const keep = [...permSet(u)].filter(p => !own.has(p)); u.permissions = ALL().filter(p => keep.includes(p) || (m.levels[lv] || []).includes(p)); };
const levelsOfPreset = preset => { const s = expandList(preset.permissions); return MODS.map(m => { let lv = 'No access'; Object.entries(m.levels).forEach(([k, ps]) => { if (ps.every(p => s.has(p))) lv = k; }); return lv; }); };
const PRESETS = () => D.roles.filter(r => !r.permissions.includes('*'));

/* ---------- enrich shared users ---------- */
const DEPT_MAP = { Pricing:'Commercial', Executive:'Commercial', 'Product & Technology':'Tech & Product' };
D.departments = ['Commercial', 'Finance', 'Operations', 'Sales', 'Tech & Product'];
const MGR = { 'u-fu':'u-hs','u-ka':'u-hs','u-nm':'u-ka','u-ku':'u-ka','u-ft':'u-ka','u-mo':'u-ka','u-aj':'u-ka','u-go':'u-ka','u-bc':'u-ka',
  'u-ea':'u-ob','u-se':'u-ea','u-sa':'u-ob','u-mi':'u-sa','u-ce':'u-sa','u-ao':'u-sa','u-td':'u-sa','u-ze':'u-sa','u-fa':'u-hs','u-to':'u-fa','u-pn':'u-fa','u-ob':'u-hs','u-hs':null };
const TITLES = { 'u-fu':'Head of Product','u-ka':'Head of Sales','u-ea':'Pricing Lead','u-se':'Pricing Analyst','u-sa':'Operations Lead','u-fa':'Financial Controller','u-to':'Accountant',
  'u-hs':'Chief Executive Officer','u-ob':'Chief Operating Officer','u-pn':'Accounts Officer','u-ze':'Operations Officer' };
const LAST = { 'u-ka':'2026-11-28T08:47','u-nm':'2026-11-28T10:02','u-ku':'2026-11-27T18:20','u-ft':'2026-11-28T07:55','u-mo':'2026-10-31T15:10','u-aj':'2026-10-13T12:31',
  'u-go':'2026-11-27T09:40','u-se':'2026-11-20T16:05','u-mi':'2026-11-28T06:58','u-ce':'2026-11-27T21:14','u-ao':'2026-11-28T08:15','u-td':'2026-11-02T11:02','u-to':'2026-11-25T14:45',
  'u-hs':'2026-11-28T08:02','u-ob':'2026-10-09T10:30','u-ea':'2026-11-28T09:30','u-sa':'2026-11-28T07:40','u-fa':'2026-11-26T17:05' };
const CREATED = ['2025-03-10','2025-04-02','2025-05-19','2025-06-23','2025-08-04','2025-09-15','2025-10-27','2025-12-01','2026-01-12','2026-02-16','2026-03-23','2026-04-27',
  '2026-05-18','2026-06-22','2026-07-13','2026-08-10','2026-09-07','2026-09-17','2026-10-07','2026-10-13','2026-10-28','2026-11-02'];
const SUPERS = ['u-fu','u-hs','u-ob'];
D.users.forEach((u, i) => {
  u.dept = DEPT_MAP[u.dept] || u.dept;
  if (u.managerId === undefined) u.managerId = MGR[u.id] ?? null;
  if (!u.title) u.title = TITLES[u.id] || ({ 'Sales Executive':'Sales Executive', Operations:'Operations Officer', Finance:'Finance Officer', Pricing:'Pricing Analyst' }[u.role] || u.role);
  if (LAST[u.id] && u.status === 'Active') u.lastActive = LAST[u.id];
  if (u.status === 'Invited'){ u.mfa = false; u.lastActive = null; u.invitedAt ||= u.id === 'u-pn' ? '2026-11-27T16:40' : '2026-11-26T11:05'; u.invitedBy ||= 'u-fu'; }
  if (u.status === 'Deactivated') u.deactivatedAt ||= '2026-10-01T09:15';
  u.joined = u.status === 'Invited' ? u.invitedAt.slice(0, 10) : (CREATED[i] || u.joined);
  if (!u.access) u.access = SUPERS.includes(u.id) || u.role === 'Super Admin' ? 'Super Admin' : 'Admin';
  if (!Array.isArray(u.permissions)) u.permissions = isSuper(u) ? ['*'] : ALL().filter(p => expandList(roleBy(u.role)?.permissions).has(p));
});
D.users.find(u => u.id === 'u-td').mfa = false;

/* ---------- organisation structure ----------
   Departments each have one Head (or none yet); the CEO sits at the top.
   Reporting lines come from each user's Reporting manager.
   The Head-of personas (persona switcher) follow the Heads set here, and
   L1 escalations go to the Head of the step's department (no Head → CEO).
   Out of office: a user can set dates and a delegate who covers for them. */
const PERSONA_DEPT = { hos:'Sales', hof:'Finance', hoo:'Operations', hoc:'Commercial' };
const DEPT_PERSONA = Object.fromEntries(Object.entries(PERSONA_DEPT).map(([p, d]) => [d, p]));
const HEAD_LABEL = { Sales:'Head of Sales', Finance:'Head of Finance', Operations:'Head of Ops', Commercial:'Head of Commercial', 'Tech & Product':'Head of Tech & Product' };
D.org = D.org || {
  ceoId: 'u-hs',
  heads: { Sales:'u-ka', Finance:'u-fa', Operations:'u-sa', Commercial:null, 'Tech & Product':'u-fu' },
  /* which department each shipment-team role belongs to (Unassigned tasks go to that Head) */
  roleDepts: { 'Operations Manager':'Operations', 'QA Manager':'Operations', 'Clearing Officer':'Operations', 'Customer Success Officer':'Operations', Finance:'Finance',
    'Documentation Officer / Admin':'Operations', 'Transport Manager':'Operations', 'Transport Officer':'Operations', 'Vendor Manager':'Operations' },
};
const ORG = OP.org = {
  headOf: dept => { const id = (D.org.heads || {})[dept]; const u = id && OP.user(id); return u && u.status !== 'Deactivated' ? u : null; },
  headForPersona: pid => pid === 'ceo' ? OP.user(D.org.ceoId) : PERSONA_DEPT[pid] ? ORG.headOf(PERSONA_DEPT[pid]) : null,
  ceo: () => OP.user(D.org.ceoId),
  headedBy: uid => Object.keys(D.org.heads || {}).filter(d => D.org.heads[d] === uid),
  titleFor: uid => uid === D.org.ceoId ? 'CEO' : ORG.headedBy(uid).map(d => HEAD_LABEL[d] || `Head of ${d}`).join(' · '),
  roleDept: role => (D.org.roleDepts || {})[role] || null,
  /* out of office: today (demo date) between from and to, inclusive */
  isAway: (u, day = T) => !!(u && u.oooFrom && u.oooTo && u.oooFrom <= day && day <= u.oooTo),
  /* who acts for this user today: their delegate while away (one hop, never back to someone away) */
  coverFor: uid => { const u = OP.user(uid); if (!ORG.isAway(u)) return u; const d = OP.user(u.oooDelegateId); return d && d.status === 'Active' && !ORG.isAway(d) ? d : u; },
  /* the Head-of and CEO personas point at whoever holds the job now */
  syncPersonas(){
    (D.personas || []).forEach(p => {
      if (!p._builtUserId) p._builtUserId = p.userId;
      const h = ORG.headForPersona(p.id);
      if (p.id === 'ceo' || PERSONA_DEPT[p.id]) p.userId = h ? h.id : p._builtUserId;
    });
  },
};
const _persona = OP.persona;
OP.persona = () => { ORG.syncPersonas(); return _persona(); };
const fmtDay = iso => iso ? OP.fmt.dateLong(iso) : '—';
const awayChip = u => ORG.isAway(u) ? `<span class="chip um-ooo" title="Out of office ${esc(fmtDay(u.oooFrom))} – ${esc(fmtDay(u.oooTo))}${OP.user(u.oooDelegateId) ? ` · ${esc(OP.user(u.oooDelegateId).name)} covers` : ''}">${OP.icon('clock', 12)}Out of office</span>` : '';

/* ---------- audit log (shared; Rates also writes to it) ---------- */
const A = (at, actorId, category, action, targetType, targetId, targetLabel, detail='') => ({ id:'al-' + at.replace(/\D/g, '') + actorId, at, actorId, category, action, targetType, targetId, targetLabel, detail });
D.auditLog = (D.auditLog || []).concat([
  A('2026-11-28T10:02','u-nm','Access','Signed in','user','u-nm','Nkechi Moses','MFA passed · Lagos office'),
  A('2026-11-28T09:12','u-fu','Access','Signed in','user','u-fu','Funmi Usman','MFA passed · Lagos office'),
  A('2026-11-28T08:02','u-hs','Access','Signed in','user','u-hs','Halima Sule','MFA passed · mobile'),
  A('2026-11-27T19:44','u-bc','Access','Blocked sign-in','user','u-bc','Biggie Cole','Account is deactivated'),
  A('2026-11-27T16:40','u-fu','User','Invited user','user','u-pn','Peter Nwosu','Finance · Abuja · Admin (Finance preset)'),
  A('2026-11-27T08:10','u-ea','Rates','Uploaded rate sheet','rate',null,'MSC_Q4_WAF.csv','12 Ocean FCL rates'),
  A('2026-11-26T11:05','u-fu','User','Invited user','user','u-ze','Zainab Eze','Operations · Lagos · Admin (Operations preset)'),
  A('2026-11-25T09:30','u-fu','Permissions','Applied preset','user','u-se','Sotonye Ebadan','Pricing preset (was Sales Executive)'),
  A('2026-11-24T15:18','u-fu','Permissions','Changed module access','user','u-ka','Kayode Akintade','Quotes: Edit → Approve'),
  A('2026-11-22T10:00','u-fu','User','Reset password','user','u-ft','Fuad Tayo-Subair','Reset link emailed'),
  A('2026-11-20T13:42','u-fu','User','Updated user details','user','u-go','Gift Osaremen','Branch Lagos → Port Harcourt'),
  A('2026-11-18T09:05','u-fu','Permissions','Changed module access','user','u-sa','Sarah Adeyemi','Finance: View → Edit'),
  A('2026-11-14T17:25','u-td','Access','Failed sign-in','user','u-td','Tobi Daramola','Wrong password (3 attempts)'),
  A('2026-11-10T11:11','u-fu','Permissions','Changed role','user','u-ob','Olumide Bankole','Admin → Super Admin'),
  A('2026-10-01T09:15','u-fu','User','Deactivated user','user','u-bc','Biggie Cole','Left the company · 4 deals reassigned to Kimeen Ugwu'),
]);
D.auditLog.sort((a, b) => String(b.at).localeCompare(String(a.at)));

/* ---------- helpers ---------- */
const activeSupers = () => D.users.filter(u => isSuper(u) && u.status === 'Active');
const canUsers = () => OP.can('users.manage');
const canPerms = () => OP.can('roles.manage');
const canAudit = () => OP.can('users.view') || OP.can('users.manage');
const NO_USERS = "Your role can't manage users", NO_PERMS = "Your role can't change module permissions";
const gateAttr = (ok, msg) => ok ? '' : `aria-disabled="true" title="${esc(msg)}"`;
const nowStamp = () => { const n = new Date(); return T + 'T' + String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };
const audit = (category, action, targetType, targetId, targetLabel, detail='') => D.auditLog.unshift({ id:OP.uid('al'), at:nowStamp(), actorId:D.currentUserId, category, action, targetType, targetId, targetLabel, detail });
const AV_TONES = ['dark', 'gold', 'lime'];
const hashStr = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const av = (u, size='') => `<span class="av ${size} um-av um-av-${AV_TONES[hashStr(u.id) % 3]}" aria-hidden="true">${esc(u.initials || OP.fmt.initials(u.name))}</span>`;
const accessChip = u => isSuper(u) ? `<span class="chip um-acc super">${OP.icon('shield', 12)}Super Admin</span>` : `<span class="chip um-acc">Admin</span>`;
const statusChip = u => u.status === 'Active' ? '<span class="chip um-st ok">Active</span>' : u.status === 'Invited' ? '<span class="chip um-st inv">Invited</span>' : '<span class="chip um-st off">Deactivated</span>';
const lvlChip = lv => `<span class="chip chip-sq um-lv l-${lv.replace(/\s/g, '').toLowerCase()}">${esc(lv)}</span>`;
function lastSeen(u){
  if (!u.lastActive || u.status === 'Invited') return 'Never';
  const d = -OP.fmt.daysFromToday(u.lastActive.slice(0, 10));
  if (d <= 0) return 'Today'; if (d === 1) return 'Yesterday'; if (d < 7) return `${d} days ago`;
  if (d < 35) { const w = Math.round(d / 7); return `${w} week${w > 1 ? 's' : ''} ago`; }
  return OP.fmt.dateLong(u.lastActive.slice(0, 10));
}
const userLink = id => { const u = OP.user(id); return u ? `<a class="um-ulink" href="${OP.link('users', 'user', u.id)}">${av(u)}<span>${esc(u.name)}</span></a>` : '<span class="muted">—</span>'; };
const changed = () => { OP.emit('data', { type:'user' }); OP.emit('user', OP.me()); };
const blocked = msg => OP.toast(msg, 'error');
const fieldErr = (root, name, msg) => { const f = root.querySelector(`[name=${name}]`).closest('.field'); f.classList.add('err'); f.querySelector('.err-msg')?.remove(); f.append(OP.h(`<div class="err-msg">${esc(msg)}</div>`)); f.querySelector('[name]').focus(); return false; };
const clearErrs = root => OP.qsa('.field', root).forEach(f => { f.classList.remove('err'); f.querySelector('.err-msg')?.remove(); });
const EMAIL_RE = /^[a-z0-9._%+-]+@oneport365\.com$/i;
const defaultPreset = u => roleBy(u.role) && !roleBy(u.role).permissions.includes('*') ? u.role : ({ Sales:'Sales Executive', Finance:'Finance', Operations:'Operations', Commercial:'Pricing' }[u.dept] || 'Leadership');

/* ---------- state ---------- */
const S = { q:'', access:'', dept:'', status:'', page:1, per:10 };
const P_S = { q:'', dept:'', access:'' };
const A_S = { q:'', actor:'', cat:'', period:'', page:1, per:10 };

/* ---------- shared table footer: "Showing [10] items per page … [1] of N pages ‹ ›" ---------- */
function tfoot(st, total, noun){
  const pages = Math.max(1, Math.ceil(total / st.per)); st.page = Math.min(st.page, pages);
  return `<div class="tbl-foot um-foot">
    <label class="um-foot-l">Showing <select class="um-mini" data-per aria-label="Items per page">${OP.options([10, 20, 50], st.per)}</select> items per page <span class="um-foot-n">· ${total} ${noun}</span></label>
    <div class="um-foot-r"><select class="um-mini" data-page aria-label="Page">${OP.options(Array.from({ length:pages }, (_, i) => i + 1), st.page)}</select><span>of ${pages} page${pages > 1 ? 's' : ''}</span>
      <button class="um-pg" data-step="-1" ${st.page <= 1 ? 'disabled' : ''} aria-label="Previous page">${OP.icon('chevLeft', 14)}</button><button class="um-pg" data-step="1" ${st.page >= pages ? 'disabled' : ''} aria-label="Next page">${OP.icon('chevRight', 14)}</button></div></div>`;
}
function bindFoot(wrap, st, redraw){
  const per = wrap.querySelector('[data-per]'), pg = wrap.querySelector('[data-page]');
  if (per) per.onchange = () => { st.per = +per.value; st.page = 1; redraw(); };
  if (pg) pg.onchange = () => { st.page = +pg.value; redraw(); };
  OP.qsa('[data-step]', wrap).forEach(b => b.onclick = () => { st.page += +b.dataset.step; redraw(); });
}

/* ---------- shell ---------- */
function render(el, parts){
  el.classList.add('um-page');
  const [a, b] = parts;
  if (a === 'roles' || a === 'role') { location.replace('#users--permissions'); return; }
  if (a === 'user') return profile(el, b);
  const tab = a === 'permissions' ? 'permissions' : a === 'audit' ? 'audit' : a === 'org' ? 'org' : 'team';
  el.innerHTML = `<div class="um-actions">
      ${tab === 'org' ? '' : `<button class="btn btn-outline" id="um-export">${OP.icon('download', 17)}Export CSV</button>`}
      <button class="btn btn-primary" id="um-add" ${gateAttr(canUsers(), NO_USERS)}>${OP.icon('plus', 17)}Add User</button></div>
    <div class="tabs-card um-tabs"><div class="tabs" role="tablist">
      <a class="tab ${tab === 'team' ? 'on' : ''}" role="tab" aria-selected="${tab === 'team'}" href="#users">Team Members</a>
      <a class="tab ${tab === 'org' ? 'on' : ''}" role="tab" aria-selected="${tab === 'org'}" href="#users--org">Org Structure</a>
      <a class="tab ${tab === 'permissions' ? 'on' : ''}" role="tab" aria-selected="${tab === 'permissions'}" href="#users--permissions">Module Permissions</a>
      <a class="tab ${tab === 'audit' ? 'on' : ''}" role="tab" aria-selected="${tab === 'audit'}" href="#users--audit">Audit Log</a>
    </div></div><div id="um-body"></div>`;
  const body = el.querySelector('#um-body');
  el.querySelector('#um-add').onclick = () => canUsers() ? inviteModal() : blocked(NO_USERS);
  const ex = el.querySelector('#um-export'); if (ex) ex.onclick = () => exportModal(tab);
  if (tab === 'team') teamTab(body); else if (tab === 'org') orgTab(body); else if (tab === 'permissions') permsTab(body); else auditTab(body);
}

/* ---------- Team Members ---------- */
function teamTab(body){
  body.innerHTML = `<div class="toolbar um-toolbar">
      <label class="search">${OP.icon('search', 17)}<input class="input" id="um-q" placeholder="Search name or email..." value="${esc(S.q)}" aria-label="Search name or email"></label>
      <select class="select" id="um-f-dept" aria-label="Department">${OP.options(D.departments, S.dept, 'All departments')}</select>
      <select class="select" id="um-f-acc" aria-label="Role">${OP.options(['Super Admin', 'Admin'], S.access, 'All Roles')}</select>
      <select class="select" id="um-f-status" aria-label="Status">${OP.options(['Active', 'Invited', 'Deactivated'], S.status, 'All Statuses')}</select>
    </div><div class="table-wrap um-twrap" id="um-table"></div>`;
  const q = body.querySelector('#um-q');
  q.oninput = OP.debounce(() => { S.q = q.value.trim(); S.page = 1; drawTeam(body); }, 140);
  [['dept', 'um-f-dept'], ['access', 'um-f-acc'], ['status', 'um-f-status']].forEach(([k, id]) => body.querySelector('#' + id).onchange = e => { S[k] = e.target.value; S.page = 1; drawTeam(body); });
  drawTeam(body);
}
function filteredTeam(){
  const q = S.q.toLowerCase();
  return D.users.filter(u => (!S.access || u.access === S.access) && (!S.dept || u.dept === S.dept) && (!S.status || u.status === S.status)
    && (!q || [u.name, u.email].some(x => String(x || '').toLowerCase().includes(q))))
    .sort((a, b) => String(b.joined).localeCompare(String(a.joined)) || a.name.localeCompare(b.name));
}
function drawTeam(body){
  const wrap = body.querySelector('#um-table'), list = filteredTeam();
  const foot = tfoot(S, list.length, 'users');
  const slice = list.slice((S.page - 1) * S.per, S.page * S.per), me = D.currentUserId;
  wrap.innerHTML = `<table class="tbl um-tbl"><thead><tr><th>User</th><th>Department</th><th>Role</th><th>Status</th><th>Last Active</th><th>Created On</th><th class="actions"><span class="um-sr">Actions</span></th></tr></thead>
    <tbody>${slice.map(u => `<tr class="click ${u.status === 'Deactivated' ? 'um-off' : ''}" data-id="${u.id}" tabindex="0">
      <td><div class="um-user">${av(u)}<div><div class="um-nm">${esc(u.name)}${u.id === me ? ' <span class="um-you">You</span>' : ''}${awayChip(u)}</div><div class="um-em">${esc(u.email)}</div></div></div></td>
      <td>${esc(u.dept)}</td><td>${accessChip(u)}</td><td>${statusChip(u)}</td><td class="nowrap">${lastSeen(u)}</td><td class="nowrap">${OP.fmt.dateLong(u.joined)}</td>
      <td class="actions"><button class="um-kebab" data-id="${u.id}" aria-label="Actions for ${esc(u.name)}" ${gateAttr(canUsers(), NO_USERS)}>${OP.icon('moreV', 16)}</button></td></tr>`).join('')}</tbody></table>
    ${!list.length ? `<div class="empty"><div class="e-ico">${OP.icon('users', 24)}</div><h3>No users match these filters</h3><p>Try another name, department or status.</p><button class="btn btn-outline btn-sm" id="um-clear">Clear filters</button></div>` : ''}${foot}`;
  OP.qsa('tbody tr', wrap).forEach(tr => { tr.onclick = () => OP.go('users', 'user', tr.dataset.id); tr.onkeydown = e => { if (e.key === 'Enter') OP.go('users', 'user', tr.dataset.id); }; });
  OP.qsa('.um-kebab', wrap).forEach(b => b.onclick = e => { e.stopPropagation(); if (!canUsers()) return blocked(NO_USERS); userMenu(b, OP.user(b.dataset.id)); });
  bindFoot(wrap, S, () => drawTeam(body));
  const c = wrap.querySelector('#um-clear'); if (c) c.onclick = () => { Object.assign(S, { q:'', access:'', dept:'', status:'', page:1 }); teamTab(body); };
}

/* ---------- user actions ---------- */
function userMenu(anchor, u){
  const items = [{ label:'View profile', icon:'user', onClick:() => OP.go('users', 'user', u.id) }, { label:'Edit details', icon:'edit', onClick:() => editModal(u) }];
  if (u.status !== 'Deactivated') items.push({ label:'Change role', icon:'shield', onClick:() => roleModal(u) }, { label:'Module access', icon:'lock', onClick:() => canPerms() ? accessModal(u) : blocked(NO_PERMS) });
  if (u.status === 'Invited') items.push({ label:'Resend invite', icon:'send', onClick:() => resendInvite(u) });
  if (u.status === 'Active') items.push({ label:'Reset password', icon:'key', onClick:() => resetPassword(u) });
  items.push('-');
  if (u.status === 'Active') items.push({ label:'Deactivate user', icon:'lock', danger:true, onClick:() => deactivate(u) });
  if (u.status === 'Deactivated') items.push({ label:'Reactivate user', icon:'refresh', onClick:() => reactivate(u) });
  if (u.status === 'Invited') items.push({ label:'Remove invite', icon:'trash', danger:true, onClick:() => removeInvite(u) });
  OP.menu(anchor, items);
}
const userForm = (u, invite) => {
  const managers = D.users.filter(x => x.status === 'Active' && x.id !== u?.id).map(x => ({ value:x.id, label:`${x.name} — ${x.title || x.role}` }));
  return `<div class="form-grid">
    <div class="field"><label for="um-name">Full name <span class="req">*</span></label><input class="input" id="um-name" name="name" value="${esc(u?.name || '')}" required placeholder="e.g. Ada Obi"></div>
    <div class="field"><label for="um-email">Work email <span class="req">*</span></label><input class="input" id="um-email" name="email" type="email" value="${esc(u?.email || '')}" required placeholder="name@oneport365.com"><div class="hint">Must be an @oneport365.com address.</div></div>
    <div class="field"><label for="um-dept">Department <span class="req">*</span></label><select class="select" id="um-dept" name="dept" required>${OP.options(D.departments, u?.dept, 'Select…')}</select></div>
    <div class="field"><label for="um-branch">Branch <span class="req">*</span></label><select class="select" id="um-branch" name="branch" required>${OP.options(D.branches, u?.branch, 'Select…')}</select></div>
    ${invite ? `<div class="field"><label for="um-acc">Role <span class="req">*</span></label><select class="select" id="um-acc" name="access" required>${OP.options(['Admin', 'Super Admin'], 'Admin')}</select><div class="hint">Super Admins get every module and user administration.</div></div>
      <div class="field"><label for="um-preset">Module access preset</label><select class="select" id="um-preset" name="preset">${OP.options(PRESETS().map(r => ({ value:r.name, label:`${r.name} preset` })), '', 'Choose by department')}</select><div class="hint" id="um-preset-hint">You can fine-tune it in Module Permissions.</div></div>`
      : `<div class="field"><label for="um-title">Job title</label><input class="input" id="um-title" name="title" value="${esc(u?.title || '')}"></div>
         <div class="field"><label for="um-phone">Phone</label><input class="input" id="um-phone" name="phone" value="${esc(u?.phone || '')}"></div>`}
    <div class="field"><label for="um-mgr">Reporting manager</label><select class="select" id="um-mgr" name="managerId">${OP.options(managers, u?.managerId, 'No manager')}</select></div>
    ${invite ? `<div class="field"><label for="um-msg">Personal note <span class="muted">(optional)</span></label><input class="input" id="um-msg" name="note" placeholder="Added to the invite email"></div>`
      : `<div class="field"><label class="check um-mfa-check"><input type="checkbox" name="mfa" ${u?.mfa ? 'checked' : ''}> Require multi-factor authentication</label></div>`}
  </div>
  ${invite ? '' : `<fieldset class="um-ooo-set"><legend>Out of office</legend>
    <p class="hint">While they're away, their delegate covers their tasks, escalations and approvals.</p>
    <div class="form-grid">
      <div class="field"><label for="um-oof">From</label><input class="input" type="date" id="um-oof" name="oooFrom" value="${esc(u?.oooFrom || '')}"></div>
      <div class="field"><label for="um-oot">To</label><input class="input" type="date" id="um-oot" name="oooTo" value="${esc(u?.oooTo || '')}"></div>
      <div class="field"><label for="um-ood">Delegate</label><select class="select" id="um-ood" name="oooDelegateId">${OP.options(D.users.filter(x => x.status === 'Active' && x.id !== u?.id).map(x => ({ value:x.id, label:`${x.name} — ${x.title || x.role}` })), u?.oooDelegateId, 'Select…')}</select></div>
    </div>
    ${u?.oooFrom ? '<label class="check"><input type="checkbox" name="oooClear"> Clear out of office</label>' : ''}</fieldset>`}`;
};
function checkEmail(root, f, selfId){
  if (!EMAIL_RE.test(f.email)) return fieldErr(root, 'email', 'Use their @oneport365.com work email.');
  const dup = D.users.find(x => x.email.toLowerCase() === f.email.toLowerCase() && x.id !== selfId);
  if (dup) return fieldErr(root, 'email', `${dup.name} already uses this email${dup.status === 'Deactivated' ? ' (deactivated — reactivate them instead)' : ''}.`);
  return true;
}
function inviteModal(){
  OP.modal({ title:'Add user', sub:'They get an email to set a password and turn on MFA. The invite expires in 7 days.', size:'wide', body:userForm(null, true),
    onOpen(ov){
      const n = ov.querySelector('#um-name'), e = ov.querySelector('#um-email'), acc = ov.querySelector('#um-acc'), pr = ov.querySelector('#um-preset'), dp = ov.querySelector('#um-dept'), hint = ov.querySelector('#um-preset-hint');
      n.oninput = () => { if (!e.dataset.touched) e.value = n.value.trim() ? n.value.trim().toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, '.') + '@oneport365.com' : ''; }; e.oninput = () => e.dataset.touched = '1';
      const sync = () => { pr.disabled = acc.value === 'Super Admin'; const name = pr.value || defaultPreset({ dept:dp.value });
        hint.textContent = acc.value === 'Super Admin' ? 'Super Admins have full access, so no preset is needed.' : dp.value || pr.value ? `${name}: ${MODS.map((m, i) => `${m.label} ${levelsOfPreset(roleBy(name))[i]}`).filter(s => !s.endsWith('No access')).join(', ')}` : 'You can fine-tune it in Module Permissions.'; };
      [acc, pr, dp].forEach(x => x.addEventListener('change', sync));
    },
    actions:[{ label:'Cancel' }, { label:'Send invite', kind:'primary', icon:'send', onClick:(close, ov) => {
      clearErrs(ov); if (!OP.validate(ov)) return false;
      const f = OP.formData(ov); f.email = f.email.toLowerCase();
      if (f.name.split(/\s+/).length < 2) return fieldErr(ov, 'name', 'Enter their first and last name.');
      if (!checkEmail(ov, f)) return false;
      const preset = roleBy(f.preset || defaultPreset({ dept:f.dept }));
      const u = { id:'u-' + Math.random().toString(36).slice(2, 7), name:f.name, initials:OP.fmt.initials(f.name), role: preset?.name || 'Sales Executive', dept:f.dept, branch:f.branch, color:'#8a9a8c',
        status:'Invited', lastActive:null, email:f.email, phone:'', joined:T, mfa:false, managerId:f.managerId || null, title: preset?.name || '', invitedAt:nowStamp(), invitedBy:D.currentUserId,
        access:f.access, permissions: f.access === 'Super Admin' ? ['*'] : ALL().filter(p => expandList(preset?.permissions).has(p)) };
      D.users.push(u);
      audit('User', 'Invited user', 'user', u.id, u.name, `${u.dept} · ${u.branch} · ${u.access}${u.access === 'Admin' ? ` (${preset.name} preset)` : ''}`);
      close(); changed(); OP.toast(`Invite sent to ${u.email}`); OP.refresh();
    } }] });
}
function editModal(u){
  OP.modal({ title:`Edit ${u.name}`, sub:u.email, size:'wide', body:userForm(u, false),
    actions:[{ label:'Cancel' }, { label:'Save changes', kind:'dark', onClick:(close, ov) => {
      clearErrs(ov); if (!OP.validate(ov)) return false;
      const f = OP.formData(ov); f.email = f.email.toLowerCase();
      if (!checkEmail(ov, f, u.id)) return false;
      if (f.managerId && reportsUp(f.managerId).includes(u.id)) return fieldErr(ov, 'managerId', `${OP.user(f.managerId).name} reports to ${u.name}. Pick someone else.`);
      const diffs = [];
      [['name','Name'],['email','Email'],['title','Title'],['dept','Department'],['branch','Branch'],['phone','Phone']].forEach(([k, l]) => { if ((u[k] || '') !== (f[k] || '')) diffs.push(`${l} ${u[k] || '—'} → ${f[k] || '—'}`); });
      if ((u.managerId || '') !== (f.managerId || '')) diffs.push(`Manager → ${OP.user(f.managerId)?.name || 'none'}`);
      if (f.oooClear) { f.oooFrom = f.oooTo = f.oooDelegateId = ''; }
      else if (f.oooFrom || f.oooTo || f.oooDelegateId) {
        if (!f.oooFrom) return fieldErr(ov, 'oooFrom', 'Enter the first day away.');
        if (!f.oooTo) return fieldErr(ov, 'oooTo', 'Enter the last day away.');
        if (f.oooTo < f.oooFrom) return fieldErr(ov, 'oooTo', 'The last day must be on or after the first day.');
        if (!f.oooDelegateId) return fieldErr(ov, 'oooDelegateId', 'Choose who covers for them.');
        const dg = OP.user(f.oooDelegateId); if (dg.oooFrom && dg.oooFrom <= f.oooTo && f.oooFrom <= dg.oooTo) return fieldErr(ov, 'oooDelegateId', `${dg.name} is also out of office then. Pick someone else.`);
      }
      if ((u.oooFrom || '') !== (f.oooFrom || '') || (u.oooTo || '') !== (f.oooTo || '') || (u.oooDelegateId || '') !== (f.oooDelegateId || ''))
        diffs.push(f.oooFrom ? `Out of office ${f.oooFrom} → ${f.oooTo}, ${OP.user(f.oooDelegateId).name} covers` : 'Out of office cleared');
      if (!!u.mfa !== !!f.mfa) diffs.push(`MFA ${f.mfa ? 'required' : 'not required'}`);
      Object.assign(u, { name:f.name, initials:OP.fmt.initials(f.name), email:f.email, title:f.title, dept:f.dept, branch:f.branch, phone:f.phone, managerId:f.managerId || null, mfa:!!f.mfa, oooFrom:f.oooFrom || null, oooTo:f.oooTo || null, oooDelegateId:f.oooDelegateId || null });
      if (diffs.length) audit('User', 'Updated user details', 'user', u.id, u.name, diffs.join('; '));
      close(); changed(); if (u.id === D.currentUserId) OP.qs('#rail-me').textContent = u.initials;
      OP.toast(diffs.length ? `${u.name} updated` : 'No changes to save'); OP.refresh();
    } }] });
}
function reportsUp(id){ const out = []; let cur = OP.user(id); while (cur?.managerId && !out.includes(cur.managerId)) { out.push(cur.managerId); cur = OP.user(cur.managerId); } return out; }
function roleModal(u){
  const lastSuper = isSuper(u) && activeSupers().length <= 1 && u.status === 'Active';
  const opt = (val, desc) => `<label class="um-rp ${u.access === val ? 'on' : ''}"><input type="radio" name="access" value="${val}" ${u.access === val ? 'checked' : ''} ${lastSuper ? 'disabled' : ''}>
    <div><div class="um-rp-name">${val === 'Super Admin' ? accessChip({ access:val }) : accessChip({ access:'Admin' })} ${u.access === val ? '<span class="muted small">Current</span>' : ''}</div><div class="muted small">${desc}</div></div></label>`;
  OP.modal({ title:`Change role for ${u.name}`, sub:'Their access updates as soon as you save.', size:'wide',
    body:`${lastSuper ? `<div class="um-note warn">${OP.icon('alert', 16)}${esc(u.name)} is the only active Super Admin. Make someone else Super Admin first.</div>` : ''}
      ${u.id === D.currentUserId ? `<div class="um-note">${OP.icon('info', 16)}This is your own account. If your new access can't manage users, you'll lose access to this page.</div>` : ''}
      <div class="um-rolepick" role="radiogroup">${opt('Super Admin', 'Full access to every module, plus users and permissions.')}${opt('Admin', 'Access set per module in Module Permissions.')}</div>
      <div class="field um-preset-f" ${u.access === 'Admin' ? 'hidden' : ''}><label for="um-rm-preset">Module access for their new Admin role</label><select class="select" id="um-rm-preset">${OP.options(PRESETS().map(r => ({ value:r.name, label:`${r.name} preset` })), defaultPreset(u))}</select></div>`,
    onOpen(ov){ OP.qsa('input[name=access]', ov).forEach(i => i.onchange = () => { OP.qsa('.um-rp', ov).forEach(l => l.classList.toggle('on', l.contains(i) && i.checked)); ov.querySelector('.um-preset-f').hidden = !(i.value === 'Admin' && u.access === 'Super Admin'); }); },
    actions:[{ label:'Cancel' }, { label:'Save role', kind:'dark', onClick:(close, ov) => {
      if (lastSuper) return false;
      const next = ov.querySelector('input[name=access]:checked')?.value;
      if (!next || next === u.access) { close(); return; }
      const prev = u.access; u.access = next;
      let detail = `${prev} → ${next}`;
      if (next === 'Super Admin') u.permissions = ['*'];
      else { const p = roleBy(ov.querySelector('#um-rm-preset').value); u.permissions = ALL().filter(x => expandList(p.permissions).has(x)); detail += ` (${p.name} preset)`; }
      audit('Permissions', 'Changed role', 'user', u.id, u.name, detail);
      close(); changed(); OP.toast(`${u.name} is now ${next}`); OP.refresh();
    } }] });
}
function accessModal(u){
  if (isSuper(u)) return OP.modal({ title:`${u.name} has full access`, body:`<p class="ink2" style="margin:0">Super Admins can use every module. Change their role to Admin to limit what they can do.</p>`,
    actions:[{ label:'Close' }, { label:'Change role', kind:'dark', onClick:(close) => { close(); roleModal(u); } }] });
  const draft = Object.fromEntries(MODS.map(m => [m.key, levelOf(u, m)]));
  const rows = () => MODS.map(m => `<div class="um-am-row"><div><b>${esc(m.label)}</b>${m.hint ? `<div class="muted xs">${Object.entries(m.hint).map(([k, v]) => `${k}: ${esc(v)}`).join(' · ')}</div>` : ''}</div>
    <div class="seg light um-am-seg" role="group" aria-label="${esc(m.label)} access">${['No access', ...Object.keys(m.levels)].map(lv => `<button type="button" data-m="${m.key}" data-lv="${lv}" class="${draft[m.key] === lv ? 'on' : ''}">${lv === 'No access' ? 'None' : lv}</button>`).join('')}</div></div>`).join('');
  OP.modal({ title:`Module access · ${u.name}`, sub:`${u.dept} · ${u.title || u.role}`, size:'wide',
    body:`<div class="um-am-preset"><select class="select" id="um-am-p" aria-label="Preset">${OP.options(PRESETS().map(r => ({ value:r.name, label:`${r.name} preset` })), defaultPreset(u), 'Apply a preset…')}</select><button class="btn btn-outline btn-sm" id="um-am-apply">Apply preset</button></div><div class="um-am" id="um-am"></div>`,
    onOpen(ov){
      const box = ov.querySelector('#um-am');
      const draw = () => { box.innerHTML = rows(); OP.qsa('button[data-m]', box).forEach(b => b.onclick = () => { draft[b.dataset.m] = b.dataset.lv; draw(); }); };
      ov.querySelector('#um-am-apply').onclick = () => { const p = roleBy(ov.querySelector('#um-am-p').value); if (!p) return; levelsOfPreset(p).forEach((lv, i) => draft[MODS[i].key] = lv); draw(); OP.toast(`${p.name} preset applied. Save to keep it.`); };
      draw();
    },
    actions:[{ label:'Cancel' }, { label:'Save access', kind:'dark', onClick:(close) => {
      const diffs = [];
      MODS.forEach(m => { const before = levelOf(u, m); if (before !== draft[m.key]) { setLevel(u, m, draft[m.key]); diffs.push(`${m.label}: ${before} → ${draft[m.key]}`); } });
      if (diffs.length) audit('Permissions', 'Changed module access', 'user', u.id, u.name, diffs.join('; '));
      close(); changed(); OP.toast(diffs.length ? `${u.name}'s access updated` : 'No changes to save'); OP.refresh();
    } }] });
}
function resendInvite(u){ u.invitedAt = nowStamp(); audit('User', 'Resent invite', 'user', u.id, u.name, u.email); OP.toast(`Invite resent to ${u.email}`); changed(); OP.refresh(); }
function resetPassword(u){
  OP.confirm({ title:`Reset ${u.name}'s password?`, message:`We'll sign them out everywhere and email a reset link to <b>${esc(u.email)}</b>. The link works for 24 hours.`, confirmLabel:'Send reset link',
    onConfirm(){ audit('User', 'Reset password', 'user', u.id, u.name, 'Reset link emailed'); OP.toast(`Reset link sent to ${u.email}`); OP.refresh(); } });
}
function deactivate(u){
  if (u.id === D.currentUserId) return OP.toast("You can't deactivate your own account", 'error');
  if (isSuper(u) && activeSupers().length <= 1) return OP.toast(`${u.name} is the only active Super Admin`, 'error');
  const heads = ORG.headedBy(u.id), reps = D.users.filter(x => x.managerId === u.id && x.status !== 'Deactivated');
  if (u.id === D.org.ceoId || heads.length || reps.length) return OP.modal({ title:`Reassign before deactivating ${u.name}`, body:`<p class="ink2" style="margin:0 0 10px">${esc(u.name)} still has a place in the org structure:</p><ul class="um-blk">
      ${u.id === D.org.ceoId ? '<li>They are the CEO. Choose a new CEO in Org Structure.</li>' : ''}${heads.length ? `<li>They head ${esc(heads.join(', '))}. Set a new Head in Org Structure.</li>` : ''}
      ${reps.length ? `<li>${reps.length} ${reps.length > 1 ? 'people report' : 'person reports'} to them (${esc(reps.map(r => r.name).join(', '))}). Change their Reporting manager first.</li>` : ''}</ul>`,
    actions:[{ label:'Close' }, { label:'Open Org Structure', kind:'primary', onClick:(close) => { close(); OP.go('users', 'org'); } }] });
  const openDeals = D.deals.filter(d => d.ownerId === u.id && d.stage !== 'closed').length;
  const liveShip = D.shipments.filter(s => s.status === 'Active' && (s.ownerId === u.id || (s.supportingOwnerIds || []).includes(u.id))).length;
  OP.confirm({ title:`Deactivate ${u.name}?`, danger:true, confirmLabel:'Deactivate user',
    message:`They'll be signed out and can't access the Backoffice. Their history stays.${openDeals || liveShip ? `<br><br><b>Heads up:</b> they still own ${[openDeals ? `${openDeals} open deal${openDeals > 1 ? 's' : ''}` : '', liveShip ? `${liveShip} active shipment${liveShip > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ')}. Reassign them in CRM and Shipments.` : ''}`,
    onConfirm(){ u.status = 'Deactivated'; u.deactivatedAt = nowStamp(); audit('User', 'Deactivated user', 'user', u.id, u.name, openDeals ? `${openDeals} open deals still assigned` : ''); changed(); OP.toast(`${u.name} deactivated`); OP.refresh(); } });
}
function reactivate(u){
  OP.confirm({ title:`Reactivate ${u.name}?`, message:`They'll get back their <b>${esc(u.access)}</b> access and can sign in again with their existing password.`, confirmLabel:'Reactivate',
    onConfirm(){ u.status = 'Active'; delete u.deactivatedAt; audit('User', 'Reactivated user', 'user', u.id, u.name, u.access); changed(); OP.toast(`${u.name} reactivated`); OP.refresh(); } });
}
function removeInvite(u){
  OP.confirm({ title:'Remove this invite?', danger:true, confirmLabel:'Remove invite', message:`The link sent to <b>${esc(u.email)}</b> stops working. You can invite them again later.`,
    onConfirm(){ D.users.splice(D.users.indexOf(u), 1); audit('User', 'Removed invite', 'user', null, u.name, u.email); changed(); OP.toast('Invite removed');
      if (OP.current?.parts?.[0] === 'user') OP.go('users'); else OP.refresh(); } });
}

/* ---------- Module Permissions (users × modules) ---------- */
function permsTab(body){
  const can = canPerms();
  body.innerHTML = `${can ? '' : `<div class="um-note">${OP.icon('lock', 16)}You can see who has access to what, but your role can't change module permissions.</div>`}
    <div class="toolbar um-toolbar">
      <label class="search">${OP.icon('search', 17)}<input class="input" id="um-pq" placeholder="Search name or email..." value="${esc(P_S.q)}" aria-label="Search users"></label>
      <select class="select" id="um-p-dept" aria-label="Department">${OP.options(D.departments, P_S.dept, 'All departments')}</select>
      <select class="select" id="um-p-acc" aria-label="Role">${OP.options(['Super Admin', 'Admin'], P_S.access, 'All Roles')}</select>
    </div>
    <div class="um-legend">${['No access', 'View', 'Edit', 'Approve'].map(lvlChip).join('')}<span class="muted small">Edit includes View. Approve includes Edit. Changes apply as soon as you pick a level.</span></div>
    <div class="table-wrap um-pwrap" id="um-ptable"></div>`;
  const q = body.querySelector('#um-pq'); q.oninput = OP.debounce(() => { P_S.q = q.value.trim(); drawPerms(body); }, 140);
  body.querySelector('#um-p-dept').onchange = e => { P_S.dept = e.target.value; drawPerms(body); };
  body.querySelector('#um-p-acc').onchange = e => { P_S.access = e.target.value; drawPerms(body); };
  drawPerms(body);
}
function drawPerms(body){
  const can = canPerms(), q = P_S.q.toLowerCase(), wrap = body.querySelector('#um-ptable');
  const list = D.users.filter(u => u.status !== 'Deactivated' && (!P_S.dept || u.dept === P_S.dept) && (!P_S.access || u.access === P_S.access) && (!q || [u.name, u.email].some(x => x.toLowerCase().includes(q))));
  const depts = D.departments.filter(d => list.some(u => u.dept === d));
  const cell = (u, m) => { const lv = levelOf(u, m);
    if (isSuper(u)) return `<td class="um-pc"><span class="um-full" title="Super Admin">${OP.icon('check', 13, 2.4)}Full</span></td>`;
    return `<td class="um-pc"><select class="um-lvsel l-${lv.replace(/\s/g, '').toLowerCase()}" data-u="${u.id}" data-m="${m.key}" aria-label="${esc(u.name)} — ${m.label}" ${can ? '' : `disabled title="${NO_PERMS}"`}>${OP.options(['No access', ...Object.keys(m.levels)], lv)}</select></td>`; };
  wrap.innerHTML = `<table class="tbl um-ptbl"><thead><tr><th class="um-pu">User</th>${MODS.map(m => `<th class="um-pc">${m.label}</th>`).join('')}<th class="actions"><span class="um-sr">Actions</span></th></tr></thead>
    <tbody>${depts.map(d => { const us = list.filter(u => u.dept === d);
      return `<tr class="um-pgrp"><td colspan="${MODS.length + 2}">${esc(d)} <span class="muted">· ${us.length}</span></td></tr>` + us.map(u => `<tr data-id="${u.id}">
        <td class="um-pu"><a class="um-user um-plink" href="${OP.link('users', 'user', u.id)}">${av(u)}<div><div class="um-nm">${esc(u.name)}</div><div class="um-em">${isSuper(u) ? 'Super Admin' : `Admin${u.status === 'Invited' ? ' · invited' : ''}`}</div></div></a></td>
        ${MODS.map(m => cell(u, m)).join('')}
        <td class="actions"><button class="um-kebab" data-pm="${u.id}" aria-label="Access options for ${esc(u.name)}" ${gateAttr(can, NO_PERMS)}>${OP.icon('moreV', 16)}</button></td></tr>`).join(''); }).join('')}</tbody></table>
    ${!list.length ? `<div class="empty"><div class="e-ico">${OP.icon('lock', 24)}</div><h3>No users match</h3><p>Try another name or department.</p></div>` : ''}`;
  OP.qsa('select[data-u]', wrap).forEach(s => s.onchange = () => {
    const u = OP.user(s.dataset.u), m = MODS.find(x => x.key === s.dataset.m), before = levelOf(u, m);
    setLevel(u, m, s.value);
    if (u.id === D.currentUserId && m.key === 'users' && s.value !== 'Edit') OP.toast('You removed your own permission management access', 'error');
    audit('Permissions', 'Changed module access', 'user', u.id, u.name, `${m.label}: ${before} → ${s.value}`);
    changed(); OP.toast(`${u.name}: ${m.label} → ${s.value}`);
    if (!canPerms()) return OP.refresh();
    s.className = `um-lvsel l-${s.value.replace(/\s/g, '').toLowerCase()}`;
  });
  OP.qsa('[data-pm]', wrap).forEach(b => b.onclick = () => { if (!canPerms()) return blocked(NO_PERMS); const u = OP.user(b.dataset.pm);
    OP.menu(b, [{ label:'Edit module access', icon:'edit', onClick:() => accessModal(u) }, ...(isSuper(u) ? [] : [{ label:`Apply ${defaultPreset(u)} preset`, icon:'layers', onClick:() => applyPreset(u, roleBy(defaultPreset(u))) }]),
      { label:'Change role', icon:'shield', onClick:() => canUsers() ? roleModal(u) : blocked(NO_USERS) }, '-', { label:'View profile', icon:'user', onClick:() => OP.go('users', 'user', u.id) }]); });
}
function applyPreset(u, p){
  OP.confirm({ title:`Apply the ${p.name} preset?`, confirmLabel:'Apply preset',
    message:`${esc(u.name)}'s module access becomes: ${MODS.map((m, i) => `${m.label} <b>${levelsOfPreset(p)[i]}</b>`).join(', ')}.`,
    onConfirm(){ u.permissions = ALL().filter(x => expandList(p.permissions).has(x)); audit('Permissions', 'Applied preset', 'user', u.id, u.name, `${p.name} preset`); changed(); OP.toast(`${p.name} preset applied to ${u.name}`); OP.refresh(); } });
}

/* ---------- profile ---------- */
function profile(el, id){
  const u = OP.user(id);
  OP.setCrumbs([{ label:'Users', href:'#users' }, { label: u ? u.name : 'Not found' }]);
  if (!u){ el.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('user', 24)}</div><h3>User not found</h3><p>They may have been removed.</p><a class="btn btn-outline btn-sm" href="#users">Back to users</a></div>`; return; }
  const me = u.id === D.currentUserId, can = canUsers();
  const deals = D.deals.filter(d => d.ownerId === u.id), openDeals = deals.filter(d => d.stage !== 'closed'), won = deals.filter(d => d.outcome === 'won');
  const rfqs = D.rfqs.filter(r => r.ownerId === u.id || r.pricingOwnerId === u.id);
  const quotes = D.quotes.filter(q => q.ownerId === u.id || q.preparedById === u.id);
  const ships = D.shipments.filter(s => s.ownerId === u.id || (s.supportingOwnerIds || []).includes(u.id));
  const pays = (D.payables || []).filter(p => p.requestedBy === u.id || p.raisedBy === u.id || p.ownerId === u.id);
  const reports = D.users.filter(x => x.managerId === u.id);
  const acts = D.auditLog.filter(a => a.actorId === u.id || (a.targetType === 'user' && a.targetId === u.id)).slice(0, 10);
  const STAGE = { prospect:'Prospect', contacted:'Contacted', qualified:'Qualified', quote:'Quote Issued', closed:'Closed' };
  const stat = (label, n, sub, href, icon) => `<a class="um-stat" href="${href}"><span class="um-stat-ico">${OP.icon(icon, 17)}</span><div><div class="um-stat-n">${n}</div><div class="um-stat-l">${label}</div><div class="muted xs">${sub}</div></div></a>`;
  el.innerHTML = `
    <a class="back" href="#users">${OP.icon('arrowLeft', 16)}All users</a>
    <div class="card um-hero">
      ${av(u, 'av-lg')}
      <div class="um-hero-main">
        <div class="row-tight um-hero-name"><h2>${esc(u.name)}</h2>${me ? '<span class="um-you">You</span>' : ''}</div>
        <div class="ink2 small">${esc(u.email)}</div>
        <div class="row-tight um-hero-chips">${accessChip(u)}${statusChip(u)}${ORG.titleFor(u.id) ? `<span class="chip um-thead">${esc(ORG.titleFor(u.id))}</span>` : ''}${awayChip(u)}<span class="muted small">${esc(u.title || '')} · ${esc(u.dept)} · ${esc(u.branch)}</span></div>
      </div>
      <div class="um-hero-act">
        <button class="btn btn-outline btn-sm" id="um-p-edit" ${gateAttr(can, NO_USERS)}>${OP.icon('edit', 15)}Edit details</button>
        ${u.status !== 'Deactivated' ? `<button class="btn btn-dark btn-sm" id="um-p-role" ${gateAttr(can, NO_USERS)}>${OP.icon('shield', 15)}Change role</button>` : `<button class="btn btn-dark btn-sm" id="um-p-react" ${gateAttr(can, NO_USERS)}>${OP.icon('refresh', 15)}Reactivate</button>`}
        <button class="um-kebab um-kebab-lg" id="um-p-more" aria-label="More actions" ${gateAttr(can, NO_USERS)}>${OP.icon('moreV', 16)}</button>
      </div>
    </div>
    ${u.status === 'Invited' ? `<div class="um-note warn">${OP.icon('mail', 16)}Invite sent ${OP.fmt.rel(u.invitedAt.slice(0, 10))} by ${esc(OP.user(u.invitedBy)?.name || 'an admin')}. They haven't accepted yet.</div>` : ''}
    ${u.oooFrom && u.oooTo >= T ? `<div class="um-note warn">${OP.icon('clock', 16)}${ORG.isAway(u) ? 'Out of office' : 'Out of office from'} ${esc(fmtDay(u.oooFrom))} – ${esc(fmtDay(u.oooTo))}.${OP.user(u.oooDelegateId) ? ` ${esc(OP.user(u.oooDelegateId).name)} covers their work.` : ''}</div>` : ''}
    ${u.status === 'Deactivated' ? `<div class="um-note bad">${OP.icon('lock', 16)}Deactivated on ${OP.fmt.dateLong(u.deactivatedAt?.slice(0, 10))}. They can't sign in.</div>` : ''}
    <div class="um-grid">
      <div class="stack">
        <div class="card card-pad"><div class="card-title">Details</div>
          <div class="kv">
            <div><div class="k">Department</div><div class="v">${esc(u.dept)}</div></div>
            <div><div class="k">Branch</div><div class="v">${esc(u.branch)}</div></div>
            <div><div class="k">Phone</div><div class="v">${esc(u.phone || '—')}</div></div>
            <div><div class="k">Reports to</div><div class="v">${u.managerId ? userLink(u.managerId) : '—'}</div></div>
            <div><div class="k">Created on</div><div class="v">${OP.fmt.dateLong(u.joined)}</div></div>
            <div><div class="k">Last active</div><div class="v">${lastSeen(u)}</div></div>
            <div><div class="k">MFA</div><div class="v">${u.mfa ? '<span class="green">On</span>' : '<span class="muted">Off</span>'}</div></div>
            <div><div class="k">User ID</div><div class="v">${esc(u.id)}</div></div>
            <div><div class="k">Direct reports</div><div class="v">${reports.length ? `<span class="um-stackav">${reports.slice(0, 6).map(r => `<a href="${OP.link('users', 'user', r.id)}" title="${esc(r.name)}">${av(r)}</a>`).join('')}</span>` : '—'}</div></div>
          </div></div>
        <div class="card card-pad"><div class="um-card-h"><div class="card-title">Module access</div>
          <button class="btn btn-outline btn-sm" id="um-p-access" ${gateAttr(canPerms(), NO_PERMS)}>${OP.icon('lock', 15)}Edit access</button></div>
          ${isSuper(u) ? `<p class="muted small um-role-desc">Super Admin · full access to every module${u.status === 'Deactivated' ? ' (inactive while deactivated)' : ''}.</p>` : `<p class="muted small um-role-desc">Admin · access set per module${u.status === 'Deactivated' ? ' (inactive while deactivated)' : ''}.</p>`}
          <div class="um-macc">${MODS.map(m => `<div class="um-macc-i"><span>${esc(m.label)}</span>${lvlChip(levelOf(u, m))}</div>`).join('')}</div></div>
        <div class="card card-pad"><div class="card-title">Work owned</div>
          <div class="um-stats">
            ${stat('Deals owned', deals.length, `${openDeals.length} open · ${won.length} won`, '#crm', 'crm')}
            ${stat('RFQs', rfqs.length, `${rfqs.filter(r => ['New', 'Pricing'].includes(r.status)).length} in progress`, '#rfq', 'rfq')}
            ${stat('Quotes', quotes.length, `${quotes.filter(q => q.status === 'Accepted').length} accepted`, '#quotes', 'quote')}
            ${stat('Shipments', ships.length, `${ships.filter(s => s.status === 'Active').length} active`, '#shipments', 'ship')}
          </div>
          ${pays.length ? `<p class="small" style="margin:12px 0 0"><a class="link" href="#finance">${pays.length} payable${pays.length > 1 ? 's' : ''} in Finance</a></p>` : ''}
          ${openDeals.length || ships.length ? `<div class="um-lists">
            ${openDeals.length ? `<div><div class="um-list-h">Open deals</div>${openDeals.slice(0, 5).map(d => `<a class="um-li" href="${OP.link('crm', 'deal', d.id)}"><span><b>${esc(d.name)}</b><span class="muted xs">${esc(d.id)} · ${STAGE[d.stage]}</span></span><span class="gold strong">${OP.fmt.money(d.amount, d.currency)}</span></a>`).join('')}</div>` : ''}
            ${ships.length ? `<div><div class="um-list-h">Shipments</div>${ships.slice(0, 5).map(s => `<a class="um-li" href="${OP.link('shipments', s.id)}"><span><b>${esc(s.id)}</b><span class="muted xs">${esc(s.route)} · ${s.ownerId === u.id ? 'Owner' : 'Supporting'}</span></span>${OP.chip(s.status, s.status === 'Active' ? 'blue' : s.status === 'Completed' ? 'green' : 'grey')}</a>`).join('')}</div>` : ''}
          </div>` : '<p class="muted small" style="margin:14px 0 0">Nothing assigned to them right now.</p>'}
        </div>
      </div>
      <div class="card card-pad um-activity"><div class="card-title">Activity</div>
        ${acts.length ? `<ol class="um-feed">${acts.map(a => `<li><span class="um-feed-dot c-${a.category.toLowerCase()}"></span><div><div><b>${esc(OP.user(a.actorId)?.name || 'System')}</b> ${esc(a.action.toLowerCase())}${a.targetLabel && a.targetId !== a.actorId ? ` · ${esc(a.targetLabel)}` : ''}</div>${a.detail ? `<div class="muted small">${esc(a.detail)}</div>` : ''}<div class="muted xs">${OP.fmt.dateTime(a.at)}</div></div></li>`).join('')}</ol>` : '<p class="muted small">No activity recorded yet.</p>'}
        ${canAudit() ? `<a class="link small" href="#users--audit" id="um-p-audit">Open audit log</a>` : ''}
      </div>
    </div>`;
  const g = (sel, fn, ok=can, msg=NO_USERS) => { const b = el.querySelector(sel); if (b) b.onclick = e => ok ? fn(e) : blocked(msg); };
  g('#um-p-edit', () => editModal(u));
  g('#um-p-role', () => roleModal(u));
  g('#um-p-react', () => reactivate(u));
  g('#um-p-more', e => userMenu(e.currentTarget, u));
  g('#um-p-access', () => accessModal(u), canPerms(), NO_PERMS);
  const al = el.querySelector('#um-p-audit'); if (al) al.onclick = () => { A_S.q = u.name; A_S.page = 1; };
}

/* ---------- Audit Log ---------- */
function auditTab(body){
  if (!canAudit()){ body.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${OP.icon('lock', 24)}</div><h3>Your role can't view the audit log</h3><p>Ask a Super Admin for View access to Users.</p></div></div>`; return; }
  const actors = [...new Set(D.auditLog.map(a => a.actorId))].map(OP.user).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  body.innerHTML = `<div class="toolbar um-toolbar">
      <label class="search">${OP.icon('search', 17)}<input class="input" id="um-aq" placeholder="Search action, person or detail..." value="${esc(A_S.q)}" aria-label="Search audit log"></label>
      <select class="select" id="um-a-actor" aria-label="Who">${OP.options(actors.map(u => ({ value:u.id, label:u.name })), A_S.actor, 'Everyone')}</select>
      <select class="select" id="um-a-cat" aria-label="Category">${OP.options(['User', 'Permissions', 'Organisation', 'Access', 'Rates'], A_S.cat, 'All categories')}</select>
      <select class="select" id="um-a-per" aria-label="Period">${OP.options([{ value:'1', label:'Today' }, { value:'7', label:'Last 7 days' }, { value:'30', label:'Last 30 days' }], A_S.period, 'All time')}</select>
    </div><div class="table-wrap um-twrap" id="um-atable"></div>`;
  const q = body.querySelector('#um-aq'); q.oninput = OP.debounce(() => { A_S.q = q.value.trim(); A_S.page = 1; drawAudit(body); }, 140);
  [['actor', 'um-a-actor'], ['cat', 'um-a-cat'], ['period', 'um-a-per']].forEach(([k, id]) => body.querySelector('#' + id).onchange = e => { A_S[k] = e.target.value; A_S.page = 1; drawAudit(body); });
  drawAudit(body);
}
function auditRows(){
  const q = A_S.q.toLowerCase();
  return D.auditLog.filter(a => {
    if (A_S.actor && a.actorId !== A_S.actor) return false;
    if (A_S.cat && a.category !== A_S.cat) return false;
    if (A_S.period && -OP.fmt.daysFromToday(String(a.at).slice(0, 10)) >= +A_S.period) return false;
    return !q || [a.action, a.targetLabel, a.detail, OP.user(a.actorId)?.name, a.category].some(x => String(x || '').toLowerCase().includes(q));
  });
}
function drawAudit(body){
  const list = auditRows(), foot = tfoot(A_S, list.length, 'events');
  const slice = list.slice((A_S.page - 1) * A_S.per, A_S.page * A_S.per);
  const CAT = { User:'blue', Permissions:'gold', Role:'gold', Access:'grey', Rates:'lime' };
  const target = a => a.targetType === 'user' && OP.user(a.targetId) ? `<a class="link" href="${OP.link('users', 'user', a.targetId)}">${esc(a.targetLabel)}</a>`
    : a.targetType === 'rate' ? `<a class="link" href="#rates">${esc(a.targetLabel)}</a>` : esc(a.targetLabel || '—');
  const wrap = body.querySelector('#um-atable');
  wrap.innerHTML = `<table class="tbl um-tbl um-atbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
    <tbody>${slice.map(a => `<tr><td class="nowrap"><div>${OP.fmt.dateLong(String(a.at).slice(0, 10))} <span class="muted">${String(a.at).slice(11, 16)}</span></div><div class="um-em">${OP.fmt.rel(String(a.at).slice(0, 10))}</div></td>
      <td>${OP.user(a.actorId) ? `<span class="um-user">${av(OP.user(a.actorId))}<span>${esc(OP.user(a.actorId).name)}</span></span>` : 'System'}</td><td class="nowrap"><span class="chip chip-${CAT[a.category] || 'grey'} chip-sq">${esc(a.category)}</span> <span class="strong">${esc(a.action)}</span></td>
      <td class="nowrap">${target(a)}</td><td class="ink2 um-adetail">${esc(a.detail || '—')}</td></tr>`).join('')}</tbody></table>
    ${!list.length ? `<div class="empty"><div class="e-ico">${OP.icon('activity', 24)}</div><h3>No activity matches</h3><p>Try a longer period or clear the filters.</p></div>` : ''}${foot}`;
  bindFoot(wrap, A_S, () => drawAudit(body));
}


/* ---------- Org Structure ---------- */
const ORG_S = { open: {} };
function orgTab(body){
  const can = canUsers(), ceo = ORG.ceo();
  const active = D.users.filter(u => u.status !== 'Deactivated');
  const members = d => active.filter(u => u.dept === d);
  body.innerHTML = `<div class="um-org">
    <div class="card um-org-card">
      <div class="um-org-h"><div><h3>Departments</h3><p>Each department's Head receives its L1 escalations and approves extra time. A department with no Head escalates straight to the CEO.</p></div></div>
      <div class="um-org-ceo">${ceo ? av(ceo) : ''}<div><div class="um-org-k">Chief Executive Officer</div><div class="um-org-v">${ceo ? `${esc(ceo.name)}${awayChip(ceo)}` : '<span class="muted">Not set</span>'}</div></div>
        <button class="btn btn-outline btn-sm" data-ceo ${gateAttr(can, NO_USERS)}>${OP.icon('edit', 14)}Change</button></div>
      <div class="table-wrap um-org-tw"><table class="tbl um-tbl">
        <thead><tr><th>Department</th><th>Head</th><th>Members</th><th>Branches</th><th class="actions"><span class="um-sr">Actions</span></th></tr></thead>
        <tbody>${D.departments.map(d => { const h = ORG.headOf(d), m = members(d), br = [...new Set(m.map(u => u.branch))];
          return `<tr><td><b>${esc(d)}</b></td>
            <td>${h ? `<span class="um-org-head">${userLink(h.id)}${awayChip(h)}</span>` : `<span class="chip um-nohead">${OP.icon('alert', 12)}No Head · escalates to CEO</span>`}</td>
            <td>${m.length}</td><td class="muted">${esc(br.join(', ') || '—')}</td>
            <td class="actions"><button class="btn btn-outline btn-sm" data-head="${esc(d)}" ${gateAttr(can, NO_USERS)}>${h ? 'Change Head' : 'Set Head'}</button></td></tr>`; }).join('')}</tbody></table></div>
    </div>
    <div class="card um-org-card">
      <div class="um-org-h"><div><h3>Org chart</h3><p>Built from each person's Reporting manager. Change it with Edit details on their profile.</p></div>
        <div class="row-tight"><button class="btn btn-ghost btn-sm" data-all="1">Expand all</button><button class="btn btn-ghost btn-sm" data-all="0">Collapse all</button></div></div>
      <div class="um-tree" id="um-tree"></div>
    </div>
    <div class="card um-org-card">
      <div class="um-org-h"><div><h3>Shipment team roles</h3><p>The department each Service Workbook role belongs to. When nobody on a shipment team holds a role, its tasks go to that department's Head.</p></div></div>
      <div class="table-wrap um-org-tw"><table class="tbl um-tbl"><thead><tr><th>Role</th><th>Department</th></tr></thead>
        <tbody>${Object.keys(D.org.roleDepts).map(r => `<tr><td>${esc(r)}</td><td><select class="select um-org-sel" data-role="${esc(r)}" ${can ? '' : 'disabled'} aria-label="Department for ${esc(r)}">${OP.options(D.departments, D.org.roleDepts[r])}</select></td></tr>`).join('')}</tbody></table></div>
    </div></div>`;
  drawTree(body);
  body.querySelectorAll('[data-head]').forEach(b => b.onclick = () => can ? headModal(b.dataset.head) : blocked(NO_USERS));
  body.querySelector('[data-ceo]').onclick = () => can ? ceoModal() : blocked(NO_USERS);
  body.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { const on = b.dataset.all === '1'; active.forEach(u => { ORG_S.open[u.id] = on; }); drawTree(body); });
  body.querySelectorAll('[data-role]').forEach(s => s.onchange = () => {
    const was = D.org.roleDepts[s.dataset.role]; D.org.roleDepts = Object.assign({}, D.org.roleDepts, { [s.dataset.role]: s.value });
    audit('Organisation', 'Changed role department', 'role', null, s.dataset.role, `${was} → ${s.value}`); changed(); OP.toast(`${s.dataset.role} now belongs to ${s.value}`);
  });
}
function drawTree(body){
  const live = D.users.filter(u => u.status !== 'Deactivated');
  const kids = id => live.filter(u => u.managerId === id).sort((a, b) => a.name.localeCompare(b.name));
  const top = ORG.ceo();
  const node = (u, depth, seen) => {
    if (seen.has(u.id)) return ''; seen.add(u.id);
    const k = kids(u.id), open = ORG_S.open[u.id] ?? depth < 2, head = ORG.titleFor(u.id);
    return `<li><div class="um-tn">
        ${k.length ? `<button class="um-tg" data-tg="${u.id}" aria-expanded="${open}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(u.name)}">${OP.icon(open ? 'chevDown' : 'chevRight', 14)}</button>` : '<span class="um-tg-sp"></span>'}
        <a class="um-tcard" href="${OP.link('users', 'user', u.id)}">${av(u)}<span class="um-tmain"><span class="um-tnm">${esc(u.name)}${u.status === 'Invited' ? ' <span class="muted xs">(invited)</span>' : ''}</span>
          <span class="um-tsub">${esc(u.title || u.role)} · ${esc(u.dept)} · ${esc(u.branch)}</span></span>
          ${head ? `<span class="chip um-thead">${esc(head)}</span>` : ''}${awayChip(u)}${k.length ? `<span class="um-tcount" title="Direct reports">${k.length}</span>` : ''}</a></div>
      ${k.length && open ? `<ul>${k.map(c => node(c, depth + 1, seen)).join('')}</ul>` : ''}</li>`;
  };
  const seen = new Set();
  let html = top ? `<ul class="um-tree-root">${node(top, 0, seen)}</ul>` : '';
  const loose = live.filter(u => !seen.has(u.id) && !(u.managerId && live.some(x => x.id === u.managerId)));
  loose.forEach(u => { html += `<ul class="um-tree-root">${node(u, 1, seen)}</ul>`; });
  /* everyone reachable from a top-level node, collapsed or not; anyone left is in a reporting loop */
  const reach = new Set(), walk = id => { if (reach.has(id)) return; reach.add(id); kids(id).forEach(k => walk(k.id)); };
  [top, ...loose].filter(Boolean).forEach(u => walk(u.id));
  const orphan = live.filter(u => !reach.has(u.id));
  if (orphan.length) html += `<p class="muted small">Not shown (circular reporting): ${orphan.map(u => esc(u.name)).join(', ')}</p>`;
  const box = body.querySelector('#um-tree'); box.innerHTML = html;
  box.querySelectorAll('[data-tg]').forEach(b => b.onclick = () => { const id = b.dataset.tg; ORG_S.open[id] = !(b.getAttribute('aria-expanded') === 'true'); drawTree(body); });
}
const personPick = (exclude) => D.users.filter(u => u.status === 'Active' && u.id !== exclude).sort((a, b) => a.dept.localeCompare(b.dept) || a.name.localeCompare(b.name))
  .map(u => ({ value:u.id, label:`${u.name} — ${u.title || u.role} · ${u.dept}` }));
function headModal(dept){
  const cur = ORG.headOf(dept);
  OP.modal({ title:`${cur ? 'Change' : 'Set'} Head of ${dept}`, body:`
    <div class="field"><label for="um-hd">Head <span class="req">*</span></label><select class="select" id="um-hd" name="head" required>${OP.options(personPick(), cur?.id, 'Select…')}</select>
      <div class="hint">They receive ${esc(dept)}'s L1 escalations and extra-time requests${DEPT_PERSONA[dept] ? `, and they're who the ${esc(HEAD_LABEL[dept])} persona opens as` : ''}.</div></div>
    ${cur ? `<label class="check"><input type="checkbox" id="um-hd-none"> Leave ${esc(dept)} without a Head (escalations go to the CEO)</label>` : ''}`,
    actions:[{ label:'Cancel' }, { label:'Save', kind:'primary', onClick:(close, ov) => {
      const none = ov.querySelector('#um-hd-none')?.checked, id = none ? null : ov.querySelector('#um-hd').value;
      if (!none && !id) { clearErrs(ov); fieldErr(ov, 'head', 'Choose who heads this department.'); return false; }
      const u = id && OP.user(id), p = DEPT_PERSONA[dept] && D.personas.find(x => x.id === DEPT_PERSONA[dept]);
      D.org.heads = Object.assign({}, D.org.heads, { [dept]: id });
      /* the new Head gets the Head-of access for their department (added, never removed) */
      if (u && p && !isSuper(u)) { const s = new Set(u.permissions || []); p.permissions.forEach(x => s.add(x)); u.permissions = [...s]; }
      audit('Organisation', none ? 'Removed department Head' : 'Set department Head', 'user', id, u ? u.name : dept, `${dept}: ${cur ? cur.name : 'none'} → ${u ? u.name : 'none'}`);
      ORG.syncPersonas(); close(); changed(); OP._renderPersona && OP._renderPersona(); OP.toast(u ? `${u.name} is now Head of ${dept}` : `${dept} has no Head. Escalations go to the CEO.`); OP.refresh();
    } }] });
}
function ceoModal(){
  const cur = ORG.ceo();
  OP.modal({ title:'Change CEO', body:`<div class="field"><label for="um-ceo">Chief Executive Officer <span class="req">*</span></label><select class="select" id="um-ceo" name="ceo" required>${OP.options(personPick(), cur?.id, 'Select…')}</select>
      <div class="hint">The CEO receives every L2 escalation, and L1 for departments with no Head.</div></div>`,
    actions:[{ label:'Cancel' }, { label:'Save', kind:'primary', onClick:(close, ov) => {
      const id = ov.querySelector('#um-ceo').value; if (!id) { clearErrs(ov); fieldErr(ov, 'ceo', 'Choose the CEO.'); return false; }
      D.org = Object.assign({}, D.org, { ceoId:id }); const u = OP.user(id);
      audit('Organisation', 'Changed CEO', 'user', id, u.name, `${cur ? cur.name : 'none'} → ${u.name}`);
      ORG.syncPersonas(); close(); changed(); OP._renderPersona && OP._renderPersona(); OP.toast(`${u.name} is now CEO`); OP.refresh();
    } }] });
}

/* ---------- Export CSV (downloads are blocked in the artifact, so show the CSV to copy) ---------- */
const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCsv = rows => rows.map(r => r.map(csvCell).join(',')).join('\n');
function exportModal(tab){
  let title, rows;
  if (tab === 'permissions'){ title = 'Module permissions'; rows = [['name','email','department','role', ...MODS.map(m => m.label)], ...D.users.filter(u => u.status !== 'Deactivated').map(u => [u.name, u.email, u.dept, u.access, ...MODS.map(m => levelOf(u, m))])]; }
  else if (tab === 'audit'){ if (!canAudit()) return blocked("Your role can't view the audit log"); title = 'Audit log'; rows = [['time','who','category','action','target','details'], ...auditRows().map(a => [a.at, OP.user(a.actorId)?.name || 'System', a.category, a.action, a.targetLabel || '', a.detail || ''])]; }
  else { title = 'Team members'; rows = [['name','email','department','branch','role','status','last_active','created_on','mfa'], ...filteredTeam().map(u => [u.name, u.email, u.dept, u.branch, u.access, u.status, lastSeen(u), u.joined, u.mfa ? 'On' : 'Off'])]; }
  const csv = toCsv(rows);
  OP.modal({ title:`Export ${title.toLowerCase()}`, sub:`${rows.length - 1} rows${tab === 'team' ? ' matching your filters' : ''}. Copy and paste into Excel or Google Sheets.`, size:'wide',
    body:`<div class="field"><label for="um-csv">CSV</label><textarea class="textarea um-csv" id="um-csv" readonly spellcheck="false">${esc(csv)}</textarea><div class="hint">File downloads are turned off in this preview, so the export opens here instead.</div></div>`,
    onOpen(ov){ const ta = ov.querySelector('#um-csv'); ta.onfocus = () => ta.select(); },
    actions:[{ label:'Close' }, { label:'Copy CSV', kind:'dark', icon:'copy', onClick:(close, ov) => {
      const ta = ov.querySelector('#um-csv'); const ok = () => OP.toast(`${rows.length - 1} rows copied as CSV`);
      const fb = () => { ta.select(); try { document.execCommand('copy'); ok(); } catch(e) { OP.toast("Couldn't copy. Select the text and copy it yourself.", 'error'); } };
      try { navigator.clipboard ? navigator.clipboard.writeText(ta.value).then(ok, fb) : fb(); } catch(e) { fb(); }
      return false; } }] });
}

OP.register('users', { title:'Users', icon:'users', render });
})();
