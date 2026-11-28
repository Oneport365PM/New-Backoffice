/* ==========================================================================
   User Management — users, roles & permissions, audit log. Prefix: um-
   Routes: #users · #users--roles · #users--role--<roleId> · #users--audit · #users--user--<userId>
   ========================================================================== */
(function(){
const D = OP.data;
const esc = OP.esc;
const T = OP.fmt.iso(OP.TODAY);

/* ---------- enrich shared users (extra fields only) ---------- */
const MGR = { 'u-fu':'u-hs','u-ka':'u-hs','u-nm':'u-ka','u-ku':'u-ka','u-ft':'u-ka','u-mo':'u-ka','u-aj':'u-ka','u-go':'u-ka','u-bc':'u-ka',
  'u-ea':'u-ob','u-se':'u-ea','u-sa':'u-ob','u-mi':'u-sa','u-ce':'u-sa','u-ao':'u-sa','u-td':'u-sa','u-ze':'u-sa','u-fa':'u-hs','u-to':'u-fa','u-pn':'u-fa','u-ob':'u-hs','u-hs':null };
const TITLES = { 'u-fu':'Head of Product','u-ka':'Head of Sales','u-ea':'Pricing Lead','u-se':'Pricing Analyst','u-sa':'Operations Lead','u-fa':'Financial Controller','u-to':'Accountant',
  'u-hs':'Chief Executive Officer','u-ob':'Chief Operating Officer','u-pn':'Accounts Officer','u-ze':'Operations Officer' };
const LAST = { 'u-ka':'2026-11-28T08:47','u-nm':'2026-11-28T10:02','u-ku':'2026-11-27T18:20','u-ft':'2026-11-28T07:55','u-mo':'2026-11-26T15:10','u-aj':'2026-11-25T12:31',
  'u-go':'2026-11-27T09:40','u-se':'2026-11-27T16:05','u-mi':'2026-11-28T06:58','u-ce':'2026-11-27T21:14','u-ao':'2026-11-28T08:15','u-td':'2026-11-24T11:02','u-to':'2026-11-27T14:45',
  'u-hs':'2026-11-28T08:02','u-ob':'2026-11-21T10:30' };
const DEPT_COLOR = { Sales:'#8a9a8c', Pricing:'#6b7f3a', Operations:'#3c6e91', Finance:'#9a6a00', Executive:'#7a3b69', 'Product & Technology':'#3aa34c' };
D.users.forEach(u => {
  if (u.managerId === undefined) u.managerId = MGR[u.id] ?? null;
  if (!u.title) u.title = TITLES[u.id] || ({ 'Sales Executive':'Sales Executive', Operations:'Operations Officer', Finance:'Finance Officer', Pricing:'Pricing Analyst' }[u.role] || u.role);
  if (LAST[u.id] && u.status === 'Active') u.lastActive = LAST[u.id];
  if (u.status === 'Invited'){ u.mfa = false; u.invitedAt ||= u.id === 'u-pn' ? '2026-11-27T16:40' : '2026-11-26T11:05'; u.invitedBy ||= 'u-fu'; }
  if (u.status === 'Deactivated') u.deactivatedAt ||= '2026-10-01T09:15';
});
D.users.find(u => u.id === 'u-td').mfa = false;

/* ---------- audit log (shared; Rates also writes to it) ---------- */
const A = (at, actorId, category, action, targetType, targetId, targetLabel, detail='') => ({ id:'al-' + at.replace(/\D/g, '') + actorId, at, actorId, category, action, targetType, targetId, targetLabel, detail });
D.auditLog = (D.auditLog || []).concat([
  A('2026-11-28T10:02','u-nm','Access','Signed in','user','u-nm','Nkechi Moses','MFA passed · Lagos office'),
  A('2026-11-28T09:12','u-fu','Access','Signed in','user','u-fu','Funmi Usman','MFA passed · Lagos office'),
  A('2026-11-28T08:02','u-hs','Access','Signed in','user','u-hs','Halima Sule','MFA passed · mobile'),
  A('2026-11-27T19:44','u-bc','Access','Blocked sign-in','user','u-bc','Biggie Cole','Account is deactivated'),
  A('2026-11-27T16:40','u-fu','User','Invited user','user','u-pn','Peter Nwosu','Finance · Abuja · role Finance'),
  A('2026-11-27T08:10','u-ea','Rates','Uploaded rate sheet','rate',null,'MSC_Q4_WAF.csv','12 Ocean FCL rates'),
  A('2026-11-26T11:05','u-fu','User','Invited user','user','u-ze','Zainab Eze','Operations · Lagos · role Operations'),
  A('2026-11-25T09:30','u-fu','User','Changed role','user','u-se','Sotonye Ebadan','Sales Executive → Pricing'),
  A('2026-11-24T15:18','u-fu','Role','Updated permissions','role','r-salesmgr','Sales Manager','Added quotes.approve'),
  A('2026-11-22T10:00','u-fu','User','Reset password','user','u-ft','Fuad Tayo-Subair','Reset link emailed'),
  A('2026-11-20T13:42','u-fu','User','Updated user details','user','u-go','Gift Osaremen','Branch Lagos → Port Harcourt'),
  A('2026-11-18T09:05','u-fu','Role','Updated permissions','role','r-ops','Operations','Added expenses.request'),
  A('2026-11-14T17:25','u-td','Access','Failed sign-in','user','u-td','Tobi Daramola','Wrong password (3 attempts)'),
  A('2026-11-10T11:11','u-fu','Role','Created role','role','r-lead','Leadership','Copied from Sales Manager'),
  A('2026-10-01T09:15','u-fu','User','Deactivated user','user','u-bc','Biggie Cole','Left the company · 4 deals reassigned to Kimeen Ugwu'),
]);
D.auditLog.sort((a, b) => String(b.at).localeCompare(String(a.at)));

/* ---------- helpers ---------- */
const ALL = () => D.permissionGroups.flatMap(g => g.perms.map(p => p[0]));
const permLabel = k => D.permissionGroups.flatMap(g => g.perms).find(p => p[0] === k)?.[1] || k;
const expand = role => { const s = new Set(); if (!role) return s; role.permissions.forEach(p => { if (p === '*') ALL().forEach(x => s.add(x)); else if (p.endsWith('.*')) ALL().filter(x => x.startsWith(p.slice(0, -1))).forEach(x => s.add(x)); else s.add(p); }); return s; };
const roleBy = name => D.roles.find(r => r.name === name);
const roleById = id => D.roles.find(r => r.id === id);
const membersOf = role => D.users.filter(u => u.role === role.name);
const activeSupers = () => D.users.filter(u => u.role === 'Super Admin' && u.status === 'Active');
const canUsers = () => OP.can('users.manage');
const canRoles = () => OP.can('roles.manage');
const canAudit = () => OP.can('users.view') || OP.can('users.manage');
const NO_USERS = "Your role can't manage users", NO_ROLES = "Your role can't manage roles";
const gateAttr = (ok, msg) => ok ? '' : `aria-disabled="true" title="${esc(msg)}"`;
const nowStamp = () => { const n = new Date(); return T + 'T' + String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };
const audit = (category, action, targetType, targetId, targetLabel, detail='') => D.auditLog.unshift({ id:OP.uid('al'), at:nowStamp(), actorId:D.currentUserId, category, action, targetType, targetId, targetLabel, detail });
const roleChip = name => `<span class="chip ${name === 'Super Admin' ? 'chip-dark' : 'chip-grey'} chip-sq um-role">${name === 'Super Admin' ? OP.icon('crown', 12) : ''}${esc(name)}</span>`;
const statusChip = u => u.status === 'Active' ? OP.chip('Active', 'green') : u.status === 'Invited' ? OP.chip('Invite pending', 'gold', 'mail') : OP.chip('Deactivated', 'red');
const mfaCell = u => u.mfa ? `<span class="um-mfa on">${OP.icon('shield', 15)}On</span>` : `<span class="um-mfa">${OP.icon('lock', 15)}Off</span>`;
function lastSeen(u){
  if (u.status === 'Invited') return `<span class="muted">Invited ${OP.fmt.rel(u.invitedAt?.slice(0, 10))}</span>`;
  if (!u.lastActive) return '<span class="muted">Never</span>';
  const d = OP.fmt.daysFromToday(u.lastActive.slice(0, 10));
  const time = u.lastActive.slice(11, 16);
  return d === 0 ? `Today, ${time}` : d === -1 ? `Yesterday, ${time}` : `${OP.fmt.date(u.lastActive.slice(0, 10))}`;
}
const userLink = id => { const u = OP.user(id); return u ? `<a class="um-ulink" href="${OP.link('users', 'user', u.id)}">${OP.avatar(u)}<span>${esc(u.name)}</span></a>` : '<span class="muted">—</span>'; };
const changed = () => { OP.emit('data', { type:'user' }); OP.emit('user', OP.me()); };
const blocked = msg => OP.toast(msg, 'error');
const fieldErr = (root, name, msg) => { const f = root.querySelector(`[name=${name}]`).closest('.field'); f.classList.add('err'); f.querySelector('.err-msg')?.remove(); f.append(OP.h(`<div class="err-msg">${esc(msg)}</div>`)); f.querySelector('[name]').focus(); return false; };
const clearErrs = root => OP.qsa('.field', root).forEach(f => { f.classList.remove('err'); f.querySelector('.err-msg')?.remove(); });
const EMAIL_RE = /^[a-z0-9._%+-]+@oneport365\.com$/i;

/* ---------- state ---------- */
const S = { q:'', role:'', dept:'', branch:'', status:'', page:1, per:10 };
const A_S = { q:'', actor:'', cat:'', period:'', page:1, per:12 };

/* ---------- shell ---------- */
function render(el, parts){
  el.classList.add('um-page');
  const [a, b] = parts;
  if (a === 'user') return profile(el, b);
  if (a === 'role') return roleEditor(el, b);
  const tab = a === 'roles' ? 'roles' : a === 'audit' ? 'audit' : 'users';
  const act = tab === 'users' ? `<button class="btn btn-primary" id="um-invite" ${gateAttr(canUsers(), NO_USERS)}>${OP.icon('plus', 18)}Invite user</button>`
    : tab === 'roles' ? `<button class="btn btn-primary" id="um-newrole" ${gateAttr(canRoles(), NO_ROLES)}>${OP.icon('plus', 18)}New role</button>` : '';
  el.innerHTML = `${act ? `<div class="um-actions">${act}</div>` : '<div class="um-actions-gap"></div>'}
    <div class="tabs-card"><div class="tabs" role="tablist">
      <a class="tab ${tab === 'users' ? 'on' : ''}" href="#users">${OP.icon('users', 17)}Users <span class="count">(${D.users.length})</span></a>
      <a class="tab ${tab === 'roles' ? 'on' : ''}" href="#users--roles">${OP.icon('shield', 17)}Roles &amp; permissions <span class="count">(${D.roles.length})</span></a>
      <a class="tab ${tab === 'audit' ? 'on' : ''}" href="#users--audit">${OP.icon('activity', 17)}Audit log</a>
    </div></div><div id="um-body"></div>`;
  const body = el.querySelector('#um-body');
  el.querySelector('#um-invite') && (el.querySelector('#um-invite').onclick = () => canUsers() ? inviteModal() : blocked(NO_USERS));
  el.querySelector('#um-newrole') && (el.querySelector('#um-newrole').onclick = () => canRoles() ? newRoleModal() : blocked(NO_ROLES));
  if (tab === 'users') usersTab(body); else if (tab === 'roles') rolesTab(body); else auditTab(body);
}

/* ---------- Users tab ---------- */
function usersTab(body){
  const U = D.users;
  const n = s => U.filter(u => u.status === s).length;
  const oldestInvite = U.filter(u => u.status === 'Invited').map(u => u.invitedAt).sort()[0];
  const kpi = (key, label, val, meta, icon, tint) => `<button class="kpi ${tint ? 'tint' : ''} um-kpi ${S.status === key ? 'on' : ''}" data-st="${key}"><div class="k-label">${label}</div><div class="k-value">${val}</div><div class="k-meta">${meta}</div><span class="k-ico">${OP.icon(icon, 17)}</span></button>`;
  body.innerHTML = `
    <div class="kpis k4">
      ${kpi('', 'Total users', U.length, `Across ${new Set(U.map(u => u.branch)).size} branches`, 'users', true)}
      ${kpi('Active', 'Active', n('Active'), `${U.filter(u => u.status === 'Active' && u.mfa).length} with MFA on`, 'check')}
      ${kpi('Invited', 'Pending invites', n('Invited'), oldestInvite ? `Oldest sent ${OP.fmt.rel(oldestInvite.slice(0, 10))}` : 'None waiting', 'mail')}
      ${kpi('Deactivated', 'Deactivated', n('Deactivated'), 'No access to the Backoffice', 'lock')}
    </div>
    <div class="toolbar um-toolbar">
      <label class="search">${OP.icon('search', 18)}<input class="input" id="um-q" placeholder="Search name, email or title..." value="${esc(S.q)}" aria-label="Search users"></label>
      <select class="select" id="um-f-role" aria-label="Role">${OP.options(D.roles.map(r => r.name), S.role, 'All roles')}</select>
      <select class="select" id="um-f-dept" aria-label="Department">${OP.options(D.departments, S.dept, 'All departments')}</select>
      <select class="select" id="um-f-branch" aria-label="Branch">${OP.options(D.branches, S.branch, 'All branches')}</select>
      <select class="select" id="um-f-status" aria-label="Status">${OP.options([{value:'Active',label:'Active'},{value:'Invited',label:'Invite pending'},{value:'Deactivated',label:'Deactivated'}], S.status, 'All statuses')}</select>
    </div>
    <div class="table-wrap" id="um-table"></div>`;
  OP.qsa('.um-kpi', body).forEach(k => k.onclick = () => { S.status = S.status === k.dataset.st ? '' : k.dataset.st; S.page = 1; usersTab(body); });
  const q = body.querySelector('#um-q');
  q.oninput = OP.debounce(() => { S.q = q.value.trim(); S.page = 1; drawUsers(body); }, 140);
  [['role', 'um-f-role'], ['dept', 'um-f-dept'], ['branch', 'um-f-branch'], ['status', 'um-f-status']].forEach(([k, id]) => body.querySelector('#' + id).onchange = e => {
    S[k] = e.target.value; S.page = 1; if (k === 'status') usersTab(body); else drawUsers(body); });
  drawUsers(body);
}
function filteredUsers(){
  const q = S.q.toLowerCase();
  const order = { Active:0, Invited:1, Deactivated:2 };
  return D.users.filter(u => (!S.role || u.role === S.role) && (!S.dept || u.dept === S.dept) && (!S.branch || u.branch === S.branch) && (!S.status || u.status === S.status)
    && (!q || [u.name, u.email, u.title, u.role, u.dept].some(x => String(x || '').toLowerCase().includes(q))))
    .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
}
function drawUsers(body){
  const wrap = body.querySelector('#um-table'), list = filteredUsers();
  const pages = Math.max(1, Math.ceil(list.length / S.per)); S.page = Math.min(S.page, pages);
  const slice = list.slice((S.page - 1) * S.per, S.page * S.per), me = D.currentUserId;
  wrap.innerHTML = `<table class="tbl um-tbl"><thead><tr><th>User</th><th>Role</th><th>Department</th><th>Branch</th><th>Status</th><th>MFA</th><th>Last active</th><th class="actions"><span class="um-sr">Actions</span></th></tr></thead>
    <tbody>${slice.map(u => `<tr class="click ${u.status === 'Deactivated' ? 'um-off' : ''}" data-id="${u.id}" tabindex="0">
      <td><div class="um-user">${OP.avatar(u, 'av-md')}<div><div class="t-main">${esc(u.name)}${u.id === me ? ' <span class="chip chip-lime um-you">You</span>' : ''}</div><div class="t-sub">${esc(u.email)}</div></div></div></td>
      <td>${roleChip(u.role)}</td><td class="ink2">${esc(u.dept)}</td><td class="ink2">${esc(u.branch)}</td><td>${statusChip(u)}</td><td>${mfaCell(u)}</td><td class="ink2 nowrap">${lastSeen(u)}</td>
      <td class="actions"><button class="btn btn-ghost btn-icon um-more" data-id="${u.id}" aria-label="Actions for ${esc(u.name)}" ${gateAttr(canUsers(), NO_USERS)}>${OP.icon('moreV', 18)}</button></td></tr>`).join('')}</tbody></table>
    ${!list.length ? `<div class="empty"><div class="e-ico">${OP.icon('users', 24)}</div><h3>No users match these filters</h3><p>Try another name, role or branch.</p><button class="btn btn-outline btn-sm" id="um-clear">Clear filters</button></div>` : ''}
    <div class="tbl-foot"><span>${list.length ? `Showing ${(S.page - 1) * S.per + 1}–${Math.min(S.page * S.per, list.length)} of ${list.length} users` : '0 users'}</span>${pager(S.page, pages)}</div>`;
  OP.qsa('tbody tr', wrap).forEach(tr => { tr.onclick = () => OP.go('users', 'user', tr.dataset.id); tr.onkeydown = e => { if (e.key === 'Enter') OP.go('users', 'user', tr.dataset.id); }; });
  OP.qsa('.um-more', wrap).forEach(b => b.onclick = e => { e.stopPropagation(); if (!canUsers()) return blocked(NO_USERS); userMenu(b, OP.user(b.dataset.id)); });
  OP.qsa('.pager button[data-p]', wrap).forEach(b => b.onclick = () => { S.page = +b.dataset.p; drawUsers(body); });
  const c = wrap.querySelector('#um-clear'); if (c) c.onclick = () => { Object.assign(S, { q:'', role:'', dept:'', branch:'', status:'', page:1 }); usersTab(body); };
}
function pager(p, pages){
  if (pages <= 1) return '';
  const nums = []; for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - p) <= 1) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…');
  return `<div class="pager"><button data-p="${p - 1}" ${p === 1 ? 'disabled' : ''} aria-label="Previous page">${OP.icon('chevLeft', 14)}</button>${nums.map(n => n === '…' ? '<button disabled>…</button>' : `<button data-p="${n}" class="${n === p ? 'on' : ''}">${n}</button>`).join('')}<button data-p="${p + 1}" ${p === pages ? 'disabled' : ''} aria-label="Next page">${OP.icon('chevRight', 14)}</button></div>`;
}

/* ---------- user actions ---------- */
function userMenu(anchor, u){
  const items = [{ label:'Edit details', icon:'edit', onClick:() => editModal(u) }];
  if (u.status !== 'Deactivated') items.push({ label:'Change role', icon:'shield', onClick:() => roleModal(u) });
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
    ${invite ? `<div class="field"><label for="um-role">Role <span class="req">*</span></label><select class="select" id="um-role" name="role" required>${OP.options(D.roles.map(r => r.name), u?.role, 'Select a role')}</select><div class="hint" id="um-role-hint">Choose what they can see and do.</div></div>`
      : `<div class="field"><label for="um-title">Job title</label><input class="input" id="um-title" name="title" value="${esc(u?.title || '')}"></div>`}
    <div class="field"><label for="um-dept">Department <span class="req">*</span></label><select class="select" id="um-dept" name="dept" required>${OP.options(D.departments, u?.dept, 'Select…')}</select></div>
    <div class="field"><label for="um-branch">Branch <span class="req">*</span></label><select class="select" id="um-branch" name="branch" required>${OP.options(D.branches, u?.branch, 'Select…')}</select></div>
    <div class="field"><label for="um-mgr">Reporting manager</label><select class="select" id="um-mgr" name="managerId">${OP.options(managers, u?.managerId, 'No manager')}</select></div>
    ${invite ? `<div class="field full"><label for="um-msg">Personal note <span class="muted">(optional)</span></label><textarea class="textarea" id="um-msg" name="note" rows="2" placeholder="Added to the invite email"></textarea></div>`
      : `<div class="field"><label for="um-phone">Phone</label><input class="input" id="um-phone" name="phone" value="${esc(u?.phone || '')}"></div>
         <div class="field full"><label class="check"><input type="checkbox" name="mfa" ${u?.mfa ? 'checked' : ''}> Require multi-factor authentication at sign-in</label></div>`}
  </div>`;
};
function checkEmail(root, f, selfId){
  if (!EMAIL_RE.test(f.email)) return fieldErr(root, 'email', 'Use their @oneport365.com work email.');
  const dup = D.users.find(x => x.email.toLowerCase() === f.email.toLowerCase() && x.id !== selfId);
  if (dup) return fieldErr(root, 'email', `${dup.name} already uses this email${dup.status === 'Deactivated' ? ' (deactivated — reactivate them instead)' : ''}.`);
  return true;
}
function inviteModal(prefill){
  OP.modal({ title:'Invite user', sub:'They get an email to set a password and turn on MFA. The invite expires in 7 days.', size:'wide', body:userForm(prefill, true),
    onOpen(ov){ const r = ov.querySelector('#um-role'); r.onchange = () => { const role = roleBy(r.value); ov.querySelector('#um-role-hint').textContent = role ? `${role.desc} (${expand(role).size} permissions)` : 'Choose what they can see and do.'; };
      const n = ov.querySelector('#um-name'), e = ov.querySelector('#um-email'); n.oninput = () => { if (!e.dataset.touched) e.value = n.value.trim() ? n.value.trim().toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, '.') + '@oneport365.com' : ''; }; e.oninput = () => e.dataset.touched = '1'; },
    actions:[{ label:'Cancel' }, { label:'Send invite', kind:'dark', icon:'send', onClick:(close, ov) => {
      clearErrs(ov); if (!OP.validate(ov)) return false;
      const f = OP.formData(ov); f.email = f.email.toLowerCase();
      if (f.name.split(/\s+/).length < 2) return fieldErr(ov, 'name', 'Enter their first and last name.');
      if (!checkEmail(ov, f)) return false;
      const u = { id:'u-' + Math.random().toString(36).slice(2, 7), name:f.name, initials:OP.fmt.initials(f.name), role:f.role, dept:f.dept, branch:f.branch, color:DEPT_COLOR[f.dept] || '#8a9a8c',
        status:'Invited', lastActive:null, email:f.email, phone:'', joined:T, mfa:false, managerId:f.managerId || null, title:f.role, invitedAt:nowStamp(), invitedBy:D.currentUserId };
      D.users.push(u);
      audit('User', 'Invited user', 'user', u.id, u.name, `${u.dept} · ${u.branch} · role ${u.role}`);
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
      if (!!u.mfa !== !!f.mfa) diffs.push(`MFA ${f.mfa ? 'required' : 'not required'}`);
      Object.assign(u, { name:f.name, initials:OP.fmt.initials(f.name), email:f.email, title:f.title, dept:f.dept, branch:f.branch, phone:f.phone, managerId:f.managerId || null, mfa:!!f.mfa });
      if (diffs.length) audit('User', 'Updated user details', 'user', u.id, u.name, diffs.join('; '));
      close(); changed(); if (u.id === D.currentUserId) OP.qs('#rail-me').textContent = u.initials;
      OP.toast(diffs.length ? `${u.name} updated` : 'No changes to save'); OP.refresh();
    } }] });
}
function reportsUp(id){ const out = []; let cur = OP.user(id); while (cur?.managerId && !out.includes(cur.managerId)) { out.push(cur.managerId); cur = OP.user(cur.managerId); } return out; }
function roleModal(u){
  const lastSuper = u.role === 'Super Admin' && activeSupers().length <= 1 && u.status === 'Active';
  OP.modal({ title:`Change role for ${u.name}`, sub:'Their access updates as soon as you save.', size:'wide',
    body:`${lastSuper ? `<div class="um-note warn">${OP.icon('alert', 16)}${esc(u.name)} is the only active Super Admin. Make someone else Super Admin before changing this role.</div>` : ''}
      ${u.id === D.currentUserId ? `<div class="um-note">${OP.icon('info', 16)}This is your own account. If the new role can't manage users, you'll lose access to this page.</div>` : ''}
      <div class="um-rolepick" role="radiogroup">${D.roles.map(r => `<label class="um-rp ${r.name === u.role ? 'on' : ''}"><input type="radio" name="role" value="${esc(r.name)}" ${r.name === u.role ? 'checked' : ''} ${lastSuper ? 'disabled' : ''}>
        <div><div class="um-rp-name">${esc(r.name)} ${r.name === u.role ? '<span class="chip chip-grey">Current</span>' : ''}</div><div class="muted small">${esc(r.desc || '')}</div></div><span class="um-rp-n">${expand(r).size} perms</span></label>`).join('')}</div>`,
    onOpen(ov){ OP.qsa('input[name=role]', ov).forEach(i => i.onchange = () => OP.qsa('.um-rp', ov).forEach(l => l.classList.toggle('on', l.contains(i) && i.checked))); },
    actions:[{ label:'Cancel' }, { label:'Save role', kind:'dark', onClick:(close, ov) => {
      if (lastSuper) return false;
      const next = ov.querySelector('input[name=role]:checked')?.value;
      if (!next || next === u.role) { close(); return; }
      const prev = u.role; u.role = next;
      audit('User', 'Changed role', 'user', u.id, u.name, `${prev} → ${next}`);
      close(); changed(); OP.toast(`${u.name} is now ${next}`); OP.refresh();
    } }] });
}
function resendInvite(u){ u.invitedAt = nowStamp(); audit('User', 'Resent invite', 'user', u.id, u.name, u.email); OP.toast(`Invite resent to ${u.email}`); changed(); OP.refresh(); }
function resetPassword(u){
  OP.confirm({ title:`Reset ${u.name}'s password?`, message:`We'll sign them out everywhere and email a reset link to <b>${esc(u.email)}</b>. The link works for 24 hours.`, confirmLabel:'Send reset link',
    onConfirm(){ audit('User', 'Reset password', 'user', u.id, u.name, 'Reset link emailed'); OP.toast(`Reset link sent to ${u.email}`); OP.refresh(); } });
}
function deactivate(u){
  if (u.id === D.currentUserId) return OP.toast("You can't deactivate your own account", 'error');
  if (u.role === 'Super Admin' && activeSupers().length <= 1) return OP.toast(`${u.name} is the only active Super Admin`, 'error');
  const openDeals = D.deals.filter(d => d.ownerId === u.id && d.stage !== 'closed').length;
  const liveShip = D.shipments.filter(s => s.status === 'Active' && (s.ownerId === u.id || s.supportingOwnerIds.includes(u.id))).length;
  OP.confirm({ title:`Deactivate ${u.name}?`, danger:true, confirmLabel:'Deactivate user',
    message:`They'll be signed out and can't access the Backoffice. Their history stays.${openDeals || liveShip ? `<br><br><b>Heads up:</b> they still own ${[openDeals ? `${openDeals} open deal${openDeals > 1 ? 's' : ''}` : '', liveShip ? `${liveShip} active shipment${liveShip > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ')}. Reassign them in CRM and Shipments.` : ''}`,
    onConfirm(){ u.status = 'Deactivated'; u.deactivatedAt = nowStamp(); audit('User', 'Deactivated user', 'user', u.id, u.name, openDeals ? `${openDeals} open deals still assigned` : ''); changed(); OP.toast(`${u.name} deactivated`); OP.refresh(); } });
}
function reactivate(u){
  OP.confirm({ title:`Reactivate ${u.name}?`, message:`They'll get back the access of the <b>${esc(u.role)}</b> role and can sign in again with their existing password.`, confirmLabel:'Reactivate',
    onConfirm(){ u.status = 'Active'; delete u.deactivatedAt; audit('User', 'Reactivated user', 'user', u.id, u.name, `Role ${u.role}`); changed(); OP.toast(`${u.name} reactivated`); OP.refresh(); } });
}
function removeInvite(u){
  OP.confirm({ title:'Remove this invite?', danger:true, confirmLabel:'Remove invite', message:`The link sent to <b>${esc(u.email)}</b> stops working. You can invite them again later.`,
    onConfirm(){ D.users.splice(D.users.indexOf(u), 1); audit('User', 'Removed invite', 'user', null, u.name, u.email); changed(); OP.toast('Invite removed');
      if (OP.current?.parts?.[0] === 'user') OP.go('users'); else OP.refresh(); } });
}

/* ---------- profile ---------- */
function permMatrixRO(set){
  return `<div class="um-pro-perms">${D.permissionGroups.map(g => `<div class="um-pro-pg"><div class="um-pro-pg-h">${esc(g.module)} <span class="muted">${g.perms.filter(p => set.has(p[0])).length}/${g.perms.length}</span></div>
    ${g.perms.map(p => `<div class="um-pro-p ${set.has(p[0]) ? 'on' : ''}">${OP.icon(set.has(p[0]) ? 'check' : 'x', 14, 2.2)}<span>${esc(p[1])}</span></div>`).join('')}</div>`).join('')}</div>`;
}
function profile(el, id){
  const u = OP.user(id);
  OP.setCrumbs([{ label:'User Management', href:'#users' }, { label: u ? u.name : 'Not found' }]);
  if (!u){ el.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('user', 24)}</div><h3>User not found</h3><p>They may have been removed.</p><a class="btn btn-outline btn-sm" href="#users">Back to users</a></div>`; return; }
  const role = roleBy(u.role), set = expand(role), me = u.id === D.currentUserId;
  const deals = D.deals.filter(d => d.ownerId === u.id), openDeals = deals.filter(d => d.stage !== 'closed'), won = deals.filter(d => d.outcome === 'won');
  const rfqs = D.rfqs.filter(r => r.ownerId === u.id || r.pricingOwnerId === u.id);
  const quotes = D.quotes.filter(q => q.ownerId === u.id || q.preparedById === u.id);
  const ships = D.shipments.filter(s => s.ownerId === u.id || s.supportingOwnerIds.includes(u.id));
  const reports = D.users.filter(x => x.managerId === u.id);
  const acts = D.auditLog.filter(a => a.actorId === u.id || (a.targetType === 'user' && a.targetId === u.id)).slice(0, 10);
  const can = canUsers();
  const STAGE = { prospect:'Prospect', contacted:'Contacted', qualified:'Qualified', quote:'Quote Issued', closed:'Closed' };
  const stat = (label, n, sub, href, icon) => `<a class="um-stat" href="${href}"><span class="um-stat-ico">${OP.icon(icon, 17)}</span><div><div class="um-stat-n">${n}</div><div class="um-stat-l">${label}</div><div class="muted xs">${sub}</div></div></a>`;
  el.innerHTML = `
    <a class="back" href="#users">${OP.icon('arrowLeft', 16)}All users</a>
    <div class="card um-hero">
      ${OP.avatar(u, 'av-lg')}
      <div class="um-hero-main">
        <div class="row-tight um-hero-name"><h2>${esc(u.name)}</h2>${me ? '<span class="chip chip-lime">You</span>' : ''}</div>
        <div class="ink2">${esc(u.title || u.role)} · ${esc(u.dept)} · ${esc(u.branch)}</div>
        <div class="row-tight um-hero-chips">${statusChip(u)}${roleChip(u.role)}${u.mfa ? OP.chip('MFA on', 'green', 'shield') : OP.chip('MFA off', 'grey', 'lock')}</div>
      </div>
      <div class="um-hero-act">
        <button class="btn btn-outline btn-sm" id="um-p-edit" ${gateAttr(can, NO_USERS)}>${OP.icon('edit', 15)}Edit details</button>
        ${u.status !== 'Deactivated' ? `<button class="btn btn-dark btn-sm" id="um-p-role" ${gateAttr(can, NO_USERS)}>${OP.icon('shield', 15)}Change role</button>` : `<button class="btn btn-dark btn-sm" id="um-p-react" ${gateAttr(can, NO_USERS)}>${OP.icon('refresh', 15)}Reactivate</button>`}
        <button class="btn btn-outline btn-sm btn-icon" id="um-p-more" aria-label="More actions" ${gateAttr(can, NO_USERS)}>${OP.icon('more', 18)}</button>
      </div>
    </div>
    ${u.status === 'Invited' ? `<div class="um-note warn">${OP.icon('mail', 16)}Invite sent ${OP.fmt.rel(u.invitedAt.slice(0, 10))} by ${esc(OP.user(u.invitedBy)?.name || 'an admin')}. They haven't accepted yet.</div>` : ''}
    ${u.status === 'Deactivated' ? `<div class="um-note bad">${OP.icon('lock', 16)}Deactivated on ${OP.fmt.dateLong(u.deactivatedAt?.slice(0, 10))}. They can't sign in.</div>` : ''}
    <div class="um-grid">
      <div class="stack">
        <div class="card card-pad"><div class="card-title">Details</div>
          <div class="kv">
            <div><div class="k">Email</div><div class="v">${esc(u.email)}</div></div>
            <div><div class="k">Phone</div><div class="v">${esc(u.phone || '—')}</div></div>
            <div><div class="k">User ID</div><div class="v">${esc(u.id)}</div></div>
            <div><div class="k">Department</div><div class="v">${esc(u.dept)}</div></div>
            <div><div class="k">Branch</div><div class="v">${esc(u.branch)}</div></div>
            <div><div class="k">Reports to</div><div class="v">${u.managerId ? userLink(u.managerId) : '—'}</div></div>
            <div><div class="k">Joined</div><div class="v">${OP.fmt.dateLong(u.joined)}</div></div>
            <div><div class="k">Last active</div><div class="v">${lastSeen(u)}</div></div>
            <div><div class="k">Direct reports</div><div class="v">${reports.length ? `<span class="um-stackav">${reports.slice(0, 6).map(r => `<a href="${OP.link('users', 'user', r.id)}">${OP.avatar(r)}</a>`).join('')}</span>` : '—'}</div></div>
          </div></div>
        <div class="card card-pad"><div class="card-title">Work owned</div>
          <div class="um-stats">
            ${stat('Deals owned', deals.length, `${openDeals.length} open · ${won.length} won`, '#crm', 'crm')}
            ${stat('RFQs', rfqs.length, `${rfqs.filter(r => ['New', 'Pricing'].includes(r.status)).length} in progress`, '#rfq', 'rfq')}
            ${stat('Quotes', quotes.length, `${quotes.filter(q => q.status === 'Accepted').length} accepted`, '#quotes', 'quote')}
            ${stat('Shipments', ships.length, `${ships.filter(s => s.status === 'Active').length} active`, '#shipments', 'ship')}
          </div>
          ${openDeals.length || ships.length ? `<div class="um-lists">
            ${openDeals.length ? `<div><div class="um-list-h">Open deals</div>${openDeals.slice(0, 5).map(d => `<a class="um-li" href="${OP.link('crm', 'deal', d.id)}"><span><b>${esc(d.name)}</b><span class="muted xs">${esc(d.id)} · ${STAGE[d.stage]}</span></span><span class="gold strong">${OP.fmt.money(d.amount, d.currency)}</span></a>`).join('')}</div>` : ''}
            ${ships.length ? `<div><div class="um-list-h">Shipments</div>${ships.slice(0, 5).map(s => `<a class="um-li" href="${OP.link('shipments', s.id)}"><span><b>${esc(s.id)}</b><span class="muted xs">${esc(s.route)} · ${s.ownerId === u.id ? 'Owner' : 'Supporting'}</span></span>${OP.chip(s.status, s.status === 'Active' ? 'blue' : s.status === 'Completed' ? 'green' : 'grey')}</a>`).join('')}</div>` : ''}
          </div>` : '<p class="muted small" style="margin:14px 0 0">Nothing assigned to them right now.</p>'}
        </div>
        <div class="card card-pad"><div class="um-card-h"><div class="card-title">Role &amp; effective permissions</div>${role ? `<a class="link small" href="${OP.link('users', 'role', role.id)}">View ${esc(role.name)} role</a>` : ''}</div>
          <p class="muted small um-role-desc">${roleChip(u.role)} ${esc(role?.desc || '')} · ${set.size} of ${ALL().length} permissions${u.status === 'Deactivated' ? ' (inactive while deactivated)' : ''}</p>
          ${permMatrixRO(set)}</div>
      </div>
      <div class="card card-pad um-activity"><div class="card-title">Activity</div>
        ${acts.length ? `<ol class="um-feed">${acts.map(a => `<li><span class="um-feed-dot c-${a.category.toLowerCase()}"></span><div><div><b>${esc(OP.user(a.actorId)?.name || 'System')}</b> ${esc(a.action.toLowerCase())}${a.targetLabel && a.targetId !== a.actorId ? ` · ${esc(a.targetLabel)}` : ''}</div>${a.detail ? `<div class="muted small">${esc(a.detail)}</div>` : ''}<div class="muted xs">${OP.fmt.dateTime(a.at)}</div></div></li>`).join('')}</ol>` : '<p class="muted small">No activity recorded yet.</p>'}
        ${canAudit() ? `<a class="link small" href="#users--audit" id="um-p-audit">Open audit log</a>` : ''}
      </div>
    </div>`;
  const g = (sel, fn) => { const b = el.querySelector(sel); if (b) b.onclick = e => can ? fn(e) : blocked(NO_USERS); };
  g('#um-p-edit', () => editModal(u));
  g('#um-p-role', () => roleModal(u));
  g('#um-p-react', () => reactivate(u));
  g('#um-p-more', e => userMenu(e.currentTarget, u));
  const al = el.querySelector('#um-p-audit'); if (al) al.onclick = () => { A_S.q = u.name; A_S.page = 1; };
}

/* ---------- Roles tab ---------- */
function rolesTab(body){
  const total = ALL().length, can = canRoles();
  body.innerHTML = `
    ${can ? '' : `<div class="um-note">${OP.icon('lock', 16)}You can view roles, but your role can't change them.</div>`}
    <div class="um-roles">${D.roles.map(r => { const m = membersOf(r), act = m.filter(u => u.status !== 'Deactivated'), n = expand(r).size;
      return `<div class="card um-rcard">
        <div class="um-rcard-h"><span class="um-rico ${r.system ? 'sys' : ''}">${OP.icon(r.system ? 'crown' : 'shield', 18)}</span>
          <div class="um-rcard-t"><h3>${esc(r.name)}</h3><span class="muted small">${r.system ? `${OP.icon('lock', 11)} System role · ` : ''}${act.length} member${act.length === 1 ? '' : 's'}${m.length > act.length ? ` · ${m.length - act.length} deactivated` : ''}</span></div>
          <button class="btn btn-ghost btn-icon um-rmore" data-id="${r.id}" aria-label="More for ${esc(r.name)}" ${gateAttr(can, NO_ROLES)}>${OP.icon('moreV', 18)}</button></div>
        <p class="um-rdesc">${esc(r.desc || 'No description yet.')}</p>
        <div class="um-rbar" title="${n} of ${total} permissions"><span style="width:${Math.round(n / total * 100)}%"></span></div>
        <div class="um-rcard-f"><span class="um-stackav">${act.slice(0, 5).map(u => OP.avatar(u)).join('')}${act.length > 5 ? `<span class="av um-more-av">+${act.length - 5}</span>` : ''}</span>
          <span class="muted small">${n}/${total} permissions</span>
          <a class="btn btn-outline btn-sm" href="${OP.link('users', 'role', r.id)}">${can && !r.system ? 'Edit permissions' : 'View permissions'}</a></div>
      </div>`; }).join('')}</div>
    <div class="card um-matrix-card"><div class="card-head"><h3>Compare roles</h3><span class="muted small">Every permission by role. Edit a role to change it.</span></div>
      <div class="table-wrap um-matrix"><table class="tbl"><thead><tr><th>Permission</th>${D.roles.map(r => `<th class="um-mc"><a href="${OP.link('users', 'role', r.id)}">${esc(r.name)}</a></th>`).join('')}</tr></thead>
      <tbody>${D.permissionGroups.map(g => `<tr class="um-mgroup"><td colspan="${D.roles.length + 1}">${esc(g.module)}</td></tr>${g.perms.map(p => `<tr><td><div>${esc(p[1])}</div><div class="t-sub um-code">${p[0]}</div></td>${D.roles.map(r => `<td class="um-mc">${expand(r).has(p[0]) ? `<span class="um-yes" aria-label="Yes">${OP.icon('check', 14, 2.6)}</span>` : '<span class="um-no" aria-label="No">–</span>'}</td>`).join('')}</tr>`).join('')}`).join('')}</tbody></table></div></div>`;
  OP.qsa('.um-rmore', body).forEach(b => b.onclick = e => { e.stopPropagation(); if (!canRoles()) return blocked(NO_ROLES); const r = roleById(b.dataset.id);
    OP.menu(b, [{ label: r.system ? 'View permissions' : 'Edit permissions', icon:'edit', onClick:() => OP.go('users', 'role', r.id) }, { label:'Duplicate role', icon:'copy', onClick:() => duplicateRole(r) }, '-',
      { label:'Delete role', icon:'trash', danger:true, onClick:() => deleteRole(r) }]); });
}
function uniqueRoleName(name, selfId){ return !D.roles.some(r => r.name.toLowerCase() === name.toLowerCase() && r.id !== selfId); }
function createRole(name, desc, perms, note){
  const r = { id:'r-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) + '-' + Math.random().toString(36).slice(2, 5), name, desc, permissions:perms };
  D.roles.push(r); audit('Role', 'Created role', 'role', r.id, r.name, note || ''); OP.emit('data', { type:'user' }); return r;
}
function newRoleModal(){
  OP.modal({ title:'New role', sub:'Name the role, then choose its permissions.', body:`<div class="stack">
      <div class="field"><label for="um-rn">Role name <span class="req">*</span></label><input class="input" id="um-rn" name="name" required placeholder="e.g. Customs Officer"></div>
      <div class="field"><label for="um-rd">Description</label><textarea class="textarea" id="um-rd" name="desc" rows="2" placeholder="What does this role do?"></textarea></div>
      <div class="field"><label for="um-rf">Start from</label><select class="select" id="um-rf" name="from">${OP.options(D.roles.filter(r => !r.system).map(r => ({ value:r.id, label:`Copy of ${r.name}` })), '', 'No permissions (blank)')}</select></div></div>`,
    actions:[{ label:'Cancel' }, { label:'Create role', kind:'dark', onClick:(close, ov) => {
      clearErrs(ov); if (!OP.validate(ov)) return false;
      const f = OP.formData(ov);
      if (!uniqueRoleName(f.name)) return fieldErr(ov, 'name', 'A role with this name already exists.');
      const src = roleById(f.from);
      const r = createRole(f.name, f.desc, src ? [...expand(src)] : [], src ? `Copied from ${src.name}` : 'Blank role');
      close(); OP.toast(`${r.name} role created`); OP.go('users', 'role', r.id);
    } }] });
}
function duplicateRole(src){
  let name = `Copy of ${src.name}`, i = 2; while (!uniqueRoleName(name)) name = `Copy of ${src.name} ${i++}`;
  const r = createRole(name, src.desc, [...expand(src)], `Copied from ${src.name}`);
  OP.toast(`${r.name} created`); OP.go('users', 'role', r.id);
}
function deleteRole(r){
  if (r.system) return OP.toast(`${r.name} is a system role and can't be deleted`, 'error');
  const m = membersOf(r);
  if (m.length) return OP.modal({ title:`Can't delete ${r.name}`, sub:`${m.length} user${m.length > 1 ? 's have' : ' has'} this role. Move them to another role first.`,
    body:`<div class="um-blist">${m.map(u => `<a class="um-li" href="${OP.link('users', 'user', u.id)}"><span class="who">${OP.avatar(u)}<span class="nm">${esc(u.name)}</span></span>${statusChip(u)}</a>`).join('')}</div>`, actions:[{ label:'Close', kind:'dark' }] });
  OP.confirm({ title:`Delete the ${r.name} role?`, danger:true, confirmLabel:'Delete role', message:'No one has this role, so nobody loses access. This can\'t be undone.',
    onConfirm(){ D.roles.splice(D.roles.indexOf(r), 1); audit('Role', 'Deleted role', 'role', null, r.name, ''); OP.emit('data', { type:'user' }); OP.toast(`${r.name} role deleted`);
      if (OP.current?.parts?.[0] === 'role') OP.go('users', 'roles'); else OP.refresh(); } });
}

/* ---------- role editor ---------- */
function roleEditor(el, id){
  const r = roleById(id);
  OP.setCrumbs([{ label:'User Management', href:'#users' }, { label:'Roles & permissions', href:'#users--roles' }, { label: r ? r.name : 'Not found' }]);
  if (!r){ el.innerHTML = `<div class="empty"><div class="e-ico">${OP.icon('shield', 24)}</div><h3>Role not found</h3><p>It may have been deleted.</p><a class="btn btn-outline btn-sm" href="#users--roles">Back to roles</a></div>`; return; }
  const locked = r.system || !canRoles();
  const draft = { name:r.name, desc:r.desc || '', perms:expand(r) };
  const orig = { name:r.name, desc:r.desc || '', perms:new Set(draft.perms) };
  const m = membersOf(r), meHere = m.some(u => u.id === D.currentUserId);
  el.innerHTML = `
    <a class="back" href="#users--roles">${OP.icon('arrowLeft', 16)}All roles</a>
    ${r.system ? `<div class="um-note">${OP.icon('lock', 16)}${esc(r.name)} is a system role. It always has every permission and can't be edited or deleted.</div>`
      : !canRoles() ? `<div class="um-note">${OP.icon('lock', 16)}You can view this role, but your role can't change permissions.</div>` : ''}
    <div class="um-editor">
      <div class="stack">
        <div class="card card-pad"><div class="form-grid">
          <div class="field"><label for="um-e-name">Role name</label><input class="input" id="um-e-name" value="${esc(draft.name)}" ${locked ? 'disabled' : ''}></div>
          <div class="field"><label for="um-e-desc">Description</label><input class="input" id="um-e-desc" value="${esc(draft.desc)}" ${locked ? 'disabled' : ''}></div>
        </div></div>
        <div class="um-pgroups" id="um-pg"></div>
      </div>
      <aside class="stack um-side">
        <div class="card card-pad"><div class="card-title">Members <span class="muted">(${m.length})</span></div>
          ${m.length ? `<div class="um-blist">${m.map(u => `<a class="um-li" href="${OP.link('users', 'user', u.id)}"><span class="who">${OP.avatar(u)}<span class="nm">${esc(u.name)}</span></span>${u.status !== 'Active' ? statusChip(u) : ''}</a>`).join('')}</div>` : '<p class="muted small" style="margin:0">No one has this role yet. Assign it from a user\'s profile.</p>'}
        </div>
        <div class="card card-pad um-summary" id="um-sum"></div>
        ${!r.system ? `<button class="btn btn-danger-outline btn-sm" id="um-e-del" ${gateAttr(canRoles(), NO_ROLES)}>${OP.icon('trash', 15)}Delete role</button>` : ''}
      </aside>
    </div>
    ${locked ? '' : `<div class="um-savebar" id="um-bar" hidden><span id="um-bar-t">Unsaved changes</span><span class="spacer"></span><button class="btn btn-outline btn-sm" id="um-e-discard">Discard</button><button class="btn btn-primary btn-sm" id="um-e-save">${OP.icon('check', 15)}Save changes</button></div>`}`;
  const pg = el.querySelector('#um-pg'), sum = el.querySelector('#um-sum');
  function diff(){ const add = [...draft.perms].filter(p => !orig.perms.has(p)), rem = [...orig.perms].filter(p => !draft.perms.has(p)); return { add, rem, meta: draft.name !== orig.name || draft.desc !== orig.desc }; }
  function drawGroups(){
    pg.innerHTML = D.permissionGroups.map((g, gi) => { const on = g.perms.filter(p => draft.perms.has(p[0])).length;
      return `<div class="card um-pg"><div class="um-pg-h"><label class="check"><input type="checkbox" data-g="${gi}" ${on === g.perms.length ? 'checked' : ''} ${locked ? 'disabled' : ''}><b>${esc(g.module)}</b></label><span class="count-badge">${on}/${g.perms.length}</span></div>
        ${g.perms.map(p => `<label class="um-pr ${draft.perms.has(p[0]) ? 'on' : ''}"><div><div>${esc(p[1])}</div><div class="um-code">${p[0]}</div></div><span class="switch"><input type="checkbox" data-p="${p[0]}" ${draft.perms.has(p[0]) ? 'checked' : ''} ${locked ? 'disabled' : ''}><span></span></span></label>`).join('')}</div>`; }).join('');
    OP.qsa('input[data-g]', pg).forEach(c => { const g = D.permissionGroups[c.dataset.g]; const on = g.perms.filter(p => draft.perms.has(p[0])).length; c.indeterminate = on > 0 && on < g.perms.length;
      c.onchange = () => { g.perms.forEach(p => c.checked ? draft.perms.add(p[0]) : draft.perms.delete(p[0])); drawGroups(); update(); }; });
    OP.qsa('input[data-p]', pg).forEach(c => c.onchange = () => { c.checked ? draft.perms.add(c.dataset.p) : draft.perms.delete(c.dataset.p); drawGroups(); update(); });
  }
  function update(){
    const d = diff(), n = draft.perms.size, tot = ALL().length;
    sum.innerHTML = `<div class="card-title">Summary</div><div class="um-sum-n"><b>${n}</b> of ${tot} permissions</div><div class="um-rbar"><span style="width:${Math.round(n / tot * 100)}%"></span></div>
      ${d.add.length ? `<div class="um-sum-l green">+ ${d.add.map(permLabel).map(esc).join('<br>+ ')}</div>` : ''}${d.rem.length ? `<div class="um-sum-l red">− ${d.rem.map(permLabel).map(esc).join('<br>− ')}</div>` : ''}
      ${meHere && (d.rem.includes('roles.manage') || d.rem.includes('users.manage')) ? `<div class="um-note warn">${OP.icon('alert', 16)}You have this role. Removing ${d.rem.includes('roles.manage') ? 'role' : 'user'} management locks you out of these settings.</div>` : ''}
      ${m.length && (d.add.length || d.rem.length) ? `<p class="muted small" style="margin:8px 0 0">Applies to ${m.length} member${m.length > 1 ? 's' : ''} as soon as you save.</p>` : ''}`;
    const bar = el.querySelector('#um-bar'); if (!bar) return;
    const dirty = d.add.length || d.rem.length || d.meta; bar.hidden = !dirty;
    el.querySelector('#um-bar-t').textContent = `Unsaved changes · ${d.add.length} added, ${d.rem.length} removed${d.meta ? ', details edited' : ''}`;
  }
  if (!locked){
    const nm = el.querySelector('#um-e-name'), ds = el.querySelector('#um-e-desc');
    nm.oninput = () => { draft.name = nm.value.trim(); update(); }; ds.oninput = () => { draft.desc = ds.value.trim(); update(); };
    el.querySelector('#um-e-discard').onclick = () => OP.refresh();
    el.querySelector('#um-e-save').onclick = () => {
      if (!draft.name) { nm.closest('.field').classList.add('err'); nm.focus(); return OP.toast('Give the role a name', 'error'); }
      if (!uniqueRoleName(draft.name, r.id)) { nm.closest('.field').classList.add('err'); nm.focus(); return OP.toast('Another role already uses that name', 'error'); }
      const d = diff(), oldName = r.name;
      if (draft.name !== oldName) D.users.forEach(u => { if (u.role === oldName) u.role = draft.name; });
      r.name = draft.name; r.desc = draft.desc;
      r.permissions = ALL().filter(p => draft.perms.has(p));
      const parts = []; if (d.add.length) parts.push('Added ' + d.add.join(', ')); if (d.rem.length) parts.push('Removed ' + d.rem.join(', ')); if (draft.name !== oldName) parts.push(`Renamed from ${oldName}`); if (d.meta && draft.name === oldName) parts.push('Description edited');
      audit('Role', 'Updated permissions', 'role', r.id, r.name, parts.join('; '));
      changed(); OP.toast(`${r.name} saved · ${m.length} member${m.length === 1 ? '' : 's'} updated`); OP.refresh();
    };
  }
  const del = el.querySelector('#um-e-del'); if (del) del.onclick = () => canRoles() ? deleteRole(r) : blocked(NO_ROLES);
  drawGroups(); update();
}

/* ---------- Audit log ---------- */
function auditTab(body){
  if (!canAudit()){ body.innerHTML = `<div class="card"><div class="empty"><div class="e-ico">${OP.icon('lock', 24)}</div><h3>Your role can't view the audit log</h3><p>Ask a Super Admin for the users.view permission.</p></div></div>`; return; }
  const actors = [...new Set(D.auditLog.map(a => a.actorId))].map(OP.user).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  body.innerHTML = `<div class="toolbar">
      <label class="search">${OP.icon('search', 18)}<input class="input" id="um-aq" placeholder="Search action, person or detail..." value="${esc(A_S.q)}" aria-label="Search audit log"></label>
      <select class="select" id="um-a-actor" aria-label="Who">${OP.options(actors.map(u => ({ value:u.id, label:u.name })), A_S.actor, 'Everyone')}</select>
      <select class="select" id="um-a-cat" aria-label="Category">${OP.options(['User', 'Role', 'Access', 'Rates'], A_S.cat, 'All categories')}</select>
      <select class="select" id="um-a-per" aria-label="Period">${OP.options([{ value:'1', label:'Today' }, { value:'7', label:'Last 7 days' }, { value:'30', label:'Last 30 days' }], A_S.period, 'All time')}</select>
    </div><div class="table-wrap" id="um-atable"></div>`;
  const q = body.querySelector('#um-aq'); q.oninput = OP.debounce(() => { A_S.q = q.value.trim(); A_S.page = 1; drawAudit(body); }, 140);
  [['actor', 'um-a-actor'], ['cat', 'um-a-cat'], ['period', 'um-a-per']].forEach(([k, id]) => body.querySelector('#' + id).onchange = e => { A_S[k] = e.target.value; A_S.page = 1; drawAudit(body); });
  drawAudit(body);
}
function drawAudit(body){
  const q = A_S.q.toLowerCase();
  const list = D.auditLog.filter(a => {
    if (A_S.actor && a.actorId !== A_S.actor) return false;
    if (A_S.cat && a.category !== A_S.cat) return false;
    if (A_S.period && -OP.fmt.daysFromToday(String(a.at).slice(0, 10)) >= +A_S.period) return false;
    return !q || [a.action, a.targetLabel, a.detail, OP.user(a.actorId)?.name, a.category].some(x => String(x || '').toLowerCase().includes(q));
  });
  const pages = Math.max(1, Math.ceil(list.length / A_S.per)); A_S.page = Math.min(A_S.page, pages);
  const slice = list.slice((A_S.page - 1) * A_S.per, A_S.page * A_S.per);
  const CAT = { User:'blue', Role:'gold', Access:'grey', Rates:'lime' };
  const target = a => a.targetType === 'user' && OP.user(a.targetId) ? `<a class="link" href="${OP.link('users', 'user', a.targetId)}">${esc(a.targetLabel)}</a>`
    : a.targetType === 'role' && roleById(a.targetId) ? `<a class="link" href="${OP.link('users', 'role', a.targetId)}">${esc(a.targetLabel)}</a>`
    : a.targetType === 'rate' ? `<a class="link" href="#rates">${esc(a.targetLabel)}</a>` : esc(a.targetLabel || '—');
  const wrap = body.querySelector('#um-atable');
  wrap.innerHTML = `<table class="tbl um-atbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
    <tbody>${slice.map(a => `<tr><td class="nowrap"><div>${OP.fmt.date(String(a.at).slice(0, 10))} <span class="muted">${String(a.at).slice(11, 16)}</span></div><div class="t-sub">${OP.fmt.rel(String(a.at).slice(0, 10))}</div></td>
      <td>${OP.who(a.actorId)}</td><td class="nowrap"><span class="chip chip-${CAT[a.category] || 'grey'} chip-sq">${esc(a.category)}</span> <span class="strong">${esc(a.action)}</span></td>
      <td class="nowrap">${target(a)}</td><td class="ink2 um-adetail">${esc(a.detail || '—')}</td></tr>`).join('')}</tbody></table>
    ${!list.length ? `<div class="empty"><div class="e-ico">${OP.icon('activity', 24)}</div><h3>No activity matches</h3><p>Try a longer period or clear the filters.</p></div>` : ''}
    <div class="tbl-foot"><span>${list.length} event${list.length === 1 ? '' : 's'}</span>${pager(A_S.page, pages)}</div>`;
  OP.qsa('.pager button[data-p]', wrap).forEach(b => b.onclick = () => { A_S.page = +b.dataset.p; drawAudit(body); });
}

OP.register('users', { title:'User Management', icon:'users', render });
})();
