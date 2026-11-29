/* ==========================================================================
   OnePort 365 Backoffice — SLA clocks & escalations (Backoffice 2.0 live demo, 30 Nov)
   Each step of the job flow has an SLA and an escalation ladder (PDF "SLA ·
   then escalation" column). For the demo the real durations are compressed
   into 1–3 minutes, keeping their relative order:
     L1 = the step's first escalation (a Head of …, or the CEO for the margin gate)
     L2 = the final escalation to the CEO
   A clock starts when a step becomes pending while the prototype is open
   (work that was already open the first time the engine ran is a quiet
   baseline and is not timed). When the step is completed the clock stops and
   its escalations are marked resolved. Escalations live in OP.data, so with
   shared data everyone sees the same ones.
   ========================================================================== */
(function(){
const OP = window.OP, D = OP.data;
D.escalations = D.escalations || [];   // {id, key, cycle, level, step, entityId, title, detail, href, ownerUserId, ownerRole, recipient, at, status, resolvedAt, readBy:{personaId:true}}
D.slaWatches = D.slaWatches || [];     // {id:key, step, entityId, startedAt, resolvedAt, cycle, baseline}
D.slaMeta = D.slaMeta || [];           // [{id:'meta', initializedAt}]

const ROLE = { hos:'Head of Sales', hof:'Head of Finance', hoc:'Head of Commercial', hoo:'Head of Ops', ceo:'CEO' };
const sec = s => s * 1000;
/* step definitions: sla/l1/l2 = real-life wording from the PDF; t1/t2 = demo seconds (1–3 min) */
OP.SLA_STEPS = [
  { id:'opp',     no:1,  title:'Open the job',                     owner:'Sales',            sla:'Same day', l1:'hos', l1Text:'Head of Sales · 18:00',   l2Text:'CEO · next day 18:00', t1:60,  t2:180, what:'Contact the customer to move the new opportunity on' },
  { id:'qualify', no:2,  title:'Send customer to Finance',         owner:'Sales',            sla:'Same day', l1:'hos', l1Text:'Head of Sales · 18:00',   l2Text:'CEO · next day 18:00', t1:60,  t2:180, what:'Send the qualification request to Finance' },
  { id:'review',  no:3,  title:'Review customer file',             owner:'Finance',          sla:'4 hrs',    l1:'hof', l1Text:'Head of Finance · +4 hrs', l2Text:'CEO · +8 hrs',         t1:60,  t2:120, what:'Review tier, payment history and open A/R, then clear or send back' },
  { id:'rfq',     no:4,  title:'Move to Qualified & create RFQ',   owner:'Sales',            sla:'Same day', l1:'hos', l1Text:'Head of Sales · 18:00',   l2Text:'CEO · next day 18:00', t1:60,  t2:180, what:'Raise the RFQ so Pricing can quote' },
  { id:'quote',   no:5,  title:'Price the quote',                  owner:'Pricing',          sla:'8 hrs',    l1:'hoc', l1Text:'Head of Commercial · +8 hrs', l2Text:'CEO · +16 hrs',     t1:80,  t2:160, what:'Add cost lines from the rate book and submit for approval' },
  { id:'margin',  no:6,  title:'Margin check',                     owner:'Pricing → CEO',    sla:'Same day', l1:'ceo', l1Text:'CEO · 18:00',              l2Text:null,                   t1:60,  t2:null, what:'Re-price above the floor or get CEO approval' },
  { id:'approve', no:7,  title:'Approve & send the quote',         owner:'Head of Commercial → Sales', sla:'Same day', l1:'hos', l1Text:'Head of Sales · 18:00', l2Text:'CEO · next day 18:00', t1:60, t2:180, what:'Approve the quote and send it to the customer' },
  { id:'accept',  no:8,  title:'Customer decision',                owner:'Customer / Sales', sla:'+2 days',  l1:'hos', l1Text:'Head of Sales · day 2',   l2Text:'CEO · day 4',          t1:90,  t2:180, what:'Follow up until the customer accepts or declines' },
  { id:'credit',  no:9,  title:'Confirm credit & payment terms',   owner:'Finance',          sla:'1 day',    l1:'hof', l1Text:'Head of Finance · day 1', l2Text:'CEO · day 2',          t1:75,  t2:150, what:'Confirm tier terms and exposure; credit OK opens the job' },
  { id:'booking', no:10, title:'Ops takes over & books carrier',   owner:'Ops',              sla:'Booking 2 days', l1:'hoo', l1Text:'Head of Ops · day 2', l2Text:'CEO · day 4',          t1:90,  t2:180, what:'Take over the job and start the carrier booking' },
];
const STEP = Object.fromEntries(OP.SLA_STEPS.map(s => [s.id, s]));

/* who is responsible for a pending item (user id) — best effort from the records */
const firstUser = role => (D.personas||[]).find(p => p.id === role)?.userId;
const quotesForRfq = r => (D.quotes||[]).filter(q => q.rfqId === r.id);
const quoteHasShipment = q => !!q.shipmentId || (D.shipments||[]).some(s => s.quoteId === q.id);
const dealRfqs = d => (D.rfqs||[]).filter(r => r.dealId === d.id || (d.rfqIds||[]).includes(r.id));

/* the pending items right now: [{key, step, entityId, label, href, ownerUserId}] */
function pendingNow(){
  const out = [];
  const add = (step, entityId, label, href, ownerUserId) => out.push({ key: step + ':' + entityId, step, entityId, label, href, ownerUserId });
  (D.deals||[]).forEach(d => {
    if (d.stage === 'closed') return;
    const fr = (D.financeReviews||{})[d.id];
    const nm = `${d.id} · ${d.name}`, href = OP.link('crm','deal',d.id);
    if (d.stage === 'prospect') add('opp', d.id, nm, href, d.ownerId);
    else if (d.stage === 'contacted' && (!fr || fr.status === 'returned' || !fr.status)) add('qualify', d.id, nm, href, d.ownerId);
    if (fr && fr.status === 'pending') add('review', d.id, nm, OP.link('finance','customers','review',d.id), firstUser('finance'));
    if ((d.stage === 'qualified' || (fr && fr.status === 'cleared' && d.stage === 'contacted')) && !dealRfqs(d).length) add('rfq', d.id, nm, href, d.ownerId);
  });
  (D.rfqs||[]).forEach(r => {
    if (!['New','Pricing'].includes(r.status)) return;
    const qs = quotesForRfq(r);
    const submitted = qs.some(q => q.status !== 'Draft' || (q.approval && q.approval.status === 'Pending'));
    if (!submitted) add('quote', r.id, `${r.id} · ${OP.company(r.companyId)?.name || ''}`, OP.link('rfq', r.id), r.pricingOwnerId || firstUser('pricing'));
  });
  (D.quotes||[]).forEach(q => {
    const co = OP.company(q.companyId)?.name || '';
    const nm = `${q.id} · ${co}`, href = OP.link('quotes', q.id);
    const pend = q.status === 'Draft' && q.approval && q.approval.status === 'Pending';
    if (pend && q.approval.kind === 'margin') add('margin', q.id, nm, href, q.preparedById || firstUser('pricing'));
    else if ((pend && q.approval.kind !== 'margin') || q.status === 'Ready') add('approve', q.id, nm, href, pend ? firstUser('hoc') : q.ownerId);
    if (q.status === 'Sent') add('accept', q.id, nm, href, q.ownerId);
    if (q.status === 'Accepted' && !quoteHasShipment(q)) add('credit', q.id, nm, href, firstUser('finance'));
  });
  (D.shipments||[]).forEach(s => { if (s.status === 'Pending') add('booking', s.id, `${s.id} · ${s.customer || ''}`, OP.link('shipments', s.id), s.ownerId); });
  return out;
}

let ready = false, timer = null;
function upsert(arr, rec){ const i = arr.findIndex(x => x.id === rec.id); if (i < 0) arr.push(rec); else arr[i] = rec; }
OP.escalationTick = () => {
  if (!ready) return;
  const now = Date.now();
  const pend = pendingNow(); const pendKeys = new Map(pend.map(p => [p.key, p]));
  let changed = false;
  const first = !D.slaMeta.length;
  if (first) { D.slaMeta.push({ id:'meta', initializedAt: new Date(now).toISOString() }); changed = true; }
  // start / restart clocks
  pend.forEach(p => {
    const w = D.slaWatches.find(x => x.id === p.key);
    if (!w) { D.slaWatches.push({ id:p.key, step:p.step, entityId:p.entityId, startedAt: now, resolvedAt:null, cycle:1, baseline: first }); changed = true; }
    else if (w.resolvedAt) { Object.assign(w, { startedAt: now, resolvedAt: null, cycle: (w.cycle||1) + 1, baseline: false }); changed = true; }
  });
  // stop clocks for completed steps and resolve their escalations
  D.slaWatches.forEach(w => {
    if (!w.resolvedAt && !pendKeys.has(w.id)) {
      w.resolvedAt = now; changed = true;
      D.escalations.forEach(e => { if (e.key === w.id && e.status === 'open') { e.status = 'resolved'; e.resolvedAt = new Date(now).toISOString(); } });
    }
  });
  // fire escalations
  const fresh = [];
  D.slaWatches.forEach(w => {
    if (w.resolvedAt || w.baseline) return;
    const st = STEP[w.step], p = pendKeys.get(w.id); if (!st || !p) return;
    const age = now - w.startedAt;
    [[1, st.t1, ROLE[st.l1], st.l1Text], [2, st.t2, 'CEO', st.l2Text]].forEach(([lvl, t, rcpt, txt]) => {
      if (!t || age < sec(t)) return;
      const id = `${w.id}:${w.cycle||1}:L${lvl}`;
      if (D.escalations.some(e => e.id === id)) return;
      const rec = { id, key:w.id, cycle:w.cycle||1, level:lvl, step:w.step, entityId:w.entityId, title:`${st.no}. ${st.title}`, label:p.label, detail:st.what,
        href:p.href, ownerUserId:p.ownerUserId||null, ownerRole:st.owner, recipient:rcpt, ladder:txt, sla:st.sla,
        startedAt:new Date(w.startedAt).toISOString(), at:new Date(w.startedAt + sec(t)).toISOString(), status:'open', resolvedAt:null, readBy:{} };
      D.escalations.unshift(rec); fresh.push(rec); changed = true;
    });
  });
  if (changed) { OP.emit('data', { type:'escalation' }); OP._renderAlerts(); }
  fresh.forEach(e => { if (OP.isRecipient(e.level) || isMine(e)) OP.toast(isMine(e) && !OP.isRecipient(e.level) ? `Your task was escalated (L${e.level} → ${e.recipient}): ${e.title} · ${e.label}` :`${e.level === 2 ? 'L2 escalation → CEO' : 'L1 escalation → ' + e.recipient}: ${e.title} · ${e.label}`, e.level === 2 ? 'error' : 'success'); });
};

/* ---------- visibility & read state ----------
   Amber (L1) and red (L2) buttons exist only for that level's recipients:
     L1 recipients: Head of Sales, Head of Finance, Head of Commercial, Head of Ops, CEO (margin check)
     L2 recipient : CEO
   Recipients see every escalation of their level there. Everyone else gets
   escalations on their own tasks through the bell, mixed with notifications. */
const L1_RECIPIENTS = ['hos','hof','hoc','hoo','ceo'], L2_RECIPIENTS = ['ceo'];
OP.isRecipient = (level) => (level === 2 ? L2_RECIPIENTS : L1_RECIPIENTS).includes(OP.persona()?.id);
OP.isEscalationRecipient = () => OP.isRecipient(1) || OP.isRecipient(2);
const isMine = (e) => { const me = OP.me(); return !!me && !OP.isCustomer?.() && e.ownerUserId === me.id; };
OP.canSeeEscalation = (e) => OP.isRecipient(e.level) || isMine(e);
OP.escalationsFor = (level) => OP.isRecipient(level) ? (D.escalations||[]).filter(e => e.level === level) : [];
OP.myEscalations = () => (D.escalations||[]).filter(isMine);
const pid = () => OP.persona()?.id || 'me';
const isRead = e => !!(e.readBy && e.readBy[pid()]);
const setRead = (e, v) => { e.readBy = Object.assign({}, e.readBy); if (v) e.readBy[pid()] = true; else delete e.readBy[pid()]; };

/* ---------- topbar: Bell · L1 (amber) · L2 (red) in one component ---------- */
const ago = iso => { const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000)); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s/60)}m ${s%60}s ago` : OP.fmt.dateTime(iso); };
OP._renderAlerts = () => {
  const wrap = OP.qs('#tb-alerts'); if (!wrap) return;
  const showEsc = !OP.isCustomer?.();
  wrap.hidden = !showEsc;   // the customer persona sees no internal notifications or escalations
  [['#tb-l1',1],['#tb-l2',2]].forEach(([sel, lvl]) => { const b = OP.qs(sel); if (!b) return; b.hidden = !showEsc || !OP.isRecipient(lvl); b.querySelector('.b-dot')?.remove(); const n = OP.escalationsFor(lvl).filter(e => !isRead(e)).length; if (n) b.append(OP.h(`<span class="b-dot">${n}</span>`)); });
  OP._renderBell();
};
OP._openEscalations = (level, anchor) => {
  const existing = OP.qs('.esc-panel'); if (existing) { const same = existing.dataset.level === String(level); existing.remove(); if (same) return; }
  OP.qsa('.notif-panel').forEach(x => x.remove());
  const st = { filter: 'open' };
  const p = OP.h(`<div class="notif-panel esc-panel esc-l${level}" data-level="${level}" role="dialog" aria-label="Level ${level} escalations"></div>`);
  const draw = () => {
    const all = OP.escalationsFor(level);
    const list = all.filter(e => st.filter === 'all' ? true : st.filter === 'unread' ? !isRead(e) : e.status === 'open');
    const unread = all.filter(e => !isRead(e)).length;
    p.innerHTML = `<div class="np-head"><span>${level === 1 ? 'L1 escalations' : 'L2 escalations · CEO'}</span><button class="link" data-all>Mark all read</button></div>
      <div class="esc-sub">Every ${level === 1 ? 'L1' : 'L2'} escalation, kept apart from normal notifications. Demo timings: 1–3 min.</div>
      <div class="esc-tabs">${[['open','Open'],['unread',`Unread (${unread})`],['all','All']].map(([k,l]) => `<button data-f="${k}" class="${st.filter===k?'on':''}">${l}</button>`).join('')}</div>
      ${list.length ? list.map(e => `<div class="notif-item esc-item ${isRead(e)?'':'unread'}" data-id="${OP.esc(e.id)}">
        <span class="esc-ic l${e.level}">${OP.icon(e.level===2?'alert':'clock',14,2)}</span>
        <div class="esc-body"><div class="esc-top"><b>${OP.esc(e.title)}</b>${e.status==='resolved'?OP.chip('Resolved','green'):OP.chip(e.level===2?'L2':'L1', e.level===2?'red':'gold')}</div>
          <div>${OP.esc(e.label)}</div>
          <div class="n-time">Owner: ${OP.esc(OP.user(e.ownerUserId)?.name || e.ownerRole)} · SLA ${OP.esc(e.sla)} · Rule: ${OP.esc(e.ladder||e.recipient)}</div>
          <div class="n-time">${e.status==='resolved' ? 'Resolved ' + ago(e.resolvedAt) : 'Breached ' + ago(e.at)} · ${OP.esc(e.detail)}</div></div>
        <button class="esc-toggle" data-toggle="${OP.esc(e.id)}" title="${isRead(e)?'Mark as unread':'Mark as read'}" aria-label="${isRead(e)?'Mark as unread':'Mark as read'}">${isRead(e)?OP.icon('mail',15):OP.icon('check',15,2.2)}</button>
      </div>`).join('') : `<div class="empty">${st.filter==='open' ? 'No open escalations.' : 'Nothing here.'}</div>`}`;
    p.querySelector('[data-all]').onclick = (ev) => { ev.stopPropagation(); all.forEach(e => setRead(e, true)); OP.emit('data',{type:'escalation'}); OP._renderAlerts(); draw(); };
    OP.qsa('[data-f]', p).forEach(b => b.onclick = (ev) => { ev.stopPropagation(); st.filter = b.dataset.f; draw(); });
    OP.qsa('[data-toggle]', p).forEach(b => b.onclick = (ev) => { ev.stopPropagation(); const e = D.escalations.find(x => x.id === b.dataset.toggle); setRead(e, !isRead(e)); OP.emit('data',{type:'escalation'}); OP._renderAlerts(); draw(); });
    OP.qsa('.esc-item', p).forEach(el => el.onclick = () => { const e = D.escalations.find(x => x.id === el.dataset.id); setRead(e, true); OP.emit('data',{type:'escalation'}); p.remove(); OP._renderAlerts(); if (e.href) OP.go(e.href); });
  };
  draw(); document.body.append(p);
  p._redraw = draw;
  setTimeout(() => document.addEventListener('click', function off(ev){ if (!p.contains(ev.target) && !ev.target.closest('#tb-alerts')) { p.remove(); document.removeEventListener('click', off); } }), 0);
};

/* ---------- bell: normal notifications + escalations on my own tasks ---------- */
OP._renderBell = () => {
  const b = OP.qs('#tb-bell'); if (!b) return;
  const n = (D.notifications||[]).filter(x => x.unread).length + OP.myEscalations().filter(e => !isRead(e)).length;
  b.querySelector('.b-dot')?.remove();
  if (n) b.append(OP.h(`<span class="b-dot">${n}</span>`));
};
OP._openNotifs = () => {
  const open = OP.qs('.notif-panel:not(.esc-panel)'); if (open) { open.remove(); return; }
  OP.qs('.esc-panel')?.remove();
  const p = OP.h(`<div class="notif-panel" role="dialog" aria-label="Notifications"></div>`);
  const draw = () => {
    const notes = (D.notifications||[]).map(n => ({ kind:'n', at: new Date(n.at), unread: !!n.unread, ref:n }));
    const escs = OP.myEscalations().map(e => ({ kind:'e', at: new Date(e.at), unread: !isRead(e), ref:e }));
    const items = [...escs, ...notes].sort((a, b) => b.at - a.at);
    p.innerHTML = `<div class="np-head"><span>Notifications</span><button class="link" data-all>Mark all read</button></div>
      ${items.length ? items.map((it, i) => it.kind === 'e' ? `<div class="notif-item esc-item ${it.unread?'unread':''}" data-i="${i}">
          <span class="esc-ic l${it.ref.level}">${OP.icon(it.ref.level===2?'alert':'clock',14,2)}</span>
          <div class="esc-body"><div class="esc-top"><b>Your task was escalated</b>${it.ref.status==='resolved'?OP.chip('Resolved','green'):OP.chip('L'+it.ref.level+' → '+it.ref.recipient, it.ref.level===2?'red':'gold')}</div>
            <div>${OP.esc(it.ref.title)} · ${OP.esc(it.ref.label)}</div>
            <div class="n-time">SLA ${OP.esc(it.ref.sla)} · ${it.ref.status==='resolved' ? 'resolved ' + ago(it.ref.resolvedAt) : 'breached ' + ago(it.ref.at)} · ${OP.esc(it.ref.detail)}</div></div>
          <button class="esc-toggle" data-t="${i}" title="${it.unread?'Mark as read':'Mark as unread'}" aria-label="${it.unread?'Mark as read':'Mark as unread'}">${it.unread?OP.icon('check',15,2.2):OP.icon('mail',15)}</button></div>`
        : `<div class="notif-item ${it.unread?'unread':''}" data-i="${i}">${it.unread?'<span class="dot" style="background:var(--lime-hover);margin-top:6px"></span>':'<span class="dot"></span>'}<div class="esc-body"><div>${OP.esc(it.ref.text)}</div><div class="n-time">${OP.fmt.dateTime(it.ref.at)}</div></div>
          <button class="esc-toggle" data-t="${i}" title="${it.unread?'Mark as read':'Mark as unread'}" aria-label="${it.unread?'Mark as read':'Mark as unread'}">${it.unread?OP.icon('check',15,2.2):OP.icon('mail',15)}</button></div>`).join('')
        : '<div class="empty">You\'re all caught up.</div>'}`;
    const mark = (it, v) => { if (it.kind === 'e') setRead(it.ref, v); else it.ref.unread = !v; };
    p.querySelector('[data-all]').onclick = (ev) => { ev.stopPropagation(); items.forEach(it => mark(it, true)); OP.emit('data',{type:'escalation'}); OP._renderAlerts(); draw(); };
    OP.qsa('[data-t]', p).forEach(b => b.onclick = (ev) => { ev.stopPropagation(); const it = items[+b.dataset.t]; mark(it, it.unread); OP.emit('data',{type:'escalation'}); OP._renderAlerts(); draw(); });
    OP.qsa('.notif-item', p).forEach(el => el.onclick = () => { const it = items[+el.dataset.i]; mark(it, true); OP.emit('data',{type:'escalation'}); p.remove(); OP._renderAlerts(); const href = it.ref.href; if (href) OP.go(href); });
  };
  draw(); document.body.append(p); p._redraw = draw;
  setTimeout(() => document.addEventListener('click', function off(ev){ if (!p.contains(ev.target) && !ev.target.closest('#tb-alerts')) { p.remove(); document.removeEventListener('click', off); } }), 0);
};

OP.startEscalations = async () => {
  OP.qs('#tb-l1').onclick = (e) => { e.stopPropagation(); OP._openEscalations(1); };
  OP.qs('#tb-l2').onclick = (e) => { e.stopPropagation(); OP._openEscalations(2); };
  OP.on('persona', () => { OP.qs('.esc-panel')?.remove(); OP._renderAlerts(); });
  OP.on('data', (ev) => { if (ev && ev.type === 'escalation') return; OP._renderAlerts(); clearTimeout(OP._escDeb); OP._escDeb = setTimeout(OP.escalationTick, 400); });
  try { await OP.sync?.whenReady; } catch (e) {}
  ready = true; OP.escalationTick(); OP._renderAlerts();
  clearInterval(timer); timer = setInterval(() => { OP.escalationTick(); OP.qsa('.notif-panel').forEach(p => p._redraw && p._redraw()); }, 5000);
};
})();
