/* ==========================================================================
   Customer surveys — one survey per shipment, sent when it is Delivered
   Production design (zero added cost):
     · Email: Postmark template from a generic sender, To the deal's primary
       contact, CC the Sales Executive who owns the deal and the Customer
       Success Officer (also on both reminders).
     · Form: OnePort's own survey page (#survey--<token>); the token in the email
       link identifies the shipment, so only Full Name and the answers are asked.
     · Responses save straight to the Backoffice; .xlsx export with fixed columns.
     · NDPA: privacy line on the page, "Stop feedback requests" + Privacy Policy
       links in every email, responses deleted after 24 months.
   In this prototype sending and answering are simulated; responses are kept
   in D.surveyResponses (shared data) and can be downloaded as a real .xlsx file.
   Spec: docs/customer-surveys-spec.md
   Rules: trigger once per shipment — Delivered again never re-sends unless the
   first send failed; reminder 1 at day 3, reminder 2 at day 7, closes on day 8.
   ========================================================================== */
(function(){
const D = OP.data, esc = OP.esc, DAY = 864e5;
D.surveyResponses = D.surveyResponses || [];

const CFG = {
  from: 'OnePort 365 <admin@oneport365.com>',        // generic sender — exact address to confirm
  remindDays: 3, remind2Days: 7, closeDays: 8,
  csoUserId: null,                                   // Customer Success Officer — no person in the demo data
  form: 'OnePort 365 survey page',
  privacyUrl: null,                                  // OnePort's published privacy policy — URL to confirm
  retentionMonths: 24,                               // responses are deleted 24 months after they're submitted
};
/* NDPA: a contact can stop feedback requests from the link in any survey email */
const optedOut = k => !!(k && k.surveyOptOut);
const privacyLink = () => CFG.privacyUrl || OP.link('survey', 'privacy');
const stopLink = s => OP.link('survey', 'stop', tokenFor(s));
/* survey questions exactly as supplied (Microsoft Forms) */
const Q_OVERALL = 'Overall, how satisfied are you with your recent shipment experience with OnePort 365?';
const Q_ASPECTS = 'How would you rate OnePort 365 on different service aspects?';
const ASPECTS = ['Timeliness of Service', 'Issue Resolution', 'Cargo Safety'];
const SCALE = ['Not Satisfied', 'Neutral', 'Satisfied', 'Extremely satisfied'];
const Q_COMMENTS = 'Any General Comments?';
/* the Forms-linked Excel workbook's columns */
const COLS = ['ID', 'Start time', 'Completion time', 'Email', 'Name', 'Customer name', 'Shipment reference', Q_OVERALL, ...ASPECTS.map(a => `${Q_ASPECTS}.${a}`), Q_COMMENTS];

const now = () => new Date();
/* prototype timing: the customer answers by itself within 1 minute; reminder 1 at 30 s and reminder 2 at 45 s if still unanswered
   (stand-ins for day 3 and day 7; in the demo the survey is always answered before it would close on "day 8") */
const DEMO = { minMs: 8000, maxMs: 60000, remindMs: 30000, remind2Ms: 45000 };
const rerender = () => setTimeout(() => { if (OP.current && OP.current.mod === 'shipments' && !document.querySelector('.op-overlay,.op-drawer-wrap')) OP.refresh(); }, 0);
const toD = v => v ? (v instanceof Date ? v : new Date(v)) : null;
const dLong = v => { const d = toD(v); return d && !isNaN(d) ? d.toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' }) : '—'; };
const dTime = v => { const d = toD(v); return d && !isNaN(d) ? `${dLong(d)}, ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}` : '—'; };
const xlTime = v => { const d = toD(v); if (!d) return ''; const p = n => String(n).padStart(2,'0'); return `${d.getMonth()+1}/${d.getDate()}/${d.getFullYear()} ${d.getHours()}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
const msgId = () => 'pm-' + Math.random().toString(16).slice(2, 10) + '-' + Math.random().toString(16).slice(2, 6);
const firstName = n => String(n || '').split(/\s+/)[0] || 'there';
const place = v => String(v || '').split(/[,(]/)[0].trim();

function contactFor(s){
  const q = s.quoteId && OP.quote && OP.quote(s.quoteId), r = (q && OP.rfq(q.rfqId)) || (s.rfqId && OP.rfq(s.rfqId));
  const deal = (s.dealId && OP.deal(s.dealId)) || (q && q.dealId && OP.deal(q.dealId)) || (r && r.dealId && OP.deal(r.dealId)) || null;
  // the deal's primary contact; with no deal linked, the shipment's booking contact (same rule as Shipment Details)
  const k = (deal && deal.contactId && OP.contact(deal.contactId)) || (D.contacts || []).find(c => c.companyId === s.companyId) || null;
  return { deal, k };
}
/* CC: the Sales Executive who owns the deal (no deal: the customer's account owner) + the Customer Success Officer */
function ccList(s){
  const { deal } = contactFor(s), co = s.companyId && OP.company && OP.company(s.companyId);
  const se = OP.user((deal && deal.ownerId) || (co && co.ownerId)), cso = CFG.csoUserId && OP.user(CFG.csoUserId);
  return [ { role: deal ? 'Sales Executive' : 'Account owner', name: se ? se.name : '', email: se && se.email || '' },
           { role:'Customer Success Officer', name: cso ? cso.name : '', email: cso && cso.email || '' } ];
}
const ccText = s => ccList(s).map(c => c.name ? `${c.name} (${c.role})` : c.role).join(', ');
function log(s, text){ (s.survey.log ||= []).push({ at: now(), by: (OP.me() || {}).name || 'System', text }); }

/* ---------- trigger (status → Delivered) ---------- */
function onDelivered(s, retry){
  if (s.survey && s.survey.sentAt){                       // trigger once: a survey already went out
    log(s, `Delivered again — survey already sent on ${dLong(s.survey.sentAt)}, not sent again`);
    return false;
  }
  const { deal, k } = contactFor(s);
  s.survey = Object.assign(s.survey || { id: 'SV-' + s.id, log: [] }, { attempts: (s.survey && s.survey.attempts) || [] });
  if (!k || !k.email){
    const why = !k ? (deal ? `deal ${deal.id} has no primary contact` : `${s.customer} has no contact on record`) : `${k.name} has no email address`;
    Object.assign(s.survey, { status:'Not sent', reason: why });
    s.survey.attempts.push({ at: now(), ok:false, error: why });
    log(s, `Survey not sent: ${why}. It sends the next time the shipment is set to Delivered.`);
    OP.notify({ text:`Survey for ${s.id} (${s.customer}) was not sent — ${why}. For ${ccText(s)}.`, href: OP.link('shipments', s.id) });
    return false;
  }
  if (optedOut(k)){
    const why = `${k.name} asked not to receive feedback requests (${dLong(k.surveyOptOut.at)})`;
    Object.assign(s.survey, { status:'Not sent', reason: why, optOut: true });
    s.survey.attempts.push({ at: now(), ok:false, error: why, optOut: true });
    log(s, `Survey not sent: ${why}.`);
    return false;
  }
  const at = now(), id = msgId();
  Object.assign(s.survey, { status:'Sent', reason:null, contactId:k.id, to:{ name:k.name, email:k.email }, cc: ccList(s), from: CFG.from,
    token: newToken(), sentAt: at, messageId: id, remindAt: new Date(at.getTime() + CFG.remindDays * DAY), remind2At: new Date(at.getTime() + CFG.remind2Days * DAY), closesAt: new Date(at.getTime() + CFG.closeDays * DAY),
    remindedAt:null, reminded2At:null, closedAt:null, respondedAt:null, responseId:null, dealId: deal ? deal.id : null,
    autoAt: new Date(at.getTime() + DEMO.minMs + Math.random() * (DEMO.maxMs - DEMO.minMs)) });   // prototype: when the simulated customer answers
  s.survey.attempts.push({ at, ok:true, messageId:id });
  log(s, `${retry ? 'Retry: s' : 'S'}urvey email sent to ${k.name} <${k.email}> · CC ${ccText(s)} · Postmark message ${id}`);
  OP.toast(`Survey sent to ${k.name} (${s.customer})`);
  return true;
}

/* ---------- reminder / close ---------- */
function remind(s){
  const v = s.survey; if (!v || v.status !== 'Sent') return;
  v.status = 'Reminded'; v.remindedAt = now();
  log(s, `Reminder 1 sent to ${v.to.name} <${v.to.email}> · CC ${ccText(s)} · Postmark message ${msgId()}`);
}
function remind2(s){
  const v = s.survey; if (!v || v.status !== 'Reminded' || v.reminded2At) return;
  v.reminded2At = now();
  log(s, `Reminder 2 sent to ${v.to.name} <${v.to.email}> · CC ${ccText(s)} · Postmark message ${msgId()}`);
}
function close(s){
  const v = s.survey; if (!v || !['Sent','Reminded'].includes(v.status)) return;
  v.status = 'Closed'; v.closedAt = now();
  log(s, 'Survey closed with no response');
}
/* Production rule: reminder 1 at day 3, reminder 2 at day 7, close on day 8 with no response.
   Prototype: reminder 1 at +30 s, reminder 2 at +45 s, simulated customer answer at a random time up to +60 s. */
function tick(){
  let changed = false; const t = Date.now();
  (D.shipments || []).forEach(s => { const v = s.survey;
    if (v && v.status === 'Not sent' && ['Delivered','Completed'].includes(s.status)){ const { k } = contactFor(s); if (k && k.email && !optedOut(k)){ v.retry = true; onDelivered(s, true); changed = true; } return; }
    if (!v || !v.sentAt || v.respondedAt || !['Sent','Reminded'].includes(v.status) || v.optedOutAt) return;
    const sent = toD(v.sentAt).getTime(), auto = v.autoAt ? toD(v.autoAt).getTime() : sent + DEMO.maxMs;
    if (v.status === 'Sent' && t >= sent + DEMO.remindMs && auto > sent + DEMO.remindMs){ remind(s); changed = true; }
    if (v.status === 'Reminded' && !v.reminded2At && t >= sent + DEMO.remind2Ms && auto > sent + DEMO.remind2Ms){ remind2(s); changed = true; }
    const answering = v.openedAt && t - toD(v.openedAt).getTime() < 10 * 60000;   /* prototype: a real person has the survey page open, so don't auto-answer */
    if (!answering && t >= Math.min(auto, sent + DEMO.maxMs)){ autoRespond(s); changed = true; } });
  /* retention: a response is deleted 24 months after it was submitted */
  const cut = new Date(t); cut.setMonth(cut.getMonth() - CFG.retentionMonths);
  (D.surveyResponses || []).filter(r => toD(r.completionTime) < cut).forEach(r => {
    D.surveyResponses.splice(D.surveyResponses.indexOf(r), 1);
    const s = OP.shipment(r.shipmentId); if (s && s.survey){ s.survey.responseId = null; s.survey.responseDeletedAt = now(); log(s, `Response ${r.id} deleted: ${CFG.retentionMonths}-month retention period ended`); }
    changed = true;
  });
  if (changed){ OP.queueSave && OP.queueSave(); OP.emit('data', { type:'shipment' }); rerender(); }
}
/* the simulated customer: random but consistent answers */
const COMMENTS = {
  low: ['Updates were late and we had to chase for information.', 'Clearance took longer than expected.', 'Communication needs to improve.'],
  mid: ['Service was okay, but updates could be more proactive.', 'Delivery was fine; documentation took a while.', 'Generally fine, a few delays along the way.'],
  high: ['Smooth process from booking to delivery.', 'Great communication throughout.', 'Very satisfied — cargo arrived safely and on time.'],
};
function autoRespond(s){
  const v = s.survey; if (!v || v.respondedAt) return;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const overall = pick([2, 3, 3, 4, 4, 4, 5, 5, 5, 1]);
  const band = overall <= 2 ? 0 : overall === 3 ? 1 : overall === 4 ? 2 : 3;
  const aspects = {}; ASPECTS.forEach(a => { aspects[a] = SCALE[Math.max(0, Math.min(3, band + pick([-1, 0, 0, 1])))]; });
  const started = new Date(Date.now() - (60 + Math.random() * 120) * 1000);
  record(s, { overall, aspects, comments: pick(COMMENTS[overall <= 2 ? 'low' : overall === 3 ? 'mid' : 'high']) }, started, true);
}

/* ---------- emails (approved copy) ---------- */
function emailHtml(s, kind){
  const v = s.survey, name = firstName(v.to && v.to.name), del = dLong(s.actualDeliveryDate || v.sentAt);
  const btn = `<a class="sv-mail-btn" href="${surveyLink(s)}">Take the survey</a>`;
  const sign = `<p>Customer Success Team<br>OnePort 365</p>
    <p class="sv-mail-foot">You're receiving this because OnePort 365 handled your shipment. <a href="${stopLink(s)}">Stop feedback requests</a> · <a href="${privacyLink()}">Privacy Policy</a></p>`;
  const body = kind === 'reminder2'
    ? `<p>Hi ${esc(name)},</p><p>We're always looking for ways to make your shipments smoother, and your experience with shipment ${esc(s.id)}, delivered on ${esc(del)}, is the best guide we have.</p><p>If you can spare a few minutes, we'd really appreciate hearing what went well and what we could do better.</p>${btn}<p>The survey is open until ${esc(dLong(v.closesAt))}.</p><p>Thank you for helping us improve.</p>${sign}`
    : kind === 'reminder'
    ? `<p>Hi ${esc(name)},</p><p>A few days ago we asked how we did on shipment ${esc(s.id)}, delivered on ${esc(del)}. If you have a few minutes, we'd still love to hear from you.</p>${btn}<p>The survey closes on ${esc(dLong(v.closesAt))}.</p>${sign}`
    : `<p>Hi ${esc(name)},</p><p>Your shipment ${esc(s.id)} (${esc(place(s.origin || s.pol))} → ${esc(place(s.destination || s.pod))}) was delivered on ${esc(del)}.</p><p>We'd value your feedback on how we handled it. It only takes a few minutes.</p>${btn}<p>Your answers go straight to our Customer Success and Operations teams and help us serve you better.</p><p>Thank you for choosing OnePort 365.</p>${sign}`;
  const subject = kind === 'reminder2' ? `Your feedback on shipment ${s.id} would mean a lot` : kind === 'reminder' ? `Reminder: your feedback on shipment ${s.id}` : `How did we do on shipment ${s.id}?`;
  return { subject, body };
}
function openEmail(s, kind){
  const v = s.survey, e = emailHtml(s, kind);
  const row = (k, val) => `<div class="sv-mh"><span>${k}</span><div>${val}</div></div>`;
  OP.modal({ title: kind === 'reminder' ? 'Reminder email' : 'Survey email', sub:`Sent through Postmark · ${dTime(kind === 'reminder' ? v.remindedAt : v.sentAt)}`, size:'wide',
    body:`<div class="sv-mail">
      ${row('From', esc(v.from || CFG.from))}
      ${row('To', `${esc(v.to.name)} &lt;${esc(v.to.email)}&gt;`)}
      ${row('CC', esc((v.cc || ccList(s)).map(c => c.name ? `${c.name} (${c.role})` : c.role).join(', ')))}
      ${row('Subject', `<b>${esc(e.subject)}</b>`)}
      <div class="sv-mail-body">${e.body}</div>
      <p class="xs muted">The button opens the OnePort survey page for this shipment. "Stop feedback requests" opens a page where the contact confirms they don't want survey emails.</p>
    </div>`, actions:[{ label:'Close' }] });
}

/* ---------- the Microsoft Form (simulated customer response) ---------- */
function openForm(s){
  const v = s.survey;
  if (!v || !['Sent','Reminded'].includes(v.status)) return OP.toast(v && v.status === 'Responded' ? 'This survey has already been answered' : v && v.status === 'Closed' ? 'This survey is closed' : 'No open survey for this shipment', 'error');
  const st = { fullName:'', overall:null, aspects:{}, comments:'' }, started = now();
  const body = () => `<div class="sv-form">
    <div class="sv-q"><div class="sv-qt">1. Customer name</div><div class="sv-pre">${esc(s.customer)}<em>Pre-filled</em></div></div>
    <div class="sv-q"><div class="sv-qt">2. Shipment reference</div><div class="sv-pre">${esc(s.id)}<em>Pre-filled</em></div></div>
    <div class="sv-q"><div class="sv-qt">3. ${esc(Q_OVERALL)} <span class="req">*</span></div>
      <div class="sv-rate" role="radiogroup" aria-label="Overall satisfaction">${[1,2,3,4,5].map(n => `<label><span>${n}</span><input type="radio" name="sv-o" value="${n}" ${st.overall === n ? 'checked' : ''}></label>`).join('')}</div></div>
    <div class="sv-q"><div class="sv-qt">4. ${esc(Q_ASPECTS)} <span class="req">*</span></div>
      <div class="table-wrap"><table class="sv-lik"><thead><tr><th></th>${SCALE.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${ASPECTS.map((a, i) => `<tr><td>${esc(a)}</td>${SCALE.map(c => `<td><input type="radio" name="sv-a${i}" value="${esc(c)}" aria-label="${esc(a)}: ${esc(c)}" ${st.aspects[a] === c ? 'checked' : ''}></td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    <div class="sv-q"><div class="sv-qt">5. ${esc(Q_COMMENTS)} <span class="req">*</span></div>
      <textarea class="textarea" id="sv-c" rows="3" placeholder="Enter your answer">${esc(st.comments)}</textarea></div>
  </div>`;
  OP.modal({ title:'Shipment survey', sub:`Simulated customer response · as ${v.to.name} (${s.customer}) in Microsoft Forms`, size:'wide', body: body(),
    onOpen(root){
      root.addEventListener('change', e => {
        if (e.target.name === 'sv-o') st.overall = +e.target.value;
        const m = /^sv-a(\d)$/.exec(e.target.name || ''); if (m) st.aspects[ASPECTS[+m[1]]] = e.target.value;
      });
    },
    actions:[{ label:'Cancel' }, { label:'Submit', kind:'primary', onClick:(closeM, root) => {
      st.comments = root.querySelector('#sv-c').value.trim();
      if (!st.overall || ASPECTS.some(a => !st.aspects[a]) || !st.comments) return OP.toast('Answer every required question', 'error');
      closeM(); record(s, st, started);
    } }] });
}
function record(s, st, started, auto){
  const v = s.survey, at = now();
  if (v.respondedAt || D.surveyResponses.some(r => r.shipmentId === s.id)) return;   // one response per shipment
  const id = (D.surveyResponses.reduce((m, r) => Math.max(m, +r.n || 0), 0) || 0) + 1;
  const row = { id: 'SR-' + s.id, n: id, startTime: started, completionTime: at, email: v.to.email, name: st.fullName || v.to.name, shipmentId: s.id, customer: s.customer,
    overall: st.overall, aspects: { ...st.aspects }, comments: st.comments };
  D.surveyResponses.push(row);
  Object.assign(v, { status:'Responded', respondedAt: at, responseId: row.id });
  s.surveyResponse = { at, id: row.id, overall: st.overall };
  log(s, `Response received (${row.id}) and saved to the survey workbook`);
  log(s, `Response notification emailed to ${ccText(s)} · Postmark message ${msgId()}`);
  OP.notify({ text:`Survey filled: ${s.id} (${s.customer}) · overall ${st.overall}/5. For ${ccText(s)}.`, href: OP.link('shipments', s.id) });
  OP.queueSave && OP.queueSave(); OP.emit('data', { type:'shipment', id: s.id });
  if (!auto) OP.toast(`Response from ${row.name} recorded`);
  rerender();
}
function openResponse(s){
  const r = D.surveyResponses.find(x => x.id === (s.survey && s.survey.responseId)); if (!r) return;
  OP.modal({ title:`Survey response · ${r.id}`, sub:`${r.name} · ${s.customer} · ${dTime(r.completionTime)}`, size:'wide',
    body:`<div class="sv-ans">
      <div class="sv-ans-q">Full name</div><div class="sv-ans-a">${esc(r.name)}</div>
      <div class="sv-ans-q">Customer name</div><div class="sv-ans-a">${esc(r.customer)}</div>
      <div class="sv-ans-q">Shipment reference</div><div class="sv-ans-a">${esc(r.shipmentId)}</div>
      <div class="sv-ans-q">${esc(Q_OVERALL)}</div><div class="sv-ans-a"><b>${r.overall}</b> / 5</div>
      <div class="sv-ans-q">${esc(Q_ASPECTS)}</div><div class="sv-ans-a">${ASPECTS.map(a => `<div class="sv-ans-row"><span>${esc(a)}</span><b>${esc(r.aspects[a] || '—')}</b></div>`).join('')}</div>
      <div class="sv-ans-q">${esc(Q_COMMENTS)}</div><div class="sv-ans-a">${esc(r.comments)}</div></div>`,
    actions:[{ label:'Open survey workbook', onClick:(c) => { c(); openSheet(r.id); } }, { label:'Close', kind:'primary' }] });
}

/* ---------- shipment card ---------- */
const CHIP = { Sent:'chip-grey', Reminded:'chip-gold', Responded:'chip-green', Closed:'chip-grey', 'Not sent':'chip-red' };
function card(s){
  const v = s.survey;
  if (!v) return '';   // the card appears once the shipment is Delivered and a survey exists
  const ev = [];
  (v.attempts || []).forEach((x, i) => { if (!x.ok) ev.push({ k:'bad', label:'Not sent', at:x.at, why:i }); });
  if (v.sentAt) ev.push({ k:'sent', label:'Sent', at:v.sentAt, link: !v.respondedAt && v.status !== 'Closed' });
  if (v.remindedAt) ev.push({ k:'warn', label: v.reminded2At ? 'Reminded (1)' : 'Reminded', at:v.remindedAt });
  if (v.reminded2At) ev.push({ k:'warn', label:'Reminded (2)', at:v.reminded2At });
  if (v.respondedAt) ev.push({ k:'ok', label: v.responseDeletedAt ? 'Responded (deleted after 24 months)' : 'Responded', at:v.respondedAt, view: !!v.responseId });
  if (v.optedOutAt) ev.push({ k:'sent', label:'Opted out of feedback requests', at:v.optedOutAt });
  if (v.closedAt) ev.push({ k:'sent', label:'Closed', at:v.closedAt });
  ev.sort((x, y) => toD(x.at) - toD(y.at));
  return `<div class="card card-pad sv-card">
    <div class="card-title" style="margin:0">Customer survey</div>
    <ol class="sv-tl">${ev.map(e => `<li class="sv-tl-${e.k}">
      <span class="sv-tl-dot"></span><div class="sv-tl-body"><b>${e.label}${e.why != null ? ` <button class="sv-why" data-sv="why" data-id="${esc(s.id)}" data-i="${e.why}" aria-label="Why wasn't it sent?" title="Why wasn't it sent?">${OP.icon('info', 14)}</button>` : ''}</b><span>${esc(dTime(e.at))}</span></div>
      ${e.view ? `<button class="btn btn-ghost btn-xs sv-tl-view" data-sv="response" data-id="${esc(s.id)}">View</button>` : ''}${e.link ? `<a class="btn btn-ghost btn-xs sv-tl-view" href="${surveyLink(s)}" title="Open the page the customer sees">Survey link</a>` : ''}</li>`).join('')}</ol>
  </div>`;
}

function openWhy(s, i){
  const v = s.survey, x = (v.attempts || [])[i]; if (!x) return;
  const { deal, k } = contactFor(s);
  const fixed = v.sentAt && toD(v.sentAt) > toD(x.at);
  if (x.optOut) return OP.modal({ title:"Why the survey wasn't sent", sub:`${s.id} · ${s.customer} · ${dTime(x.at)}`,
    body:`<div class="sv-whybox"><div class="sv-why-r"><span>Reason</span><p>${esc(x.error.charAt(0).toUpperCase() + x.error.slice(1))}.</p></div>
      <div class="sv-why-r"><span>What this means</span><p>They used "Stop feedback requests" in an earlier survey email, so OnePort 365 doesn't send them surveys. This is their choice under the Nigeria Data Protection Act.</p></div></div>`,
    actions:[{ label:'Close' }] });
  const fix = !k ? `Add a contact with an email address for ${s.customer}${deal ? ` and set them as the primary contact on deal ${deal.id}` : ''}.`
    : !k.email ? `Add an email address for ${k.name} in CRM.` : `${k.name} now has an email address on record.`;
  OP.modal({ title:"Why the survey wasn't sent", sub:`${s.id} · ${s.customer} · ${dTime(x.at)}`,
    body:`<div class="sv-whybox">
      <div class="sv-why-r"><span>Reason</span><p>${esc(x.error.charAt(0).toUpperCase() + x.error.slice(1))}.</p></div>
      <div class="sv-why-r"><span>Who it goes to</span><p>The deal's primary contact. If the shipment has no deal, its booking contact.</p></div>
      <div class="sv-why-r"><span>${fixed ? 'What happened next' : 'How to fix it'}</span><p>${fixed ? `Fixed — the survey was sent on ${esc(dTime(v.sentAt))}${v.to ? ` to ${esc(v.to.name)} (${esc(v.to.email)})` : ''}.` : `${esc(fix)} The survey then sends automatically — no need to change the shipment status.`}</p></div>
    </div>`,
    actions:[{ label:'Close' }, ...(s.companyId && !fixed ? [{ label:`Open ${s.customer} in CRM`, kind:'primary', onClick:(c) => { c(); location.hash = OP.link('crm', 'company', s.companyId); } }] : [])] });
}

/* ---------- survey workbook (spreadsheet) ---------- */
function rowsAoa(){
  return [COLS, ...D.surveyResponses.map(r => [r.n, xlTime(r.startTime), xlTime(r.completionTime), r.email, r.name, r.customer, r.shipmentId, r.overall, ...ASPECTS.map(a => r.aspects[a] || ''), r.comments])];
}
const colName = i => { let s = ''; i++; while (i){ const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
function openSheet(focusId){
  const aoa = rowsAoa();
  const short = h => h.startsWith(Q_ASPECTS + '.') ? h.slice(Q_ASPECTS.length + 1) : h;
  OP.drawer({ eyebrow:'Customer surveys', title:'Survey responses.xlsx', width:1240,
    body:`<div class="sv-sheet-bar"><span class="sv-xl">${OP.icon('doc', 16)}</span><div><b>Survey responses.xlsx</b><div class="xs muted">Same columns as the workbook Microsoft Forms fills · ${D.surveyResponses.length} response${D.surveyResponses.length === 1 ? '' : 's'}</div></div>
        <button class="btn btn-primary btn-sm" data-sv="xlsx">${OP.icon('download', 15)}Download .xlsx</button></div>
      <div class="sv-sheet"><table><thead><tr><th class="sv-rn"></th>${aoa[0].map((_, i) => `<th>${colName(i)}</th>`).join('')}</tr></thead>
        <tbody><tr class="sv-hdr"><td class="sv-rn">1</td>${aoa[0].map(h => `<td title="${esc(h)}">${esc(short(h))}</td>`).join('')}</tr>
        ${aoa.slice(1).map((r, i) => `<tr class="${D.surveyResponses[i].id === focusId ? 'sv-focus' : ''}"><td class="sv-rn">${i + 2}</td>${r.map(c => `<td title="${esc(c)}">${esc(c)}</td>`).join('')}</tr>`).join('')}
        ${aoa.length === 1 ? `<tr><td class="sv-rn">2</td><td colspan="${aoa[0].length}" class="sv-empty">No responses yet. Simulate one from a delivered shipment's Customer survey card.</td></tr>` : ''}
        </tbody></table></div>` });
}
let xlsxLib = null;
function loadXlsx(){
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return xlsxLib ||= new Promise((res, rej) => { const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = () => res(window.XLSX); sc.onerror = () => { xlsxLib = null; rej(new Error('load')); }; document.head.append(sc); });
}
async function downloadXlsx(){
  let dl = null;
  try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch(e){ dl = null; }
  if (!dl) return OP.toast("Downloads aren't available in this view", 'error');
  let X; try { X = await loadXlsx(); } catch(e){ return OP.toast("Couldn't load the spreadsheet library — check your connection", 'error'); }
  const ws = X.utils.aoa_to_sheet(rowsAoa()); ws['!cols'] = COLS.map((h, i) => ({ wch: i === COLS.length - 1 ? 50 : i >= 6 ? 26 : 18 }));
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buf = X.write(wb, { bookType:'xlsx', type:'array' });
  try { await dl.save({ filename:'Survey responses.xlsx', data: buf }); OP.toast('Survey responses.xlsx saved'); }
  catch(e){ if (e && e.code === 'declined') return; OP.toast(e && e.code === 'rate_limited' ? 'A download is already waiting for your answer' : "The file couldn't be saved here", 'error'); }
}

/* ---------- clicks ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sv]'); if (!b) return;
  const s = b.dataset.id && OP.shipment(b.dataset.id), a = b.dataset.sv;
  const done = () => { OP.queueSave && OP.queueSave(); OP.emit('data', { type:'shipment', id: s.id }); rerender(); };
  if (a === 'email' && s) return openEmail(s, 'survey');
  if (a === 'reminder' && s) return openEmail(s, 'reminder');
  if (a === 'form' && s){ const m = b.closest('.op-overlay'); if (m && m._close) m._close(); return openForm(s); }
  if (a === 'response' && s) return openResponse(s);
  if (a === 'why' && s) return openWhy(s, +b.dataset.i);
  if (a === 'sim-remind' && s){ remind(s); done(); return OP.toast(`Reminder sent to ${s.survey.to.name}`); }
  if (a === 'sim-close' && s){ close(s); done(); return OP.toast('Survey closed with no response'); }
  if (a === 'sheet') return openSheet();
  if (a === 'xlsx') return downloadXlsx();
});


/* ---------- customer-facing survey page (#survey--<token>) ----------
   OnePort-hosted replacement for the Microsoft Form: the email's "Take the survey" opens this page.
   The token in the link identifies the shipment, so no login is needed and nothing is typed twice. */
const newToken = () => Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 10)).join('');
function tokenFor(s){
  const v = s.survey; if (!v) return null;
  if (!v.token){ v.token = newToken(); OP.queueSave && OP.queueSave(); }
  return v.token;
}
const surveyLink = s => OP.link('survey', tokenFor(s));
const byToken = t => (D.shipments || []).find(s => s.survey && s.survey.token && s.survey.token === t);

function renderSurveyPage(el, parts){
  if (parts && parts[0] === 'privacy') return privacyPage(el);
  if (parts && parts[0] === 'stop') return stopPage(el, parts[1]);
  /* #survey--preview: the customer page with a sample delivered shipment, for showing the page; nothing is saved */
  const preview = parts && parts[0] === 'preview';
  const sample = () => (D.shipments || []).find(x => x.status === 'Delivered') || (D.shipments || [])[0];
  const token = parts && parts[0], s = preview ? sample() : token && byToken(token), v = preview ? {} : s && s.survey;
  OP.setCrumbs([{ label:'Shipment feedback' }]);
  const page = OP.h('<div class="svp" role="main"></div>'); el.append(page);
  if (preview) page.classList.add('svp-is-preview');
  const shell = inner => `<header class="svp-top"><div class="svp-top-in">${OP.logo(34)}<span>Customer feedback</span></div></header>
    <div class="svp-wrap">${inner}<footer class="svp-foot">OnePort 365</footer></div>`;
  const notice = (ic, cls, t, p) => shell(`<section class="svp-card svp-note"><div class="svp-note-ic ${cls}">${OP.icon(ic, 26, 2.4)}</div><h1>${esc(t)}</h1><p>${esc(p)}</p></section>`);
  if (!s) { page.innerHTML = notice('alert', 'bad', "This survey link isn't valid", 'Check that you opened the full link from our email, or contact your OnePort 365 account manager.'); return; }
  if (v.respondedAt) { page.innerHTML = notice('check', 'ok', 'Thank you for your feedback', `We've already received your answers for shipment ${s.id}.`); return; }
  if (v.status === 'Closed') { page.innerHTML = notice('clock', 'muted', 'This survey has closed', `The survey for shipment ${s.id} closed on ${dLong(v.closedAt || v.closesAt)}.`); return; }
  if (!preview && !v.openedAt){ v.openedAt = now(); log(s, 'Customer opened the survey link'); OP.queueSave && OP.queueSave(); }
  const st = { overall:null, aspects:{}, comments:'' }, started = now();
  const del = dLong(s.actualDeliveryDate || v.sentAt);
  const q = (n, t, body, req = true) => `<div class="svp-q" data-q="${n}"><div class="svp-qt"><span class="svp-qn">${n}</span>${t}${req ? ' <span class="req">*</span>' : ''}</div>${body}<div class="svp-qerr" hidden></div></div>`;
  page.innerHTML = shell(`<section class="svp-card">
      <div class="svp-intro"><div class="svp-hello">Hello ${esc(s.customer)},</div><h1>How did we do?</h1>
        <p>Your shipment <b>${esc(s.id)}</b> (${esc(place(s.origin || s.pol))} → ${esc(place(s.destination || s.pod))}) was delivered on ${esc(del)}. We'd value your feedback on how we handled it. It only takes a few minutes.</p></div>
      <form class="svp-form" novalidate>
        ${q(1, 'Full Name', `<input class="input svp-in" id="svp-n" name="svp-n" autocomplete="name" placeholder="Enter your full name">`)}
        ${q(2, esc(Q_OVERALL), `<div class="svp-rate" role="radiogroup" aria-label="Overall satisfaction from 1 to 5">${[1,2,3,4,5].map(n => `<label><input type="radio" name="svp-o" value="${n}"><span>${n}</span></label>`).join('')}</div>`)}
        ${q(3, esc(Q_ASPECTS), `<div class="svp-asp">${ASPECTS.map((a, i) => `<div class="svp-asp-row"><div class="svp-asp-l">${esc(a)}</div>
            <div class="svp-chips" role="radiogroup" aria-label="${esc(a)}">${SCALE.map(c => `<label><input type="radio" name="svp-a${i}" value="${esc(c)}"><span>${esc(c)}</span></label>`).join('')}</div></div>`).join('')}</div>`)}
        ${q(4, esc(Q_COMMENTS), `<textarea class="textarea svp-ta" id="svp-c" rows="4" placeholder="Enter your answer"></textarea>`)}
        <div class="svp-actions"><button type="submit" class="btn btn-primary svp-submit">Submit</button></div>
        <p class="svp-privacy">OnePort 365 uses your answers to improve our service. Only our Customer Success, Operations and Sales teams see them, and we keep them for ${CFG.retentionMonths} months. Read our <a href="${privacyLink()}">Privacy Policy</a> to see how we handle your data and your rights.</p>
      </form></section>`);
  const form = page.querySelector('form');
  const setErr = (n, msg) => { const box = form.querySelector(`[data-q="${n}"]`), e = box.querySelector('.svp-qerr'); box.classList.toggle('bad', !!msg); e.hidden = !msg; e.textContent = msg || ''; };
  form.addEventListener('change', e => {
    if (e.target.name === 'svp-o'){ st.overall = +e.target.value; setErr(2); }
    const m = /^svp-a(\d)$/.exec(e.target.name || ''); if (m){ st.aspects[ASPECTS[+m[1]]] = e.target.value; if (ASPECTS.every(a => st.aspects[a])) setErr(3); }
  });
  form.querySelector('#svp-n').addEventListener('input', e => { if (e.target.value.trim()) setErr(1); });
  form.querySelector('#svp-c').addEventListener('input', e => { if (e.target.value.trim()) setErr(4); });
  form.onsubmit = e => {
    e.preventDefault();
    st.comments = form.querySelector('#svp-c').value.trim();
    st.fullName = form.querySelector('#svp-n').value.trim().replace(/\s+/g, ' ');
    const miss = [];
    if (!st.fullName){ setErr(1, 'Enter your full name.'); miss.push(1); }
    if (!st.overall){ setErr(2, 'Choose a score from 1 to 5.'); miss.push(2); }
    const left = ASPECTS.filter(a => !st.aspects[a]); if (left.length){ setErr(3, `Rate ${left.join(', ')}.`); miss.push(3); }
    if (!st.comments){ setErr(4, 'Enter your comments.'); miss.push(4); }
    if (miss.length){ form.querySelector(`[data-q="${miss[0]}"]`).scrollIntoView({ block:'center', behavior:'smooth' }); return; }
    const fresh = preview ? null : byToken(token);
    if (!preview && (!fresh || fresh.survey.respondedAt || fresh.survey.status === 'Closed')) return renderAgain();
    if (!preview) record(fresh, st, started, true);
    page.innerHTML = shell(`<section class="svp-card svp-note"><div class="svp-note-ic ok">${OP.icon('check', 26, 2.6)}</div><h1>Thank you for your feedback</h1>
      <p>Your answers go straight to our Customer Success and Operations teams and help us serve you better.</p></section>`);
    window.scrollTo(0, 0);
  };
  function renderAgain(){ el.innerHTML = ''; renderSurveyPage(el, parts); }
}
/* the customer's shell (logo bar, card, footer) for the small pages below */
function custShell(el, inner){
  OP.setCrumbs([{ label:'Shipment feedback' }]);
  const page = OP.h('<div class="svp" role="main"></div>'); el.append(page);
  page.innerHTML = `<header class="svp-top"><div class="svp-top-in">${OP.logo(34)}<span>Customer feedback</span></div></header><div class="svp-wrap">${inner}<footer class="svp-foot">OnePort 365</footer></div>`;
  return page;
}
/* "Stop feedback requests": the contact confirms; a link alone never opts out (email scanners open links) */
function stopPage(el, token){
  const preview = token === 'preview';
  const s = preview ? ((D.shipments || []).find(x => x.status === 'Delivered') || D.shipments[0]) : byToken(token);
  const k = s && (preview ? contactFor(s).k : OP.contact && s.survey && OP.contact(s.survey.contactId));
  const note = (ic, cls, t, p) => `<section class="svp-card svp-note"><div class="svp-note-ic ${cls}">${OP.icon(ic, 26, 2.4)}</div><h1>${esc(t)}</h1><p>${p}</p></section>`;
  if (!s || !k) { custShell(el, note('alert', 'bad', "This link isn't valid", 'Check that you opened the full link from our email, or contact your OnePort 365 account manager.')); return; }
  const email = (s.survey && s.survey.to && s.survey.to.email) || k.email || '';
  if (!preview && optedOut(k)) { custShell(el, note('check', 'ok', "You won't get feedback requests", `We stopped sending survey emails to <b>${esc(email)}</b> on ${esc(dLong(k.surveyOptOut.at))}.`)); return; }
  const page = custShell(el, `<section class="svp-card svp-note">
      <div class="svp-note-ic muted">${OP.icon('mail', 26, 2.2)}</div><h1>Stop feedback requests?</h1>
      <p>OnePort 365 will stop sending survey emails to <b>${esc(email)}</b>. You'll still get your shipment updates and other service emails.</p>
      <div class="svp-stop-act"><button type="button" class="btn btn-primary" id="svp-stop">Stop feedback requests</button></div>
      <p class="svp-privacy">Read our <a href="${privacyLink()}">Privacy Policy</a> to see how we handle your data and your rights.</p></section>`);
  page.querySelector('#svp-stop').onclick = () => {
    if (!preview) {
      k.surveyOptOut = { at: now(), shipmentId: s.id, email };
      if (s.survey && !s.survey.respondedAt && ['Sent','Reminded'].includes(s.survey.status)) { s.survey.optedOutAt = now(); }
      log(s, `${k.name} <${email}> stopped feedback requests. No more reminders or surveys will be sent to them.`);
      OP.notify({ text:`${k.name} (${s.customer}) stopped feedback requests from the ${s.id} survey email. For ${ccText(s)}.`, href: OP.link('shipments', s.id) });
      OP.queueSave && OP.queueSave(); OP.emit('data', { type:'shipment', id: s.id });
    }
    page.querySelector('.svp-wrap').innerHTML = note('check', 'ok', 'Done', `We won't send feedback requests to <b>${esc(email)}</b> any more.`) + '<footer class="svp-foot">OnePort 365</footer>';
    window.scrollTo(0, 0);
  };
}
function privacyPage(el){
  custShell(el, `<section class="svp-card svp-note"><div class="svp-note-ic muted">${OP.icon('shield', 26, 2.2)}</div><h1>OnePort 365 Privacy Policy</h1>
    <p>OnePort 365's published privacy policy opens here. The link will be added once its address is confirmed.</p></section>`);
}

OP.register('survey', { title:'Shipment feedback', icon:'star', render: renderSurveyPage });

OP.surveys = { onDelivered, card, openSheet, tick, CFG, surveyLink };
setInterval(tick, 2000);
try { OP.sync && OP.sync.whenReady && OP.sync.whenReady.then(() => setTimeout(tick, 0)); } catch(e){}
})();
