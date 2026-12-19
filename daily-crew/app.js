import { firebaseConfig } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/12.19.0/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ds = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const add = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
const IDEAS = ['Work out', 'Read 20 minutes', 'Drink 8 glasses of water', 'No phone first hour', 'Make the bed', 'Journal', '10,000 steps', 'Study 30 minutes'];
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE = /^[A-Z0-9]{6}$/;

let today = ds(new Date());
let F, A, auth, db;
const S = {
  phase: 'loading', me: null, authUser: null, members: {}, groups: {}, days: {},
  usubs: {}, dsubs: {}, gsubs: {}, cheers: [], cheerUnsub: null, meUnsub: null,
  wasIn: {}, editing: null, view: 'today', prev: 'people', pid: null, wk: 0, mo: 0, g: null, chosen: false, signup: false
};
try { S.g = localStorage.getItem('crew.g') || null; } catch (e) { }

/* ---------- helpers ---------- */
let toastT = null, undoFn = null;
function status(t) { const s = $('#status'); s.hidden = !t; s.textContent = t || ''; }
function toast(t, undo) { $('#toastTxt').textContent = t; undoFn = undo; $('#toastUndo').hidden = !undo; $('#toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('on'), 5000); }
$('#toastUndo').addEventListener('click', () => { $('#toast').classList.remove('on'); undoFn && undoFn(); undoFn = null; });
const q = {};
const write = (key, fn) => (q[key] = (q[key] || Promise.resolve()).then(fn).catch(e => { console.error(e); status("That change didn't save. Check your connection and try again."); }));

const me = () => S.members[S.me];
const myGroups = () => (me()?.groups || []);
const inGroup = () => S.g && myGroups().includes(S.g) && S.groups[S.g];
const crew = () => (S.groups[S.g]?.members || []).filter(id => S.members[id]);
const isGroupOwner = () => S.groups[S.g]?.owner === S.me;
const name = id => id === S.me ? 'You' : (S.members[id]?.nick || 'Someone');
const tasksOf = id => (S.members[id]?.tasks || []);
const doneOf = (id, d) => (S.days[id]?.[d]?.done || []);
function full(id, d) {
  if (d === today) { const t = tasksOf(id), dn = doneOf(id, d); return t.length > 0 && t.every(x => dn.includes(x.id)); }
  return !!S.days[id]?.[d]?.all;
}
const joined = id => S.members[id]?.joined || today;
function prog(id) { const t = tasksOf(id), dn = doneOf(id, today); const k = t.filter(x => dn.includes(x.id)).length; return { k, n: t.length, p: t.length ? k / t.length : 0 }; }
function streak(id) { let d = today, n = 0; if (!full(id, d)) d = add(d, -1); while (full(id, d) && n < 500) { n++; d = add(d, -1); } return n; }
function best(id) { let b = 0, c = 0, d = joined(id); while (d <= today) { if (full(id, d)) { c++; b = Math.max(b, c); } else if (d !== today) c = 0; d = add(d, 1); } return b; }
function state(id, d) {
  if (d > today) return 'fut'; if (d < joined(id)) return 'x';
  if (full(id, d)) return 'f'; const n = doneOf(id, d).length; return n ? 'p' : (d === today ? 'tdy' : '');
}
function cellHtml(id, d) {
  const s = state(id, d), t = s === 'p' ? (d === today ? `${prog(id).k}/${prog(id).n}` : String(doneOf(id, d).length)) : '';
  const words = { f: 'all done', p: 'some done', fut: 'upcoming', x: 'not in group yet', tdy: 'not yet', '': 'missed' }[s];
  return `<div class="cell ${s}" role="img" aria-label="${esc(d)}: ${words}">${s === 'f' ? CHECK : esc(t)}</div>`;
}
function ring(p, sz, stroke, track, fill, txt, tc) {
  const r = (sz - stroke) / 2 - 1, C = 2 * Math.PI * r, c = sz / 2;
  return `<circle cx="${c}" cy="${c}" r="${r}" fill="none" style="stroke:${track}" stroke-width="${stroke}"/><circle cx="${c}" cy="${c}" r="${r}" fill="none" style="stroke:${fill}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${(p * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 ${c} ${c})"/>` + (txt ? `<text x="${c}" y="${c + sz * .07}" text-anchor="middle" style="fill:${tc}" font-family="Archivo,sans-serif" font-weight="800" font-size="${sz * .24}">${esc(txt)}</text>` : '');
}
const ini = id => { const n = name(id); return n === 'You' ? 'You' : n.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase(); };
function monthStats(id, y, m) {
  const first = ds(new Date(y, m, 1)), last = ds(new Date(y, m + 1, 0));
  const from = first < joined(id) ? joined(id) : first, to = last > today ? today : last;
  let n = 0, k = 0; const per = {}; tasksOf(id).forEach(t => per[t.id] = 0);
  for (let d = from; d <= to; d = add(d, 1)) { n++; if (full(id, d)) k++; doneOf(id, d).forEach(t => { if (t in per) per[t]++; }); }
  return { n, k, per };
}

/* ---------- render ---------- */
function renderHeader() {
  $('#today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const g = inGroup() ? S.groups[S.g] : null;
  $('#gtitle').textContent = g?.name || 'Daily crew';
  document.title = g?.name ? `${g.name} · Daily crew` : 'Daily crew';
  $('#codeBox').hidden = !g; $('#codeTxt').textContent = g ? S.g : ''; $('#codeTxt2').textContent = g ? S.g : '';
  const gs = myGroups().filter(c => S.groups[c]); $('#gsel').hidden = gs.length < 2;
  if (gs.length > 1) $('#gsel').innerHTML = gs.map(c => `<option value="${esc(c)}"${c === S.g ? ' selected' : ''}>${esc(S.groups[c]?.name || c)}</option>`).join('');
  $('#bigBox').hidden = !g;
  if (g) {
    const p = prog(S.me);
    $('#bigRing').innerHTML = ring(p.p, 92, 10, 'rgba(255,255,255,.3)', '#fff', Math.round(p.p * 100) + '%', '#fff');
    $('#bigNum').textContent = `${p.k}/${p.n}`;
    $('#bigTxt').textContent = p.n ? (p.k === p.n ? 'all done today. Nice.' : 'your tasks done today') : 'add your first daily task below';
  }
}
function show(v) {
  for (const s of document.querySelectorAll('main section')) s.hidden = s.id !== 'v-' + v;
  document.querySelectorAll('#tabs a').forEach(a => a.setAttribute('aria-current', a.dataset.v === (v === 'profile' ? 'people' : v) ? 'page' : 'false'));
}
function render() {
  renderHeader();
  $('#tabs').hidden = true;
  if (S.phase === 'setup') return show('setup');
  if (S.phase === 'auth') return show('auth');
  if (S.phase !== 'ready') return show('none');
  if (!inGroup()) {
    show('start');
    $('#backGroup').hidden = !myGroups().some(c => S.groups[c]);
    if (document.activeElement !== $('#nick') && !$('#nick').value && me()?.nick) $('#nick').value = me().nick;
    return;
  }
  $('#tabs').hidden = false;
  show(S.view);
  if (S.view === 'today') renderToday();
  if (S.view === 'week') renderWeek();
  if (S.view === 'people') renderPeople();
  if (S.view === 'profile') renderProfile();
}
function renderToday() {
  const ids = crew().sort((a, b) => a === S.me ? -1 : b === S.me ? 1 : prog(b).p - prog(a).p);
  $('#ringRow').innerHTML = ids.map(id => `<button class="pp" type="button" data-p="${esc(id)}" aria-label="${esc(name(id))}, ${prog(id).k} of ${prog(id).n} done"><svg viewBox="0 0 60 60">${ring(prog(id).p, 60, 7, 'var(--line)', 'var(--sun)', ini(id), 'currentColor')}</svg><span>${esc(name(id))}</span></button>`).join('');
  const t = tasksOf(S.me), dn = doneOf(S.me, today);
  if (!S.editing) $('#myTasks').innerHTML = t.length ? t.map(x => {
    const on = dn.includes(x.id);
    return `<li class="task${on ? ' done' : ''}" data-id="${esc(x.id)}"><button class="chk" type="button" data-a="tog" aria-pressed="${on}" aria-label="${esc(x.t)}">${CHECK}</button><span class="tt">${esc(x.t)}</span><button class="ib" type="button" data-a="edit">Edit</button><button class="ib" type="button" data-a="del">Remove</button></li>`;
  }).join('') : '<li class="muted">Nothing on your list yet. Add a task or tap an idea.</li>';
  const have = new Set(t.map(x => x.t.toLowerCase()));
  $('#ideas').innerHTML = IDEAS.filter(i => !have.has(i.toLowerCase())).slice(0, t.length ? 3 : 6).map(i => `<button class="chip" type="button" data-idea="${esc(i)}">+ ${esc(i)}</button>`).join('');
  const got = S.cheers.filter(c => c.to === S.me);
  $('#myNotes').innerHTML = got.map(c => `<div class="note">${esc(name(c.from))} ${c.k === 'nudge' ? 'nudged you. Get it done!' : 'cheered you on.'}</div>`).join('');
}
function weekDays() { const d = pd(today); const mon = add(today, -((d.getDay() + 6) % 7) + S.wk * 7); return [0, 1, 2, 3, 4, 5, 6].map(i => add(mon, i)); }
function renderWeek() {
  const days = weekDays(), f = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  $('#wkTitle').textContent = S.wk === 0 ? 'This week' : S.wk === -1 ? 'Last week' : `${f.format(pd(days[0]))} – ${f.format(pd(days[6]))}`;
  $('#wkNext').disabled = S.wk >= 0;
  const ids = crew().sort((a, b) => a === S.me ? -1 : b === S.me ? 1 : name(a).localeCompare(name(b)));
  let h = '<div></div>' + days.map(d => `<div class="dh${d === today ? ' now' : ''}">${esc(pd(d).toLocaleDateString(undefined, { weekday: 'narrow' }))}<b>${pd(d).getDate()}</b></div>`).join('');
  h += ids.map(id => `<button class="nm" type="button" data-p="${esc(id)}">${esc(name(id))}</button>` + days.map(d => cellHtml(id, d)).join('')).join('');
  $('#wkGrid').innerHTML = h;
}
function renderPeople() {
  const now = new Date();
  $('#mlist').innerHTML = crew().sort((a, b) => a === S.me ? -1 : b === S.me ? 1 : streak(b) - streak(a)).map(id => {
    const m = monthStats(id, now.getFullYear(), now.getMonth()), p = prog(id);
    return `<button class="mrow" type="button" data-p="${esc(id)}"><svg viewBox="0 0 48 48">${ring(p.p, 48, 6, 'var(--line)', 'var(--sun)', ini(id), 'currentColor')}</svg><div><b>${esc(name(id))}${S.groups[S.g]?.owner === id ? ' <span class="muted">· started the group</span>' : ''}</b><span class="muted">${streak(id)} day streak · ${m.k} of ${m.n} days this month</span></div><span aria-hidden="true">›</span></button>`;
  }).join('');
  $('#ownerBox').hidden = !isGroupOwner();
  if (document.activeElement !== $('#rename')) $('#rename').value = S.groups[S.g]?.name || '';
  if (document.activeElement !== $('#nick2')) $('#nick2').value = me()?.nick || '';
  $('#who').textContent = S.authUser?.email ? `Signed in as ${S.authUser.email}` : '';
}
function renderProfile() {
  const id = S.pid; if (!S.members[id] || !crew().includes(id)) { S.view = 'people'; return render(); }
  const now = new Date(), base = new Date(now.getFullYear(), now.getMonth() + S.mo, 1), y = base.getFullYear(), m = base.getMonth();
  const st = monthStats(id, y, m), t = tasksOf(id), dn = doneOf(id, today), p = prog(id);
  const mon = base.toLocaleDateString(undefined, { month: 'long' });
  const lead = (base.getDay() + 6) % 7, dim = new Date(y, m + 1, 0).getDate();
  const wd = [0, 1, 2, 3, 4, 5, 6].map(i => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }));
  let cal = wd.map(w => `<div class="dh">${esc(w)}</div>`).join('') + '<div></div>'.repeat(lead);
  for (let i = 1; i <= dim; i++) { const d = ds(new Date(y, m, i)), s = state(id, d); cal += `<div class="cell ${s}" role="img" aria-label="${esc(d)}">${s === 'f' ? CHECK : i}</div>`; }
  const isMe = id === S.me, sent = k => S.cheers.some(c => c.to === id && c.from === S.me && c.k === k);
  const got = S.cheers.filter(c => c.to === id), nc = got.filter(c => c.k === 'cheer').length, nn = got.length - nc;
  const pct = st.n ? Math.round(st.k / st.n * 100) : 0;
  $('#prof').innerHTML = `
  <div><h2 style="font-size:34px;margin:0">${esc(isMe ? (me()?.nick || 'You') : name(id))}</h2><div class="muted">${isMe ? 'Your profile · ' : ''}Tracking since ${esc(pd(joined(id)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</div></div>
  <div class="stats">
   <div class="stat hero"><b>${st.k} of ${st.n}</b><span class="muted">days fully done in ${esc(mon)}${S.mo === 0 ? ' so far' : ''} · ${pct}%</span></div>
   <div class="stat"><b>${streak(id)}</b><span class="muted">day streak</span></div>
   <div class="stat"><b>${best(id)}</b><span class="muted">best streak</span></div>
   <div class="stat"><b>${p.k}/${p.n}</b><span class="muted">done today</span></div>
  </div>
  ${isMe ? '' : `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn sun" type="button" data-k="cheer" ${sent('cheer') ? 'disabled' : ''}>${sent('cheer') ? 'Cheered today' : 'Cheer them on'}</button>${full(id, today) ? '' : `<button class="btn ghost" type="button" data-k="nudge" ${sent('nudge') ? 'disabled' : ''}>${sent('nudge') ? 'Nudged' : 'Nudge'}</button>`}<span class="muted">${got.length ? `${nc} cheer${nc === 1 ? '' : 's'} · ${nn} nudge${nn === 1 ? '' : 's'} today` : ''}</span></div>`}
  <div class="card">
   <div class="wkhead"><h3 style="font-size:20px">${esc(base.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</h3><div class="nav"><button type="button" id="moPrev" aria-label="Previous month">‹</button><button type="button" id="moNext" aria-label="Next month" ${S.mo >= 0 ? 'disabled' : ''}>›</button></div></div>
   <div class="cal">${cal}</div>
  </div>
  <div class="card">
   <h3 style="font-size:20px;margin-bottom:10px">Today's list</h3>
   <ul>${t.length ? t.map(x => { const on = dn.includes(x.id); return `<li class="task${on ? ' done' : ''}"><span class="cell ${on ? 'f' : ''}" style="width:28px;flex:none;border-radius:50%">${on ? CHECK : ''}</span><span class="tt">${esc(x.t)}</span></li>`; }).join('') : '<li class="muted">No tasks set yet.</li>'}</ul>
  </div>
  ${t.length && st.n ? `<div class="card"><h3 style="font-size:20px;margin-bottom:10px">Each task in ${esc(mon)}</h3><div class="rate">${t.map(x => { const c = st.per[x.id] || 0; return `<span>${esc(x.t)}</span><span class="n">${c}/${st.n}</span><div class="bar"><i style="width:${Math.round(c / st.n * 100)}%"></i></div>`; }).join('')}</div></div>` : ''}
  ${!isMe && isGroupOwner() ? `<button class="btn ghost" type="button" id="kick">Remove ${esc(name(id))} from the group</button>` : ''}`;
}

/* ---------- writes ---------- */
const uref = id => F.doc(db, 'users', id);
const gref = c => F.doc(db, 'groups', c);
function saveMe(patch) {
  S.members[S.me] = { ...me(), ...patch }; render();
  return write('u', () => F.updateDoc(uref(S.me), patch));
}
function setTasks(tasks) {
  saveMe({ tasks });
  if (S.days[S.me]?.[today]) saveDay(doneOf(S.me, today).filter(i => tasks.some(t => t.id === i)));
}
function saveDay(done) {
  const t = tasksOf(S.me), body = { d: today, done, all: t.length > 0 && t.every(x => done.includes(x.id)) };
  S.days[S.me] = { ...(S.days[S.me] || {}), [today]: body }; render();
  const d = today; write('d' + d, () => F.setDoc(F.doc(db, 'users', S.me, 'days', d), body));
}
function pick(code) { S.g = code; try { localStorage.setItem('crew.g', code || ''); } catch (e) { } S.view = 'today'; subCheers(); render(); }
function nick() {
  const v = $('#nick').value.trim();
  if (!v) { $('#nick').focus(); status('Add your name first so the group knows who you are.'); return null; }
  status(''); return v.slice(0, 30);
}
async function joinCode(code, n) {
  if (myGroups().includes(code)) { pick(code); return; }
  const s = await F.getDoc(gref(code));
  if (!(s.data()?.members || []).includes(S.me)) await F.updateDoc(gref(code), { members: F.arrayUnion(S.me) });
  await F.updateDoc(uref(S.me), { nick: n, groups: F.arrayUnion(code) });
  S.members[S.me] = { ...me(), nick: n, groups: [...new Set([...myGroups(), code])] };
  subGroup(code); pick(code);
}

$('#joinForm').addEventListener('submit', async e => {
  e.preventDefault(); const n = nick(); if (!n) return;
  const code = $('#code-in').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const msg = $('#joinMsg');
  if (!CODE.test(code)) { msg.textContent = 'Codes are 6 letters and numbers.'; return; }
  msg.textContent = 'Checking…';
  try {
    const s = await F.getDoc(gref(code));
    if (!s.exists()) { msg.textContent = 'No group has that code. Check it and try again.'; return; }
    if ((s.data().members || []).length >= 50 && !(s.data().members || []).includes(S.me)) { msg.textContent = 'That group is full (50 people).'; return; }
    await joinCode(code, n); msg.textContent = ''; $('#code-in').value = '';
    try { history.replaceState(null, '', location.pathname); } catch (er) { }
  } catch (err) { console.error(err); msg.textContent = "Couldn't join that group. Try again."; }
});
$('#newForm').addEventListener('submit', async e => {
  e.preventDefault(); const n = nick(); if (!n) return;
  const gname = $('#gname-in').value.trim().slice(0, 40) || `${n}'s crew`;
  const btn = e.submitter || $('#newForm button'); btn.disabled = true;
  try {
    let code = '';
    for (let i = 0; i < 6 && !code; i++) {
      const c = Array.from({ length: 6 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
      if (!(await F.getDoc(gref(c))).exists()) code = c;
    }
    if (!code) throw new Error('no code');
    await F.setDoc(gref(code), { name: gname, owner: S.me, members: [S.me], created: today });
    await F.updateDoc(uref(S.me), { nick: n, groups: F.arrayUnion(code) });
    S.members[S.me] = { ...me(), nick: n, groups: [...new Set([...myGroups(), code])] };
    S.groups[code] = { name: gname, owner: S.me, members: [S.me] };
    $('#gname-in').value = ''; subGroup(code); pick(code);
    toast(`Group made. Share the code ${code}.`);
  } catch (err) { console.error(err); status("Couldn't create the group. Try again."); }
  btn.disabled = false;
});
$('#myTasks').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const li = b.closest('li'), id = li.dataset.id;
  if (b.dataset.a === 'tog') { const d = doneOf(S.me, today); saveDay(d.includes(id) ? d.filter(x => x !== id) : [...d, id]); }
  if (b.dataset.a === 'del') {
    const old = tasksOf(S.me), i = old.findIndex(x => x.id === id), gone = old[i]; setTasks(old.filter(x => x.id !== id));
    toast(`Removed "${gone.t}"`, () => { const n = [...tasksOf(S.me)]; n.splice(i, 0, gone); setTasks(n); });
  }
  if (b.dataset.a === 'edit') {
    S.editing = id; const sp = li.querySelector('.tt'), cur = tasksOf(S.me).find(x => x.id === id)?.t || '';
    sp.innerHTML = '<input type="text" maxlength="80" aria-label="Edit task">'; const inp = sp.firstChild; inp.value = cur; inp.focus();
    const fin = sv => { if (S.editing !== id) return; S.editing = null; const v = inp.value.trim(); if (sv && v && v !== cur) setTasks(tasksOf(S.me).map(x => x.id === id ? { ...x, t: v } : x)); else render(); };
    inp.addEventListener('keydown', k => { if (k.key === 'Enter') fin(true); if (k.key === 'Escape') fin(false); });
    inp.addEventListener('blur', () => fin(true));
  }
});
function addTask(t) {
  t = t.trim(); if (!t) return;
  if (tasksOf(S.me).length >= 30) { toast('You can have up to 30 daily tasks.'); return; }
  setTasks([...tasksOf(S.me), { id: Math.random().toString(36).slice(2, 10), t: t.slice(0, 80) }]);
}
$('#addForm').addEventListener('submit', e => { e.preventDefault(); addTask($('#newTask').value); $('#newTask').value = ''; });
$('#ideas').addEventListener('click', e => { const b = e.target.closest('[data-idea]'); if (b) addTask(b.dataset.idea); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  S.pid = b.dataset.p; S.mo = 0; if (S.view !== 'profile') S.prev = S.view; S.view = 'profile'; render(); scrollTo(0, 0);
});
$('#back').addEventListener('click', () => { S.view = S.prev || 'people'; render(); });
$('#prof').addEventListener('click', e => {
  if (e.target.closest('#moPrev')) { S.mo--; render(); return; }
  if (e.target.closest('#moNext')) { if (S.mo < 0) S.mo++; render(); return; }
  const kb = e.target.closest('#kick');
  if (kb) {
    if (kb.dataset.sure !== '1') { kb.dataset.sure = '1'; kb.textContent = 'Tap again to remove'; return; }
    const id = S.pid, g = S.g;
    write('g' + g, () => F.updateDoc(gref(g), { members: F.arrayRemove(id) }));
    S.view = 'people'; render(); return;
  }
  const b = e.target.closest('[data-k]'); if (!b) return;
  const k = b.dataset.k, to = S.pid, g = S.g, did = `${today}_${S.me}_${to}_${k}`;
  S.cheers = [...S.cheers, { from: S.me, to, k }]; render();
  write('c' + did, () => F.setDoc(F.doc(db, 'groups', g, 'cheers', did), { from: S.me, to, k, d: today }));
});
$('#wkPrev').addEventListener('click', () => { S.wk--; render(); });
$('#wkNext').addEventListener('click', () => { if (S.wk < 0) S.wk++; render(); });
$('#gsel').addEventListener('change', e => pick(e.target.value));
$('#copyCode').addEventListener('click', async () => {
  const link = location.origin + location.pathname + '#' + S.g;
  try { await navigator.clipboard.writeText(`Join my Daily crew group: ${link} (code ${S.g})`); toast('Invite copied. Paste it in a text.'); }
  catch (e) { toast('Code: ' + S.g); }
});
$('#addGroup').addEventListener('click', () => { S.g = null; render(); });
$('#backGroup').addEventListener('click', () => pick(myGroups().find(c => S.groups[c])));
$('#leave').addEventListener('click', e => {
  const b = e.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to leave'; return; }
  b.dataset.sure = ''; b.textContent = 'Leave this group';
  const left = S.g;
  write('g' + left, () => F.updateDoc(gref(left), { members: F.arrayRemove(S.me) }));
  saveMe({ groups: myGroups().filter(c => c !== left) });
  pick(myGroups()[0] || null);
});
$('#renameForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('#rename').value.trim().slice(0, 40); if (!v) return; const g = S.g;
  S.groups[g] = { ...S.groups[g], name: v }; render(); toast('Group renamed');
  write('g' + g, () => F.updateDoc(gref(g), { name: v }));
});
$('#nickForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#nick2').value.trim().slice(0, 30); if (v) { saveMe({ nick: v }); toast('Name saved'); } });
$('#signout').addEventListener('click', () => A.signOut(auth));
$('#tabs').addEventListener('click', e => { const a = e.target.closest('a[data-v]'); if (a) { S.view = a.dataset.v; render(); } });
function route() {
  const h = location.hash.slice(1);
  if (['today', 'week', 'people'].includes(h)) { S.view = h; render(); }
  else if (/^[A-Za-z0-9]{6}$/.test(h)) { $('#code-in').value = h.toUpperCase(); if (S.phase === 'ready') { S.g = null; render(); } }
}
addEventListener('hashchange', route);

/* ---------- auth ---------- */
const authMsg = t => { $('#authMsg').textContent = t || ''; };
const authErr = e => {
  const c = e?.code || '';
  authMsg(c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') ? 'That email and password don\'t match. Try again or reset your password.'
    : c.includes('email-already-in-use') ? 'That email already has an account. Sign in instead.'
    : c.includes('weak-password') ? 'Use at least 6 characters for your password.'
    : c.includes('invalid-email') ? 'That email doesn\'t look right.'
    : c.includes('popup-closed') || c.includes('cancelled-popup') ? ''
    : c.includes('popup-blocked') ? 'Your browser blocked the sign-in window. Allow pop-ups and try again.'
    : 'Sign-in didn\'t work. Try again.');
};
$('#google').addEventListener('click', async () => { authMsg(''); try { await A.signInWithPopup(auth, new A.GoogleAuthProvider()); } catch (e) { authErr(e); } });
$('#modeBtn').addEventListener('click', () => {
  S.signup = !S.signup;
  $('#emailBtn').textContent = S.signup ? 'Create account' : 'Sign in';
  $('#modeBtn').textContent = S.signup ? 'Have an account? Sign in' : 'New here? Create an account';
  $('#pw').autocomplete = S.signup ? 'new-password' : 'current-password'; authMsg('');
});
$('#emailForm').addEventListener('submit', async e => {
  e.preventDefault(); const em = $('#email').value.trim(), pw = $('#pw').value;
  if (!em || !pw) { authMsg('Enter your email and a password.'); return; }
  authMsg(S.signup ? 'Creating your account…' : 'Signing in…');
  try { S.signup ? await A.createUserWithEmailAndPassword(auth, em, pw) : await A.signInWithEmailAndPassword(auth, em, pw); authMsg(''); }
  catch (err) { authErr(err); }
});
$('#forgot').addEventListener('click', async () => {
  const em = $('#email').value.trim(); if (!em) { authMsg('Type your email above first.'); $('#email').focus(); return; }
  try { await A.sendPasswordResetEmail(auth, em); authMsg(`If ${em} has an account, a reset link is on its way.`); } catch (e) { authErr(e); }
});

/* ---------- live data ---------- */
function cleanUser(v) {
  return {
    nick: String(v.nick || '').slice(0, 30), joined: typeof v.joined === 'string' ? v.joined : today,
    groups: Array.isArray(v.groups) ? v.groups.map(String).filter(c => CODE.test(c)) : [],
    tasks: Array.isArray(v.tasks) ? v.tasks.filter(t => t && t.id).map(t => ({ id: String(t.id), t: String(t.t || '').slice(0, 80) })) : []
  };
}
function subUser(id) {
  if (S.usubs[id] || id === S.me) return;
  S.usubs[id] = F.onSnapshot(uref(id), s => { if (s.exists()) { S.members[id] = cleanUser(s.data()); render(); } }, () => { delete S.usubs[id]; retry(); });
}
function subDays(id) {
  if (S.dsubs[id]) return;
  const qq = F.query(F.collection(db, 'users', id, 'days'), F.orderBy('d', 'desc'), F.limit(100));
  S.dsubs[id] = F.onSnapshot(qq, s => {
    const o = {};
    s.docs.forEach(x => { const v = x.data(); if (v && typeof v.d === 'string') o[v.d] = { d: v.d, done: Array.isArray(v.done) ? v.done.map(String) : [], all: !!v.all }; });
    S.days[id] = o; render();
  }, () => { delete S.dsubs[id]; retry(); });
}
// A new member's data can be unreadable for a moment while their join finishes; try again shortly.
let retryT = null, retries = 0;
function retry() { if (retryT || retries > 20) return; retries++; retryT = setTimeout(() => { retryT = null; if (S.me) syncPeople(); }, 1500 * Math.min(retries, 6)); }
function syncPeople() {
  const want = new Set([S.me]);
  myGroups().forEach(c => (S.groups[c]?.members || []).forEach(id => want.add(id)));
  want.forEach(id => { subUser(id); subDays(id); });
  for (const id of Object.keys(S.usubs)) if (!want.has(id)) { S.usubs[id](); delete S.usubs[id]; }
  for (const id of Object.keys(S.dsubs)) if (!want.has(id)) { S.dsubs[id](); delete S.dsubs[id]; delete S.days[id]; }
}
function subGroup(c) {
  if (S.gsubs[c] || !CODE.test(c)) return;
  S.gsubs[c] = F.onSnapshot(gref(c), s => {
    if (!s.exists()) { delete S.groups[c]; render(); return; }
    const v = s.data();
    S.groups[c] = { name: String(v.name || 'Group').slice(0, 40), owner: String(v.owner || ''), members: Array.isArray(v.members) ? v.members.map(String) : [] };
    const inIt = S.groups[c].members.includes(S.me);
    if (inIt) S.wasIn[c] = true;
    if (!inIt && S.wasIn[c] && !s.metadata.hasPendingWrites && myGroups().includes(c)) {
      delete S.wasIn[c];
      // Removed by the group's owner: drop it from my list.
      saveMe({ groups: myGroups().filter(x => x !== c) });
      if (S.g === c) pick(myGroups()[0] || null);
    }
    syncPeople(); render();
  }, () => { delete S.gsubs[c]; });
}
function subCheers() {
  S.cheerUnsub && S.cheerUnsub(); S.cheerUnsub = null; S.cheers = [];
  if (!S.g || !myGroups().includes(S.g)) return;
  const qq = F.query(F.collection(db, 'groups', S.g, 'cheers'), F.where('d', '==', today));
  S.cheerUnsub = F.onSnapshot(qq, s => {
    S.cheers = s.docs.map(x => { const v = x.data() || {}; return { from: String(v.from || ''), to: String(v.to || ''), k: v.k === 'nudge' ? 'nudge' : 'cheer' }; });
    render();
  }, () => { S.cheerUnsub = null; });
}
function stopAll() {
  [S.meUnsub, S.cheerUnsub, ...Object.values(S.usubs), ...Object.values(S.dsubs), ...Object.values(S.gsubs)].forEach(f => f && f());
  Object.assign(S, { wasIn: {}, meUnsub: null, cheerUnsub: null, usubs: {}, dsubs: {}, gsubs: {}, members: {}, groups: {}, days: {}, cheers: [], chosen: false });
}
function onUser(u) {
  stopAll(); S.authUser = u;
  if (!u) { S.me = null; S.phase = 'auth'; render(); return; }
  S.me = u.uid; S.phase = 'loading'; render();
  const timer = setTimeout(() => status("Can't reach the server yet. Your data will show up when the connection comes back."), 10000);
  S.meUnsub = F.onSnapshot(uref(u.uid), async s => {
    if (!s.exists()) {
      if (s.metadata.fromCache) return;
      try { await F.setDoc(uref(u.uid), { nick: (u.displayName || '').slice(0, 30), tasks: [], groups: [], joined: today }); } catch (e) { console.error(e); status("Couldn't set up your account. Reload to try again."); }
      return;
    }
    clearTimeout(timer); status('');
    S.members[S.me] = cleanUser(s.data());
    const mine = myGroups(); mine.forEach(subGroup);
    if (!S.chosen) { S.chosen = true; if (!mine.includes(S.g)) S.g = mine[0] || null; const h = location.hash.slice(1); if (/^[A-Za-z0-9]{6}$/.test(h) && !mine.includes(h.toUpperCase())) S.g = null; subCheers(); }
    else if (S.g && !mine.includes(S.g)) pick(mine[0] || null);
    else if (S.g && !S.cheerUnsub) subCheers();
    S.phase = 'ready'; syncPeople(); render();
  }, e => { clearTimeout(timer); console.error(e); status("Couldn't load your account."); });
}

/* ---------- start ---------- */
async function start() {
  route(); render();
  if (!firebaseConfig?.apiKey) { S.phase = 'setup'; render(); return; }
  try {
    const [app, a, f] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
    A = a; F = f;
    const fa = app.initializeApp(firebaseConfig);
    auth = A.getAuth(fa); db = F.getFirestore(fa);
    A.onAuthStateChanged(auth, onUser);
  } catch (e) { console.error(e); status("Couldn't load the app. Check your connection and reload."); }
  setInterval(() => { const t = ds(new Date()); if (t !== today) { today = t; subCheers(); render(); } }, 60000);
}
start();
