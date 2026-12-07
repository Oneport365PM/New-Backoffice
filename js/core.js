/* ==========================================================================
   OnePort 365 Backoffice — core runtime (window.OP)
   Router, module registry, overlays (modal/drawer/menu/confirm/toast),
   formatting + lookup helpers, icon set, pub/sub, notifications.
   ========================================================================== */
(function(){
const OP = window.OP = window.OP || {};
OP.modules = {};
OP.data = OP.data || {};
OP.TODAY = new Date(2026, 10, 28); // demo "today": 28 Nov 2026

/* ---------- brand logo (embedded at build time from assets/oneport-logo.png) ---------- */
OP.LOGO_SRC = '@@LOGO_PNG@@';
OP.logo = (h = 40) => `<img class="op-logo" src="${OP.LOGO_SRC}" alt="OnePort 365" style="height:${h}px;width:auto">`;

/* ---------- utils ---------- */
OP.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
OP.h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
OP.uid = (p='id') => p + '-' + Math.random().toString(36).slice(2, 8);
OP.qs = (sel, root=document) => root.querySelector(sel);
OP.qsa = (sel, root=document) => Array.from(root.querySelectorAll(sel));
OP.debounce = (fn, ms=160) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- formatting ---------- */
const CUR = { USD:'$', NGN:'₦', EUR:'€', GBP:'£' };
OP.curSymbol = c => CUR[c] ?? c ?? '$';
OP.fmt = {
  /** money(1234.5,'USD') -> "$1,234.50" ; whole numbers drop decimals */
  money(n, cur='USD', opts={}){
    if (n == null || isNaN(n)) return '—';
    const dec = opts.decimals ?? (Math.round(n) === n ? 0 : 2);
    const s = Math.abs(n).toLocaleString('en-US', {minimumFractionDigits:dec, maximumFractionDigits:dec});
    return (n < 0 ? '-' : '') + OP.curSymbol(cur) + s;
  },
  num(n, dec=0){ return n == null ? '—' : Number(n).toLocaleString('en-US',{minimumFractionDigits:dec,maximumFractionDigits:dec}); },
  /** compact: 94109040 -> "$94.1M" */
  compact(n, cur='USD'){ if(n==null) return '—'; const a=Math.abs(n); const s = a>=1e9?(n/1e9).toFixed(1)+'B':a>=1e6?(n/1e6).toFixed(1)+'M':a>=1e3?(n/1e3).toFixed(1)+'K':String(n); return OP.curSymbol(cur)+s; },
  toDate(d){ if(!d) return null; if(d instanceof Date) return d; if(/^\d{4}-\d{2}-\d{2}$/.test(d)) { const [y,m,dd]=d.split('-').map(Number); return new Date(y,m-1,dd); } return new Date(d); },
  /** "27-11-2026" — the Backoffice list/card format */
  date(d){ d = OP.fmt.toDate(d); if(!d||isNaN(d)) return '—'; return String(d.getDate()).padStart(2,'0')+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+d.getFullYear(); },
  /** "Nov 30, 2026" — validity / long dates */
  dateLong(d){ d = OP.fmt.toDate(d); if(!d||isNaN(d)) return '—'; return d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}); },
  /** "27 Nov 2026, 14:05" */
  dateTime(d){ d = OP.fmt.toDate(d); if(!d||isNaN(d)) return '—'; return d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})+', '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}); },
  /** "3d ago", "in 5d" relative to OP.TODAY */
  rel(d){ d = OP.fmt.toDate(d); if(!d) return '—'; const days = Math.round((d - OP.TODAY)/864e5); if(days===0) return 'today'; return days<0 ? `${-days}d ago` : `in ${days}d`; },
  daysFromToday(d){ d = OP.fmt.toDate(d); return d ? Math.round((d - OP.TODAY)/864e5) : null; },
  iso(d){ d = OP.fmt.toDate(d); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); },
  pct(n, dec=1){ return n==null?'—':(n*100).toFixed(dec)+'%'; },
  initials(name){ return String(name||'').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join(''); },
};

/* ---------- lookups (data lives in OP.data, see data.js) ---------- */
const byId = (arr, id) => (OP.data[arr]||[]).find(x => x.id === id);
OP.user = id => byId('users', id);
OP.company = id => byId('companies', id);
OP.contact = id => byId('contacts', id);
OP.deal = id => byId('deals', id);
OP.rfq = id => byId('rfqs', id);
OP.quote = id => byId('quotes', id);
OP.shipment = id => byId('shipments', id);
/* ---------- personas (see data.js D.personas) ---------- */
OP.persona = () => (OP.data.personas||[]).find(p => p.id === OP.data.personaId) || null;
OP.me = () => { const p = OP.persona(); if (p) return p.user || OP.user(p.userId); return OP.user(OP.data.currentUserId); };
OP.isCustomer = () => !!OP.persona()?.customer;
/** module -> permission needed to see it in the rail / open it */
OP.MODULE_VIEW = { tasks:'tasks.view', crm:'crm.view', rates:'rates.view', users:'users.view', shipments:'shipments.view', rfq:'rfq.view', quotes:'quotes.view', finance:'expenses.view', expenses:'expenses.view', leadership:'leadership.view' };
OP.canOpen = (mod) => { const perm = OP.MODULE_VIEW[mod]; return !perm || OP.can(perm); };
OP.avatar = (userOrId, size='') => {
  const u = typeof userOrId === 'string' ? OP.user(userOrId) : userOrId;
  if (!u) return `<span class="av ${size}" style="background:#c3c8bf">?</span>`;
  return `<span class="av ${size}" style="background:${u.color||'#8a9a8c'}" title="${OP.esc(u.name)}">${OP.esc(u.initials||OP.fmt.initials(u.name))}</span>`;
};
OP.who = (userId, size='') => { const u = OP.user(userId); return `<span class="who">${OP.avatar(u,size)}<span class="nm">${OP.esc(u?u.name:'Unassigned')}</span></span>`; };
OP.chip = (text, kind='grey', icon='') => `<span class="chip chip-${kind}">${icon?OP.icon(icon,12):''}${OP.esc(text)}</span>`;

/* ---------- icons (24px stroke set) ---------- */
const P = {
  crm:'<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>',
  rates:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.5 3.3-5.5 6.5-5.5s5.9 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.7.8 2.8 2.6 3 5.2"/>',
  ship:'<path d="M3 15h18l-2.2 4.5H5.2z"/><path d="M6 15V9.5h12V15"/><path d="M9.5 9.5V6.5h5v3"/><path d="M12 3.5v3"/>',
  rfq:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6"/>',
  quote:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h3M9 16h6"/>',
  money:'<circle cx="12" cy="12" r="9"/><path d="M15 9c-.5-1-1.6-1.6-3-1.6-1.8 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.4-1.3 2.3-3 2.3-1.5 0-2.6-.6-3.1-1.7M12 6v1.4M12 16.6V18"/>',
  brain:'<path d="M12 4.5v15"/><path d="M12 6.5a3 3 0 0 0-5.6-1.4A3 3 0 0 0 4 9.5a3 3 0 0 0 .4 4.6A3 3 0 0 0 7 19a3 3 0 0 0 5-1.2"/><path d="M12 6.5a3 3 0 0 1 5.6-1.4A3 3 0 0 1 20 9.5a3 3 0 0 1-.4 4.6A3 3 0 0 1 17 19a3 3 0 0 1-5-1.2"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chevDown:'<path d="M6 9l6 6 6-6"/>', chevRight:'<path d="M9 6l6 6-6 6"/>', chevLeft:'<path d="M15 6l-6 6 6 6"/>',
  arrowLeft:'<path d="M19 12H5M11 18l-6-6 6-6"/>', arrowRight:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  download:'<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>', upload:'<path d="M12 20V9M7 14l5-5 5 5M4 4h16"/>',
  more:'<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  moreV:'<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  bell:'<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9 17h6"/>',
  layers:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  anchor:'<circle cx="12" cy="5" r="2"/><path d="M12 7v14M5 13a7 7 0 0 0 14 0M8 11h8"/>',
  plane:'<path d="M2.5 13.5l7-1.5 4-7.5 2 .5-1.5 7 5.5 1-1 2.5-12.5-.5z"/><path d="M4 20h16"/>',
  truck:'<rect x="1.5" y="6" width="13" height="10" rx="1.2"/><path d="M14.5 9.5h4l3 3.5v3h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>',
  truckIn:'<rect x="1.5" y="6" width="13" height="10" rx="1.2"/><path d="M14.5 9.5h4l3 3.5v3h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/><path d="M5 11h6M8.5 8.5L11 11l-2.5 2.5"/>',
  charges:'<path d="M12 3v18M7 8h10M5 13h14M8 18h8"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  filter:'<path d="M4 5h16l-6 7.5V19l-4 2v-8.5z"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6l8.5 7 8.5-7"/>',
  phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  building:'<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6.5 8-6.5s7.2 2.5 8 6.5"/>',
  shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  doc:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  paperclip:'<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7"/>',
  flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  alert:'<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  refresh:'<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>',
  send:'<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  box:'<path d="M3 7.5l9-4.5 9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
  container:'<rect x="2" y="6" width="20" height="12" rx="1"/><path d="M6 9v6M10 9v6M14 9v6M18 9v6"/>',
  pin:'<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  activity:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  logout:'<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  star:'<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4l-5.5 2.9 1-6.2L3 9.7l6.2-.9z"/>',
  crown:'<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
  message:'<path d="M4 5h16v11H9l-5 4z"/>',
  whatsapp:'<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1a4 4 0 0 1-2-2l1-1-1-2z"/>',
  wallet:'<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/><path d="M6 6V4h12v2"/>',
  receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  bank:'<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
  thumbUp:'<path d="M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7"/>',
  thumbDown:'<path d="M7 13V4H4v9zM7 13l4 8a2 2 0 0 0 2-2v-4h6a2 2 0 0 0 2-2.3l-1.2-7A2 2 0 0 0 17.8 4H7"/>',
};
OP.icon = (name, size=18, sw=1.8) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]||P.info}</svg>`;
OP.icons = P;

/* ---------- pub/sub ---------- */
const subs = {};
OP.on = (evt, fn) => { (subs[evt] ||= []).push(fn); return () => subs[evt] = subs[evt].filter(f => f !== fn); };
OP.emit = (evt, payload) => { (subs[evt]||[]).slice().forEach(fn => { try { fn(payload); } catch(e){ console.error(e); } }); if (evt !== 'route' && !(payload && payload.type === 'restore')) OP.queueSave?.(); };

/* ---------- module registry + router ----------
   Hash format (letters/digits/hyphens only, so links survive sharing):
     #<module>                 e.g. #crm
     #<module>--<a>--<b>       e.g. #crm--deal--OP-2026-016, #shipments--ZELO000004
   OP.register('crm', { title:'CRM', icon:'crm', render(el, parts, ctx){...}, crumbs?(parts) })
   OP.go('crm','deal','OP-2026-016')  or  OP.go('#crm--deal--OP-2026-016')
*/
OP.RAIL = ['tasks','crm','rates','users','shipments','rfq','quotes','finance','leadership'];
OP.register = (key, def) => { OP.modules[key] = Object.assign({ key }, def); if (OP._booted) OP._renderRail(); };
OP.link = (...parts) => '#' + parts.filter(p => p != null && p !== '').join('--');
OP.go = (...parts) => {
  const h = parts.length === 1 && String(parts[0]).startsWith('#') ? parts[0] : OP.link(...parts);
  if (location.hash === h) OP._route(); else location.hash = h;
};
OP.parse = () => { const raw = decodeURIComponent(location.hash.replace(/^#/, '')); const parts = raw ? raw.split('--') : []; return { mod: parts[0] || 'crm', parts: parts.slice(1) }; };
OP.setCrumbs = (items) => {
  // items: [{label, href?}] — last is current. Replaces the topbar title.
  const el = OP.qs('#tb-title'); if (!el) return;
  if (!items || items.length <= 1) { el.className = 'tb-title'; el.textContent = items?.[0]?.label || ''; return; }
  el.className = 'tb-crumbs';
  el.innerHTML = items.map((c,i) => i === items.length-1 ? `<span class="cur">${OP.esc(c.label)}</span>` : `<a href="${c.href||'#'}">${OP.esc(c.label)}</a><span>${OP.icon('chevRight',14)}</span>`).join('');
};
OP._route = () => {
  OP.closeAll(); OP._pendingRefresh = false; OP._showUpdatesPill?.(false);
  const { mod, parts } = OP.parse();
  const def = OP.modules[mod] || OP.modules.crm;
  if (!def) return;
  if (!OP.canOpen(def.key)) {
    const home = OP.persona()?.home || OP.RAIL.find(k => OP.canOpen(k));
    if (home && home !== def.key) { location.replace(OP.link(home)); return; }
  }
  OP.current = { mod: def.key, parts };
  OP.qsa('.rail .r-item').forEach(a => a.classList.toggle('on', a.dataset.mod === def.key));
  const content = OP.qs('#content');
  content.innerHTML = '';
  content.className = 'content mod-' + def.key;
  OP.setCrumbs([{ label: def.title }]);
  document.title = def.title + ' · OnePort 365 Backoffice';
  try { def.render(content, parts, { mod: def.key }); }
  catch (e) { console.error(e); content.innerHTML = `<div class="empty"><h3>Something went wrong in ${OP.esc(def.title)}</h3><p>${OP.esc(e.message)}</p></div>`; }
  OP.qs('.main').scrollTo?.(0,0); window.scrollTo(0,0);
  OP.emit('route', OP.current);
};
OP.refresh = () => OP._route();

/* ---------- overlays ---------- */
const stack = [];
OP.closeAll = () => { while (stack.length) stack.pop().remove(); OP.qsa('.op-menu,.notif-panel').forEach(m => m.remove()); };
function trapEsc(e){ if (e.key === 'Escape' && stack.length) { const top = stack[stack.length-1]; top._close?.(); } }
document.addEventListener('keydown', trapEsc);
const toNode = b => typeof b === 'string' ? Object.assign(document.createElement('div'), { innerHTML: b }) : b;

/** OP.modal({title, sub, body, size:'wide'|'xwide', actions:[{label, kind:'primary'|'dark'|'outline'|'danger', onClick(close, root)=>(false to keep open), id}] , onOpen(root, close)}) */
OP.modal = (o) => {
  const ov = OP.h(`<div class="op-overlay" role="dialog" aria-modal="true"><div class="op-modal ${o.size||''}">
    <div class="op-modal-head"><div><h3>${OP.esc(o.title||'')}</h3>${o.sub?`<p>${OP.esc(o.sub)}</p>`:''}</div><button class="op-x" aria-label="Close">${OP.icon('x',20)}</button></div>
    <div class="op-modal-body"></div>${o.actions?.length?'<div class="op-modal-foot"></div>':''}</div></div>`);
  const close = () => { ov.remove(); const i = stack.indexOf(ov); if (i>-1) stack.splice(i,1); o.onClose?.(); OP.queueSave?.(); if (OP._pendingRefresh && !stack.length) setTimeout(() => { if (OP._pendingRefresh && !OP.isPageBusy()) { OP._pendingRefresh = false; OP._showUpdatesPill(false); OP.refresh(); } }, 0); };
  ov._close = close;
  ov.querySelector('.op-modal-body').append(toNode(o.body||''));
  ov.querySelector('.op-x').onclick = close;
  ov.addEventListener('mousedown', e => { if (e.target === ov && !o.sticky) close(); });
  const foot = ov.querySelector('.op-modal-foot');
  (o.actions||[]).forEach(a => {
    const b = OP.h(`<button class="btn btn-${a.kind||'outline'}" ${a.id?`id="${a.id}"`:''}>${a.icon?OP.icon(a.icon,16):''}${OP.esc(a.label)}</button>`);
    b.onclick = () => { if (!a.onClick) return close(); const r = a.onClick(close, ov); if (r !== false && a.autoClose !== false) {/* handler decides */} };
    foot.append(b);
  });
  document.body.append(ov); stack.push(ov);
  o.onOpen?.(ov, close);
  setTimeout(() => ov.querySelector('input:not([type=hidden]),select,textarea')?.focus(), 30);
  return { root: ov, close };
};
/** OP.drawer({eyebrow, title, head(html extra), body, foot(html|node), width, onOpen(root, close)}) */
OP.drawer = (o) => {
  const w = OP.h(`<div class="op-drawer-wrap"><div class="op-scrim"></div><aside class="op-drawer" style="${o.width?`width:min(${o.width}px,100vw)`:''}">
    <div class="op-drawer-head"><div style="min-width:0;flex:1">${o.eyebrow?`<div class="eyebrow">${OP.esc(o.eyebrow)}</div>`:''}<h3>${OP.esc(o.title||'')}</h3>${o.head||''}</div><button class="op-x" aria-label="Close">${OP.icon('x',20)}</button></div>
    <div class="op-drawer-body"></div>${o.foot?'<div class="op-drawer-foot"></div>':''}</aside></div>`);
  const close = () => { w.remove(); const i = stack.indexOf(w); if (i>-1) stack.splice(i,1); o.onClose?.(); OP.queueSave?.(); if (OP._pendingRefresh && !stack.length) setTimeout(() => { if (OP._pendingRefresh && !OP.isPageBusy()) { OP._pendingRefresh = false; OP._showUpdatesPill(false); OP.refresh(); } }, 0); };
  w._close = close;
  w.querySelector('.op-drawer-body').append(toNode(o.body||''));
  if (o.foot) w.querySelector('.op-drawer-foot').append(toNode(o.foot));
  w.querySelector('.op-x').onclick = close; w.querySelector('.op-scrim').onclick = close;
  document.body.append(w); stack.push(w);
  o.onOpen?.(w, close);
  return { root: w, close };
};
/** OP.confirm({title, message, confirmLabel, danger, onConfirm}) — in-page (window.confirm is blocked) */
OP.confirm = (o) => OP.modal({ title:o.title||'Are you sure?', body:`<p style="margin:0;color:var(--ink-2)">${o.message||''}</p>`,
  actions:[{label:o.cancelLabel||'Cancel', kind:'outline'}, {label:o.confirmLabel||'Confirm', kind:o.danger?'danger':'dark', onClick:(close)=>{ close(); o.onConfirm?.(); }}]});
/** OP.menu(anchorEl, [{label, icon, danger, onClick} | '-']) */
OP.menu = (anchor, items) => {
  OP.qsa('.op-menu').forEach(m => m.remove());
  const m = OP.h(`<div class="op-menu" role="menu"></div>`);
  items.forEach(it => { if (it === '-') return m.append(document.createElement('hr')); const b = OP.h(`<button class="${it.danger?'danger':''}">${it.icon?OP.icon(it.icon,16):''}<span>${OP.esc(it.label)}</span></button>`); b.onclick = (e) => { e.stopPropagation(); m.remove(); it.onClick?.(); }; m.append(b); });
  document.body.append(m);
  const r = anchor.getBoundingClientRect(); const mw = m.offsetWidth, mh = m.offsetHeight;
  let left = Math.min(r.right - mw, innerWidth - mw - 8); left = Math.max(8, left);
  let top = r.bottom + 6; if (top + mh > innerHeight - 8) top = Math.max(8, r.top - mh - 6);
  Object.assign(m.style, { left: left+'px', top: top+'px' });
  setTimeout(() => document.addEventListener('click', function off(e){ if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off); } }), 0);
  return m;
};
OP.toast = (msg, type='success') => {
  let wrap = OP.qs('#op-toasts'); if (!wrap) { wrap = OP.h('<div id="op-toasts" aria-live="polite"></div>'); document.body.append(wrap); }
  const t = OP.h(`<div class="op-toast ${type}"><span class="t-ico">${OP.icon(type==='error'?'x':'check',13,2.6)}</span><span></span></div>`);
  t.lastElementChild.textContent = msg; wrap.append(t);
  setTimeout(() => { t.style.transition='opacity .25s'; t.style.opacity='0'; setTimeout(()=>t.remove(),260); }, 3200);
};

/* ---------- form helpers ---------- */
/** read named inputs inside root into an object */
OP.formData = (root) => { const o = {}; OP.qsa('[name]', root).forEach(el => { if (el.type === 'checkbox') o[el.name] = el.checked; else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; } else o[el.name] = el.value.trim(); }); return o; };
/** mark required fields empty -> .field.err ; returns true if valid */
OP.validate = (root) => { let ok = true; OP.qsa('[required]', root).forEach(el => { const f = el.closest('.field'); const bad = !String(el.value||'').trim(); f?.classList.toggle('err', bad); if (bad) ok = false; }); if (!ok) OP.qs('.field.err [required]', root)?.focus(); return ok; };
OP.options = (list, sel, placeholder) => (placeholder!=null?`<option value="">${OP.esc(placeholder)}</option>`:'') + list.map(o => { const v = typeof o === 'object' ? o.value : o, l = typeof o === 'object' ? o.label : o; return `<option value="${OP.esc(v)}" ${String(v)===String(sel)?'selected':''}>${OP.esc(l)}</option>`; }).join('');

/* ---------- notifications ---------- */
OP.notify = (n) => { // {text, href, module}
  OP.data.notifications = OP.data.notifications || [];
  OP.data.notifications.unshift(Object.assign({ id: OP.uid('n'), at: new Date(), unread: true }, n));
  OP._renderBell();
};
/* a notification can target one persona (forPersona) or one user (forUser); others are for everyone */
OP.myNotifs = () => (OP.data.notifications||[]).filter(n => (!n.forPersona || n.forPersona === OP.data.personaId) && (!n.forUser || n.forUser === (OP.me()||{}).id));
OP._renderBell = () => {
  const b = OP.qs('#tb-bell'); if (!b) return;
  const n = OP.myNotifs().filter(x => x.unread).length;
  b.querySelector('.b-dot')?.remove();
  if (n) b.append(OP.h(`<span class="b-dot">${n}</span>`));
};
OP._openNotifs = () => {
  if (OP.qs('.notif-panel')) return OP.qs('.notif-panel').remove();
  const list = OP.myNotifs();
  const p = OP.h(`<div class="notif-panel"><div class="np-head"><span>Notifications</span><button class="link" id="np-all">Mark all read</button></div>
    ${list.length ? list.map(n => `<div class="notif-item ${n.unread?'unread':''}" data-id="${n.id}">${n.unread?'<span class="dot" style="background:var(--lime-hover);margin-top:6px"></span>':'<span class="dot"></span>'}<div><div>${OP.esc(n.text)}</div><div class="n-time">${OP.fmt.dateTime(n.at)}</div></div></div>`).join('') : '<div class="empty">You\'re all caught up.</div>'}</div>`);
  p.querySelector('#np-all').onclick = (e) => { e.stopPropagation(); list.forEach(n => n.unread = false); p.remove(); OP._renderBell(); };
  OP.qsa('.notif-item', p).forEach(el => el.onclick = () => { const n = list.find(x => x.id === el.dataset.id); n.unread = false; p.remove(); OP._renderBell(); if (n.href) OP.go(n.href); });
  document.body.append(p);
  setTimeout(() => document.addEventListener('click', function off(e){ if (!p.contains(e.target) && !e.target.closest('#tb-bell')) { p.remove(); document.removeEventListener('click', off); } }), 0);
};

/* ---------- shell ---------- */
OP._renderRail = () => {
  const nav = OP.qs('#rail-items'); if (!nav) return;
  nav.innerHTML = OP.RAIL.map(k => { const m = OP.modules[k]; if (!m || !OP.canOpen(k)) return ''; const badge = m.badge?.(); return `<a class="r-item" data-mod="${k}" href="${OP.link(k)}" aria-label="${OP.esc(m.title)}">${OP.icon(m.icon||'info',21,1.8)}<span class="r-label">${OP.esc(m.title)}</span></a>`; }).join('');
  OP.qsa('.r-item', nav).forEach(a => {
    a.classList.toggle('on', OP.current?.mod === a.dataset.mod);
    a.addEventListener('mouseenter', () => { if (OP.qs('.app').classList.contains('rail-open')) return; const r = a.getBoundingClientRect(); const t = OP.h(`<div class="r-tip">${OP.esc(a.getAttribute('aria-label'))}</div>`); t.style.top = (r.top + r.height/2 - 14)+'px'; a.closest('.rail').append(t); a._tip = t; });
    a.addEventListener('mouseleave', () => a._tip?.remove());
    a.addEventListener('click', () => a._tip?.remove());
  });
};
OP.refreshRail = () => OP._renderRail();
/** Shipment job number, as in the live Backoffice: Z + I/E (import/export) + branch code + YYMM + 4-digit sequence,
    e.g. ZILOS26110004. OP.nextShipmentId({mode:'Ocean Import', branch:'Lagos', date:'2026-11-28'}) */
OP.BRANCH_CODES = { 'Lagos':'LOS', 'Port Harcourt':'PHC', 'Abuja':'ABV', 'Kano':'KAN' };
OP.nextShipmentId = ({ mode='', branch='Lagos', date=OP.TODAY } = {}) => {
  const dir = /import/i.test(mode) ? 'I' : 'E';
  const d = OP.fmt.toDate(date); const ym = String(d.getFullYear()).slice(2) + String(d.getMonth()+1).padStart(2,'0');
  const prefix = 'Z' + dir + (OP.BRANCH_CODES[branch] || 'LOS') + ym;
  const used = (OP.data.shipments||[]).map(s => s.id).filter(id => id.startsWith(prefix)).map(id => +id.slice(prefix.length));
  return prefix + String((used.length ? Math.max(...used) : 0) + 1).padStart(4,'0');
};

/* ---------- persistence + cross-tab sync ----------
   No backend: the demo's working data (OP.data) is saved in this browser
   (localStorage) after every change and restored on load, so a reload or a
   republish keeps your work. Other open tabs of the prototype pick changes up
   live via the 'storage' event. The persona is per tab (sessionStorage), so one
   tab can be Sales while another is Finance. "Reset demo data" clears it.
   Bump STATE_VERSION when the data shape changes incompatibly. */
OP.STATE_VERSION = 1;
OP.STATE_KEY = 'op-backoffice-state';
OP.TAB_ID = Math.random().toString(36).slice(2);
const ISO_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const reviveDates = (k, v) => (typeof v === 'string' && ISO_RE.test(v)) ? new Date(v) : v;
const serializeData = () => JSON.stringify(OP.data, (k, v) => typeof v === 'function' ? undefined : (v instanceof Set ? [...v] : v));
let lastSaved = null, saveTimer = null, applying = false;
OP.saveState = () => {
  if (applying || !OP._booted || OP._resetting) return;
  if (OP._sharedMode) { OP.sync.save(); return; }
  let json; try { json = serializeData(); } catch (e) { console.warn('save failed', e); return; }
  if (json === lastSaved) return;
  lastSaved = json;
  try { localStorage.setItem(OP.STATE_KEY, JSON.stringify({ v: OP.STATE_VERSION, tab: OP.TAB_ID, at: Date.now(), data: json })); } catch (e) { /* storage full / blocked: keep working in memory */ }
};
OP.queueSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(OP.saveState, 250); };
/** copy saved values into OP.data in place, so modules holding references to collections keep working */
const applyInPlace = (target, src) => {
  Object.keys(src).forEach(k => {
    const sv = src[k], tv = target[k];
    if (typeof tv === 'function') return;
    if (Array.isArray(tv) && Array.isArray(sv)) tv.splice(0, tv.length, ...sv);
    else if (tv && sv && typeof tv === 'object' && typeof sv === 'object' && !Array.isArray(tv) && !(tv instanceof Date)) { Object.keys(tv).forEach(x => { if (!(x in sv) && typeof tv[x] !== 'function') delete tv[x]; }); Object.assign(tv, sv); }
    else target[k] = sv;
  });
};
OP._applyData = (patch) => { applying = true; try { applyInPlace(OP.data, patch); } finally { applying = false; } };
/* Applying other people's changes must never disrupt the person using the page:
   - background collections (escalations, SLA clocks, notifications, audit) only refresh the bell / alert icons
     (and views that show them live, via the 'data' event);
   - anything else re-renders the current view only when it is safe: no modal/drawer open, nothing focused or
     typed into on the page. Otherwise a small "New updates" button appears and nothing moves until it's clicked
     or the user navigates. */
OP.BACKGROUND_KEYS = ['escalations','slaWatches','slaMeta','notifications','auditLog'];
OP.isPageBusy = () => {
  if (OP.qs('.op-overlay, .op-drawer-wrap')) return true;
  const c = OP.qs('#content'); if (!c) return false;
  const a = document.activeElement;
  if (a && c.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  if (OP.qs('[data-dirty="true"], .is-dirty', c)) return true;
  return OP.qsa('input, textarea, select', c).some(el => {
    if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
    if (el.tagName === 'SELECT') return [...el.options].some(o => o.selected !== o.defaultSelected) && el.options.length > 0 && !el.closest('.toolbar, .esc-tabs');
    if (el.type === 'search' || el.closest('.search, .toolbar')) return false;
    return el.value !== el.defaultValue;
  });
};
OP._showUpdatesPill = (on) => {
  let b = OP.qs('#tb-updates');
  if (!on) { b?.remove(); return; }
  if (b) return;
  b = OP.h('<button class="upd-pill" id="tb-updates" title="Other people changed data on this page">New updates · Refresh</button>');
  b.onclick = () => { OP._pendingRefresh = false; b.remove(); OP.refresh(); };
  OP.qs('.tb-actions')?.prepend(b);
};
OP._afterRemote = (keys) => {
  OP._renderBell(); OP._renderRail(); OP._renderPersona?.(); OP._renderAlerts?.();
  const background = Array.isArray(keys) && keys.length && keys.every(k => OP.BACKGROUND_KEYS.includes(k));
  OP.emit('data', { type: background ? 'escalation' : 'restore', remote: true });
  if (background) return;
  if (OP.isPageBusy()) { OP._pendingRefresh = true; OP._showUpdatesPill(true); }
  else OP.refresh();
};
OP.loadState = () => {
  let raw; try { raw = localStorage.getItem(OP.STATE_KEY); } catch (e) { return false; }
  if (!raw) return false;
  try {
    const snap = JSON.parse(raw); if (snap.v !== OP.STATE_VERSION) return false;
    const data = JSON.parse(snap.data, reviveDates);
    delete data.personaId; delete data.currentUserId; // persona is per tab
    delete data.personas;  // persona definitions come from the current build, never from an old saved copy
    applying = true; applyInPlace(OP.data, data); applying = false;
    lastSaved = snap.data;
    OP.emit('data', { type: 'restore' });
    return true;
  } catch (e) { applying = false; console.warn('restore failed', e); return false; }
};
OP.resetDemo = async () => { if (OP.sync?.live) { if (await OP.sync.reset()) { location.reload(); return; } }
  OP._resetting = true; clearTimeout(saveTimer); try { localStorage.removeItem(OP.STATE_KEY); localStorage.setItem(OP.STATE_KEY + '-reset', String(Date.now())); } catch (e) {} lastSaved = null; location.reload(); };
window.addEventListener('storage', (e) => {
  if (e.key === OP.STATE_KEY + '-reset') { OP._resetting = true; location.reload(); return; }
  if (OP._sharedMode || e.key !== OP.STATE_KEY || !e.newValue) return;
  if (!OP.loadState()) return;
  OP._renderBell(); OP._renderRail(); OP._renderPersona?.();
  // don't yank a form or drawer away from someone mid-edit: refresh once it closes
  if (OP.isPageBusy()) { OP._pendingRefresh = true; OP._showUpdatesPill(true); } else OP.refresh();
});
// save after anything that can change data: explicit events, and any user action (debounced)
['click','change','submit','drop','keydown','input'].forEach(t => document.addEventListener(t, () => OP.queueSave(), true));
window.addEventListener('pagehide', () => OP.saveState());

OP.boot = () => {
  OP._booted = true;
  // persona users start with the persona's grants; User Management › Module Permissions can change them live
  (OP.data.personas||[]).forEach(p => { const u = p.userId && OP.user(p.userId); if (u) u.permissions = p.permissions.slice(); });
  // remember the built-in sample data (shared mode stores only changes against it)
  OP._seedData = {}; Object.keys(OP.data).forEach(k => { const v = OP.data[k]; if (k === 'personaId' || k === 'currentUserId') return; if (typeof v !== 'function') { try { OP._seedData[k] = JSON.stringify(v, (kk, x) => typeof x === 'function' ? undefined : (x instanceof Set ? [...x] : x)); } catch (e) {} } });
  OP.loadState();   // restores saved demo data (incl. any Module Permissions edits)
  try { const saved = sessionStorage.getItem('op-persona') || localStorage.getItem('op-persona'); if (saved && OP.data.personas?.some(p => p.id === saved)) OP.data.personaId = saved; } catch(e){}
  OP._renderPersona();
  OP.qs('#rail-me').onclick = (e) => { const me = OP.me(); OP.menu(e.currentTarget, [
    { label: me ? `${me.name} · ${OP.persona()?.label || me.role}` : 'Profile', icon:'user', onClick: () => { if (OP.user(me.id) && OP.canOpen('users')) OP.go('users','user',me.id); } },
    { label: 'Switch persona', icon:'refresh', onClick: () => OP._openPersonaMenu(OP.qs('#tb-persona')) },
    '-', { label:'Reset demo data', icon:'refresh', danger:true, onClick: () => OP.confirm({ title:'Reset demo data?', message: OP.sync?.live ? 'This clears every change anyone has made (deals, quotes, shipments, payables, users) and brings back the original sample data for everyone using this prototype.' : 'This clears every change made in this browser (deals, quotes, shipments, payables, users) and reloads the original sample data in all open tabs.', confirmLabel:'Reset demo data', danger:true, onConfirm: OP.resetDemo }) },
  ]); };
  OP.qs('#tb-toggle').onclick = () => { OP.qs('.app').classList.toggle('rail-open'); try{ localStorage.setItem('op-rail', OP.qs('.app').classList.contains('rail-open')?'1':'0'); }catch(e){} };
  try { if (localStorage.getItem('op-rail') === '1') OP.qs('.app').classList.add('rail-open'); } catch(e){}
  OP.qs('#tb-bell').onclick = (e) => { e.stopPropagation(); OP._openNotifs(); };
  OP._renderRail(); OP._renderBell();
  window.addEventListener('hashchange', OP._route);
  OP._route();
  OP.sync?.start();
  OP.startEscalations?.();
};
OP._renderPersona = () => {
  const me = OP.me(), p = OP.persona(), btn = OP.qs('#tb-persona');
  OP.qs('#rail-me').textContent = me ? (me.initials || OP.fmt.initials(me.name)) : '?';
  OP.qs('#rail-me').style.background = me?.color || '';
  if (!btn) return;
  btn.innerHTML = `${OP.avatar(me,'')}<span class="ps-txt"><b>${OP.esc(p ? p.label : 'Demo user')}</b><span>${OP.esc(me?.name || '')}</span></span>${OP.icon('chevDown',16)}`;
  btn.onclick = (e) => { e.stopPropagation(); OP._openPersonaMenu(btn); };
};
OP._openPersonaMenu = (anchor) => {
  const open = OP.qs('.ps-menu'); if (open) { open.remove(); return; }
  const cur = OP.data.personaId;
  const m = OP.h(`<div class="op-menu ps-menu" role="menu"><div class="ps-head">View the Backoffice as</div></div>`);
  (OP.data.personas||[]).forEach(p => {
    const u = p.user || OP.user(p.userId);
    const b = OP.h(`<button role="menuitemradio" aria-checked="${p.id===cur}" class="${p.id===cur?'on':''}">${OP.avatar(u,'')}<span class="ps-opt"><b>${OP.esc(p.label)}</b><span>${OP.esc(u?.name||'')}${p.customer ? ' · ' + OP.esc(OP.company(u.companyId)?.name||'') : ''}</span><em>${OP.esc(p.desc)}</em></span>${p.id===cur?OP.icon('check',16,2.2):''}</button>`);
    b.onclick = (e) => { e.stopPropagation(); m.remove(); OP.setPersona(p.id); };
    m.append(b);
  });
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8));
  Object.assign(m.style, { left: left+'px', top: (r.bottom + 6)+'px' });
  setTimeout(() => document.addEventListener('click', function off(e){ if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off); } }), 0);
};
OP.setPersona = (id) => {
  const p = (OP.data.personas||[]).find(x => x.id === id); if (!p) return;
  OP.data.personaId = id;
  if (p.userId) OP.data.currentUserId = p.userId;
  try { sessionStorage.setItem('op-persona', id); localStorage.setItem('op-persona', id); } catch(e){}
  OP._renderPersona(); OP._renderRail(); OP._renderAlerts?.();
  OP.emit('user', OP.me()); OP.emit('persona', p);
  OP.toast(`You're now ${p.label}${OP.me()?.name ? ' · ' + OP.me().name : ''}`);
  if (OP.current && OP.canOpen(OP.current.mod)) OP.refresh(); else OP.go(p.home);
};
OP.switchUser = () => OP._openPersonaMenu(OP.qs('#tb-persona'));
/** role-based permission check used by modules: OP.can('rates.upload') */
OP.can = (perm) => { const persona = OP.persona();
  // customer persona has no staff record: use the persona's own grants
  if (persona && persona.user) { const p = persona.permissions; return p.includes('*') || p.includes(perm) || p.includes(perm.split('.')[0]+'.*'); }
  const me = OP.me(); if (!me) return false;
  // per-user module permissions (set in User Management) win over role defaults
  if (Array.isArray(me.permissions)) { const p = me.permissions; return p.includes('*') || p.includes(perm) || p.includes(perm.split('.')[0]+'.*'); }
  const role = (OP.data.roles||[]).find(r => r.name === me.role); if (!role) return false; return role.permissions.includes('*') || role.permissions.includes(perm) || role.permissions.includes(perm.split('.')[0]+'.*'); };
})();
