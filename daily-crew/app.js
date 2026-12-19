import { supabaseConfig } from './config.js';

const SB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';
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
let sb = null;
const S = {
  phase: 'loading', me: null, authUser: null, members: {}, groups: {}, days: {}, myCodes: [], allCheers: [],
  ver: 0, busy: 0, loaded: false, chosen: false, editing: null, view: 'today', prev: 'people', pid: null, wk: 0, mo: 0, g: null, chosen: false, signup: false
};
try { S.g = localStorage.getItem('crew.g') || null; } catch (e) { }

/* ---------- helpers ---------- */
let toastT = null, undoFn = null;
function status(t) { const s = $('#status'); s.hidden = !t; s.textContent = t || ''; }
function toast(t, undo) { $('#toastTxt').textContent = t; undoFn = undo; $('#toastUndo').hidden = !undo; $('#toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('on'), 5000); }
$('#toastUndo').addEventListener('click', () => { $('#toast').classList.remove('on'); undoFn && undoFn(); undoFn = null; });
// Every change goes to the server in order; the screen updates right away and refreshes once the server has it.
let chain = Promise.resolve();
function write(fn) {
  S.ver++; S.busy++;
  chain = chain.then(async () => { const { error } = await fn(); if (error) throw error; })
    .catch(e => { console.error(e); status(e?.message && /group|Sign in|full/.test(e.message) ? e.message : "That change didn't save. Check your connection and try again."); })
    .finally(() => { S.busy--; schedule(); });
  return chain;
}
const cheers = () => S.allCheers.filter(c => c.g === S.g);

const me = () => S.members[S.me];
const myGroups = () => S.myCodes;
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
  if (S.phase === 'reset') return show('reset');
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
  const got = cheers().filter(c => c.to === S.me);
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
  const isMe = id === S.me, sent = k => cheers().some(c => c.to === id && c.from === S.me && c.k === k);
  const got = cheers().filter(c => c.to === id), nc = got.filter(c => c.k === 'cheer').length, nn = got.length - nc;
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
function saveMe(patch) {
  S.members[S.me] = { ...me(), ...patch }; render();
  return write(() => sb.from('profiles').update(patch).eq('id', S.me));
}
function setTasks(tasks) {
  saveMe({ tasks });
  if (S.days[S.me]?.[today]) saveDay(doneOf(S.me, today).filter(i => tasks.some(t => t.id === i)));
}
function saveDay(done) {
  const t = tasksOf(S.me), body = { d: today, done, all: t.length > 0 && t.every(x => done.includes(x.id)) };
  S.days[S.me] = { ...(S.days[S.me] || {}), [today]: body }; render();
  const row = { user_id: S.me, d: today, done, full_day: body.all };
  write(() => sb.from('days').upsert(row, { onConflict: 'user_id,d' }));
}
function pick(code) { S.g = code || null; try { localStorage.setItem('crew.g', code || ''); } catch (e) { } S.view = 'today'; render(); }
function nick() {
  const v = $('#nick').value.trim();
  if (!v) { $('#nick').focus(); status('Add your name first so the group knows who you are.'); return null; }
  status(''); return v.slice(0, 30);
}
const pendingCode = () => { const h = location.hash.slice(1); if (/^[A-Za-z0-9]{6}$/.test(h)) return h.toUpperCase(); try { return localStorage.getItem('crew.join') || ''; } catch (e) { return ''; } };
const clearPending = () => { try { localStorage.removeItem('crew.join'); history.replaceState(null, '', location.pathname); } catch (e) { } };

$('#joinForm').addEventListener('submit', async e => {
  e.preventDefault(); const n = nick(); if (!n) return;
  const code = $('#code-in').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const msg = $('#joinMsg');
  if (!CODE.test(code)) { msg.textContent = 'Codes are 6 letters and numbers.'; return; }
  msg.textContent = 'Checking…';
  const { data, error } = await sb.rpc('join_group', { c: code });
  if (error) { msg.textContent = /full|20 groups/.test(error.message) ? error.message : "Couldn't join that group. Try again."; return; }
  if (data === null) { msg.textContent = 'No group has that code. Check it and try again.'; return; }
  msg.textContent = ''; $('#code-in').value = ''; clearPending();
  if (me()?.nick !== n) saveMe({ nick: n });
  S.groups[code] = { ...(S.groups[code] || { owner: '', members: [] }), name: data };
  if (!S.myCodes.includes(code)) S.myCodes = [...S.myCodes, code];
  pick(code); await load();
});
$('#newForm').addEventListener('submit', async e => {
  e.preventDefault(); const n = nick(); if (!n) return;
  const gname = $('#gname-in').value.trim().slice(0, 40) || `${n}'s crew`;
  const btn = e.submitter || $('#newForm button'); btn.disabled = true;
  const { data: code, error } = await sb.rpc('create_group', { gname });
  btn.disabled = false;
  if (error || !code) { status(error?.message?.includes('20 groups') ? error.message : "Couldn't create the group. Try again."); return; }
  if (me()?.nick !== n) saveMe({ nick: n });
  S.groups[code] = { name: gname, owner: S.me, members: [S.me] };
  S.myCodes = [...S.myCodes, code]; $('#gname-in').value = '';
  pick(code); toast(`Group made. Share the code ${code}.`); await load();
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
    S.groups[g] = { ...S.groups[g], members: S.groups[g].members.filter(x => x !== id) };
    write(() => sb.from('members').delete().eq('group_code', g).eq('user_id', id));
    S.view = 'people'; render(); return;
  }
  const b = e.target.closest('[data-k]'); if (!b) return;
  const k = b.dataset.k, to = S.pid, g = S.g;
  S.allCheers = [...S.allCheers, { g, from: S.me, to, k }]; render();
  write(() => sb.from('cheers').insert({ group_code: g, from_id: S.me, to_id: to, k, d: today }));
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
$('#backGroup').addEventListener('click', () => pick(S.myCodes.find(c => S.groups[c])));
$('#leave').addEventListener('click', e => {
  const b = e.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to leave'; return; }
  b.dataset.sure = ''; b.textContent = 'Leave this group';
  const left = S.g;
  S.myCodes = S.myCodes.filter(c => c !== left); delete S.groups[left];
  write(() => sb.from('members').delete().eq('group_code', left).eq('user_id', S.me));
  pick(S.myCodes[0] || null);
});
$('#renameForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('#rename').value.trim().slice(0, 40); if (!v) return; const g = S.g;
  S.groups[g] = { ...S.groups[g], name: v }; render(); toast('Group renamed');
  write(() => sb.from('groups').update({ name: v }).eq('code', g));
});
$('#nickForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#nick2').value.trim().slice(0, 30); if (v) { saveMe({ nick: v }); toast('Name saved'); } });
$('#signout').addEventListener('click', () => sb.auth.signOut());
$('#tabs').addEventListener('click', e => { const a = e.target.closest('a[data-v]'); if (a) { S.view = a.dataset.v; render(); } });
function route() {
  const h = location.hash.slice(1);
  if (['today', 'week', 'people'].includes(h)) { S.view = h; render(); }
  else if (/^[A-Za-z0-9]{6}$/.test(h)) { $('#code-in').value = h.toUpperCase(); if (S.phase === 'ready') { S.g = null; render(); } }
}
addEventListener('hashchange', route);

/* ---------- sign-in ---------- */
const here = () => location.origin + location.pathname;
const authMsg = t => { $('#authMsg').textContent = t || ''; };
const authErr = e => {
  const m = e?.message || '';
  authMsg(/Invalid login/i.test(m) ? "That email and password don't match. Try again or reset your password."
    : /already registered/i.test(m) ? 'That email already has an account. Sign in instead.'
    : /Password should/i.test(m) ? 'Use at least 6 characters for your password.'
    : /valid email|invalid format/i.test(m) ? "That email doesn't look right."
    : /not confirmed/i.test(m) ? 'Confirm your email first: open the link we sent you.'
    : /rate limit/i.test(m) ? 'Too many tries for now. Wait a few minutes and try again.'
    : "Sign-in didn't work. Try again.");
};
const rememberCode = () => { const c = pendingCode(); try { if (c) localStorage.setItem('crew.join', c); } catch (e) { } };
$('#google').addEventListener('click', async () => {
  authMsg(''); rememberCode();
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here() } });
  if (error) authErr(error);
});
$('#modeBtn').addEventListener('click', () => {
  S.signup = !S.signup;
  $('#emailBtn').textContent = S.signup ? 'Create account' : 'Sign in';
  $('#modeBtn').textContent = S.signup ? 'Have an account? Sign in' : 'New here? Create an account';
  $('#pw').autocomplete = S.signup ? 'new-password' : 'current-password'; authMsg('');
});
$('#emailForm').addEventListener('submit', async e => {
  e.preventDefault(); const email = $('#email').value.trim(), password = $('#pw').value;
  if (!email || !password) { authMsg('Enter your email and a password.'); return; }
  authMsg(S.signup ? 'Creating your account…' : 'Signing in…'); rememberCode();
  if (S.signup) {
    const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: here() } });
    if (error) return authErr(error);
    if (!data.session) authMsg(`Almost there: open the link we sent to ${email} to confirm, then sign in.`);
  } else {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return authErr(error);
    authMsg('');
  }
});
$('#forgot').addEventListener('click', async () => {
  const email = $('#email').value.trim(); if (!email) { authMsg('Type your email above first.'); $('#email').focus(); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: here() });
  if (error) return authErr(error);
  authMsg(`If ${email} has an account, a reset link is on its way.`);
});
$('#resetForm').addEventListener('submit', async e => {
  e.preventDefault(); const password = $('#pw2').value;
  if (password.length < 6) { $('#resetMsg').textContent = 'Use at least 6 characters.'; return; }
  const { error } = await sb.auth.updateUser({ password });
  if (error) { $('#resetMsg').textContent = "Couldn't save that password. Try again."; return; }
  $('#pw2').value = ''; toast('Password saved'); onUser(S.authUser);
});

/* ---------- loading data ---------- */
let loadT = null, loading = false, again = false;
function schedule(ms = 300) { clearTimeout(loadT); loadT = setTimeout(load, ms); }
async function all(qb) {
  const out = [];
  for (let i = 0; i < 20; i++) { const { data, error } = await qb().range(i * 1000, i * 1000 + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; }
  return out;
}
async function load() {
  if (!sb || !S.me || S.phase === 'reset') return;
  if (loading || S.busy) { again = true; return; }
  loading = true; again = false;
  const ver = S.ver, uid = S.me;
  try {
    const [mem, grp] = await Promise.all([
      all(() => sb.from('members').select('group_code,user_id').order('joined_at')),
      all(() => sb.from('groups').select('code,name,owner'))
    ]);
    const ids = [...new Set([uid, ...mem.map(m => m.user_id)])];
    const since = add(today, -100);
    const [profs, days, chs] = await Promise.all([
      all(() => sb.from('profiles').select('id,nick,tasks,joined').in('id', ids)),
      all(() => sb.from('days').select('user_id,d,done,full_day').in('user_id', ids).gte('d', since).order('d')),
      all(() => sb.from('cheers').select('group_code,from_id,to_id,k').eq('d', today))
    ]);
    if (uid !== S.me) return;
    if (!profs.some(p => p.id === uid)) {
      const meta = S.authUser?.user_metadata || {};
      const { error } = await sb.from('profiles').insert({ id: uid, nick: String(meta.full_name || meta.name || '').slice(0, 30), tasks: [], joined: today });
      if (error && error.code !== '23505') throw error;
      again = true; return;
    }
    if (ver !== S.ver || S.busy) { again = true; return; }
    const members = {};
    profs.forEach(p => {
      members[p.id] = {
        nick: String(p.nick || '').slice(0, 30), joined: typeof p.joined === 'string' ? p.joined.slice(0, 10) : today,
        tasks: Array.isArray(p.tasks) ? p.tasks.filter(t => t && t.id).map(t => ({ id: String(t.id), t: String(t.t || '').slice(0, 80) })) : []
      };
    });
    const groups = {};
    grp.forEach(g => { groups[g.code] = { name: String(g.name || 'Group').slice(0, 40), owner: g.owner, members: [] }; });
    mem.forEach(m => groups[m.group_code]?.members.push(m.user_id));
    const dd = {};
    days.forEach(r => { (dd[r.user_id] ||= {})[r.d] = { d: r.d, done: Array.isArray(r.done) ? r.done.map(String) : [], all: !!r.full_day }; });
    S.members = members; S.groups = groups; S.days = dd;
    S.myCodes = mem.filter(m => m.user_id === uid).map(m => m.group_code).filter(c => groups[c]);
    S.allCheers = chs.map(c => ({ g: c.group_code, from: c.from_id, to: c.to_id, k: c.k === 'nudge' ? 'nudge' : 'cheer' }));
    if (!S.loaded) {
      S.loaded = true;
      const pc = pendingCode();
      if (pc && !S.myCodes.includes(pc)) { S.g = null; $('#code-in').value = pc; }
      else if (pc) { S.g = pc; clearPending(); }
      else if (!S.myCodes.includes(S.g)) S.g = S.myCodes[0] || null;
    } else if (S.g && !S.myCodes.includes(S.g)) {
      toast('You are no longer in that group.'); S.g = S.myCodes[0] || null; S.view = 'today';
    }
    S.phase = 'ready'; status(''); render();
  } catch (e) {
    console.error(e); status("Couldn't load your groups. Check your connection; it will keep trying.");
    if (!S.loaded) { S.phase = 'ready'; render(); }
    schedule(8000);
  } finally {
    loading = false; if (again) schedule(200);
  }
}

let channel = null;
function onUser(u) {
  if (channel) { sb.removeChannel(channel); channel = null; }
  S.authUser = u || null;
  Object.assign(S, { me: u?.id || null, members: {}, groups: {}, days: {}, myCodes: [], allCheers: [], loaded: false });
  if (!u) { S.phase = 'auth'; render(); return; }
  S.phase = 'loading'; render();
  channel = sb.channel('crew-' + u.id)
    .on('postgres_changes', { event: '*', schema: 'public' }, () => schedule())
    .subscribe();
  load();
}

/* ---------- start ---------- */
async function start() {
  route(); render();
  if (!supabaseConfig?.url || !supabaseConfig?.anonKey) { S.phase = 'setup'; render(); return; }
  if (supabaseConfig.google) { $('#google').hidden = false; $('#googleOr').hidden = false; }
  try {
    const { createClient } = await import(SB);
    sb = createClient(supabaseConfig.url, supabaseConfig.anonKey);
  } catch (e) { console.error(e); status("Couldn't load the app. Check your connection and reload."); return; }
  let last = null;
  sb.auth.onAuthStateChange((event, session) => {
    // Supabase asks that no other calls run inside this callback, so hand off.
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') { S.authUser = session?.user || null; S.me = S.authUser?.id || null; S.phase = 'reset'; render(); return; }
      const id = session?.user?.id || null;
      if (event === 'TOKEN_REFRESHED' || (event === 'USER_UPDATED' && id === last) || (event === 'SIGNED_IN' && id === last && S.phase !== 'auth')) { S.authUser = session?.user || S.authUser; return; }
      last = id; onUser(session?.user);
    }, 0);
  });
  setInterval(() => { const t = ds(new Date()); if (t !== today) { today = t; schedule(0); } }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) schedule(0); });
}
start();
