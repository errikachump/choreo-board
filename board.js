'use strict';
/* Choreography board. No build step, no libraries except YouTube's own player script. */
const KEY = 'choreo-board-v1', LET = ['A', 'B', 'C'];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const r1 = n => Math.round(n * 10) / 10;

/* ---------- times and links ---------- */
function fmt(t) {
  if (t == null) return '';
  t = r1(t);
  const m = Math.floor(t / 60), s = r1(t - m * 60);
  return m + ':' + (s < 10 ? '0' : '') + (Number.isInteger(s) ? s : s.toFixed(1));
}
function parseTime(v) {                       // 1:23.5, 83, 1m23s, or a YouTube link with a time in it
  v = String(v).trim();
  if (!v) return null;
  if (/youtu/i.test(v)) { const l = parseLink(v); return l && l.start != null ? l.start : undefined; }
  let m = v.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s?)?$/i);
  if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
  m = v.match(/^(?:(\d+):)?(\d+):(\d{1,2}(?:\.\d+)?)$/);
  return m && +m[3] < 60 ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] : undefined;
}
function parseLink(v) {
  v = String(v).trim();
  if (/^[\w-]{11}$/.test(v) && /[\d_-]|[a-z][A-Z]/.test(v)) return { vid: v, start: null };
  let u; try { u = new URL(/^https?:/i.test(v) ? v : 'https://' + v); } catch { return null; }
  const h = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]+)/) || [])[1];
  if (!/^[\w-]{11}$/.test(id || '')) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start') || (u.hash.match(/t=([\w.]+)/) || [])[1];
  const s = t && !/youtu/.test(t) ? parseTime(t) : null;
  return { vid: id, start: s ?? null };
}
const watch = o => 'https://youtu.be/' + o.vid + (o.start ? '?t=' + Math.floor(o.start) : '');
const clipText = o => o.start == null && o.end == null ? 'whole video' : (fmt(o.start || 0) + ' to ' + (o.end == null ? 'the end' : fmt(o.end)));
const clipLen = o => o && o.end != null ? r1(o.end - (o.start || 0)) : null;
const secs = n => n == null ? '' : r1(n) + ' s';
const secLen = (s, p) => s.start != null && s.end != null && s.end > s.start ? s.end - s.start : s.eights && p.bpm ? s.eights * 480 / p.bpm : null;

/* ---------- saved data ---------- */
const PARTS = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Dance break', 'Ending'];
const newSec = name => ({ id: uid(), name, start: null, end: null, eights: null, who: '', formation: '', counts: '', notes: '', search: '', pick: null, opts: {} });
const newProj = (name, names) => ({ id: uid(), name, bpm: null, song: null, show: '', pool: [], about: '', sections: names.map(newSec), saved: null });
let db = { v: 1, current: null, projects: [], backup: null, changed: null, first: null };
const ui = { view: 'build', sec: null, slot: 'A', look: null, res: {}, rate: 1, loop: true, flip: false, alts: true, seq: -1, stopped: null };

const str = (v, n = 4000) => typeof v === 'string' ? v.slice(0, n) : '';
const num = v => typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
function cleanOpt(o) {
  return o && typeof o === 'object' && /^[\w-]{11}$/.test(o.vid) ? { vid: o.vid, start: num(o.start), end: num(o.end), title: str(o.title, 300), author: str(o.author, 200), err: num(o.err), ...(o.auto === true && { auto: true }) } : null;
}
const fin = v => typeof v === 'number' && isFinite(v) ? v : null;
function cleanPool(o) {                        // off: where the song's 0:00 falls in this video. map: a lesson's own times per section
  const c = cleanOpt(o); if (!c) return null;
  const map = {}; if (o.map && typeof o.map === 'object') for (const k in o.map) { const m = o.map[k]; if (Array.isArray(m) && num(m[0]) != null && num(m[1]) > m[0]) map[k.replace(/\W/g, '')] = [m[0], m[1]]; }
  return { vid: c.vid, title: c.title, author: c.author, err: c.err, len: num(o.len), off: fin(o.off), ...(Object.keys(map).length && { map }) };
}
function cleanProj(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.sections)) return null;
  return { id: str(p.id, 40).replace(/\W/g, '') || uid(), name: str(p.name, 200) || 'Untitled song', bpm: num(p.bpm), song: cleanOpt(p.song), show: str(p.show, 200), pool: (Array.isArray(p.pool) ? p.pool : []).slice(0, 60).map(cleanPool).filter(Boolean), about: str(p.about), saved: num(p.saved),
    sections: p.sections.slice(0, 200).filter(s => s && typeof s === 'object').map(s => {
      const n = newSec(str(s.name, 100)); n.id = str(s.id, 40).replace(/\W/g, '') || n.id;
      for (const k of ['who', 'formation', 'counts', 'notes', 'search']) n[k] = str(s[k]);
      for (const k of ['start', 'end', 'eights']) n[k] = num(s[k]);
      for (const l of LET) { const o = cleanOpt(s.opts && s.opts[l]); if (o) n.opts[l] = o; }
      if (n.opts[s.pick]) n.pick = s.pick;
      return n;
    }) };
}
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { return warn('This browser is not letting the board save. Use Backup before you close the page.'); }
  if (!raw) return;
  try {
    const d = JSON.parse(raw);
    db = { v: 1, current: d.current, projects: d.projects.map(cleanProj).filter(Boolean), backup: num(d.backup), changed: num(d.changed), first: num(d.first) };
  } catch {
    try { localStorage.setItem(KEY + '-unreadable', raw); } catch {}
    warn('Your saved songs could not be read. A copy was kept in this browser. If you have a backup file, use Backup to restore it.');
  }
}
let saveT;
function save(touch = true) {
  const p = proj();
  if (touch) { db.changed = Date.now(); db.first ||= db.changed; if (p) p.saved = db.changed; }
  clearTimeout(saveT); saveT = setTimeout(flush, 150);
}
function flush() {
  clearTimeout(saveT); saveT = null;
  try { localStorage.setItem(KEY, JSON.stringify(db)); $('#saved').textContent = 'Saved in this browser'; }
  catch { warn('That change did not save, because this browser is blocking or out of storage. Use Backup now so nothing is lost.'); }
  nag();
}
function warn(t, btn = '') { $('#warn').innerHTML = esc(t) + btn; $('#warn').hidden = false; }
let nagged = false;
function nag() {                              // Safari can clear a site's storage after 7 days unused
  if (nagged || !db.changed || !db.projects.some(p => p.sections.some(s => LET.some(l => s.opts[l])))) return;
  if (db.changed > (db.backup || 0) && Date.now() - (db.backup || db.first || Date.now()) > 3 * 864e5) {
    nagged = true;
    warn('You have changes that are not in a backup file yet.', '<button data-act="backupall">Save backup now</button>');
  }
}

const proj = () => db.projects.find(p => p.id === db.current) || null;
const sec = () => { const p = proj(); return p ? p.sections.find(s => s.id === ui.sec) || p.sections[0] || null : null; };
const slotOpt = () => ui.slot === 'song' ? proj()?.song : sec()?.opts[ui.slot];
/* what the player should play: for the song tab, the song link with the section's own times */
function cur() {
  const p = proj(), s = sec();
  if (!p || !s) return null;
  if (ui.view === 'run') { const q = p.sections[ui.seq]; return q && q.opts[q.pick] || null; }
  if (ui.view === 'find') { const v = looked(); return v ? { ...v, start: v.off != null || !anchor() ? 0 : null, end: null, ...lineStart(v) } : null; }
  if (ui.slot === 'song') return p.song ? { ...p.song, start: s.start, end: s.end, song: true } : null;
  return s.opts[ui.slot] || null;
}

/* ---------- YouTube player ---------- */
let api;
const ytReady = () => api ||= new Promise((ok, no) => {
  window.onYouTubeIframeAPIReady = () => ok();
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => { api = null; s.remove(); no(new Error('offline')); };
  document.head.append(s);
});
class Clip {
  constructor(host, on) { this.host = host; this.on = on; this.o = null; this.p = null; this.ready = null; this.n = 0; this.prev = null; }
  make(vid) {
    return this.ready ||= ytReady().then(() => new Promise(ok => {
      const d = document.createElement('div'); this.host.replaceChildren(d);
      this.p = new YT.Player(d, { width: '100%', height: '100%', videoId: vid, playerVars: { playsinline: 1, rel: 0, origin: location.origin }, events: {
        onReady: () => ok(),
        onError: e => this.on.error && this.on.error(e.data, this.o),
        onStateChange: e => this.state(e.data) } });
    })).catch(e => { this.ready = null; throw e; });
  }
  async load(o, play) {
    const n = ++this.n; this.o = { ...o }; this.prev = null;
    try { await this.make(o.vid); } catch { return this.on.error && this.on.error('offline', o); }
    if (n !== this.n || !this.p) return;
    if (this.quiet) this.p.mute();
    this.p[play ? 'loadVideoById' : 'cueVideoById']({ videoId: o.vid, startSeconds: o.start || 0 });
    clearTimeout(this.w);
    if (play) this.w = setTimeout(() => { if (n === this.n && this.st() < 1) this.on.stuck && this.on.stuck(); }, 4000);
  }
  st() { try { return this.p.getPlayerState(); } catch { return -1; } }
  data() { try { const d = this.p.getVideoData(); return d && d.video_id === this.o.vid ? d : null; } catch { return null; } }
  time() { try { return this.data() ? this.p.getCurrentTime() : null; } catch { return null; } }
  state(s) {
    if (s === 1) { this.rate(ui.rate); clearTimeout(this.w); }
    if (s === 1 || s === 5) { const d = this.data(); if (d) this.on.data && this.on.data(d, this.o); }
    if (s === 0 && this.o && this.data()) this.fin();
    this.on.state && this.on.state(s);
  }
  tick() {
    if (!this.p || !this.o || this.st() !== 1) { return; }
    const t = this.time(); if (t == null) return;
    // only a normal play across the end counts, so scrubbing past it to re-mark is allowed
    const crossed = this.o.end != null && this.prev != null && this.prev < this.o.end && t >= this.o.end && t - this.prev < 2.5;
    this.prev = t;
    if (crossed) this.fin();
  }
  fin() {
    if (this.on.end && this.on.end()) return;
    if (ui.loop) { this.seek(this.o.start || 0); this.p.playVideo(); } else this.p.pauseVideo();
  }
  seek(t) { this.prev = null; try { this.p.seekTo(Math.max(0, t), true); } catch {} }
  rate(r) { try { if (this.p.getPlaybackRate() !== r) this.p.setPlaybackRate(r); } catch {} }
  toggle() { if (!this.p || !this.o) return; this.st() === 1 ? this.p.pauseVideo() : this.p.playVideo(); }
  pause() { this.n++; clearTimeout(this.w); try { this.p.pauseVideo(); } catch {} }
  kill() { this.n++; clearTimeout(this.w); try { this.p.destroy(); } catch {} this.p = null; this.ready = null; }
}
const main = new Clip($('#player'), {
  end() { if (ui.view === 'run' && ui.seq >= 0) { nextInRun(); return true; } },
  error: (c, o) => failed(c, o),
  data: (d, o) => learn(o, d.title, d.author, true),
  stuck: () => toast('If the video has not started, press play on it once.'),
  state: () => { const b = $('#playbtn'); if (b) b.innerHTML = main.st() === 1 ? 'Pause <kbd>space</kbd>' : 'Play <kbd>space</kbd>'; },
});
let cmp = [];
setInterval(() => { main.tick(); cmp.forEach(c => c.tick()); const t = main.time(), e = $('#clock'); if (e && t != null) e.textContent = fmt(t); }, 60);

const BLOCK = { 101: 1, 150: 1, 153: 1, 401: 1, 403: 1 };
const why = c => c === 'offline' ? 'YouTube could not be reached. Check the internet connection, then try again.'
  : BLOCK[c] ? 'The creator does not allow this video to play outside YouTube.'
  : c === 100 || c === 404 || c === 400 || c === 2 ? 'This video was removed, made private, or the link is wrong.'
  : 'YouTube could not play this video here (code ' + c + ').';
function each(o, fn) {                         // same video may sit in several sections
  const p = proj(); if (!p) return;
  if (p.song && p.song.vid === o.vid) fn(p.song);
  p.pool.forEach(x => x.vid === o.vid && fn(x));
  p.sections.forEach(s => LET.forEach(l => s.opts[l] && s.opts[l].vid === o.vid && fn(s.opts[l])));
}
function learn(o, title, author, plays) {
  let ch = false;
  each(o, x => { if (title && x.title !== title) { x.title = title; ch = true; } if (author && x.author !== author) { x.author = author; ch = true; } if (plays && x.err != null) { x.err = null; ch = true; } });
  if (ch) { save(); cards(); nowLine(); if (ui.view === 'run') run(); if (ui.view === 'find') find(); }
}
function failed(code, o) {
  if (code !== 'offline') { each(o, x => x.err = code); save(); cards(); if (ui.view === 'run') run(); }
  card(code);
}
async function lookup(o) {                     // YouTube's public title and creator lookup
  try {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + o.vid));
    if (r.ok) { const j = await r.json(); learn(o, j.title, j.author_name); }
  } catch {}
}

/* ---------- drawing ---------- */
function keep(fn) {                            // redraw without losing the field being typed in
  const a = document.activeElement, id = a && a.id, s = a && a.selectionStart; fn();
  if (id && document.activeElement !== a) { const e = document.getElementById(id); if (e) { e.focus({ preventScroll: true }); try { if (s != null) e.setSelectionRange(s, s); } catch {} } }
}
function draw() {
  keep(() => {
    const p = proj();
    document.querySelectorAll('.needp').forEach(e => e.hidden = !p);
    $('#empty').hidden = !!p; $('#app').hidden = !p;
    $('#pname').value = p ? p.name : 'Choreography board'; $('#pname').readOnly = !p;
    $('#psel').hidden = db.projects.length < 2;
    $('#psel').innerHTML = db.projects.map(q => `<option value="${esc(q.id)}"${q === p ? ' selected' : ''}>${esc(q.name)}</option>`).join('');
    document.querySelectorAll('[data-view]').forEach(b => b.dataset.view === ui.view || (ui.view === 'compare' && b.dataset.view === 'build') ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (!p) return;
    const v = ui.view;
    $('.work').hidden = v === 'sheet' || v === 'compare'; $('#compare').hidden = v !== 'compare'; $('#sheet').hidden = v !== 'sheet';
    for (const i of ['details', 'cards', 'notes']) $('#' + i).hidden = v !== 'build';
    $('#run').hidden = v !== 'run'; $('#find').hidden = v !== 'find'; $('.slots').hidden = v !== 'build';
    line(); slots(); details(); cards(); notes(); controls(); nowLine();
    if (v === 'run') run(); if (v === 'sheet') sheet(); if (v === 'find') find();
  });
}
function line() {
  const p = proj(), L = p.sections.map(s => secLen(s, p)), known = L.filter(Boolean), avg = known.length ? known.reduce((a, b) => a + b) / known.length : 1;
  $('#line').innerHTML = p.sections.map((s, i) => {
    const on = ui.view === 'run' ? i === ui.seq : s === sec();
    const t = s.start != null ? fmt(s.start) + (s.end != null ? ' to ' + fmt(s.end) : '') : s.eights ? s.eights + ' × 8' : 'no time yet';
    return `<li style="flex-grow:${(L[i] || avg) / avg}"${s.pick ? ` data-pick="${s.pick}"` : ''}><button data-act="sec" data-id="${s.id}"${on ? ' aria-current="true"' : ''}><b>${s.pick ? s.pick + ' · ' : ''}${esc(s.name)}</b><small>${t}</small></button></li>`;
  }).join('') + '<li class="add"><button data-act="addsec">Add section</button></li>';
}
function slots() {
  const s = sec(); if (!s) return $('#slots').innerHTML = '';
  $('#slots').innerHTML = LET.map(l => `<button data-act="slot" data-k="${l}" aria-pressed="${ui.slot === l}">${l}${s.opts[l] ? '' : ' (empty)'}</button>`).join('')
    + `<button data-act="slot" data-k="song" aria-pressed="${ui.slot === 'song'}">The song</button>`
    + (LET.filter(l => s.opts[l]).length > 1 ? '<button class="far" data-act="compare">Side by side</button>' : '');
}
const pasteBox = (k, id) => `<div class="row"><label class="sr" for="${id}">YouTube link</label><input id="${id}" data-paste="${k}" placeholder="Paste a YouTube link" autocomplete="off" inputmode="url"></div>`;
function card(code) {
  const c = $('#card'), s = sec(), o = cur();
  c.hidden = true; $('#player').hidden = false;
  if (ui.view === 'find' && !o) {
    c.hidden = false; $('#player').hidden = true;
    c.innerHTML = '<h2>Watch before you decide</h2><p>Press Watch on any video in the list and it plays here.</p>';
    return;
  }
  if (ui.view === 'run' && ui.seq < 0) {
    c.hidden = false; $('#player').hidden = true;
    const n = proj().sections.filter(x => x.pick).length;
    c.innerHTML = ui.stopped === 'done' ? '<h2>That is the whole running order</h2><p class="row"><button class="go" data-act="runfrom" data-i="0">Play again</button></p>'
      : n ? `<h2>${n} of ${proj().sections.length} sections chosen</h2><p class="row"><button class="go" data-act="runfrom" data-i="0">Play from the top</button></p>` : '<h2>Nothing chosen yet</h2><p>Pick A, B or C for a section first, then come back here.</p>';
    return;
  }
  if (!s) return;
  if (!o) {
    c.hidden = false; $('#player').hidden = true;
    const song = ui.slot === 'song';
    c.innerHTML = `<h2>${song ? 'Add the song' : 'Add option ' + ui.slot + ' for ' + esc(s.name)}</h2>${song ? '<p>With the song here you can tap where each section starts instead of typing times.</p>' : ''}${pasteBox(ui.slot, 'stagepaste')}<p class="bad" id="pasteerr" hidden></p>${song ? '' : `<a class="btn quiet" target="_blank" rel="noopener" href="${esc(searchUrl(s))}">Search YouTube for ideas</a>`}`;
  } else if (code != null) {
    c.hidden = false; $('#player').hidden = true; main.pause();
    c.innerHTML = `<h2>This one can't play here</h2><p>${esc(why(code))}${BLOCK[code] ? ' You can still use it: watch it on YouTube and type the times, or paste a link copied at the moment you want.' : ''}</p>
      <a class="btn go" target="_blank" rel="noopener" href="${esc(watch(o))}">Open on YouTube at ${fmt(o.start || 0)}</a>
      ${ui.view === 'build' ? `<div class="pair"><label for="m-title"><span>Video title</span><input id="m-title" data-meta="title" value="${esc(o.title)}"></label><label for="m-author"><span>Creator</span><input id="m-author" data-meta="author" value="${esc(o.author)}"></label></div>` : ''}
      <p class="row">${ui.view === 'run' ? '<button data-act="runnext">Next section</button>' : ''}<button class="quiet" data-act="retry">Try again</button></p>`;
  }
}
function nowLine() {
  const o = cur(), p = proj(), e = $('#now'); if (!p) return;
  if (!o) { e.innerHTML = ''; return; }
  const where = ui.view === 'run' ? `<b>${esc(p.sections[ui.seq].name)}</b>, option ${p.sections[ui.seq].pick}: ` : '';
  e.innerHTML = `${where}<a target="_blank" rel="noopener" href="${esc(watch(o))}">${esc(o.title || 'YouTube video')}</a>${o.author ? ' by ' + esc(o.author) : ''}`;
}
function controls() {
  const e = $('#controls'), o = cur(), s = sec();
  if (!o || !s) { e.innerHTML = ''; return; }
  const rates = [.25, .5, .75, 1].map(r => `<button data-act="rate" data-r="${r}" aria-pressed="${ui.rate === r}">${r === 1 ? 'Normal' : r + '×'}</button>`).join('');
  const runs = ui.view === 'run', finds = ui.view === 'find';
  let h = `<div class="ctl"><div class="grp"><button id="playbtn" class="go" data-act="play">${main.st() === 1 ? 'Pause' : 'Play'} <kbd>space</kbd></button>
    ${runs ? '<button data-act="runprev">Previous</button><button data-act="runnext">Next</button>' : `<button data-act="jump" data-d="-2" aria-label="Back 2 seconds">−2 s</button><button data-act="jump" data-d="2" aria-label="Forward 2 seconds">+2 s</button>`}</div>
    <div class="grp" role="group" aria-label="Speed">${rates}</div>
    <div class="grp">${runs || finds ? '' : `<button data-act="loop" aria-pressed="${ui.loop}">Loop</button>`}<button data-act="flip" aria-pressed="${ui.flip}" title="Flips the picture so you can follow along. The player's own buttons and any text flip too.">Mirror</button></div></div>`;
  if (finds) h += lineBox();
  else if (!runs) {
    const song = ui.slot === 'song', f = (k, lab, key) => `<div class="grp"><button class="mark" data-act="mark" data-m="${k}">${lab} <kbd>${key}</kbd></button><button class="n" data-act="nudge" data-m="${k}" data-d="-0.5" aria-label="${k} half a second earlier">−½</button><label class="sr" for="t-${k}">Clip ${k}</label><input id="t-${k}" data-time="${k}" value="${fmt(o[k])}" placeholder="${k === 'start' ? '0:00' : 'end'}"><button class="n" data-act="nudge" data-m="${k}" data-d="0.5" aria-label="${k} half a second later">+½</button></div>`;
    const cl = clipLen(o), sl = secLen(s, proj());
    h += `<div class="cap" data-k="${ui.slot}">${f('start', song ? 'Section starts' : 'Start here', 'S')}${f('end', song ? 'Section ends' : 'End here', 'E')}
      <div class="wide row">${song ? '' : `<button class="go" data-act="pick" data-k="${ui.slot}" aria-pressed="${s.pick === ui.slot}">${s.pick === ui.slot ? 'Chosen for ' + esc(s.name) : 'Choose ' + ui.slot + ' for ' + esc(s.name)}</button>`}
      <span class="hint" style="margin:0">Now at <b id="clock">${fmt(o.start || 0)}</b>${!song && cl ? ` · clip ${secs(cl)}${sl ? `, section ${secs(sl)}` : ''}` : ''}</span></div>
      <p class="wide bad" id="timeerr" style="margin:0" hidden></p></div>`;
  }
  keep(() => e.innerHTML = h);
}
const searchText = s => s.search || [proj().name.replace(/^sample:?\s*/i, ''), 'dance choreography'].join(' ').trim();
const searchUrl = s => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(searchText(s));
function details() {
  const s = sec();
  const taps = ui.view === 'build' && ui.slot === 'song' && proj().song ? '<div class="cap taps" data-k="song"><div class="wide row">' + `<div class="parts"><b>What is starting now?</b>${PARTS.map(x => `<button data-act="part" data-n="${x}">${x}</button>`).join('')}<button data-act="split">Something else <kbd>N</kbd></button></div><button class="quiet" data-act="unpart">Undo last tap</button><button class="go" data-act="marked">Done marking</button>` + '</div></div>' : '';
  $('#details').innerHTML = s ? taps + `<div class="sechead"><label for="s-name"><span>Section</span><input id="s-name" data-f="name" value="${esc(s.name)}"></label>
    <label for="s-start"><span>From</span><input id="s-start" data-st="start" value="${fmt(s.start)}" placeholder="0:00"></label>
    <label for="s-end"><span>To</span><input id="s-end" data-st="end" value="${fmt(s.end)}" placeholder="0:20"></label>
    <label for="s-eights"><span>8-counts</span><input id="s-eights" data-st="eights" inputmode="decimal" value="${s.eights ?? ''}" placeholder="${guess8(s)}"></label></div><p class="bad" id="secerr" hidden></p>`
    : '<h2>No sections yet</h2><p>Add one to begin.</p>';
}
function guess8(s) { const p = proj(); return p.bpm && s.start != null && s.end > s.start ? '≈' + r1((s.end - s.start) * p.bpm / 480) : '4'; }
function cards() {
  const s = sec(), e = $('#cards'); e.hidden = $('#notes').hidden = ui.view !== 'build' || ui.slot === 'song'; if (!s) return e.innerHTML = '';
  const html = LET.map(l => {
    const o = s.opts[l];
    return `<div class="opt${ui.slot === l ? ' on' : ''}" data-k="${l}"><button class="let" data-act="slot" data-k="${l}" aria-label="Show option ${l}">${l}</button>` + (o ? `<div class="in"><img alt="" loading="lazy" src="https://i.ytimg.com/vi/${o.vid}/mqdefault.jpg">
      <div><div class="t">${esc(o.title || 'YouTube video')}</div><div class="m">${o.author ? esc(o.author) + '<br>' : ''}<a target="_blank" rel="noopener" href="${esc(watch(o))}">${clipText(o)}</a></div>${o.err != null ? `<div class="bad" style="font-size:14px">${BLOCK[o.err] ? 'Plays on YouTube only' : 'Not available'}</div>` : ''}</div>
      <div class="acts"><button class="pick" data-act="pick" data-k="${l}" aria-pressed="${s.pick === l}">${s.pick === l ? 'Chosen' : 'Choose'}</button>${spare(s, l) ? `<button class="quiet" data-act="swap" data-k="${l}" aria-label="Swap option ${l} for another video">Swap</button>` : ''}<button class="quiet" data-act="rmopt" data-k="${l}" aria-label="Remove option ${l}">Remove</button></div></div>`
      : `<div class="in none">${pasteBox(l, 'paste-' + l)}</div>`) + '</div>';
  }).join('') + `<div class="find"><label class="sr" for="s-search">Search words</label><input id="s-search" data-f="search" value="${esc(s.search)}" placeholder="${esc(searchText(s))}"><a class="btn" id="searchlink" target="_blank" rel="noopener" href="${esc(searchUrl(s))}">Search YouTube</a></div>
  <p class="hint">Opens YouTube in a new tab. Copy the link of anything you like and paste it above.</p>`;
  keep(() => { const v = {}; e.querySelectorAll('[data-paste]').forEach(i => v[i.id] = i.value); e.innerHTML = html; for (const k in v) { const i = document.getElementById(k); if (i) i.value = v[k]; } });
}
function notes() {
  const s = sec(); if (!s) return $('#notes').innerHTML = '';
  const f = (k, lab, ph, w = '') => `<label class="${w}" for="n-${k}"><span>${lab}</span><textarea id="n-${k}" data-f="${k}" rows="2" placeholder="${ph}">${esc(s[k])}</textarea></label>`;
  $('#notes').innerHTML = `<div class="pair">${f('who', 'Who is in it', 'Full company, leads down front')}${f('formation', 'Formation', 'Two lines, windows')}${f('counts', 'Counts', '1–4 walk, 5–8 clap')}${f('notes', 'Notes', 'What to borrow, what to change')}</div>
  <div class="row"><button data-act="move" data-d="-1">Move earlier</button><button data-act="move" data-d="1">Move later</button><button data-act="dup">Duplicate</button><button class="quiet" data-act="delsec">Delete section</button></div>`;
}
function run() {
  const p = proj();
  $('#run').innerHTML = `<h2>Running order</h2><ol class="runlist">${p.sections.map((s, i) => {
    const o = s.opts[s.pick];
    return `<li class="${i === ui.seq ? 'live' : ''}"${s.pick ? ` data-k="${s.pick}"` : ''}><span class="k${o ? '' : ' no'}">${s.pick || '?'}</span><div><b>${esc(s.name)}</b><small>${o ? esc(o.author || o.title || 'YouTube video') + ', ' + clipText(o) + (o.err != null ? ' · opens on YouTube' : '') : 'Nothing chosen, so it is skipped'}</small></div>${o ? `<button data-act="runfrom" data-i="${i}">Play from here</button>` : `<button data-act="choose" data-id="${s.id}">Choose</button>`}</li>`;
  }).join('')}</ol><p class="honest"><b>This will not line up with your song.</b> Each clip plays with its own music and speed, and there is a short gap (sometimes an ad) while the next one loads. Use it to feel the order of the moves, then set them to the song yourself.</p>`;
}
function sheet() {
  const p = proj(), today = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const opt = (o, l) => `<p><b class="k" data-k="${l}">${l}</b><b>${esc(o.title || 'YouTube video')}</b></p><p>${o.author ? 'by ' + esc(o.author) + ', ' : ''}${clipText(o)}${clipLen(o) ? ' (' + secs(clipLen(o)) + ')' : ''}</p><p class="url"><a target="_blank" rel="noopener" href="${esc(watch(o))}">${esc(watch(o))}</a></p>`;
  $('#sheet').innerHTML = `<div class="row noprint"><button class="go" data-act="print">Print or save as PDF</button><label class="row" for="alts"><input type="checkbox" id="alts" ${ui.alts ? 'checked' : ''}> Include the options you did not pick</label></div>
  <div class="paper"><h1>${esc(p.name)}</h1><p>${[today, p.bpm ? p.bpm + ' beats per minute' : '', p.song ? 'Song: ' + esc(p.song.title || 'YouTube') + ' ' + `<a href="${esc(watch({ vid: p.song.vid }))}">${esc(watch({ vid: p.song.vid }))}</a>` : ''].filter(Boolean).join(' · ')}</p>${p.about ? `<p>${esc(p.about)}</p>` : ''}
  ${p.sections.map(s => {
    const o = s.opts[s.pick], al = LET.filter(l => s.opts[l] && l !== s.pick), n = [['Who', s.who], ['Formation', s.formation], ['Counts', s.counts], ['Notes', s.notes]].filter(x => x[1].trim());
    return `<div class="sec"><div><h3>${esc(s.name)}</h3><p>${s.start != null ? fmt(s.start) + (s.end != null ? ' to ' + fmt(s.end) : '') : ''}${s.eights ? (s.start != null ? '<br>' : '') + s.eights + ' × 8 counts' : ''}</p></div>
    <div>${o ? opt(o, s.pick) : '<p>No move chosen yet</p>'}${ui.alts && al.length ? `<div class="alts">Also considered: ${al.map(l => `${l}, ${esc(s.opts[l].title || 'video')}${s.opts[l].author ? ' by ' + esc(s.opts[l].author) : ''}, ${clipText(s.opts[l])}, ${esc(watch(s.opts[l]))}`).join('<br>')}</div>` : ''}</div>
    <div>${n.map(x => `<p><b>${x[0]}:</b> ${esc(x[1]).replace(/\n/g, '<br>')}</p>`).join('') || '<div class="write"></div><div class="write"></div>'}</div></div>`;
  }).join('')}</div>`;
}

/* ---------- finding dances and lining them up ----------
   Productions of the same show mostly use the same backing track, so one offset per video places every section. */
const YK = 'choreo-board-yt';
let lib = [];
const norm = t => String(t).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const libShow = p => lib.find(l => { const a = norm(l.show).replace(/ (jr|the musical)\b/g, '').replace(/ the musical/, ''), b = norm(p.show); return b && b.includes(a.split(' ')[0]); });
function libSong(p) {
  const n = norm(p.name); if (n.length < 4) return null;
  for (const l of p.show ? [libShow(p)].filter(Boolean) : lib) for (const g of l.songs) { const m = norm(g.title); if (m === n || (n.length > 6 && (n.includes(m) || m.includes(n)))) return { ...g, show: l.show }; }
  return null;
}
const ytKey = () => { try { return localStorage.getItem(YK) || ''; } catch { return ''; } };
const looked = () => proj()?.pool.find(v => v.vid === ui.look) || (ui.res[proj()?.id]?.list || []).find(v => v.vid === ui.look) || null;
const timed = p => p.sections.filter(s => s.start != null && s.end != null);
/* the moment to listen for: the first chorus, or the first section that is not at the very start */
function anchor() { const t = proj().sections.filter(s => s.start != null); return t.find(s => /chorus/i.test(s.name) && s.start > 0) || t.find(s => s.start > 0) || null; }
function lineStart(v) { const a = anchor(); return a && inPool(v) ? { start: Math.max(0, a.start + (v.off || 0) - (v.off == null ? 10 : 0)) } : { start: 0 }; }
const inPool = v => proj().pool.some(x => x.vid === v.vid);
/* the piece of video v that covers section s, or null */
function piece(v, s) {
  if (v.err != null) return null;
  let a, b;
  if (v.map) { if (!v.map[s.id]) return null; [a, b] = v.map[s.id]; }
  else { if (v.off == null || s.start == null || s.end == null) return null; a = s.start + v.off; b = s.end + v.off; }
  a = r1(Math.max(0, a)); b = r1(v.len ? Math.min(b, v.len) : b);
  return b - a < 2 ? null : { vid: v.vid, start: a, end: b, title: v.title, author: v.author, err: v.err ?? null, auto: true };
}
const spares = s => proj().pool.map(v => piece(v, s)).filter(o => o && !LET.some(l => s.opts[l] && s.opts[l].vid === o.vid));
/* a video that will not play here gives its auto-filled places to the next lined-up video */
function replaceBad(o) {
  let n = 0;
  for (const s of proj().sections) for (const l of LET) if (s.opts[l] && s.opts[l].auto && s.opts[l].vid === o.vid) { const x = spares(s)[0]; if (x) { s.opts[l] = x; if (s.pick === l) s.pick = null; n++; } }
  return n;
}
const spare = (s, l) => s.opts[l] && spares(s).length > 0;
function fill() {                              // only empty or auto-filled slots; anything set by hand stays
  const p = proj(); let n = 0;
  for (const s of p.sections) {
    const had = s.pick && s.opts[s.pick] ? s.opts[s.pick].vid : null;
    if (!p.pool.some(v => piece(v, s))) continue;
    for (const l of LET) if (s.opts[l] && s.opts[l].auto) delete s.opts[l];
    for (const l of LET) { if (s.opts[l]) continue; const o = spares(s)[0]; if (!o) break; s.opts[l] = o; n++; }
    if (had) s.pick = LET.find(l => s.opts[l] && s.opts[l].vid === had) || null;
  }
  return n;
}
function rank(v, p) {                          // higher is more useful for choreography
  const t = norm(v.title), w = norm(p.name).split(' ').filter(x => x.length > 2), sh = norm(p.show).split(' ').filter(x => x.length > 3 && x !== 'musical');
  const hit = w.length ? w.filter(x => t.includes(x)).length / w.length : 1;
  if (hit < .5 || v.len < 40 || v.len > 1500 || /karaoke|lyric|instrumental|accompaniment|backing|\btrack\b|reaction|piano|sheet|cover|guitar|ukulele|soundtrack/.test(t)) return -9;
  return 3 * hit + (/choreo|dance|tutorial|teach/.test(t) ? 3 : 0) + (/rehears|run ?through|mirror/.test(t) ? 1 : 0) + (sh.some(x => t.includes(x)) ? 2 : 0) + (/\bjr\b|junior|youth|kids|school/.test(t + ' ' + norm(v.author)) ? 1 : 0) + (v.len <= 420 ? 1 : 0);
}
const iso = d => { const m = String(d).match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
async function yt(path, q) {
  const res = await fetch('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams({ ...q, key: ytKey() }));
  const j = await res.json().catch(() => ({}));
  if (res.ok) return j;
  const why = j.error?.errors?.[0]?.reason || j.error?.status || '';
  throw new Error(/quota|rateLimit|RESOURCE/i.test(why) ? "Today's searches are used up. They start again at midnight Pacific time." : /key|referer|PERMISSION|forbidden|INVALID/i.test(why + ' ' + (j.error?.message || '')) ? 'YouTube did not accept the search key. Check it, or ask whoever set it up.' : 'YouTube search is not answering. Try again in a minute.');
}
const textOf = h => new DOMParser().parseFromString(String(h || ''), 'text/html').documentElement.textContent;   // titles arrive with &amp; and the like
async function search() {
  const p = proj(); if (!p) return;
  const st = ui.res[p.id] = { list: [], note: '', busy: false }, g = libSong(p);
  if (g) { st.list = g.videos.map(v => cleanPool(v)).filter(Boolean); st.note = 'Already found for ' + g.show.replace(/\.$/, '') + '.'; }
  if (ytKey()) {
    st.busy = true; find();
    try {
      const q = (p.name + ' ' + p.show).trim(), a = await Promise.all([q + ' choreography dance', q + ' performance'].map(x => yt('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 25, q: x })));
      const ids = [...new Set(a.flatMap(x => x.items || []).map(i => i.id && i.id.videoId).filter(x => /^[\w-]{11}$/.test(x)))].slice(0, 50);
      const d = ids.length ? await yt('videos', { part: 'snippet,contentDetails', id: ids.join(',') }) : { items: [] };
      const more = (d.items || []).map(i => cleanPool({ vid: i.id, title: textOf(i.snippet.title), author: textOf(i.snippet.channelTitle), len: iso(i.contentDetails.duration) })).filter(v => v && rank(v, p) > 0).sort((x, y) => rank(y, p) - rank(x, p));
      st.list = [...st.list, ...more.filter(v => !st.list.some(x => x.vid === v.vid))].slice(0, 24);
      st.note = st.list.length ? '' : 'Nothing matched. Try the song title exactly as printed in the script, plus the show name.';
    } catch (e) { st.note = e.message === 'Failed to fetch' ? 'YouTube could not be reached. Check the internet connection.' : e.message; }
    st.busy = false;
  } else if (!g) st.note = 'This song has not been looked up yet. Search YouTube, copy the links you like, and paste them all here at once.';
  if (ui.view === 'find' && proj() === p) find();
}
const ytSearch = p => 'https://www.youtube.com/results?search_query=' + encodeURIComponent((p.name + ' ' + p.show + ' choreography').replace(/\s+/g, ' ').trim());
function find() {
  const p = proj(), st = ui.res[p.id] || { list: [], note: '' }, un = p.pool.filter(v => v.off == null && !v.map), t = timed(p).length, can = p.sections.some(s => p.pool.some(v => piece(v, s)));
  const vid = (v, used) => `<li class="${ui.look === v.vid ? 'live' : ''}"><img alt="" loading="lazy" src="https://i.ytimg.com/vi/${v.vid}/mqdefault.jpg"><div><b>${esc(v.title || 'YouTube video')}</b><small>${esc(v.author)}${v.len ? ' · ' + fmt(v.len) : ''}${used ? (v.map ? ' · lesson, placed by section' : v.off != null ? ' · lined up' : t ? ' · <span class="bad">needs lining up</span>' : '') : ''}</small></div><div class="acts"><button data-act="look" data-v="${v.vid}">${used && !v.map && t && v.off == null ? 'Line up' : 'Watch'}</button>${used ? `<button class="quiet" data-act="unuse" data-v="${v.vid}">Remove</button>` : `<button class="go" data-act="use" data-v="${v.vid}">Use</button>`}</div></li>`;
  const next = !p.pool.length ? 'Press Use on three or more videos you like.' : !t ? `Next: play <b>${esc(p.pool[0].title || 'the first video')}</b> once and tap Verse, Chorus and so on as each part starts.` : un.length ? `Line up ${un.length === 1 ? 'the last video' : un.length + ' videos'}: one tap each, when ${esc(anchor() ? anchor().name : 'the song')} starts.` : 'Everything is lined up.';
  const list = st.list.filter(v => !inPool(v));
  keep(() => $('#find').innerHTML = `<form class="findform" data-form="find"><label for="f-name"><span>Song</span><input id="f-name" name="name" value="${esc(p.name)}" required></label><label for="f-show"><span>Show</span><input id="f-show" name="show" value="${esc(p.show)}" placeholder="Shrek The Musical JR."></label><button class="go">Find dances</button></form>
  <div class="next"><p>${next}</p><div class="row">${p.pool.length && !t ? '<button class="go" data-act="marksecs">Mark the sections</button>' : ''}${un.length && t ? `<button class="${can ? '' : 'go'}" data-act="look" data-v="${un[0].vid}">Line up the next one</button>` : ''}${can ? '<button class="go" data-act="fill">Fill A, B and C, then choose</button>' : ''}</div></div>
  ${p.pool.length ? `<h3>Using (${p.pool.length})</h3><ul class="vids">${p.pool.map(v => vid(v, 1)).join('')}</ul>` : ''}
  <h3>${st.busy ? 'Searching YouTube…' : list.length ? 'Found' : 'Add videos'}</h3>${st.note ? `<p class="hint">${esc(st.note)}</p>` : ''}
  ${list.length ? `<ul class="vids">${list.map(v => vid(v)).join('')}</ul>` : ''}
  <label for="f-many"><span>Paste YouTube links, as many as you like</span><textarea id="f-many" rows="2"></textarea></label>
  <div class="row"><button data-act="many">Add these links</button><a class="btn" target="_blank" rel="noopener" href="${esc(ytSearch(p))}">Search YouTube</a></div>
  <details><summary>${ytKey() ? 'Built-in search is on' : 'Turn on built-in search for any song'}</summary><p class="hint">Needs a free YouTube search key, set up once. It stays in this browser and is not in backups.</p><div class="row"><label class="sr" for="f-key">YouTube search key</label><input id="f-key" type="password" autocomplete="off" placeholder="${ytKey() ? 'Saved' : 'Paste the key'}"><button data-act="savekey">Save key</button></div>${ytKey() ? '<p class="hint">To turn search on for someone else, send them a private setup link. They open it once in the browser they use for the board.</p><button data-act="copysetup">Copy setup link</button>' : ''}</details>`);
}
function lineBox() {
  const v = looked(), a = anchor(); if (!v) return '';
  if (!inPool(v)) return `<div class="cap" data-k="song"><div class="wide row"><button class="go" data-act="use" data-v="${v.vid}">Use this video</button><span class="hint" style="margin:0">Now at <b id="clock">0:00</b></span></div></div>`;
  if (v.map) return '<div class="cap"><p class="wide hint" style="margin:0">This is a lesson. Its parts are already matched to the sections.</p></div>';
  if (!a) return '<div class="cap"><p class="wide hint" style="margin:0">Mark the sections first, then each video needs one tap here.</p></div>';
  return `<div class="cap" data-k="song"><div class="wide row"><button class="mark" data-act="tapline">${esc(a.name)} starts now <kbd>T</kbd></button>${v.off != null ? '<button data-act="nudgeline" data-d="-0.5">Half a second earlier</button><button data-act="nudgeline" data-d="0.5">Half a second later</button>' : ''}</div>
  <p class="wide hint" style="margin:0">Now at <b id="clock">0:00</b>. ${v.off == null ? `Listen for ${esc(a.name)} and tap the moment it begins. This works when the number runs straight through. For a stop-and-start lesson, add the parts you like by hand instead.` : `Lined up. Play starts exactly at ${esc(a.name)}; nudge it if that sounds off.`}</p><p class="wide bad" id="timeerr" style="margin:0" hidden></p></div>`;
}
function setLine(off) { const v = looked(), p = proj(); v.off = r1(off); delete v.map; if (p.sections.some(s => LET.some(l => s.opts[l] && s.opts[l].auto))) fill(); save(); line(); find(); show(true); }
function use(v) { const p = proj(); if (!inPool(v)) p.pool.push({ ...v, off: v.off ?? (p.song && p.song.vid === v.vid ? 0 : null) }); }
function startSong(name, show) {
  const p = newProj(name, ['Intro']); p.show = show; const g = libSong(p);
  if (g && g.ready) {
    const c = cleanProj({ name, sections: g.ready.sections, pool: g.ready.pool, song: g.ready.song, bpm: g.ready.bpm, about: '' });
    Object.assign(p, { sections: c.sections, pool: c.pool, song: c.song, bpm: c.bpm });
  }
  db.projects.push(p); openProj(p.id);
  if (g && g.ready) { fill(); save(); ui.sec = p.sections[0].id; goView('compare'); toast('Three versions of ' + g.title + ', already lined up. Pick one for each section.'); }
  else { save(); goView('find'); search(); }
}

/* ---------- moving between things ---------- */
function show(play) {                          // put the current choice on the stage
  const o = cur(); card(o && BLOCK[o.err] ? o.err : undefined);
  if (!o) main.pause(); else if (!BLOCK[o.err]) main.load(o, play);
  controls(); nowLine();
}
function goView(v) {
  cmp.forEach(c => c.kill()); cmp = []; $('#compare').innerHTML = '';
  ui.view = v; ui.seq = -1; ui.stopped = null; draw();
  if (v === 'compare') compare(); if ((v === 'build' || (v === 'find' && ui.look)) && proj()) show(false); else main.pause();
  if (v === 'find') { card(); if (!ui.res[proj().id] && libSong(proj())) search(); }
  if (v === 'run') card();
}
function goSec(id, slot) {
  ui.sec = id; const s = sec();
  ui.slot = slot || (ui.slot === 'song' ? 'song' : s ? s.pick || LET.find(l => s.opts[l]) || 'A' : 'A');
  if (ui.view !== 'build') return goView('build');
  draw(); show(false);
}
function openProj(id) { db.current = id; ui.sec = null; ui.slot = 'A'; const s = sec(); if (s) { ui.sec = s.id; ui.slot = s.pick || LET.find(l => s.opts[l]) || 'A'; } ui.look = null; save(false); const p = proj(); goView(p && !p.sections.some(q => LET.some(l => q.opts[l])) ? 'find' : 'build'); }
function runAt(i) {
  const p = proj(); while (i < p.sections.length && !p.sections[i].pick) i++;
  if (i >= p.sections.length) { ui.seq = -1; ui.stopped = 'done'; main.pause(); draw(); return card(); }
  ui.seq = i; ui.stopped = null; draw(); show(true);
}
const nextInRun = () => runAt(ui.seq + 1);
function prevInRun() { const p = proj(); let i = ui.seq - 1; while (i >= 0 && !p.sections[i].pick) i--; runAt(Math.max(0, i)); }
function compare() {
  const p = proj(), s = sec(), L = LET.filter(l => s.opts[l]), i = p.sections.indexOf(s), same = L.length > 1 && L.every(l => s.opts[l].auto && !p.pool.some(v => v.map && v.vid === s.opts[l].vid));
  $('#compare').innerHTML = `<div class="row"><h2>${esc(s.name)}: which one?</h2><span class="hint" style="margin:0">${i + 1} of ${p.sections.length}</span><button class="go" data-act="cmpall">Play all again</button><button data-act="cmpstop">Pause all</button>${[.5, .75, 1].map(r => `<button data-act="rate" data-r="${r}" aria-pressed="${ui.rate === r}">${r === 1 ? 'Normal' : r + '×'}</button>`).join('')}<button data-act="flip" aria-pressed="${ui.flip}">Mirror</button><button class="quiet" data-act="back">Edit this section</button></div>
  <div class="cells">${L.map((l, n) => { const o = s.opts[l]; return `<div class="cell" data-k="${l}"><h3>${l}${s.pick === l ? ', chosen' : ''}</h3><div class="pl${ui.flip ? ' flip' : ''}"></div><div class="row"><button class="pick" data-act="pick" data-k="${l}" aria-pressed="${s.pick === l}">${s.pick === l ? 'Chosen' : 'Choose ' + l} <kbd>${LET.indexOf(l) + 1}</kbd></button><button data-act="cmpone" data-k="${l}">Hear ${l}</button>${spare(s, l) ? `<button class="quiet" data-act="swap" data-k="${l}">Show me another</button>` : ''}</div><p class="bad" hidden></p><p class="src"><a target="_blank" rel="noopener" href="${esc(watch(o))}">${esc(o.title || 'YouTube video')}</a>${o.author ? ' by ' + esc(o.author) : ''}, ${clipText(o)}</p></div>`; }).join('') || '<p>No options here yet. Use Find moves, or paste a link under Choose moves.</p>'}</div>
  <div class="row"><button data-act="cmpsec" data-d="-1" ${i ? '' : 'disabled'}>Previous section</button><button data-act="cmpsec" data-d="1">${i === p.sections.length - 1 ? 'Finish' : 'Skip to next section'}</button><p class="hint" style="margin:0">${same ? 'All of these show the same part of the song. ' : ''}Choosing one moves you on. They start with the sound off; press Hear to listen to one.</p></div>`;
  cmp = L.map(l => {
    const cell = $(`.cell[data-k=${l}]`);
    const c = new Clip(cell.querySelector('.pl'), { error: code => { const o = c.o; if (code !== 'offline') { each(o, x => x.err = code); const n = replaceBad(o); save(); if (n && !LET.some(k => s.opts[k] && s.opts[k].vid === o.vid)) { goView('compare'); return toast('One video would not play here, so another took its place.'); } } const b = cell.querySelector('.bad'); b.textContent = why(code); b.hidden = false; }, data: (d, o) => { each(o, x => { if (!x.title) x.title = d.title; if (!x.author) x.author = d.author; x.err = null; }); } });
    c.k = l; c.quiet = true; c.load(s.opts[l], true); return c;
  });
}
function cmpGo(d) {
  const p = proj(), i = p.sections.indexOf(sec()) + d;
  if (i >= p.sections.length) return goView('run');
  if (i >= 0) { ui.sec = p.sections[i].id; goView('compare'); }
}
function addLink(k, v, box) {
  const l = parseLink(v), err = m => { const e = $('#pasteerr'); if (box.id === 'stagepaste' && e) { e.textContent = m; e.hidden = false; } else toast(m); };
  if (!l) return err(/list=|\/@|channel/.test(v) ? 'That link is a playlist or a channel. Open one video and copy its link.' : 'That does not look like a YouTube video link.');
  const o = { vid: l.vid, start: l.start, end: null, title: '', author: '', err: null };
  if (k === 'song') { proj().song = { ...o, start: null }; } else sec().opts[k] = o;
  ui.slot = k; box.value = ''; box.blur(); save(); draw(); show(true); lookup(o);
}
function setTimes(m, t) {
  const o = ui.slot === 'song' ? sec() : slotOpt(); if (!o) return;
  if (t != null) t = r1(Math.max(0, t));
  let msg = '';
  if (m === 'end' && t != null && t <= (o.start || 0)) return timeErr('The end has to come after the start (' + fmt(o.start || 0) + ').');
  o[m] = t; if (ui.slot !== 'song') delete o.auto;
  if (m === 'start' && o.end != null && t != null && o.end <= t) { o.end = null; msg = 'The old end was before this start, so it was cleared.'; }
  if (main.o) { main.o.start = o.start; main.o.end = o.end; }
  save(); line(); if (ui.slot === 'song') details(); cards(); controls(); if (msg) timeErr(msg);
}
const timeErr = m => { const e = $('#timeerr'); if (e) { e.textContent = m; e.hidden = false; } };
const cant = () => { const o = cur(); return !!o && o.err != null; };   // the player may still hold the previous video
function mark(m) { if (cant()) return timeErr('This video cannot play here, so type the time or paste a YouTube link copied at that moment.'); const t = main.time(); if (t == null) return timeErr('Play the video first, or type a time.'); setTimes(m, t); }

/* ---------- toast with undo ---------- */
let toastT, undoState;
function toast(t, undo) {
  undoState = undo || null; $('#toast').innerHTML = `<span>${esc(t)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}`; $('#toast').hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => $('#toast').hidden = true, undo ? 9000 : 5000);
}
const snap = () => JSON.stringify(db);

/* ---------- dialogs, backup ---------- */
const dlg = $('#dlg');
const songForm = (id, show, extra) => `<form data-form="new" class="newsong"><label for="${id}-name"><span>Song title</span><input id="${id}-name" name="name" required maxlength="200" autocomplete="off"></label><label for="${id}-show"><span>Show, if it is from one</span><input id="${id}-show" name="show" maxlength="200" autocomplete="off" value="${esc(show)}"></label><div class="row"><button class="go">Find dances</button>${extra}</div></form>`;
function newDialog() {                         // most songs in a row come from the same show, so carry it over
  dlg.innerHTML = '<h2>New song</h2>' + songForm('d', proj() ? proj().show : '', '<button type="button" data-act="close">Cancel</button>');
  dlg.showModal(); $('#d-name').focus();
}
function settingsDialog() {
  const p = proj();
  dlg.innerHTML = `<form data-form="settings"><h2>Song details</h2>
  <label for="d-song"><span>YouTube link for the song (optional)</span><input id="d-song" name="song" autocomplete="off" value="${p.song ? esc(watch({ vid: p.song.vid })) : ''}"></label>
  <div class="tap"><label for="d-bpm"><span>Beats per minute</span><input id="d-bpm" name="bpm" inputmode="decimal" value="${p.bpm ?? ''}"></label><button type="button" data-act="tap">Tap the beat</button><span class="hint" id="taphint">Tap along eight times or more. Used to size sections given in 8-counts.</span></div>
  <label for="d-about"><span>Notes for the top of the rehearsal sheet</span><textarea id="d-about" name="about">${esc(p.about)}</textarea></label><p class="bad" id="d-err" hidden></p>
  <div class="row"><button class="go">Save</button><button type="button" data-act="close">Cancel</button><button type="button" class="quiet" data-act="delproj">Delete this song</button></div></form>`;
  taps = []; dlg.showModal();
}
let taps = [];
function backupDialog() {
  const b = db.backup ? 'Last backup: ' + new Date(db.backup).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) + (db.changed > db.backup ? '. There are newer changes.' : '. Nothing has changed since.') : 'No backup saved yet.';
  dlg.innerHTML = `<form><h2>Backup</h2><p>Your songs are kept in this browser on this computer only. Clearing browsing data removes them, and Safari can remove them on its own if you do not open the board for a week. A backup file keeps them safe and moves them to another computer.</p><p><b>${esc(b)}</b></p>
  <div class="row"><button type="button" class="go" data-act="backupall" ${db.projects.length ? '' : 'disabled'}>Save all songs to a file</button>${proj() ? '<button type="button" data-act="backupone">Save only this song</button>' : ''}<button type="button" data-act="import">Restore from a file</button></div>
  <p class="hint">Restoring adds songs. It never replaces the ones you have.</p><div class="row"><button type="button" data-act="close">Close</button></div></form>`;
  dlg.open || dlg.showModal();
}
function exportFile(list, all) {
  const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const name = (all ? 'all songs' : list[0].name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'song') + ' ' + day;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'choreography-board', v: 1, exported: d.toISOString(), projects: list }, null, 1)], { type: 'application/json' }));
  a.download = 'Choreography board - ' + name + '.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  if (all) { db.backup = Date.now(); save(false); $('#warn').hidden = true; nagged = false; }
  dlg.close(); toast('Backup sent to your Downloads folder.');
}
async function importFile(f) {
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== 'choreography-board' || !Array.isArray(d.projects)) throw 0;
    const got = d.projects.map(cleanProj).filter(Boolean); if (!got.length) throw 0;
    const before = snap();
    got.forEach(p => { p.id = uid(); if (db.projects.some(q => q.name === p.name)) p.name += ' (restored)'; });
    db.projects.push(...got); dlg.open && dlg.close(); openProj(got[0].id); save();
    toast(got.length === 1 ? 'Restored "' + got[0].name + '".' : 'Restored ' + got.length + ' songs.', before);
  } catch { dlg.open && dlg.close(); toast('That file is not a Choreography board backup, so nothing was changed.'); }
}

/* ---------- actions ---------- */
const act = {
  new: newDialog, settings: settingsDialog, backup: backupDialog, close: () => dlg.close(),
  import: () => $('#file').click(), backupall: () => exportFile(db.projects, true), backupone: () => exportFile([proj()], false),
  sec: d => ui.view === 'run' ? runAt(proj().sections.findIndex(s => s.id === d.id)) : ui.view === 'compare' ? (ui.sec = d.id, goView('compare')) : goSec(d.id),
  choose: d => goSec(d.id),
  slot: d => { ui.slot = d.k; draw(); show(true); },
  addsec() { const p = proj(), last = p.sections.at(-1), s = newSec('Section ' + (p.sections.length + 1)); if (last && last.end != null) s.start = last.end; p.sections.push(s); save(); goSec(s.id, 'A'); $('#s-name').select(); },
  pick(d) { const s = sec(); if (ui.view === 'compare') { if (!s.opts[d.k]) return; s.pick = d.k; save(); line(); cellPick(); const v = s.id; return void setTimeout(() => ui.view === 'compare' && ui.sec === v && cmpGo(1), 350); } s.pick = s.pick === d.k ? null : d.k; save(); draw(); },
  rmopt(d) { const b = snap(), s = sec(); delete s.opts[d.k]; if (s.pick === d.k) s.pick = null; save(); draw(); show(false); toast('Option ' + d.k + ' removed.', b); },
  play() { const o = cur(); if (cant()) return timeErr('This video only plays on YouTube.'); if (o && main.p && main.o) main.toggle(); else show(true); },
  jump: d => { if (cant()) return; const t = main.time(); if (t != null) main.seek(t + +d.d); },
  rate: d => { ui.rate = +d.r; [main, ...cmp].forEach(c => c.p && c.rate(ui.rate)); press('rate', b => +b.dataset.r === ui.rate); },
  loop: () => { ui.loop = !ui.loop; press('loop', () => ui.loop); },
  flip: () => { ui.flip = !ui.flip; document.querySelectorAll('#player,.cell .pl').forEach(e => e.classList.toggle('flip', ui.flip)); press('flip', () => ui.flip); },
  mark: d => mark(d.m),
  nudge(d) { const o = cur(), t = (o[d.m] ?? (cant() ? 0 : main.time()) ?? 0) + +d.d; setTimes(d.m, t); if (!cant()) main.seek(d.m === 'start' ? Math.max(0, t) : Math.max(o.start || 0, t - 1.5)); },
  part({ n }) {                                // names and times a section in one tap while the song plays
    const p = proj(), t = main.time(); if (t == null || cant() || [-1, 5].includes(main.st())) return toast('Press play on the video first, then tap as each part starts.');
    const s = p.sections.filter(x => x.start != null && x.start <= t).at(-1) || p.sections[0], i = p.sections.indexOf(s), again = s && t - (s.start || 0) < 1.5;
    const used = p.sections.filter(x => !(again && x === s)).map(x => x.name.toLowerCase()), num = /Verse|Chorus/.test(n); let k = 1;
    const nm = () => num || k > 1 ? n + ' ' + k : n; while (used.includes(nm().toLowerCase())) k++;
    if (again) { s.name = nm(); if (s.start == null) s.start = 0; ui.sec = s.id; }
    else {
      const x = newSec(nm()), next = p.sections.slice(i + 1).find(q => q.start != null);
      x.start = r1(t); x.end = next && next.start > x.start ? next.start : null;
      if (s) { if (s.start == null) s.start = 0; s.end = x.start; }
      p.sections.splice(i + 1, 0, x); ui.sec = x.id;
    }
    const q = sec(); save(); if (main.o) { main.o.start = q.start; main.o.end = q.end; main.prev = null; } draw();
  },
  unpart() {
    const p = proj(), s = sec(), i = p.sections.indexOf(s); if (i < 1) return timeErr('Nothing to undo yet.');
    if (s.notes || s.who || s.counts || s.formation || LET.some(l => s.opts[l])) return timeErr('This section already has moves or notes in it, so use Delete section instead.');
    const b = p.sections[i - 1]; b.end = s.end; p.sections.splice(i, 1); ui.sec = b.id; save(); if (main.o) { main.o.start = b.start; main.o.end = b.end; main.prev = null; } draw();
  },
  split() {
    const p = proj(), s = sec(), t = main.time(); if (t == null) return timeErr('Play the song first.');
    if (t <= (s.start || 0)) return timeErr('This section starts at ' + fmt(s.start || 0) + '. Let the song play past that first.');
    const i = p.sections.indexOf(s); s.end = r1(t); if (s.start == null && i === 0) s.start = 0;
    let n = p.sections[i + 1]; if (!n) { n = newSec('Section ' + (i + 2)); p.sections.push(n); }
    n.start = r1(t); if (n.end != null && n.end <= n.start) n.end = null;
    ui.sec = n.id; save(); if (main.o) { main.o.start = n.start; main.o.end = n.end; main.prev = null; } draw();
  },
  move(d) { const p = proj(), i = p.sections.indexOf(sec()), j = i + +d.d; if (j < 0 || j >= p.sections.length) return; [p.sections[i], p.sections[j]] = [p.sections[j], p.sections[i]]; save(); draw(); },
  dup() { const p = proj(), s = sec(), n = JSON.parse(JSON.stringify(s)); n.id = uid(); n.name += ' again'; n.start = n.end = null; p.sections.splice(p.sections.indexOf(s) + 1, 0, n); save(); goSec(n.id); },
  delsec() { const b = snap(), p = proj(), s = sec(), i = p.sections.indexOf(s); p.sections.splice(i, 1); save(); const n = p.sections[Math.min(i, p.sections.length - 1)]; goSec(n ? n.id : null); toast('"' + s.name + '" deleted.', b); },
  delproj() { const b = snap(), p = proj(); dlg.close(); db.projects = db.projects.filter(q => q !== p); openProj(db.projects[0] ? db.projects[0].id : null); save(); toast('"' + p.name + '" deleted.', b); },
  undo() { if (!undoState) return; db = JSON.parse(undoState); undoState = null; $('#toast').hidden = true; const k = ui.sec; save(); if (proj() && proj().sections.some(s => s.id === k)) { if (ui.view === 'compare') goView('compare'); else { draw(); show(false); } } else openProj(db.current); },
  retry: () => { const o = cur(); if (!o) return; each(o, x => x.err = null); card(); main.load(cur(), true); },
  runfrom: d => runAt(+d.i), runnext: () => ui.view === 'run' && nextInRun(), runprev: prevInRun,
  compare: () => { ui.sec = sec().id; goView('compare'); }, cmpsec: d => cmpGo(+d.d),
  look: d => { ui.look = d.v; draw(); show(true); if (innerWidth <= 900) $('#stage').scrollIntoView({ block: 'start' }); },
  use: d => { const v = (ui.res[proj().id]?.list || []).find(x => x.vid === d.v); if (v) { use(v); save(); find(); controls(); } },
  unuse: d => { const b = snap(), p = proj(); p.pool = p.pool.filter(v => v.vid !== d.v); if (ui.look === d.v) ui.look = null; save(); draw(); show(false); toast('Removed from this song. Options already filled in stay.', b); },
  many: () => {
    const got = [...new Set($('#f-many').value.split(/[\s,<>"]+/).map(x => parseLink(x)).filter(Boolean).map(l => l.vid))]; if (!got.length) return toast('No YouTube video links in there.');
    got.forEach(vid => { const v = { vid, title: '', author: '', err: null, len: null, off: null }; use(v); lookup(v); }); $('#f-many').value = ''; save(); find(); toast(got.length === 1 ? 'Added 1 video.' : 'Added ' + got.length + ' videos.');
  },
  copysetup: async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname + '#key=' + ytKey()); toast('Setup link copied. Send it privately.'); } catch { toast('This browser would not copy it.'); } },
  savekey: () => { const k = $('#f-key').value.trim(); if (!/^[\w-]{30,60}$/.test(k)) return toast('That does not look like a search key.'); try { localStorage.setItem(YK, k); } catch { return toast('This browser would not save the key.'); } search(); },
  marksecs: () => { const p = proj(), v = p.pool[0]; p.song = { vid: v.vid, start: null, end: null, title: v.title, author: v.author, err: null }; v.off = 0; p.sections[0].start = 0; save(); ui.view = 'build'; ui.slot = 'song'; ui.sec = p.sections[0].id; goView('build'); main.load({ ...cur(), end: null }, true); $('#toast').hidden = true; scrollTo(0, 0); },
  marked: () => { const p = proj(), s = sec(), t = main.time(); if (s.start != null && s.end == null && t > s.start + 1) s.end = r1(t); save(); if (p.pool.length) { ui.slot = 'A'; goView('find'); } else { ui.slot = 'A'; draw(); show(false); } },
  tapline: () => { const t = main.time(), a = anchor(); if (t == null || cant()) return timeErr('Play the video first.'); setLine(t - a.start); },
  nudgeline: d => setLine(looked().off + +d.d),
  fill: () => { const b = snap(); fill(); save(); const p = proj(), s = p.sections.find(x => !x.pick && LET.some(l => x.opts[l])) || p.sections[0]; ui.sec = s.id; goView('compare'); toast('Filled in. Pick one for each section.', b); },
  swap: d => {
    const s = sec(), q = proj().pool.map(v => piece(v, s)).filter(Boolean), used = LET.filter(l => l !== d.k && s.opts[l]).map(l => s.opts[l].vid), i = q.findIndex(o => o.vid === s.opts[d.k].vid);
    for (let n = 1; n <= q.length; n++) { const o = q[(i + n + q.length) % q.length]; if (!used.includes(o.vid) && o.vid !== s.opts[d.k].vid) { const b = snap(); s.opts[d.k] = o; if (s.pick === d.k) s.pick = null; save(); if (ui.view === 'compare') goView('compare'); else { ui.slot = d.k; draw(); show(true); } return toast('Swapped option ' + d.k + '.', b); } }
  }, back: () => goView('build'),
  cmpall: () => cmp.forEach(c => { if (c.p) { c.seek(c.o.start || 0); c.p.playVideo(); } }), cmpstop: () => cmp.forEach(c => c.p && c.p.pauseVideo()),
  cmpone: d => cmp.forEach(c => { if (!c.p) return; c.k === d.k ? c.p.unMute() : c.p.mute(); c.seek(c.o.start || 0); c.p.playVideo(); }),
  print: () => window.print(),
  tap() {
    const n = performance.now(); if (taps.length && n - taps.at(-1) > 2500) taps = []; taps.push(n); if (taps.length > 17) taps.shift();
    if (taps.length > 3) $('#d-bpm').value = Math.round(60000 * (taps.length - 1) / (n - taps[0]));
    $('#taphint').textContent = taps.length < 8 ? 'Keep going: ' + taps.length : 'Got it. Keep tapping to refine.';
  },
};
const press = (a, f) => document.querySelectorAll(`[data-act=${a}]`).forEach(b => b.setAttribute('aria-pressed', f(b)));
function cellPick() { const s = sec(); document.querySelectorAll('.cell').forEach(c => { const k = c.dataset.k, b = c.querySelector('[data-act=pick]'), on = s.pick === k; c.querySelector('h3').textContent = k + (on ? ', chosen' : ''); b.firstChild.textContent = (on ? 'Chosen' : 'Choose ' + k) + ' '; b.setAttribute('aria-pressed', on); }); }

document.addEventListener('click', e => {
  const v = e.target.closest('[data-view]'); if (v) return goView(v.dataset.view);
  const b = e.target.closest('[data-act]'); if (b && !b.disabled) act[b.dataset.act](b.dataset);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'pname' && proj()) { proj().name = t.value; save(); const o = $('#psel').selectedOptions[0]; if (o) o.textContent = t.value; }
  if (t.dataset.f) {
    sec()[t.dataset.f] = t.value; save();
    if (t.dataset.f === 'name') { line(); controls(); }
    if (t.dataset.f === 'search') $('#searchlink').href = searchUrl(sec());
  }
  if (t.dataset.paste && t.value.length > 10 && parseLink(t.value)) addLink(t.dataset.paste, t.value, t);
  if (t.dataset.meta) { const o = cur(); each(o, x => x[t.dataset.meta] = t.value); save(); cards(); nowLine(); }
  if (t.id === 'alts') { ui.alts = t.checked; sheet(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'psel') return openProj(t.value);
  if (t.id === 'file') { const f = t.files[0]; t.value = ''; return f && importFile(f); }
  if (t.dataset.paste && t.value.trim()) return addLink(t.dataset.paste, t.value, t);
  if (t.dataset.time) { const v = parseTime(t.value); if (v === undefined) return timeErr('Type a time like 1:23, or paste a YouTube link that has a time in it.'); return setTimes(t.dataset.time, v); }
  if (t.dataset.st) {
    const s = sec(), k = t.dataset.st, er = m => { const x = $('#secerr'); x.textContent = m; x.hidden = false; };
    const v = k === 'eights' ? (t.value.trim() === '' ? null : +t.value > 0 ? +t.value : undefined) : parseTime(t.value);
    if (v === undefined) return er(k === 'eights' ? 'Type a number of 8-counts, like 4.' : 'Type a time like 1:23.');
    if (k === 'end' && v != null && v <= (s.start || 0)) return er('The section has to end after it starts.');
    s[k] = v; if (k === 'start' && s.end != null && v != null && s.end <= v) s.end = null;
    if (ui.slot === 'song' && main.o) { main.o.start = s.start; main.o.end = s.end; }
    save(); keep(() => { line(); details(); controls(); });
  }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, d = new FormData(f);
  if (f.dataset.form === 'new') { if (dlg.open) dlg.close(); f.reset(); const n = d.get('name').trim() || 'Untitled song', w = d.get('show').trim(); libReady.then(() => startSong(n, w)); }
  if (f.dataset.form === 'find') { const p = proj(); p.name = d.get('name').trim() || p.name; p.show = d.get('show').trim(); save(); draw(); search(); }
  if (f.dataset.form === 'settings') {
    const p = proj(), er = m => { $('#d-err').textContent = m; $('#d-err').hidden = false; }, l = d.get('song').trim(), b = d.get('bpm').trim();
    if (l && !parseLink(l)) return er('That does not look like a YouTube video link.');
    if (b && !(+b >= 20 && +b <= 400)) return er('Beats per minute should be a number between 20 and 400.');
    const vid = l ? parseLink(l).vid : null;
    if (!vid) p.song = null; else if (!p.song || p.song.vid !== vid) { p.song = { vid, start: null, end: null, title: '', author: '', err: null }; lookup(p.song); }
    p.bpm = b ? +b : null; p.about = d.get('about'); dlg.close(); save(); draw(); if (ui.view === 'build') show(false);
  }
});
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || dlg.open || !proj()) return;
  const t = e.target, typing = t.matches('input:not([type=checkbox]),textarea,select');
  if (typing) { if (e.key === 'Enter' && t.tagName === 'INPUT') t.blur(); return; }
  const k = e.key.toLowerCase(), build = ui.view === 'build' && cur();
  if (k === ' ' && !t.closest('button,a') && (build || ui.view === 'run' || ui.view === 'compare' || (ui.view === 'find' && cur()))) { e.preventDefault(); if (ui.view === 'compare') return cmp.some(c => c.st() === 1) ? act.cmpstop() : cmp.forEach(c => c.p && c.p.playVideo()); return ui.view === 'run' && ui.seq < 0 ? runAt(0) : act.play(); }
  if (ui.view === 'compare' && '123'.includes(k)) return act.pick({ k: LET[k - 1] });
  if (ui.view === 'find' && cur()) { if (k === 't' && anchor() && inPool(looked()) && !looked().map) act.tapline(); else if (k === 'arrowleft') act.jump({ d: -2 }); else if (k === 'arrowright') act.jump({ d: 2 }); return; }
  if (!build) return;
  if (k === 's') mark('start'); else if (k === 'e') mark('end'); else if (k === 'l') act.loop(); else if (k === 'm') act.flip();
  else if (k === 'n' && ui.slot === 'song') act.split();
  else if (k === 'arrowleft') act.jump({ d: -2 }); else if (k === 'arrowright') act.jump({ d: 2 });
  else return;
  e.preventDefault();
});
/* Clicking the video moves the keyboard into YouTube's player. Hand it back when the pointer leaves, so S and E keep working. */
$('#stage').addEventListener('mouseleave', () => { if (document.activeElement && document.activeElement.tagName === 'IFRAME') { document.activeElement.blur(); window.focus(); } });
document.addEventListener('mouseup', e => { const b = e.target.closest('button'); if (b && e.detail && !dlg.open) b.blur(); });   // so space plays instead of re-pressing the last button
window.addEventListener('pagehide', () => saveT && flush());
window.addEventListener('storage', e => { if (e.key === KEY && e.newValue) { clearTimeout(saveT); saveT = null; load(); draw(); toast('Updated from your other tab.'); } });

const setupLink = () => { const m = location.hash.match(/^#key=([\w-]{30,60})$/); if (!m) return false; try { localStorage.setItem(YK, m[1]); } catch {} history.replaceState(null, '', location.pathname); return true; };
const linked = setupLink(); $('#start').innerHTML = songForm('e', '', '<button type="button" data-act="import">Restore a backup</button>');
window.addEventListener('hashchange', () => { if (setupLink()) { toast('Search is on. You can close the message this link came from.'); if (ui.view === 'find' && proj()) search(); } });   // one-time setup link
load();
const libReady = fetch('library.json?v=4').then(x => x.json()).then(d => { lib = d.shows; if (ui.view === 'find' && proj() && !ui.res[proj().id]) search(); }).catch(() => {});
try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch {}
if (!proj() && db.projects[0]) db.current = db.projects[0].id;
if (proj()) openProj(db.current); else draw();
nag();
if (linked) toast('Search is on. You can close the message this link came from.');
