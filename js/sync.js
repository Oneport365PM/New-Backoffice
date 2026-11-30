/* ==========================================================================
   OnePort 365 Backoffice — shared live data (artifact `db` capability)
   Everyone who opens the published prototype sees and edits the same data.
   The store keeps only CHANGES relative to the built-in sample data, so an
   empty store means "original sample data" and Reset clears the store:
     rows/<key>~r~<id>   one changed / added / removed (del) record of an id'd array
     rows/<key>~order    record order for that array, when it differs from the sample
     rows/<key>~all.<n>  whole value for anything else (chunked)
   Local edits are diffed after every user action (OP.queueSave) and written;
   other people's edits arrive live through one onSnapshot and are applied
   in place, then the current view re-renders (deferred while a modal or
   drawer is open). Without the capability (e.g. opened as a local file) the
   localStorage persistence in core.js stays in charge.
   ========================================================================== */
(function(){
const OP = window.OP;
const SKIP = new Set(['currentUserId','personaId','personas']);
const CHUNK = 150000;
const safe = s => String(s).replace(/[^A-Za-z0-9_\-.~:@]/g, c => '+' + c.charCodeAt(0).toString(16).padStart(2,'0'));
const ISO_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const revive = (k, v) => (typeof v === 'string' && ISO_RE.test(v)) ? new Date(v) : v;
const enc = v => JSON.stringify(v, (k, x) => typeof x === 'function' ? undefined : (x instanceof Set ? [...x] : x));
const dec = j => JSON.parse(j, revive);
const idMode = v => Array.isArray(v) && v.every(x => x && typeof x === 'object' && typeof x.id === 'string') && new Set(v.map(x => x.id)).size === v.length;

let db = null, unsub = null, seed = null, synced = null, modes = {}, writing = Promise.resolve(), readOnly = false, firstLoad = true;
let markReady; const S = OP.sync = { live: false, status: 'local', whenReady: new Promise(r => { markReady = r; }) };

/* units: the comparable pieces of OP.data — { '<key>~r~<id>': json, '<key>~order': json, '<key>~all': json } */
function unitsOf(data){
  const u = {};
  Object.keys(data).forEach(k => {
    const v = data[k]; if (SKIP.has(k) || typeof v === 'function' || v === undefined) return;
    if (modes[k] === 'rec' && idMode(v)) { v.forEach(r => { u[k + '~r~' + r.id] = enc(r); }); u[k + '~order'] = enc(v.map(r => r.id)); }
    else u[k + '~all'] = enc(v);
  });
  return u;
}
/* compose OP.data values from the sample (seed) + the store's rows */
function compose(rows){
  const out = {};
  const byKey = {};
  rows.forEach(d => { (byKey[d.k] ||= []).push(d); });
  Object.keys(byKey).forEach(k => {
    const docs = byKey[k];
    const all = docs.filter(d => d.t === 'all').sort((a,b) => a.part - b.part);
    if (all.length && all.length === all[0].of) { out[k] = all.map(d => d.j).join(''); return; }
    if (modes[k] !== 'rec') return;
    const seedArr = seed.values[k] || [];
    const recs = new Map(seedArr.map(r => [r.id, enc(r)]));
    docs.filter(d => d.t === 'r').forEach(d => { if (d.del) recs.delete(d.id); else recs.set(d.id, d.j); });
    const ord = docs.find(d => d.t === 'order');
    const ids = ord ? dec(ord.j) : seedArr.map(r => r.id);
    const list = []; const seen = new Set();
    ids.forEach(id => { if (recs.has(id) && !seen.has(id)) { list.push(recs.get(id)); seen.add(id); } });
    recs.forEach((j, id) => { if (!seen.has(id)) list.push(j); });
    out[k] = '[' + list.join(',') + ']';
  });
  return out; // key -> json string (only keys the store changes)
}
function applyRemote(rows){
  const composed = compose(rows);
  // dirty local units (edited here, not yet written) win over the store
  const local = unitsOf(OP.data);
  const dirtyKeys = new Set(Object.keys(local).filter(u => synced && local[u] !== synced[u]).map(u => u.split('~')[0]));
  const next = {};
  Object.keys(seed.json).forEach(k => { next[k] = dirtyKeys.has(k) ? null : (composed[k] ?? seed.json[k]); });
  Object.keys(composed).forEach(k => { if (!(k in next)) next[k] = dirtyKeys.has(k) ? null : composed[k]; });
  let changed = false;
  const patch = {};
  Object.keys(next).forEach(k => { if (next[k] == null) return; if (enc(OP.data[k]) !== next[k]) { patch[k] = dec(next[k]); changed = true; } });
  if (changed) OP._applyData(patch);
  S.lastChangedKeys = Object.keys(patch);
  // what the store + sample now say, per unit (dirty units keep their old baseline so they still get written)
  const nowUnits = unitsOf(OP.data);
  const base = synced || {};
  synced = {};
  Object.keys(nowUnits).forEach(u => { synced[u] = dirtyKeys.has(u.split('~')[0]) ? base[u] : nowUnits[u]; });
  return changed;
}
async function writeDiff(){
  if (!db || readOnly || !synced) return;
  const local = unitsOf(OP.data);
  const ops = [];
  Object.keys(local).forEach(u => {
    if (local[u] === synced[u]) return;
    const [k, kind, ...rest] = u.split('~');
    if (kind === 'r') ops.push({ id: safe(k) + '~r~' + safe(rest.join('~')), body: { k, t:'r', id: rest.join('~'), j: local[u] }, u });
    else if (kind === 'order') ops.push({ id: safe(k) + '~order', body: { k, t:'order', j: local[u] }, u });
    else { const parts = []; for (let i = 0; i < local[u].length; i += CHUNK) parts.push(local[u].slice(i, i + CHUNK)); if (!parts.length) parts.push('');
      parts.forEach((p, i) => ops.push({ id: safe(k) + '~all.' + i, body: { k, t:'all', part:i, of:parts.length, j:p }, u: i === parts.length - 1 ? u : null })); }
  });
  Object.keys(synced).forEach(u => { if (!(u in local)) { const [k, kind, ...rest] = u.split('~'); if (kind === 'r') ops.push({ id: safe(k) + '~r~' + safe(rest.join('~')), body: { k, t:'r', id: rest.join('~'), del: true }, u, gone: true }); } });
  if (!ops.length) return;
  ops.forEach(o => { if (o.u) synced[o.u] = o.gone ? undefined : local[o.u]; if (o.gone) delete synced[o.u]; });
  setStatus('saving');
  for (let i = 0; i < ops.length; i += 4) {
    await Promise.all(ops.slice(i, i + 4).map(o => db.doc('rows/' + o.id).set(o.body).catch(e => {
      if (e && (e.code === 'invalid_argument' || e.code === 'not_granted')) { if (!readOnly) { readOnly = true; OP.toast("You have view-only access: your changes stay on this screen and aren't shared.", 'error'); } }
      else if (e && e.code === 'quota_exceeded') OP.toast('Shared storage is full. Reset the demo data to free space.', 'error');
      else if (o.u) delete synced[o.u]; // retry on the next save
    })));
  }
  setStatus(readOnly ? 'readonly' : 'live');
}
function setStatus(s){ S.status = s; const el = OP.qs('#tb-sync'); if (!el) return;
  const map = { local:['Local','Changes are saved in this browser only'], connecting:['Connecting…','Connecting to shared data'], live:['Live','Everyone sees the same data, updated live'], saving:['Saving…','Sharing your change'], readonly:['View only',"You can't change shared data"], offline:['Offline','Shared data can’t be reached right now; showing the last copy'] };
  const [t, tip] = map[s] || map.local; el.dataset.state = s; el.title = tip; el.querySelector('span').textContent = t; }

S.start = async () => {
  setStatus('local');
  if (!window.claude || typeof window.claude.use !== 'function') { markReady(); return; }
  // the sample data as built by the modules, before any saved copy is applied
  seed = { values: {}, json: {} };
  Object.keys(OP._seedData || {}).forEach(k => { if (SKIP.has(k)) return; seed.values[k] = dec(OP._seedData[k]); seed.json[k] = OP._seedData[k]; });
  Object.keys(seed.values).forEach(k => { modes[k] = (Array.isArray(seed.values[k]) && idMode(seed.values[k])) ? 'rec' : 'all'; });
  setStatus('connecting');
  try { db = await window.claude.use('db'); } catch (e) { db = null; }
  if (!db) { setStatus('local'); markReady(); return; }
  try { const user = await window.claude.use('user'); const w = user && await user.can?.('data.write'); if (w === false) readOnly = true; } catch (e) {}
  S.live = true; OP._sharedMode = true;
  const timer = setTimeout(() => { if (firstLoad) { setStatus('offline'); markReady(); } }, 10000);
  unsub = db.collection('rows').onSnapshot(snap => {
    const rows = snap.docs.map(d => d.data()).filter(Boolean);
    if (firstLoad) {
      // drop whatever this browser had saved locally: the store is the source of truth
      Object.keys(seed.json).forEach(k => { if (enc(OP.data[k]) !== seed.json[k]) OP._applyData({ [k]: dec(seed.json[k]) }); });
      synced = null;
    }
    const changed = applyRemote(rows);
    if (!snap.metadata.fromCache) { clearTimeout(timer); setStatus(readOnly ? 'readonly' : 'live'); }
    if (firstLoad || changed) OP._afterRemote(firstLoad ? null : S.lastChangedKeys);
    firstLoad = false; markReady();
  }, err => { markReady(); clearTimeout(timer); setStatus(err && err.code === 'revoked' ? 'readonly' : 'offline'); });
};
S.save = () => { writing = writing.then(writeDiff).catch(e => console.warn('sync write failed', e)); return writing; };
S.reset = async () => {
  if (!db) return false;
  if (readOnly) { OP.toast("You have view-only access, so you can't reset the shared data.", 'error'); return true; }
  setStatus('saving');
  const snap = await db.collection('rows').get();
  for (let i = 0; i < snap.docs.length; i += 4) await Promise.all(snap.docs.slice(i, i + 4).map(d => db.doc('rows/' + d.id).delete().catch(() => {})));
  setStatus('live'); return true;
};
})();
