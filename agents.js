// The brokers' page (#brokers): add a listing, then an editor approves it into the game.
// Works out the address from a listing link's own text. It never opens the link.
const parseListingLink = raw => {
  let u; try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const seg = u.pathname.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  const words = s => s.replace(/[-_+]+/g, ' ').trim(), host = u.hostname;
  const unit = s => s.replace(/\s(?:apt|unit|ste|#)\s*(\S+)$/i, ', Unit $1');
  let m;
  if (/(^|\.)redfin\.com$/.test(host) && /^[A-Z]{2}$/.test(seg[0] || '') && seg[2]) {
    const n = (seg[3] || '').match(/^(?:unit|apt)-(.+)$/i);
    return { address: words(seg[2].replace(/-\d{5}$/, '')) + (n ? ', Unit ' + n[1] : ''), city: words(seg[1]), state: seg[0] };
  }
  if (/(^|\.)realtor\.com$/.test(host) && (m = (seg[1] || '').match(/^(.+?)_(.+?)_([A-Z]{2})_\d{5}/)))
    return { address: unit(words(m[1])), city: words(m[2]), state: m[3] };
  if (/(^|\.)zillow\.com$/.test(host) && seg[0] === 'homedetails' && (m = (seg[1] || '').match(/^(.+)-([A-Z]{2})-\d{5}$/))) {
    // Street and city run together, so split after the street type and any unit.
    const p = words(m[1]).match(/^(\d\S*\s(?:\S+\s)+?(?:st|ave|av|rd|dr|ln|ct|pl|blvd|ter|way|pkwy|cir|sq|hwy|trl|plz|row|aly|loop)(?:\s[nsew]{1,2})?(?:\s(?:apt|unit|ste|#)\s*\S+)?)\s(.+)$/i);
    if (p) return { address: unit(p[1]), city: p[2], state: m[2] };
  }
  return null;
};
{
  const COUNT = 5, MAX_PHOTOS = 10, DRAFT = 'asking-price-draft';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
  const FIELDS = [ // id, label, kind, required, hint
    ['link', 'Link to the listing', 'url', 0, 'Zillow, Redfin and Realtor.com links fill in the address for you. Players see the link after they guess.'],
    ['address', 'Street address', 'text', 1], ['city', 'City', 'text', 1], ['state', 'State', 'text', 1],
    ['agent', 'Your name', 'text', 1], ['brokerage', 'Brokerage', 'text', 1],
    ['email', 'Email', 'email', 1, 'Only used to reach you about this listing. Players never see it.'],
    ['price', 'List price', 'num', 0], ['type', 'Type', ['', 'House', 'Condo', 'Townhouse'], 0],
    ['beds', 'Beds', 'num', 0], ['baths', 'Baths', 'num', 0], ['sqft', 'Square feet', 'num', 0], ['year', 'Year built', 'num', 0],
    ['neighborhood', 'Neighborhood', 'text', 0], ['lot', 'Lot size', 'text', 0], ['hoa', 'Monthly HOA', 'num', 0],
    ['description', 'Short description', 'area', 0, 'Leave out the price. Two sentences is plenty.']
  ];
  // The game can't run a home without these, so the approver fills in any the broker skipped.
  const NEEDED = ['price', 'type', 'beds', 'baths', 'sqft'], MORE = FIELDS.findIndex(f => f[0] === 'price');
  const draw = ([id, label, kind, req, hint]) => {
    const at = `id="f-${id}"${hint ? ` aria-describedby="h-${id}"` : ''}`;
    const el = Array.isArray(kind) ? `<select ${at}>${kind.map(k => `<option>${k}</option>`).join('')}</select>`
      : kind === 'area' ? `<textarea ${at} maxlength="400"></textarea>`
      : `<input ${at} type="${kind === 'num' ? 'text' : kind}"${kind === 'num' ? ' inputmode="decimal"' : ''} maxlength="${kind === 'url' ? 500 : 120}">`;
    return `<div class="f${['link', 'description', 'email', 'address'].includes(id) ? ' wide' : ''}"><label for="f-${id}">${label}${req || NEEDED.includes(id) || id !== 'link' ? '' : ' (optional)'}</label>${el}${hint ? `<small id="h-${id}">${hint}</small>` : ''}</div>`;
  };
  $('fields').innerHTML = FIELDS.slice(0, MORE).map(draw).join('');
  $('morefields').innerHTML = FIELDS.slice(MORE).map(draw).join('');

  let db, assets, photos = [], busy = 0, opened = false;
  const val = id => $('f-' + id).value.trim();
  const say = (id, text, bad) => { $(id).textContent = text; $(id).classList.toggle('bad', !!bad); };
  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('timeout')), ms))]);
  const saveDraft = () => { try { localStorage.setItem(DRAFT, JSON.stringify({ v: Object.fromEntries(FIELDS.map(([id]) => [id, $('f-' + id).value])), photos })); } catch { } };
  const loadDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT)); if (d) { for (const [id] of FIELDS) if (d.v?.[id]) $('f-' + id).value = d.v[id]; photos = d.photos || []; } } catch { } };

  function thumbs() {
    $('thumbs').innerHTML = photos.map((id, i) => `<li><img src="/_blob/${esc(id)}" alt="Photo ${i + 1}">${i ? `<button type="button" data-first="${i}">Make first</button>` : '<span>Shown first</span>'}<button type="button" data-drop="${i}">Remove</button></li>`).join('');
  }
  // Shrinking to a fresh JPEG also strips the location data phones put in photos.
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('encode')), 'image/jpeg', .82));
    } finally { URL.revokeObjectURL(url); }
  }
  async function addPhotos(files) {
    const room = MAX_PHOTOS - photos.length, list = files.slice(0, room), failed = [];
    busy++;
    for (const [i, f] of list.entries()) {
      say('photomsg', `Uploading ${i + 1} of ${list.length}…`);
      let blob; try { blob = await shrink(f); } catch { failed.push(`${f.name} couldn't be opened. Save it as a JPEG and try again.`); continue; }
      try { photos.push((await assets.upload(blob)).id); thumbs(); saveDraft(); }
      catch (e) { failed.push(`${f.name}: ${e.message || 'the upload failed. Try again.'}`); }
    }
    busy--;
    if (files.length > room) failed.push(`Only ${MAX_PHOTOS} photos fit, so the rest were skipped.`);
    say('photomsg', failed.join(' '), failed.length);
  }

  const number = v => { const n = +String(v).replace(/[$,\s]/g, ''); return n > 0 ? n : null; };
  function read() {
    const out = {};
    for (const [id, label, kind, req] of FIELDS) {
      const v = val(id);
      if (!v) { if (req) return [id, `Add this first: ${label.toLowerCase()}.`]; out[id] = null; continue; }
      if (kind === 'num') { const n = number(v); if (!n && !/^\$?0$/.test(v)) return [id, `${label} needs to be a number.`]; out[id] = n || null; } else out[id] = v;
    }
    if (out.link && !/^https:\/\/\S+\.\S+/.test(out.link)) return ['link', 'The listing link needs to start with https://.'];
    if (out.price && out.price < 10000) return ['price', 'Enter the full list price, such as 450,000.'];
    if (!/^\S+@\S+\.\S+$/.test(out.email)) return ['email', "That email address doesn't look right."];
    return [null, out];
  }
  async function submit(e) {
    e.preventDefault();
    const [bad, data] = read();
    if (bad) { say('sendmsg', data, true); if ($('morefields').contains($('f-' + bad))) $('more').open = true; $('f-' + bad).focus(); return; }
    if (busy) return say('sendmsg', 'Wait for the photos to finish uploading.', true);
    if (!photos.length) { say('sendmsg', 'Add at least one photo.', true); $('files').focus(); return; }
    if (!$('rights').checked) { say('sendmsg', 'Tick the box to confirm you have permission to share the photos.', true); $('rights').focus(); return; }
    $('send').disabled = true; say('sendmsg', 'Sending…');
    try {
      await db.collection('submissions').add({ ...data, photos, rightsConfirmed: true, status: 'waiting', at: new Date().toISOString() });
      const keep = ['agent', 'brokerage', 'email'].map(id => [id, $('f-' + id).value]);
      $('addform').reset(); for (const [id, v] of keep) $('f-' + id).value = v;
      photos = []; thumbs(); saveDraft(); say('linkmsg', '');
      say('sendmsg', `${data.address} is in. It goes into the game once it's approved.`);
      queue();
    } catch (err) { say('sendmsg', "That didn't send. Your details are still here, so try again.", true); console.error(err); }
    $('send').disabled = false;
  }

  let subs = [], live = [];
  const nextDay = d => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
  const filled = d => live.filter(l => l.day === d).length;
  // Fill the earliest day with room. Only an empty game, or a half-filled today, may use today.
  function openDay() {
    let d = Game.today();
    if (live.length && (!filled(d) || filled(d) >= COUNT)) d = nextDay(d);
    while (filled(d) >= COUNT) d = nextDay(d);
    return d;
  }
  const dayName = d => d === Game.today() ? 'today' : new Date(d + 'T12:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  async function queue() {
    try {
      const [s, l] = await within(Promise.all([db.collection('submissions').limit(1000).get(), db.collection('listings').limit(1000).get()]), 10000);
      subs = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.at).localeCompare(String(b.at)));
      live = l.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) { console.error(e); return say('queuemsg', "The list didn't load. Refresh to try again.", true); }
    const waiting = subs.filter(s => s.status === 'waiting'), days = [...new Set(live.map(l => l.day))].filter(d => d >= Game.today()).sort();
    say('queuemsg', waiting.length ? `${waiting.length} waiting for approval.` : 'Nothing is waiting for approval.');
    $('days').innerHTML = days.map(d => `<li><b>${esc(dayName(d))}</b>: ${filled(d)} of ${COUNT} homes ready${filled(d) < COUNT ? '. Players see sample homes until all five are in.' : '.'}</li>`).join('');
    const typing = Object.fromEntries([...$('subs').querySelectorAll('[data-need]')].map(e => [e.id, e.value]));
    const gaps = s => { const g = NEEDED.filter(k => !s[k]); return !g.length ? '' : `<div class="gaps">${g.map(k => { const id = `n-${esc(s.id)}-${k}`, [, label, kind] = FIELDS.find(f => f[0] === k); return `<label for="${id}">${label}${k === 'type' ? `<select id="${id}" data-need>${kind.map(o => `<option>${o}</option>`).join('')}</select>` : `<input id="${id}" data-need inputmode="decimal">`}</label>`; }).join('')}</div>`; };
    const card = (s, btns) => `<li class="sub"><img src="/_blob/${esc(s.photos?.[0])}" alt=""><div><b>${esc(s.address)}</b><br>${esc(s.city)}, ${esc(s.state)}. ${[s.price && '$' + Number(s.price).toLocaleString('en-US'), s.beds && esc(s.beds) + ' bed', s.baths && esc(s.baths) + ' bath'].filter(Boolean).map(x => x + ', ').join('')}${esc(s.photos?.length)} photo${s.photos?.length === 1 ? '' : 's'}<br><small>${esc(s.agent)}, ${esc(s.brokerage)}, ${esc(s.email)}${/^https:\/\//.test(s.link) ? `. <a href="${esc(s.link)}" target="_blank" rel="noopener">Check the listing</a>` : ''}</small>${s.status === 'waiting' ? gaps(s) : ''}</div><div class="acts">${btns}</div></li>`;
    $('subs').innerHTML = waiting.map(s => card(s, `<button type="button" data-yes="${esc(s.id)}">Approve</button><button type="button" data-no="${esc(s.id)}">Decline</button>`)).join('') +
      subs.filter(s => s.status === 'approved' && s.day >= Game.today()).map(s => card(s, `<span>Playing ${esc(dayName(s.day))}</span><button type="button" data-out="${esc(s.id)}">Take out</button>`)).join('');
    for (const k in typing) if ($(k)) $(k).value = typing[k];
  }
  async function decide(b) {
    const { yes, no, out } = b.dataset, id = yes || no || out, s = subs.find(x => x.id === id), row = db.doc('submissions/' + id), home = db.doc('listings/' + id);
    const add = {};
    if (yes) for (const k of NEEDED) if (!s[k]) {
      const el = $(`n-${id}-${k}`); add[k] = k === 'type' ? el.value : number(el.value);
      if (!add[k] || (k === 'price' && add[k] < 10000)) { say('queuemsg', `Look up ${s.address} and fill in its ${FIELDS.find(f => f[0] === k)[1].toLowerCase()} first.`, true); return el.focus(); }
    }
    $('subs').querySelectorAll('button').forEach(x => x.disabled = true);
    try {
      if (yes) {
        const day = openDay(), pub = Object.fromEntries(['address', 'neighborhood', 'type', 'price', 'beds', 'baths', 'sqft', 'year', 'lot', 'hoa', 'description', 'agent', 'brokerage', 'link'].map(k => [k, add[k] ?? s[k] ?? null]));
        await home.set({ ...pub, city: `${s.city}, ${s.state}`, photos: s.photos, day, slot: Date.now() });
        await row.update({ ...add, status: 'approved', day });
      } else { if (out) await home.delete(); await row.update({ status: out ? 'waiting' : 'declined', day: null }); }
      await queue();
    } catch (e) { console.error(e); await queue(); say('queuemsg', "That change didn't save. Try again.", true); }
  }

  async function open() {
    if (opened) return; opened = true;
    try { [db, assets] = await within(Promise.all([window.claude?.use('db'), window.claude?.use('assets')]), 60000); } catch { }
    if (!db || !assets) return say('gate', "Adding listings is open to invited brokers. If you were invited, make sure you're signed in and refresh.");
    $('gate').hidden = true; $('tools').hidden = false; loadDraft(); thumbs(); queue();
  }
  function route() {
    const on = location.hash === '#brokers';
    $('agents').hidden = !on; $('play').hidden = on; $('how').hidden = on;
    if (on) open();
  }
  $('f-link').oninput = e => {
    const a = parseListingLink(e.target.value);
    if (a) for (const k in a) $('f-' + k).value = a[k];
    say('linkmsg', a ? 'Address filled in from the link. Please check it.' : '');
  };
  $('addform').oninput = saveDraft;
  $('addform').onsubmit = submit;
  $('files').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addPhotos(f); };
  $('thumbs').onclick = e => {
    const { first, drop } = e.target.dataset;
    if (first) photos.unshift(...photos.splice(first, 1));
    else if (drop) { const [id] = photos.splice(drop, 1); assets.delete(id).catch(console.error); } else return;
    thumbs(); saveDraft();
  };
  $('subs').onclick = e => { const b = e.target.closest('button'); if (b) decide(b); };
  addEventListener('hashchange', route);
  route();
}
