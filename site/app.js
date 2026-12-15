'use strict';
const catalog = window.CATALOG;
const orchCatalog = window.CATALOG_ORCH;
const libCatalog = window.CATALOG_LIB;
const catalogs = { [catalog.version]: catalog, [orchCatalog.version]: orchCatalog, [libCatalog.version]: libCatalog };
// Each excerpt remembers which catalogue it came from (work ids can repeat across catalogues).
for (const c of Object.values(catalogs)) for (const e of c.excerpts) Object.defineProperty(e, '_cat', { value: c });
const allExcerpts = Object.values(catalogs).flatMap(c => c.excerpts);
const catOf = d => catalogs[d.catalogVersion];
const KEY = 'musical-flashbacks:collection-v2';
const XKEY = 'musical-flashbacks:extras-v1';
const CLIP = 25, HEARD_AFTER = 5;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const letter = (d, id) => String.fromCharCode(65 + d.initialOrder.indexOf(id));
const composerOf = id => libCatalog.composers.find(c => c.id === id) || catalog.composers.find(c => c.id === id);
const workOf = e => e._cat.works.find(w => w.id === e.workId);
const isEvent = e => e.provider === 'event';

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const totalPairs = n => n * (n - 1) / 2;
const musicIds = d => resolveExcerpts(catOf(d), d).filter(e => !isEvent(e)).map(e => e.id);

/* ---------- storage ---------- */
let state = emptyCollection();
let extras = { results: {}, challenges: {}, name: '' };
try { state = restoreCollection(JSON.parse(localStorage.getItem(KEY) || 'null'), catalogs); } catch {}
try {
  const x = JSON.parse(localStorage.getItem(XKEY) || 'null');
  if (x && typeof x === 'object') extras = { teaching: x.teaching === true, results: x.results || {}, challenges: x.challenges || {}, name: typeof x.name === 'string' ? x.name : '', home: x.home === 'orchestral' ? 'orchestral' : undefined, builder: validBuild(x.builder), builderId: typeof x.builderId === 'string' ? x.builderId : null };
} catch {}
function validBuild(b) {
  if (!b || typeof b !== 'object') return undefined;
  const ens = Array.isArray(b.ensembles) ? b.ensembles.filter(x => ['chamber', 'piano', 'orchestral', 'symphony'].includes(x)) : [];
  const comps = Array.isArray(b.composers) ? b.composers.filter(x => libCatalog.composers.some(c => c.id === x)) : [];
  const picks = Array.isArray(b.picks) ? [...new Set(b.picks.filter(id =>
    libCatalog.works.some(w => w.id === id && !w.retired && w.kind !== 'event')))].slice(0,6) : [];
  return { picks, span: [10,15,30].includes(b.span) ? b.span : 0, manual: b.manual === true, ensembles: ens, composers: comps, size: b.size === 10 ? 10 : 6, moments: b.moments === true };
}
const firstVisit = !state.definitions.length;
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(XKEY, JSON.stringify(extras)); }
  catch { $('notice').textContent = 'This browser is not saving progress (private mode?). Keep this tab open.'; }
}

/* ---------- daily puzzle ---------- */
const EPOCH = new Date(2026, 10, 20); // Daily #1
function todayNumber() {
  const n = new Date();
  return Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - EPOCH) / 864e5) + 1;
}
const DAILY_MODES = [{ kind: 'composer', composerId: 'beethoven' }, { kind: 'mixed' }, { kind: 'composer', composerId: 'brahms' }];
function dailyDefinition(n) {
  const id = 'daily-' + n;
  const existing = state.definitions.find(d => d.id === id);
  if (existing) return existing;
  const mode = DAILY_MODES[((n - 1) % 3 + 3) % 3];
  const rand = seededRandom(n * 7919 + 104729);
  const pool = validSelections(catalog, mode);
  const chosen = pool[Math.floor(rand() * pool.length)];
  const ids = chosen.map(e => e.id);
  const correct = [...chosen].sort((a, b) => workOf(a).year - workOf(b).year).map(e => e.id);
  let order;
  do {
    order = [...ids];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  } while (scoreOrder(order, correct).pairs > 9); // start from a genuinely scrambled order
  return {
    id, catalogVersion: catalog.version, mode,
    createdAt: EPOCH.getTime() + (n - 1) * 864e5,
    excerpts: chosen.map(({ id, version }) => ({ id, version })),
    initialOrder: order,
  };
}
const dayOf = d => d && d.id.startsWith('daily-') ? Number(d.id.slice(6)) : null;

/* ---------- app state ---------- */
let active = null;
let confirmReveal = false;
const game = () => state.attempts[active.id];
function save(g) { state = updateAttempt(state, active, g, catOf(active)); persist(); }
function select(d, { scroll = false } = {}) {
  if (active && active.id !== d.id) stop();
  active = d;
  confirmReveal = false;
  state = addDefinition(state, d);
  state.latest.current = d.id;
  if (!dayOf(d) && d.mode.kind !== 'custom') { state.latest.practice = d.id; $('mode').value = modeKey(d.mode); }
  persist();
  render();
  if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
}
function newPractice() {
  const v = $('mode').value;
  if (v === 'orchestral') { select(orchestralDefinition()); return; }
  const mode = v === 'mixed' ? { kind: 'mixed' } : { kind: 'composer', composerId: v };
  const history = selectionHistory(state, catalogs).filter(h => h.workIds.every(id => catalog.works.some(w => w.id === id)));
  select(generateDefinition(catalog, mode, state.familiarity, history));
}
// Orchestral: three Beethoven + three Brahms orchestral works, Apple Music previews.
function orchestralDefinition() {
  const c = orchCatalog, fam = state.familiarity;
  const last = [...state.definitions].reverse().find(d => d.mode.kind === 'orchestral');
  const lastSig = last ? signature(last.excerpts.map(e => e.id)) : '';
  const pickFrom = cid => {
    const es = c.excerpts.filter(e => workOf(e).composerId === cid);
    // Prefer works this browser hasn't heard yet, then shuffle.
    es.forEach(e => e._r = Math.random() + (fam[e.workId]?.heard ? 1 : 0));
    return es.sort((a, b) => a._r - b._r).slice(0, 3);
  };
  let chosen;
  for (let tries = 0; tries < 20; tries++) {
    chosen = [...pickFrom('beethoven'), ...pickFrom('brahms')];
    if (signature(chosen.map(e => e.id)) !== lastSig) break;
  }
  const correct = [...chosen].sort((a, b) => workOf(a).year - workOf(b).year).map(e => e.id);
  let order;
  do {
    order = chosen.map(e => e.id);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  } while (scoreOrder(order, correct).pairs > 9);
  return {
    id: crypto.randomUUID(), catalogVersion: c.version, mode: { kind: 'orchestral' }, createdAt: Date.now(),
    excerpts: chosen.map(({ id, version }) => ({ id, version })), initialOrder: order,
  };
}
function correctOrder(d) {
  return resolveExcerpts(catOf(d), d).sort((a, b) => workOf(a).year - workOf(b).year).map(e => e.id);
}
function modeName(m) { return m.kind === 'mixed' ? 'Mixed' : m.kind === 'orchestral' ? 'Orchestral' : m.kind === 'custom' ? 'Custom' : composerOf(m.composerId).name; }

/* ---------- audio ---------- */
const audios = new Map();
let playing = null, raf = 0;
function audioFor(e) {
  let a = audios.get(e.id);
  if (!a) { a = new Audio(); a.preload = 'none'; if (e.audioPath) a.src = e.audioPath; audios.set(e.id, a); }
  return a;
}
// Apple preview URLs can change; refresh from the iTunes lookup API once per session.
const appleFresh = new Map();
async function refreshApple(e, a) {
  if (e.provider !== 'apple' || appleFresh.has(e.id)) return;

  try {
    // Ask the player's own Apple store first (e.g. Japan), then the US; keep the saved link if both fail.
    const region = ((navigator.languages || [navigator.language]).map(l => (l.split('-')[1] || '')).find(r => /^[A-Za-z]{2}$/.test(r)) || '').toUpperCase();
    for (const country of [...new Set([region, 'US'].filter(Boolean))]) {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3000);
      try {
        const r = await fetch('https://itunes.apple.com/lookup?country=' + country + '&id=' + e.appleId, { signal: ctl.signal });
        const url = (await r.json()).results?.[0]?.previewUrl;
        if (url) { appleFresh.set(e.id, true); if (url !== a.src) a.src = url; break; }
      } catch {} finally { clearTimeout(t); }
    }
  } catch {}
}
function stop() {
  cancelAnimationFrame(raf);
  if (playing) { const a = audios.get(playing.id); if (a) { a.pause(); a.volume = 1; } }
  playing = null;
  paintPlayers();
}
async function toggle(id) {
  if (playing && playing.id === id) { stop(); return; }
  stop();
  const e = allExcerpts.find(x => x.id === id);
  const a = audioFor(e);
  if (e.provider === 'apple' && !appleFresh.has(e.id)) { playing = { id, loading: true }; paintPlayers(); await refreshApple(e, a); if (!playing || playing.id !== id) return; }
  const me = playing = { id, start: e.provider === 'apple' ? (e.excerptStart || 0) : e.excerptStart, loading: true };
  paintPlayers();
  try {
    if (!a.src) throw Error('No preview available');
    if (a.readyState < 1) await new Promise((res, rej) => { a.onloadedmetadata = res; a.onerror = rej; a.load(); });
    if (playing !== me) return;
    a.currentTime = me.start;
    a.volume = 1;
    await a.play();
    if (playing !== me) { a.pause(); return; }
    me.loading = false;
    a.onended = () => { if (playing === me) finish(me); };
    // Game logic runs on timeupdate (keeps working in background tabs); the ring repaints per frame.
    a.ontimeupdate = () => {
      if (playing !== me) return;
      const t = a.currentTime - me.start;
      if (t >= HEARD_AFTER) markHeard(id);
      if (t >= CLIP) finish(me);
    };
    const tick = () => {
      if (playing !== me) return;
      const t = Math.max(0, a.currentTime - me.start);
      try { a.volume = t > CLIP - 1.5 ? Math.max(0, (CLIP - t) / 1.5) : 1; } catch {}
      if (t >= CLIP) { finish(me); return; }
      paintRing(id, t / CLIP);
      raf = requestAnimationFrame(tick);
    };
    paintPlayers();
    tick();
  } catch {
    if (playing !== me) return;
    appleFresh.delete(id);
    playing = null;
    paintPlayers();
    $('notice').textContent = 'That recording could not start — check your connection and try again.';
  }
}
function finish(me) { markHeard(me.id); stop(); }
const RING = 2 * Math.PI * 25;
function paintRing(id, f) {
  for (const c of document.querySelectorAll('[data-play="' + id + '"] .bar')) c.style.strokeDashoffset = String(RING * (1 - Math.min(1, f)));
}
function paintPlayers() {
  document.querySelectorAll('[data-play]').forEach(b => {
    const on = playing && playing.id === b.dataset.play;
    b.classList.toggle('loading', !!(on && playing.loading));
    b.querySelector('.glyph').textContent = on ? '❚❚' : '▶';
    b.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + b.dataset.label);
    if (!on) paintRing(b.dataset.play, 0);
  });
}
function markHeard(id) {
  const g = game();
  if (!active || g.heard.includes(id) || !active.initialOrder.includes(id)) return;
  save({ ...g, heard: [...g.heard, id] });
  const b = document.querySelector('[data-badge="' + id + '"]');
  if (b) b.classList.add('heard');
  paintProgress();
}

/* ---------- rendering ---------- */
function paintProgress() {
  const g = game();
  if (g.submitted) { $('progress').innerHTML = ''; return; }
  const ids = musicIds(active), n = ids.filter(id => g.heard.includes(id)).length;
  $('progress').innerHTML = ids.map(id => '<span class="pip' + (g.heard.includes(id) ? ' on' : '') + '"></span>').join('') +
    '<span>&nbsp;Heard ' + n + ' of ' + ids.length + (n === ids.length ? ' — ready when you are' : '') + '</span>';
}
function verdictFor(g, correct, id) {
  const diff = Math.abs(g.order.indexOf(id) - correct.indexOf(id));
  return { diff, guess: g.order.indexOf(id) + 1 };
}
function composerPicker(id, letter, options, selected) {
  return '<select class="composer-pick" aria-label="Composer for excerpt ' + letter + '" data-guess="' + esc(id) + '">' +
    '<option value="">Guess the composer…</option>' +
    options.map(c => '<option value="' + esc(c.id) + '"' + (selected === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>';
}
const playBtn = (id, label) =>
  '<button class="play" data-play="' + esc(id) + '" data-label="' + esc(label) + '" aria-label="Play ' + esc(label) + '">' +
  '<svg viewBox="0 0 54 54" aria-hidden="true"><circle class="track" cx="27" cy="27" r="25"/><circle class="bar" cx="27" cy="27" r="25" stroke-dasharray="' + RING + '" stroke-dashoffset="' + RING + '"/></svg>' +
  '<span class="glyph">▶</span></button>';

function comparison(d, g, correct, byId) {
  const tracks = correct.filter(id => !isEvent(byId.get(id))).map(id => ({ id, year: workOf(byId.get(id)).year }));
  const pair = listeningPair(tracks, g.order);
  if (!pair) return '';
  const [a,b] = pair.ids.map(id => letter(d,id));
  const note = pair.reversed ? 'You put ' + b + ' before ' + a + '.' : 'The closest two in time.';
  const prompt = extras.teaching ? '<p class="discussion">Which detail made one sound later to you? Try comparing the rhythm or the way the melody is passed around.</p>' : '';
  return '<section class="relisten"><h2>Hear them again</h2><p class="sub">' + note + ' They’re ' +
    (pair.gap === 1 ? 'one year' : pair.gap + ' years') + ' apart.</p><div class="duet">' +
    pair.ids.map(id => {
      const w = workOf(byId.get(id)), name = composerOf(w.composerId).name;
      return '<div>' + playBtn(id, 'comparison ' + letter(d,id) + ', ' + name) +
        '<div><small>' + letter(d,id) + ' · ' + w.year + '</small><b>' + esc(name) + '</b><span>' + esc(w.title) + '</span></div></div>';
    }).join('') + '</div>' + prompt + '</section>';
}

function render() {
  if (!validOrder(game().order, active.initialOrder)) save({ ...game(), order: [...active.initialOrder] });
  const g = game(), d = active, day = dayOf(d);
  const es = resolveExcerpts(catOf(d), d);
  const byId = new Map(es.map(e => [e.id, e]));
  const correct = correctOrder(d);
  const isDaily = !!day;

  const custom = d.mode.kind === 'custom';
  showView('game');
  $('tab-daily').setAttribute('aria-pressed', String(isDaily));
  $('tab-practice').setAttribute('aria-pressed', String(!isDaily && !custom));
  $('tab-build').setAttribute('aria-pressed', String(custom));
  $('practice-bar').hidden = isDaily || custom;
  $('custom-bar').hidden = !custom;
  const repeatable = custom && extras.builder && extras.builderId === d.id;
  $('c-again').textContent = repeatable ? (extras.builder.manual ? 'Shuffle these six' : 'New set, same settings') : 'Build your own set';
  $('c-change').hidden = !repeatable;
  $('c-again').onclick = () => repeatable ? buildAndPlay(extras.builder) : openBuilder();
  const n = d.initialOrder.length, total = totalPairs(n);
  const music = es.filter(e => !isEvent(e)), moments = es.length - music.length;

  const options = [...new Set(music.map(e => workOf(e).composerId))].map(composerOf)
    .sort((a, b) => a.name.localeCompare(b.name));
  const guessing = options.length > 1 && g.guessOn;
  $('guess-switch').hidden = g.submitted || options.length < 2;
  $('guess-on').checked = !!guessing;
  $('guess-on').onchange = () => { save({ ...game(), guessOn: $('guess-on').checked }); render(); };

  const orch = d.mode.kind === 'orchestral';
  if (custom) {
    const names = options.map(c => c.name);
    const symphonies = music.every(e => workOf(e).genre === 'symphony');
    const ens = [...new Set(music.map(e => workOf(e).ensemble))].map(x => ({ chamber: 'Chamber music', piano: 'Solo piano', orchestral: 'Orchestral' })[x]);
    $('composer').textContent = 'Custom set · ' + names.join(', ') + ' · ' + (symphonies ? 'Symphonies' : ens.join(', '));
    $('headline').innerHTML = (symphonies ? 'Symphonies' : 'Your own set,') + '<em>in ' + (NUMBER_WORDS[music.length] || music.length) + ' listens.</em>';
    $('intro').textContent = cap(NUMBER_WORDS[music.length] || music.length) + ' excerpts' + (moments ? ', plus ' + NUMBER_WORDS[moments] + ' historical moment' + (moments > 1 ? 's' : '') : '') +
      '. Listen, put everything in the order it happened — earliest at the top — then discover the stories behind it.';
  } else {
  $('headline').innerHTML = 'A lifetime,<em>in six listens.</em>';
  $('composer').textContent = (isDaily ? 'Daily #' + day + ' · ' : '') + (orch ? 'Orchestral · Beethoven & Brahms' : d.mode.kind === 'mixed' ? 'Beethoven & Brahms, mixed' : composerOf(d.mode.composerId).fullName);
  $('intro').textContent = orch
    ? 'Six orchestral excerpts — three by Beethoven, three by Brahms. Listen, put them in the order they were written, then discover the works behind the sound.'
    : d.mode.kind === 'mixed'
    ? 'Two composers, six anonymous excerpts. Put them on one timeline, earliest at the top.'
    : 'Six moments from an early, middle and late career. Listen, put them in the order they were written, then discover the works behind the sound.';
  }

  if (!isDaily) {
    const practice = state.definitions.filter(x => !dayOf(x));
    $('saved').innerHTML = practice.map((x, i) => {
      const r = extras.results[x.id];
      return '<option value="' + esc(x.id) + '"' + (x.id === d.id ? ' selected' : '') + '>' +
        esc(modeName(x.mode) + ' · Set ' + (i + 1) + (r ? ' · ' + r.pairs + '/' + (r.total || 15) : '') + (extras.challenges[x.id] ? ' · challenge' : '')) + '</option>';
    }).reverse().join('');
  }

  // challenge banner
  const ch = extras.challenges[d.id];
  if (ch && !g.submitted) {
    $('challenge').hidden = false;
    $('challenge').innerHTML = '<b>' + esc(ch.from || 'A friend') + '</b> ' + (Number.isInteger(ch.score) ? 'challenged you to this set' : 'sent you this set — enjoy the listening!') +
      (Number.isInteger(ch.score) ? ' and scored <b>' + ch.score + '/' + total + ' pairs</b>. Can you beat it?' : '');
  } else $('challenge').hidden = true;

  paintProgress();

  // scorecard
  const sc = $('scorecard');
  if (g.submitted) {
    const r = scoreOrder(g.order, correct);
    const first = extras.results[d.id];
    const named = music.filter(e => g.guesses?.[e.id] === workOf(e).composerId).length;
    const attempted = music.filter(e => g.guesses?.[e.id]).length;
    const recognition = named === music.length ? 'You recognised the composer of every piece!' :
      attempted === 1 ? 'You got the composer right!' :
      'You got ' + named + ' of ' + attempted + ' composer guesses right.';
    const unit = moments ? 'cards' : 'pieces';
    const summary = !r.moves ? 'All ' + n + ' ' + unit + ' in the right order!' :
      r.sequence + ' of ' + n + ' ' + unit + ' in the right sequence';
    const moves = r.moves === 1 ? 'Just one move away!' : r.moves + ' moves away.';
    let vs = '';
    if (ch && Number.isInteger(ch.score)) {
      const mine = first ? first.pairs : r.pairs, who = esc(ch.from || 'your friend');
      vs = '<div class="vs">' + (mine > ch.score ? '🏆 You beat ' + who + ' (' + mine + ' vs ' + ch.score + ')' : mine === ch.score ? '🤝 Tied with ' + who + ' at ' + mine : '😅 ' + who + ' wins this one, ' + ch.score + ' to ' + mine) + '</div>';
    }
    sc.hidden = false;
    sc.innerHTML =
      '<p class="kicker">Your timeline</p><div class="rating">' +
      summary + '</div>' +
      (r.moves ? '<p class="moves">' + moves + '</p>' : '') +
      (guessing && named ? '<p class="identified">✓ ' + recognition + '</p>' : '') +
      '<details class="pair-score"><summary>' + r.pairs + ' of ' + total + ' pairs in order' +
      (first && first.pairs !== r.pairs ? ' · First try ' + first.pairs + '/' + total : '') + '</summary>' +
      '<p>Pick any two cards, even if they’re far apart. Did you put the earlier one first? ' +
      'That’s one point. We check every possible pair for sharing and stats.</p></details>' + vs +
      '<p class="sub actual-span">This round · ' + yearRange(es.map(workOf)) + '</p>' +
      '<div class="chronology"><div class="chron-head"><span>Earliest to latest</span><span>Your placement</span></div>' +
      correct.map((id, i) => {
        const e = byId.get(id), w = workOf(e), position = g.order.indexOf(id), exact = position === i;
        const status = exact ? '✓ Exact' : ordinal(position + 1);
        const who = isEvent(e) ? 'History' : composerOf(w.composerId).name;
        const guess = guessing && !isEvent(e) && options.find(c => c.id === g.guesses?.[id]);
        return '<div class="chron-item"><span class="chron-date">' + w.year + '<small>' + letter(d,id) + '</small></span>' +
          '<div class="chron-work"><b>' + esc(who) + '</b><span>' + esc(w.title) + '</span>' +
          (guess ? (guess.id === w.composerId ? '<small class="right">✓ Identified</small>' : '<small>You chose ' + esc(guess.name) + '</small>') : '') +
          '</div><span class="placement ' + (exact ? 'right' : '') + '">' + status + '</span>' +
          (isEvent(e) ? '<span></span>' : playBtn(id, who + ' · ' + w.title)) + '</div>';
      }).join('') + '</div>' +
      comparison(d, g, correct, byId) +
      '<div class="row"><button class="primary" id="share-result">Share my score</button>' +
      (isDaily ? '<button id="go-practice">Play a practice set</button>' : custom ? '<button id="next-custom">' + (repeatable ? (extras.builder.manual ? 'Shuffle these six →' : 'Another set, same settings →') : 'Build your own set →') + '</button>' : '<button id="next-practice">Next set →</button>') + '</div>';
    $('share-result').onclick = () => openShare(true);
    if ($('go-practice')) $('go-practice').onclick = goPractice;
    if ($('next-practice')) $('next-practice').onclick = newPractice;
    if ($('next-custom')) $('next-custom').onclick = () => repeatable ? buildAndPlay(extras.builder) : openBuilder();
  } else { sc.hidden = true; sc.innerHTML = ''; }

  // cards
  const order = g.submitted ? correct : g.order;
  $('cards').innerHTML = order.map((id, i) => {
    const e = byId.get(id), w = workOf(e), L = letter(d, id), heard = g.heard.includes(id), ev = isEvent(e);
    const history = e.history || w;
    const label = g.submitted || ev ? w.title : 'Excerpt ' + L;
    const ja = ev && w.titleJa ? '<p class="ja" lang="ja">' + esc(w.titleJa) + '</p>' : '';
    if (!g.submitted && ev) {
      return '<li class="card event" data-id="' + esc(id) + '"><div class="cardtop">' +
        '<span class="handle" data-handle title="Drag to reorder" aria-hidden="true">⋮⋮</span>' +
        '<span class="pos" aria-hidden="true">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="badge event-badge" title="Historical moment">' + L + '</span>' +
        '<div class="desc"><p class="kicker">Historical moment</p><h2>' + esc(w.title) + '</h2>' + ja + '</div></div>' +
        '<div class="tools">' +
        '<button data-move="' + esc(id) + '" data-at="' + (i - 1) + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move ' + esc(w.title) + ' earlier">↑ Earlier</button>' +
        '<button data-move="' + esc(id) + '" data-at="' + (i + 1) + '"' + (i === n - 1 ? ' disabled' : '') + ' aria-label="Move ' + esc(w.title) + ' later">↓ Later</button></div></li>';
    }
    if (!g.submitted) {
      const note = g.notesByExcerptId[id] || '';
      return '<li class="card" data-id="' + esc(id) + '"><div class="cardtop">' +
        '<span class="handle" data-handle title="Drag to reorder" aria-hidden="true">⋮⋮</span>' +
        '<span class="pos" aria-hidden="true">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="badge' + (heard ? ' heard' : '') + '" data-badge="' + esc(id) + '" title="' + (heard ? 'Heard' : 'Not heard yet') + '">' + L + '</span>' +
        '<div class="desc"><h2>' + esc(label) + '</h2><p>' + esc(e.subtitle) + '</p>' +
        '</div>' + playBtn(id, label) + '</div>' +
        '<div class="tools">' +
        '<button data-move="' + esc(id) + '" data-at="' + (i - 1) + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move excerpt ' + L + ' earlier">↑ Earlier</button>' +
        '<button data-move="' + esc(id) + '" data-at="' + (i + 1) + '"' + (i === n - 1 ? ' disabled' : '') + ' aria-label="Move excerpt ' + L + ' later">↓ Later</button>' +
        '<button data-notes="' + esc(id) + '" aria-expanded="' + (!!note) + '">✎ Notes</button></div>' +
        (guessing ? composerPicker(id, L, options, g.guesses?.[id]) : '') +
        '<textarea class="note" data-note="' + esc(id) + '" maxlength="500" placeholder="What do you hear? Youthful? Searching? Grand?" aria-label="Notes for excerpt ' + L + '"' + (note ? '' : ' hidden') + '>' + esc(note) + '</textarea></li>';
    }
    const v = verdictFor(g, correct, id);
    const grade = v.diff === 0 ? 'exact' : v.diff === 1 ? 'near' : 'far';
    const vtxt = v.diff === 0 ? '✓ Spot on — you had it ' + ordinal(v.guess)
      : 'You had it ' + ordinal(v.guess);
    if (ev) {
      return '<li class="card result event ' + grade + '" data-id="' + esc(id) + '"><div class="cardtop">' +
        '<span class="pos">' + w.year + '</span>' +
        '<span class="badge event-badge">' + L + '</span>' +
        '<div class="desc"><p class="kicker">Historical moment</p><h2>' + esc(w.title) + '</h2>' + ja + '</div></div>' +
        '<p class="outcome ' + grade + '">' + vtxt + '</p>' +
        '<p class="story">' + esc(w.story) + '</p>' + (w.storyJa ? '<p class="story ja" lang="ja">' + esc(w.storyJa) + '</p>' : '') + '</li>';
    }
    return '<li class="card result ' + grade + '" data-id="' + esc(id) + '"><div class="cardtop">' +
      '<span class="pos">' + w.year + '</span>' +
      '<span class="badge heard">' + L + '</span>' +
      '<div class="desc"><h2>' + esc(w.title) + '</h2><p>' + esc(composerOf(w.composerId).fullName + ' · ' + (e.catalogue || w.catalogue)) + '</p></div>' + playBtn(id, w.title) + '</div>' +
      '<p class="outcome ' + grade + '">' + vtxt + '</p>' +
      '<div class="tools"><span class="verdict">' + esc(e.subtitle) + '</span></div>' +
      (history.chapter ? '<h3>' + esc(history.chapter) + '</h3>' : '') + '<p class="story">' + esc(history.story) + '</p>' +
      (g.notesByExcerptId[id] ? '<p class="mynote">Your notes: ' + esc(g.notesByExcerptId[id]) + '</p>' : '') +
      (e.provider === 'apple'
        ? '<p class="credits">' + esc(e.performer) + ' · <a href="' + esc(e.trackViewUrl) + '" target="_blank" rel="noopener">Listen on Apple Music ↗</a></p></li>'
        : '<details class="credits"><summary>Recording &amp; sources</summary><p>' + esc(e.performer) + ' · ' +
      '<a href="' + esc(e.licenseUrl) + '" target="_blank" rel="noopener">' + esc(e.license) + '</a></p><p>' + esc(e.modifications) + '</p>' +
      '<p><a href="' + esc(e.sourcePage) + '" target="_blank" rel="noopener">Recording source ↗</a> · <a href="' + esc(history.source) + '" target="_blank" rel="noopener">' + esc(w.sourceLabel || 'Work history') + ' ↗</a></p></details></li>');
  }).join('');
  $('apple-credit').hidden = !g.submitted || !es.some(e => e.provider === 'apple');

  $('reveal').hidden = g.submitted;
  $('reveal').textContent = confirmReveal ? 'Reveal anyway' : 'Reveal the timeline';
  $('retry').hidden = !g.submitted;
  $('send-set').hidden = g.submitted;
  $('another').hidden = true;

  bindCards();
  paintPlayers();
  if (playing) paintRing(playing.id, 0);
}

const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
/* ---------- interactions ---------- */
function move(id, at) {
  const g = game();
  if (g.submitted) return;
  const up = at < g.order.indexOf(id);
  save({ ...g, order: moveCard(g.order, id, at) });
  confirmReveal = false;
  render();
  const [earlier, later] = document.querySelectorAll('[data-move="' + id + '"]');
  const btn = up ? (earlier.disabled ? later : earlier) : (later.disabled ? earlier : later);
  btn.focus();
}
function bindCards() {
  document.querySelectorAll('[data-guess]').forEach(el => el.onchange = () => {
    const g = game();
    save({ ...g, guesses: { ...g.guesses, [el.dataset.guess]: el.value } });
  });
  document.querySelectorAll('[data-play]').forEach(b => b.onclick = () => toggle(b.dataset.play));
  document.querySelectorAll('[data-move]').forEach(b => b.onclick = () => move(b.dataset.move, Number(b.dataset.at)));
  document.querySelectorAll('[data-notes]').forEach(b => b.onclick = () => {
    const t = document.querySelector('[data-note="' + b.dataset.notes + '"]');
    t.hidden = !t.hidden; b.setAttribute('aria-expanded', String(!t.hidden)); if (!t.hidden) t.focus();
  });
  document.querySelectorAll('[data-note]').forEach(n => n.oninput = () =>
    save(setNote(game(), n.dataset.note, n.value)));
  document.querySelectorAll('[data-handle]').forEach(h => h.onpointerdown = startDrag);
}

// Pointer-based drag (mouse, touch, pen). Only cards with a data-id take part.
let drag = null;
const cardEls = () => [...$('cards').querySelectorAll(':scope > .card[data-id]')];
const GAP = 12;
function startDrag(ev) {
  if (drag || game().submitted || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  ev.preventDefault();
  const handle = ev.currentTarget, li = handle.closest('.card');
  li.classList.add('dragging');
  drag = { li, handle, pointerId: ev.pointerId, startPageY: ev.clientY + scrollY, lastY: ev.clientY, downY: ev.clientY,
    moved: false, before: cardEls().map(x => x.dataset.id) };
  try { handle.setPointerCapture(ev.pointerId); } catch {}
  // Listen on window so the drag survives even if Safari drops pointer capture.
  const onMove = e => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    drag.lastY = e.clientY;
    if (Math.abs(e.clientY - drag.downY) > 8) drag.moved = true;
    updateDrag();
  };
  const onUp = e => { if (drag && e.pointerId === drag.pointerId) endDrag(); };
  const noScroll = e => { if (drag) e.preventDefault(); }; // stop iOS from turning the drag into a page scroll
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  document.addEventListener('touchmove', noScroll, { passive: false });
  drag.cleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    document.removeEventListener('touchmove', noScroll);
  };
  const loop = () => {
    if (!drag) return;
    const edge = 60, list = $('cards').getBoundingClientRect();
    let v = 0;
    if (drag.moved && drag.lastY < edge && list.top < edge) v = -Math.min(8, Math.ceil((edge - drag.lastY) / 8));
    else if (drag.moved && drag.lastY > innerHeight - edge && list.bottom > innerHeight - edge) v = Math.min(8, Math.ceil((drag.lastY - innerHeight + edge) / 8));
    if (v) scrollBy(0, v);
    updateDrag();
    drag.raf = requestAnimationFrame(loop);
  };
  loop();
}
function slide(el, fn) {
  const before = el.getBoundingClientRect().top; fn();
  const after = el.getBoundingClientRect().top;
  el.classList.remove('settle'); el.style.transform = 'translateY(' + (before - after) + 'px)';
  void el.offsetHeight;
  el.classList.add('settle'); el.style.transform = '';
}
function updateDrag() {
  const { li } = drag;
  if (!li.isConnected) return;
  let dy = drag.lastY + scrollY - drag.startPageY;
  // Allow several swaps per frame so fast flicks keep up with the finger.
  for (let k = 0; k < 6; k++) {
    const els = cardEls(), i = els.indexOf(li), next = els[i + 1], prev = els[i - 1];
    if (next && dy > (next.offsetHeight + GAP) / 2) {
      slide(next, () => li.parentNode.insertBefore(next, li));
      drag.startPageY += next.offsetHeight + GAP;
    } else if (prev && dy < -(prev.offsetHeight + GAP) / 2) {
      slide(prev, () => li.parentNode.insertBefore(prev, li.nextSibling));
      drag.startPageY -= prev.offsetHeight + GAP;
    } else break;
    dy = drag.lastY + scrollY - drag.startPageY;
  }
  li.style.transform = 'translateY(' + dy + 'px)';
  cardEls().forEach((c, i) => { const p = c.querySelector('.pos'); if (p) p.textContent = String(i + 1).padStart(2, '0'); });
}
function endDrag() {
  if (!drag) return;
  const d = drag; drag = null;
  cancelAnimationFrame(d.raf);
  d.cleanup();
  try { d.handle.releasePointerCapture(d.pointerId); } catch {}
  const order = cardEls().map(x => x.dataset.id);
  const changed = order.join() !== d.before.join();
  // Glide the card into its slot, then commit.
  d.li.classList.remove('dragging');
  d.li.classList.add('settle');
  d.li.style.transform = '';
  setTimeout(() => {
    if (changed && validOrder(order, active.initialOrder) && !game().submitted) { save({ ...game(), order }); confirmReveal = false; }
    if (!drag) render();
  }, 190);
}

function reveal() {
  const g = game();
  const missing = musicIds(active).filter(id => !g.heard.includes(id));
  if (missing.length && !confirmReveal) {
    confirmReveal = true;
    $('notice').textContent = 'You haven’t heard excerpt ' + missing.map(id => letter(active, id)).join(', ') + ' yet. Reveal anyway?';
    $('reveal').textContent = 'Reveal anyway';
    return;
  }
  stop();
  $('notice').textContent = '';
  const correct = correctOrder(active);
  if (!validOrder(g.order, active.initialOrder)) { save({ ...g, order: [...active.initialOrder] }); render(); $('notice').textContent = 'Your order got scrambled — sorry! Please check it and reveal again.'; return; }
  const r = scoreOrder(g.order, correct);
  if (!extras.results[active.id]) {
    extras.results[active.id] = {
      sequence: r.sequence, pairs: r.pairs, exact: r.exact, total: r.total, n: correct.length, at: Date.now(), day: dayOf(active),
    };
  }
  save({ ...g, submitted: true });
  render();
  $('scorecard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('scorecard').focus({ preventScroll: true });
}

/* ---------- sharing ---------- */
function setUrl(d, withScore) {
  const p = new URLSearchParams();
  p.set('set', encodeSet(d));
  const day = dayOf(d); if (day) p.set('day', String(day));
  const name = extras.name.trim(); if (name) p.set('from', name);
  const r = extras.results[d.id]; if (withScore && r) p.set('score', String(r.pairs));
  return location.origin + '/?' + p.toString();
}
function shareText(withScore) {
  const d = active, day = dayOf(d), r = extras.results[d.id];
  const title = 'Musical Flashbacks ' + (day ? '#' + day : '· ' + modeName(d.mode) + ' set') + ' 🎼';
  const lines = [title];
  if (day) lines.push(modeName(d.mode) === 'Mixed' ? 'Beethoven & Brahms' : composerOf(d.mode.composerId).name);
  const m = musicIds(d).length, k = d.initialOrder.length - m;
  if (withScore && r) lines.push((r.sequence ? r.sequence + '/' + r.n + ' in sequence · ' : '') + r.pairs + '/' + (r.total || 15) + ' pairs', 'Can you beat me?');
  else lines.push('I thought you might enjoy this one 🎧 ' + cap(NUMBER_WORDS[m] || m) + ' short excerpts' + (k ? ' and ' + NUMBER_WORDS[k] + ' historical moment' + (k > 1 ? 's' : '') : '') + ' to put in the order they happened. No pressure, just for fun!');
  lines.push(setUrl(d, withScore));
  return lines.join('\n');
}
function openShare(withScore) {
  const dlg = $('share-dlg');
  $('share-title').textContent = withScore ? 'Challenge a friend' : 'Send this set';
  $('share-blurb').textContent = withScore
    ? 'Send this exact set. They’ll see your score once they finish — never your order or notes.'
    : 'Your friend gets the same set to enjoy at their own pace. No scores are shared — add your name so they know it’s from you.';
  $('share-name').value = extras.name;
  const refresh = () => { $('share-text').value = shareText(withScore); };
  $('share-name').oninput = () => { extras.name = $('share-name').value.slice(0, 24); persist(); refresh(); };
  refresh();
  $('share-go').hidden = !navigator.share;
  $('share-go').onclick = async () => { try { await navigator.share({ text: $('share-text').value }); dlg.close(); } catch {} };
  $('share-copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('share-text').value); $('share-copy').textContent = 'Copied ✓'; }
    catch { $('share-text').select(); $('share-copy').textContent = 'Press ⌘/Ctrl+C'; }
    setTimeout(() => $('share-copy').textContent = 'Copy', 1800);
  };
  dlg.showModal();
}

/* ---------- stats ---------- */
function openStats() {
  const rs = Object.values(extras.results);
  const played = rs.length;
  const pct = r => r.pairs / (r.total || 15);
  const avg = played ? Math.round(rs.reduce((n, r) => n + pct(r), 0) / played * 100) + '%' : '–';
  const perfect = rs.filter(r => pct(r) === 1).length;
  const days = new Set(rs.filter(r => r.day).map(r => r.day));
  const today = todayNumber();
  let cur = 0; for (let n = days.has(today) ? today : today - 1; days.has(n); n--) cur++;
  let best = 0, run = 0; [...days].sort((a, b) => a - b).forEach((n, i, a) => { run = i && a[i - 1] === n - 1 ? run + 1 : 1; best = Math.max(best, run); });
  const buckets = [['100%', r => pct(r) === 1], ['85–99%', r => pct(r) >= 0.85 && pct(r) < 1], ['66–84%', r => pct(r) >= 0.66 && pct(r) < 0.85], ['46–65%', r => pct(r) >= 0.46 && pct(r) < 0.66], ['0–45%', r => pct(r) < 0.46]];
  const counts = buckets.map(([, f]) => rs.filter(f).length), max = Math.max(1, ...counts);
  $('stats-body').innerHTML =
    '<div class="stat-grid"><div><b>' + played + '</b><span>Sets played</span></div><div><b>' + avg + '</b><span>Avg pair score</span></div>' +
    '<div><b>' + cur + '</b><span>Daily streak</span></div><div><b>' + best + '</b><span>Best streak</span></div></div>' +
    '<p class="sub">' + perfect + ' perfect set' + (perfect === 1 ? '' : 's') + ' · first-try scores only</p>' +
    '<div class="dist">' + buckets.map(([l], i) => '<div><span>' + l + '</span><i style="width:' + (counts[i] / max * 75) + '%"></i>' + counts[i] + '</div>').join('') + '</div>';
  $('stats').showModal();
}

/* ---------- set builder ---------- */
const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const ENSEMBLES = [['chamber', 'Chamber music'], ['piano', 'Solo piano'], ['orchestral', 'Orchestral'], ['symphony', 'Symphonies']];
const DEFAULT_BUILD = { span: 0, ensembles: ['orchestral'], composers: ['beethoven', 'brahms'], size: 6, moments: false };
let draft = null;
const libWorks = () => libCatalog.works.filter(w => w.kind !== 'event' && !w.retired);
const libEvents = () => libCatalog.works.filter(w => w.kind === 'event');
const movements = new Map();
for (const e of libCatalog.excerpts) {
  if (!movements.has(e.workId)) movements.set(e.workId, []);
  movements.get(e.workId).push(e);
}
const excerptFor = w => movements.get(w.id)?.[0];
function drawMovements(items, definitions) {
  // Least recently drawn, randomising ties only. Saved definitions already
  // carry exact references, so replay and link decoding never reroll a card.
  const last = new Map();
  definitions.forEach((d, i) => {
    if (d.catalogVersion === libCatalog.version || d.catalogVersion === 'repertoire-1')
      for (const e of d.excerpts) last.set(e.id, i);
  });
  return items.map(w => {
    const options = movements.get(w.id);
    if (options.length === 1) return options[0];
    const age = e => Math.max(last.get(e.id) ?? -1, last.get(e.dailyId) ?? -1);
    const oldest = Math.min(...options.map(age));
    const candidates = options.filter(e => age(e) === oldest);
    return candidates[Math.floor(Math.random() * candidates.length)];
  });
}
function builderPool(cfg) {
  return libWorks().filter(w => (cfg.ensembles.includes(w.ensemble) || (w.genre === 'symphony' && cfg.ensembles.includes('symphony'))) && cfg.composers.includes(w.composerId) && excerptFor(w));
}
function availableComposers(ensembles) {
  const composers = libCatalog.composers;
  const pool = builderPool({ ensembles, composers: composers.map(c => c.id) });
  const ids = new Set(pool.map(w => w.composerId));
  return composers.filter(c => ids.has(c.id)).sort((a,b) => a.name.localeCompare(b.name));
}
function composerSummary(available, selected) {
  if (!available.length) return 'Choose a type of music first';
  if (!selected.length) return 'Choose composers';
  if (selected.length === available.length) return 'All ' + available.length + ' composers';
  const names = selected.slice(0, 3).map(c => c.name).join(', ');
  return selected.length > 3 ? names + ' and ' + (selected.length - 3) + ' more' : names;
}
const BUILD_PATH = /^\/build\/?$/;
function showView(v) {
  // Keep the address bar in step with the view, so reloading (or reopening the tab) lands back here.
  const path = v === 'builder' ? '/build' : '/';
  if (location.pathname !== path && (v === 'builder' || BUILD_PATH.test(location.pathname))) history.replaceState(null, '', path);
  $('builder').hidden = v !== 'builder';
  $('game-view').hidden = v === 'builder';
  if (v === 'builder') ['tab-daily', 'tab-practice', 'tab-build'].forEach(t => $(t).setAttribute('aria-pressed', String(t === 'tab-build')));
}
function openBuilder() {
  stop();
  draft = JSON.parse(JSON.stringify(extras.builder || DEFAULT_BUILD));
  draft.picks ||= [];
  draft.manual = false;
  $('composer-picker').open = false;
  draft.span ||= 0;
  $('advanced').open = false;
  $('work-query').value = '';
  showView('builder');
  renderBuilder();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function chip(group, value, label, on) {
  return '<button class="chip" data-group="' + group + '" data-value="' + value + '" aria-pressed="' + on + '">' + esc(label) + '</button>';
}
const simplify = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function renderPicks() {
  const all = libWorks().filter(excerptFor);
  const selected = draft.picks.map(id => all.find(w => w.id === id)).filter(Boolean);
  const years = new Set(selected.map(w => w.year));
  const full = selected.length === 6;
  const terms = simplify($('work-query').value).split(' ');
  const label = w => composerOf(w.composerId).name + ' · ' + w.title;
  const available = all.filter(w => {
    const haystack = simplify(composerOf(w.composerId).fullName + ' ' + w.title + ' ' + w.catalogue + ' ' + w.year);
    return terms.every(t => haystack.includes(t));
  }).sort((a,b) => label(a).localeCompare(label(b), 'en', { numeric: true }));
  $('pinned-list').innerHTML = selected.map(w => '<button data-pick="' + esc(w.id) + '" aria-label="Remove ' +
    esc(label(w)) + '">' + esc(label(w)) + ' ×</button>').join('');
  $('work-list').innerHTML = available.map(w => {
    const picked = draft.picks.includes(w.id), clash = !picked && years.has(w.year);
    return '<button data-pick="' + esc(w.id) + '" aria-pressed="' + picked + '"' +
      (!picked && (full || clash) ? ' disabled' : '') + '><span>' + esc(label(w)) +
      '<small>' + esc(w.catalogue) + '</small></span><span>' + (picked ? '✓ ' : clash ? 'Year taken · ' : '') + w.year + '</span></button>';
  }).join('') || '<p>No matching works. Try a composer’s surname.</p>';
  $('clear-picks').disabled = !selected.length;
  $('b-create').disabled = !full || years.size !== 6;
  $('b-status').className = 'b-status';
  $('b-status').textContent = selected.length + ' of 6 chosen' + (full ? ' · Ready to shuffle' : '');
}
// Every valid draw starts at a music or event year. Reserve possible event
// years before drawing works so a tight window cannot lose its final slot.
function spanWindows(pool, cfg, limit) {
  const want = cfg.moments ? (cfg.size === 10 ? 2 : 1) : 0;
  const events = want ? libEvents() : [];
  const starts = new Set([...pool, ...events].map(x => x.year));
  const windows = [];
  for (const start of starts) {
    const fits = w => w.year >= start && w.year <= start + limit;
    const works = pool.filter(fits);
    const years = new Set(works.map(w => w.year));
    if (years.size < cfg.size) continue;
    const available = events.filter(fits);
    const choices = !want ? [[]] : want === 1 ? available.map(e => [e]) :
      available.flatMap((e,i) => available.slice(i+1).filter(f => f.year !== e.year).map(f => [e,f]));
    const valid = choices.filter(pair => years.size - pair.filter(e => years.has(e.year)).length >= cfg.size);
    if (valid.length) windows.push({ works, choices: valid });
  }
  return windows;
}
function eligibleWorks(windows) {
  const works = new Set();
  for (const win of windows) for (const w of win.works) {
    if (win.choices.some(choice => choice.every(e => e.year !== w.year))) works.add(w);
  }
  return [...works];
}
function yearRange(items) {
  const years = items.map(x => x.year);
  const lo = Math.min(...years), hi = Math.max(...years);
  return (hi - lo) + ' years · ' + lo + '–' + hi;
}
function renderBuilder() {
  $('manual-filters').hidden = !draft.manual;
  $('random-filters').hidden = !!draft.manual;
  $('advanced').hidden = !!draft.manual;
  if (draft.manual) return renderPicks();
  const pool = builderPool(draft), years = new Set(pool.map(w => w.year)).size;
  const limits = [0,30,15,10];
  const choices = limits.map(limit => limit ? eligibleWorks(spanWindows(pool,draft,limit)) : pool);
  const eligible = choices[limits.indexOf(draft.span)];
  const ok = years >= draft.size && eligible.length > 0;
  $('b-span').innerHTML = limits.map((limit,i) => {
    const label = limit ? limit + ' years or less' : 'Any period';
    const disabled = limit && !choices[i].length && limit !== draft.span;
    return '<button class="chip" data-group="span" data-value="' + limit + '" aria-pressed="' +
      (limit === draft.span) + '"' + (disabled ? ' disabled' : '') + '>' + label + '</button>';
  }).join('');
  $('span-hint').textContent = choices.slice(1).some(a => !a.length) && ok ?
    'For shorter spans, try more composers or fewer cards.' : '';
  const available = availableComposers(draft.ensembles);
  const selected = available.filter(c => draft.composers.includes(c.id));
  $('composer-summary').textContent = composerSummary(available, selected);
  $('show-composers').textContent = selected.length === available.length
    ? 'Change composers' : 'Show all ' + available.length + ' composers';
  $('composer-picker').hidden = !available.length;
  $('all-composers').disabled = selected.length === available.length;
  $('clear-composers').disabled = !selected.length;
  $('b-composers').innerHTML = available.map(c => chip('composers', c.id, c.name, draft.composers.includes(c.id))).join('');
  const momentsN = draft.size >= 10 ? 2 : 1;
  $('b-ensembles').innerHTML = ENSEMBLES.map(([v, l]) => chip('ensembles', v, l, draft.ensembles.includes(v))).join('');
  $('b-size').innerHTML = [6, 10].map(n => chip('size', n, n + ' works', draft.size === n)).join('');
  $('b-moments').innerHTML = chip('moments', 'on', 'Include ' + momentsN + ' historical moment' + (momentsN > 1 ? 's' : ''), draft.moments);
  $('b-status').className = 'b-status' + (ok ? '' : ' warn');
  $('b-status').textContent = !draft.ensembles.length
    ? 'Choose a type of music to see the composers.'
    : !selected.length ? 'Choose a composer for this music.'
    : years < draft.size ? 'Only ' + years + ' distinct years available. Choose more music for a ' + draft.size + '-work set.'
    : !ok ? 'No complete set fits within ' + draft.span + ' years. Widen the span or change your selections.'
    : (draft.span ? 'Eligible music · ' : '') + eligible.length + ' works spanning ' + yearRange(eligible);
  if (ok && draft.span) {
    const promise = document.createElement('strong');
    promise.textContent = 'Your round spans at most ' + draft.span + ' years.';
    $('b-status').prepend(promise);
  }
  $('b-create').disabled = !ok;
  document.querySelectorAll('#random-filters .chip').forEach(b => b.onclick = () => {
    const g = b.dataset.group, v = b.dataset.value;
    if (g === 'size' || g === 'span') draft[g] = Number(v);
    else if (g === 'moments') draft.moments = !draft.moments;
    else if (g === 'composers') {
      const ids = selected.map(c => c.id);
      draft.composers = ids.includes(v) ? ids.filter(id => id !== v) : [...ids, v];
    }
    else if (g === 'ensembles' && ['orchestral', 'symphony'].includes(v) && !draft.ensembles.includes(v)) {
      draft.ensembles = [...draft.ensembles.filter(x => !['orchestral', 'symphony'].includes(x)), v];
    }
    else draft[g] = draft[g].includes(v) ? draft[g].filter(x => x !== v) : [...draft[g], v];
    if (g === 'ensembles' && draft.ensembles.length &&
        !availableComposers(draft.ensembles).some(c => draft.composers.includes(c.id))) {
      $('composer-picker').open = true;
    }
    renderBuilder();
    document.querySelector('#random-filters [data-group="' + g + '"][data-value="' + v + '"]')?.focus({preventScroll:true});
  });
}
function shuffled(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function buildDefinition(cfg) {
  if (cfg.manual) {
    const chosen = cfg.picks.map(id => libWorks().find(w => w.id === id));
    if (chosen.length !== 6 || chosen.some(w => !w || !excerptFor(w)) || new Set(chosen.map(w => w.year)).size !== 6)
      throw Error('Choose six different works from six different years.');
    return customDefinition(shuffled(chosen));
  }
  let pool = builderPool(cfg);
  const fam = state.familiarity;
  let reserved = [];
  if (cfg.span) {
    const windows = spanWindows(pool, cfg, cfg.span);
    if (!windows.length) throw Error('Widen the span or add more music.');
    const win = windows[Math.floor(Math.random() * windows.length)];
    reserved = win.choices[Math.floor(Math.random() * win.choices.length)];
    pool = win.works.filter(w => !reserved.some(e => e.year === w.year));
  }
  // Round-robin across composers (then ensembles) so a set feels varied; never two works from one year.
  const groups = shuffled(cfg.composers).map(c => shuffled(pool.filter(w => w.composerId === c))
    .sort((a, b) => (fam[a.id]?.heard ? 1 : 0) - (fam[b.id]?.heard ? 1 : 0))).filter(g => g.length);
  const chosen = [], years = new Set();
  for (let round = 0; chosen.length < cfg.size && groups.some(g => g.length); round++) {
    for (const g of groups) {
      if (chosen.length >= cfg.size) break;
      const used = new Set(chosen.map(w => w.ensemble));
      let idx = g.findIndex(w => !years.has(w.year) && !used.has(w.ensemble));
      if (idx < 0) idx = g.findIndex(w => !years.has(w.year));
      if (idx < 0) { g.length = 0; continue; }
      const [w] = g.splice(idx, 1); chosen.push(w); years.add(w.year);
    }
  }
  if (chosen.length < cfg.size) throw Error('Not enough different years for this set.');
  const items = [...chosen, ...reserved];
  if (cfg.moments && !cfg.span) {
    const want = cfg.size >= 10 ? 2 : 1, ys = chosen.map(w => w.year), lo = Math.min(...ys), hi = Math.max(...ys);
    for (const pad of [3, 10, 30]) {
      const cands = shuffled(libEvents().filter(ev => !years.has(ev.year) && ev.year >= lo - pad && ev.year <= hi + pad));
      const picked = items.filter(x => x.kind === 'event');
      for (const ev of cands) {
        if (picked.length >= want) break;
        if (picked.some(p => p.year === ev.year)) continue;
        if (picked.length && picked[0].region === ev.region && cands.some(c => c.region !== picked[0].region && !years.has(c.year))) continue;
        picked.push(ev); items.push(ev); years.add(ev.year);
      }
      if (picked.length >= want) break;
    }
  }
  return customDefinition(items);
}
function customDefinition(items) {
  const ex = drawMovements(items, state.definitions);
  const correct = items.map((w,i) => ({year:w.year, id:ex[i].id})).sort((a,b) => a.year-b.year).map(x => x.id);
  let order, tries = 0;
  do { order = shuffled(ex.map(e => e.id)); } while (scoreOrder(order, correct).pairs > totalPairs(order.length) * 0.6 && ++tries < 50);
  return {
    id: crypto.randomUUID(), catalogVersion: libCatalog.version, mode: { kind: 'custom' }, createdAt: Date.now(),
    excerpts: ex.map(({ id, version }) => ({ id, version })), initialOrder: order,
  };
}
function buildAndPlay(cfg) {
  try {
    const definition = buildDefinition(cfg);
    extras.builder = JSON.parse(JSON.stringify(cfg));
    extras.builderId = definition.id;
    select(definition, { scroll: true });
  } catch (err) { $('b-status').textContent = err.message; $('b-status').className = 'b-status warn'; }
}

/* ---------- navigation ---------- */
function goDaily() { select(dailyDefinition(todayNumber()), { scroll: true }); }
function goPractice() {
  const practice = state.definitions.filter(d => !dayOf(d) && d.mode.kind !== 'custom');
  const last = practice.find(d => d.id === state.latest.practice) || practice.at(-1);
  if (!$('mode').value) $('mode').selectedIndex = 0;
  last ? select(last, { scroll: true }) : (newPractice(), window.scrollTo({ top: 0, behavior: 'smooth' }));
}
$('mode').innerHTML = catalog.composers.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '<option value="mixed">Mixed (both)</option><option value="orchestral">Orchestral · Beethoven & Brahms</option>';
$('symphonies').onclick = () => buildAndPlay({
  ensembles: ['symphony'], composers: libCatalog.composers.map(c => c.id), size: 6, moments: false,
});
$('mode').onchange = () => {
  const v = $('mode').value, d = [...state.definitions].reverse().find(d => !dayOf(d) && modeKey(d.mode) === v && !state.attempts[d.id].submitted);
  d ? select(d) : newPractice();
};
$('saved').onchange = () => select(state.definitions.find(d => d.id === $('saved').value));
$('new').onclick = newPractice;
$('tab-daily').onclick = goDaily;
$('tab-practice').onclick = goPractice;
$('tab-build').onclick = openBuilder;
$('all-composers').onclick = () => {
  // Keep “all” selected if the player switches to another type of music.
  draft.composers = libCatalog.composers.map(c => c.id);
  renderBuilder();
};
$('clear-composers').onclick = () => {
  draft.composers = [];
  renderBuilder();
};
$('manual-mode').onclick = () => {
  draft.manual = true;
  renderBuilder();
  $('work-query').focus();
  $('builder').scrollIntoView({block:'start'});
};
$('random-mode').onclick = () => {
  draft.manual = false;
  $('advanced').open = false;
  renderBuilder();
  $('b-ensembles').querySelector('button').focus({preventScroll:true});
  $('builder').scrollIntoView({block:'start'});
};
$('work-query').oninput = () => { renderPicks(); $('work-list').scrollTop = 0; };
$('clear-picks').onclick = () => { draft.picks = []; renderPicks(); };
$('manual-filters').onclick = ev => {
  const button = ev.target.closest('button[data-pick]');
  if (!button || button.disabled) return;
  const id = button.dataset.pick;
  draft.picks = draft.picks.includes(id) ? draft.picks.filter(x => x !== id) : [...draft.picks, id];
  renderPicks();
  const replacement = [...$('work-list').querySelectorAll('button')].find(b => b.dataset.pick === id);
  (replacement || $('work-query')).focus({ preventScroll: true });
};
$('teaching').checked = !!extras.teaching;
$('teaching').onchange = () => { extras.teaching = $('teaching').checked; persist(); if (game().submitted) render(); };
$('b-create').onclick = () => buildAndPlay(draft);
$('c-change').onclick = openBuilder;
$('reveal').onclick = reveal;
$('send-set').onclick = () => openShare(false);
$('retry').onclick = () => { stop(); save({ ...freshGame(active.initialOrder), guessOn: game().guessOn, heard: game().heard }); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
$('open-help').onclick = () => $('help').showModal();
$('open-stats').onclick = openStats;
document.querySelectorAll('dialog').forEach(dl => dl.addEventListener('click', e => { if (e.target === dl) dl.close(); }));
window.addEventListener('pagehide', stop);
document.addEventListener('keydown', e => { if (e.key === ' ' && e.target === document.body && playing) { e.preventDefault(); stop(); } });

/* ---------- boot ---------- */
(function boot() {
  const q = new URLSearchParams(location.search);
  const wantsBuilder = q.get('mode') === 'build' || BUILD_PATH.test(location.pathname);
  const today = todayNumber();
  let target = null;
  if (q.get('mode') === 'orchestral') extras.home = 'orchestral';
  try {
    const day = Number(q.get('day'));
    if (Number.isInteger(day) && day >= 1 && day <= today) target = dailyDefinition(day);
    else if (q.get('set')) {
      const shared = decodeSet(q.get('set'), catalogs);
      target = findShared(state, shared) || shared;
    }
    if (target && (q.get('from') || q.get('score'))) {
      const score = q.get('score') === null || q.get('score') === '' ? NaN : Number(q.get('score'));
      extras.challenges[target.id] = {
        from: (q.get('from') || '').slice(0, 24),
        score: Number.isInteger(score) && score >= 0 && score <= 91 ? score : null,
      };
    }
  } catch (err) {
    $('notice').textContent = err.message + ' Here’s today’s puzzle instead.';
    target = null;
  }
  if (q.toString()) history.replaceState(null, '', location.pathname);
  // Reopen an unfinished custom set rather than jumping to the Daily puzzle.
  const last = state.definitions.find(d => d.id === state.latest.current);
  if (!target && last && last.mode.kind === 'custom' && !state.attempts[last.id].submitted) target = last;
  if (!target && extras.home === 'orchestral') {
    target = [...state.definitions].reverse().find(d => d.mode.kind === 'orchestral' && !state.attempts[d.id].submitted) || orchestralDefinition();
  }
  select(target || dailyDefinition(today));
  if (wantsBuilder) openBuilder();
  else if (firstVisit) $('help').showModal();
})();
