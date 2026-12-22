{
  // Day 1 of the game. Changing this renumbers every puzzle.
  const LAUNCH = '2026-12-22', KEY = 'asking-price-v1', COUNT = 5;
  const ARTIFACT = 'https://claude.ai/artifact/S7jRggBRVshDFiXywBjgb1';
  // Higher is better: [most percent off the asking price, points].
  const TIERS = [[0, 100], [2, 90], [5, 75], [10, 60], [15, 45], [20, 30], [30, 15], [Infinity, 0]], PERFECT = COUNT * TIERS[0][1];
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
  const num = n => Math.round(n).toLocaleString('en-US'), usd = n => '$' + num(n);

  // One clock for every player: the date in US Eastern time.
  const eastern = () => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const today = () => { const p = eastern(); return `${p.year}-${p.month}-${p.day}`; };
  const dayNo = d => Math.round((Date.parse(d) - Date.parse(LAUNCH)) / 864e5) + 1;

  const points = (g, p) => TIERS.find(([max]) => Math.abs(g - p) * 100 <= max * p)[1];
  const pts = n => n + (n === 1 ? ' point' : ' points');
  const square = s => s >= 90 ? '🟩' : s >= 60 ? '🟨' : s >= 15 ? '🟧' : '⬛';
  const playUrl = () => /(^|\.)claude/.test(location.hostname) ? ARTIFACT : location.origin + location.pathname;

  let mem = {};
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || mem; } catch { return mem; } };
  const save = s => { mem = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { } };

  let date, homes, guesses, shown, view, set;
  const total = () => guesses.reduce((t, g, i) => t + points(g, homes[i].price), 0);
  const persist = () => { const s = load(); s[date] = { set, guesses, score: guesses.length === COUNT ? total() : null }; save(s); };

  // Stand-in picture for a real home that came without photos.
  const drawing = h => ({ standIn: true, style: { Condo: 'flat', Townhouse: 'row' }[h.type] || 'ranch', setting: h.type === 'House' ? 'hills' : 'city', wall: '#c9b48f', roof: h.type === 'House' ? '#6b4a3a' : '#e0d5c0' });

  // Homes that agents added and an editor approved for this day.
  async function fromAgents(d) {
    if (!window.claude?.use) return null;
    const ask = (async () => {
      const db = await claude.use('db'); if (!db) return null;
      const got = (await db.collection('listings').where('day', '==', d).get()).docs.map(x => ({ id: x.id, ...x.data() }));
      const ok = got.filter(h => h.price > 0 && h.photos?.length).sort((a, b) => a.slot - b.slot || (a.id < b.id ? -1 : 1)).slice(0, COUNT);
      return ok.length < COUNT ? null : { homes: ok.map(h => ({ ...h, price: +h.price, photos: h.photos.map(p => '/_blob/' + p) })), sample: false, set: ok.map(h => h.id).join() };
    })().catch(e => (console.error(e), null));
    return Promise.race([ask, new Promise(r => setTimeout(r, 10000, null))]);
  }

  // Today's agent homes win, then a file for the day, then the sample homes.
  async function getHomes(d) {
    const own = await fromAgents(d); if (own) return own;
    try { const r = await fetch(`daily/${d}.json`); if (r.ok) return { homes: (await r.json()).slice(0, COUNT).map(h => h.photos?.length || h.art ? h : { ...h, art: drawing(h) }), sample: false, set: 'file' }; } catch { }
    const r = await fetch('homes.json'); if (!r.ok) throw Error('homes ' + r.status);
    const all = await r.json(), sets = Math.floor(all.length / COUNT), i = ((dayNo(d) - 1) % sets + sets) % sets;
    return { homes: all.slice(i * COUNT, i * COUNT + COUNT), sample: true, set: 'sample' };
  }

  const photo = (h, i) => `<img src="${esc(h.photos[i])}" alt="Photo ${i + 1} of the home">`;
  function picture() {
    const h = homes[shown], done = guesses.length > shown, n = h.photos?.length;
    $('art').innerHTML = n ? photo(h, view) : view ? Art.kitchen(h.art) : Art.outside(h.art, done && usd(h.price));
    const names = n ? h.photos.map((_, i) => (h.photos.length > 4 ? '' : 'Photo ') + (i + 1)) : h.art.standIn ? [] : ['Outside', 'Kitchen'];
    $('views').innerHTML = !names.length ? '<span>Drawing, not the actual home</span>' : names.map((t, i) => `<button type="button" data-v="${i}" aria-pressed="${i === view}">${t}</button>`).join('');
    $('pic').classList.toggle('open', done);
  }
  function pips() {
    $('pips').innerHTML = homes.map((h, i) => `<li class="${i === shown ? 'now' : i < guesses.length ? 'done' : ''}"${i === shown ? ' aria-current="step"' : ''}>${i < guesses.length ? num(points(guesses[i], h.price)) : 'Home ' + (i + 1)}</li>`).join('');
  }
  const credit = h => (h.agent ? `<p class="credit">Listed by ${esc(h.agent)}, ${esc(h.brokerage)}. ${/^https:\/\//.test(h.link) ? `<a href="${esc(h.link)}" target="_blank" rel="noopener">See the full listing</a>` : ''}</p>` : '');
  function answer() {
    const h = homes[shown], g = guesses[shown], off = Math.abs(g - h.price), s = points(g, h.price);
    $('out').innerHTML = `<div class="duo"><div><span>Asking price</span><b>${usd(h.price)}</b></div><div><span>Your guess</span><b>${usd(g)}</b></div></div><p class="big" style="margin:14px 0 6px">${pts(s)}</p><p>${g === h.price ? 'Exactly right.' : `You were ${(Math.ceil(off / h.price * 1000 - 1e-9) / 10).toLocaleString('en-US')}% too ${g > h.price ? 'high' : 'low'} (${usd(off)}).`}</p>${credit(h)}`;
    $('next').textContent = shown === COUNT - 1 ? "See today's total" : 'Next home';
  }
  function show(i, focus) {
    shown = i; view = 0;
    const h = homes[i], done = guesses.length > i;
    $('game').hidden = false; $('end').hidden = true;
    $('addr').textContent = h.address;
    $('where').textContent = [h.neighborhood, h.city].filter(Boolean).join(', ');
    $('facts').innerHTML = [['Beds', h.beds], ['Baths', h.baths], ['Sq ft', h.sqft && num(h.sqft)], ['Type', h.type], ['Built', h.year], h.lot ? ['Lot', h.lot] : ['HOA', h.hoa && usd(h.hoa) + '/mo'], h.lot && h.hoa && ['HOA', usd(h.hoa) + '/mo']].filter(f => f && f[1] != null).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
    $('desc').textContent = h.description || '';
    $('form').hidden = done; $('ans').hidden = !done; $('err').hidden = true;
    $('guess').value = ''; $('slide').value = 500;
    if (done) answer();
    pips(); picture();
    if (focus) { $('addr').focus({ preventScroll: true }); scrollTo(0, 0); }
  }

  function streak(s) {
    let n = 0, t = Date.parse(date);
    while (s[new Date(t).toISOString().slice(0, 10)]?.score != null) { n++; t -= 864e5; }
    return n;
  }
  function finish(focus) {
    shown = -1; pips();
    $('game').hidden = true; $('end').hidden = false; $('copy').hidden = true; $('share').textContent = 'Copy score and link';
    $('total').textContent = `${total()} / ${PERFECT}`;
    $('list').innerHTML = homes.map((h, i) => { const s = points(guesses[i], h.price); return `<div class="res">${h.photos?.length ? photo(h, 0) : Art.outside(h.art, null, false)}<div><p><b>${esc(h.city)}</b></p><p><small>Asking ${usd(h.price)}. You said ${usd(guesses[i])}.</small></p></div><b>${pts(s)}</b></div>`; }).join('');
    const s = load(), scores = Object.values(s).map(d => d.score).filter(x => x != null);
    $('stats').innerHTML = [['Days played', scores.length], ['Current streak', streak(s)], ['Average', (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)], ['Best', Math.max(...scores)], ['Next homes in', '<span id="clock" style="all:unset"></span>']].map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');
    tick();
    if (focus) { $('endh').focus({ preventScroll: true }); scrollTo(0, 0); }
  }
  function tick() {
    if (!homes || shown !== -1) return;
    if (today() !== date) return start();
    const p = eastern(), left = 86400 - (p.hour * 3600 + p.minute * 60 + +p.second), z = n => String(n).padStart(2, '0');
    if ($('clock')) $('clock').textContent = `${z(Math.floor(left / 3600))}:${z(Math.floor(left / 60) % 60)}:${z(left % 60)}`;
  }

  async function start() {
    date = today(); homes = null;
    try {
      const got = await getHomes(date);
      homes = got.homes; set = got.set; $('note').hidden = !got.sample;
      const old = load()[date]; // guesses only count for the homes they were made on
      guesses = old && (old.set || 'sample') === set ? old.guesses.slice(0, COUNT) : [];
      if (guesses.length === COUNT) persist(); // rescore days saved under older rules
      $('msg').hidden = true;
      $('day').textContent = `Day ${dayNo(date)}, ${new Date(date + 'T12:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`;
      guesses.length === COUNT ? finish() : show(guesses.length);
    } catch (e) { console.error(e); $('msg').hidden = false; $('msg').textContent = "Today's homes didn't load. Refresh to try again."; }
  }

  // Slider runs on a log scale from $50K to $10M.
  const fromSlide = v => { const n = 5e4 * 200 ** (v / 1000), step = n < 1e6 ? 5e3 : 5e4; return Math.round(n / step) * step; };
  const toSlide = n => Math.log(Math.max(5e4, n) / 5e4) / Math.log(200) * 1000;
  const typed = () => +$('guess').value.replace(/\D/g, '');
  $('slide').oninput = e => { $('guess').value = num(fromSlide(e.target.value)); $('err').hidden = true; };
  $('guess').oninput = e => {
    const el = e.target, after = el.value.slice(el.selectionStart).replace(/\D/g, '').length, n = el.value.replace(/\D/g, '').slice(0, 9);
    el.value = n ? num(+n) : ''; $('err').hidden = true;
    let at = el.value.length; for (let k = after; k > 0 && at > 0;) if (/\d/.test(el.value[--at])) k--;
    el.setSelectionRange(at, at);
    if (n) $('slide').value = toSlide(+n);
  };
  $('form').onsubmit = e => {
    e.preventDefault();
    const g = typed();
    if (g < 1000) { $('err').textContent = g ? 'Enter the full price, such as 450,000.' : 'Enter a price first.'; $('err').hidden = false; $('guess').focus(); return; }
    if (guesses.length !== shown) return;
    guesses.push(g); view = 0;
    // Draw the price under its cover, then slide the cover away.
    picture(); $('pic').classList.remove('open'); $('pic').getBoundingClientRect(); $('pic').classList.add('open');
    persist(); pips(); answer(); $('form').hidden = true; $('ans').hidden = false; $('next').focus({ preventScroll: true });
  };
  $('next').onclick = () => shown === COUNT - 1 ? finish(true) : show(shown + 1, true);
  $('views').onclick = e => { const b = e.target.closest('button'); if (b) { view = +b.dataset.v; picture(); $('views').children[view].focus(); } };
  $('share').onclick = async () => {
    const text = `Asking price, day ${dayNo(date)}: ${total()}/${PERFECT}\n${guesses.map((g, i) => square(points(g, homes[i].price))).join('')}\nCan you beat me? ${playUrl()}`;
    try { await navigator.clipboard.writeText(text); $('share').textContent = 'Copied'; }
    catch { $('copy').value = text; $('copy').hidden = false; $('copy').select(); }
  };
  $('tiers').innerHTML = TIERS.map(([max, p]) => `<tr><td>${max === 0 ? 'Exactly right' : max === Infinity ? 'Further off' : 'Within ' + max + '%'}</td><td>${pts(p)}</td></tr>`).join('');
  $('how').onclick = () => $('help').showModal();
  $('shut').onclick = () => $('help').close();
  window.Game = { today };
  setInterval(tick, 1000);
  start();
}
