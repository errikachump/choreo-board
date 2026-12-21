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
const PRESETS = {
  pop: ['Pop song', ['Intro', 'Verse 1', 'Chorus 1', 'Verse 2', 'Chorus 2', 'Bridge', 'Last chorus']],
  show: ['Musical number', ['Intro', 'Verse 1', 'Chorus 1', 'Verse 2', 'Dance break', 'Last chorus', 'Final pose']],
  short: ['Just a few', ['Intro', 'Verse', 'Chorus', 'Ending']],
};
const newSec = name => ({ id: uid(), name, start: null, end: null, eights: null, who: '', formation: '', counts: '', notes: '', search: '', pick: null, opts: {} });
const newProj = (name, names) => ({ id: uid(), name, bpm: null, song: null, about: '', sections: names.map(newSec), saved: null });
let db = { v: 1, current: null, projects: [], backup: null, changed: null, first: null };
const ui = { view: 'build', sec: null, slot: 'A', rate: 1, loop: true, flip: false, alts: true, seq: -1, stopped: null };

const str = (v, n = 4000) => typeof v === 'string' ? v.slice(0, n) : '';
const num = v => typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
function cleanOpt(o) {
  return o && typeof o === 'object' && /^[\w-]{11}$/.test(o.vid) ? { vid: o.vid, start: num(o.start), end: num(o.end), title: str(o.title, 300), author: str(o.author, 200), err: num(o.err) } : null;
}
function cleanProj(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.sections)) return null;
  return { id: str(p.id, 40).replace(/\W/g, '') || uid(), name: str(p.name, 200) || 'Untitled song', bpm: num(p.bpm), song: cleanOpt(p.song), about: str(p.about), saved: num(p.saved),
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
  p.sections.forEach(s => LET.forEach(l => s.opts[l] && s.opts[l].vid === o.vid && fn(s.opts[l])));
}
function learn(o, title, author, plays) {
  let ch = false;
  each(o, x => { if (title && x.title !== title) { x.title = title; ch = true; } if (author && x.author !== author) { x.author = author; ch = true; } if (plays && x.err != null) { x.err = null; ch = true; } });
  if (ch) { save(); cards(); nowLine(); if (ui.view === 'run') run(); }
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
    $('#run').hidden = v !== 'run'; $('.slots').hidden = v !== 'build';
    line(); slots(); details(); cards(); notes(); controls(); nowLine();
    if (v === 'run') run(); if (v === 'sheet') sheet();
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
  const runs = ui.view === 'run';
  let h = `<div class="ctl"><div class="grp"><button id="playbtn" class="go" data-act="play">${main.st() === 1 ? 'Pause' : 'Play'} <kbd>space</kbd></button>
    ${runs ? '<button data-act="runprev">Previous</button><button data-act="runnext">Next</button>' : `<button data-act="jump" data-d="-2" aria-label="Back 2 seconds">−2 s</button><button data-act="jump" data-d="2" aria-label="Forward 2 seconds">+2 s</button>`}</div>
    <div class="grp" role="group" aria-label="Speed">${rates}</div>
    <div class="grp">${runs ? '' : `<button data-act="loop" aria-pressed="${ui.loop}">Loop</button>`}<button data-act="flip" aria-pressed="${ui.flip}" title="Flips the picture so you can follow along. The player's own buttons and any text flip too.">Mirror</button></div></div>`;
  if (!runs) {
    const song = ui.slot === 'song', f = (k, lab, key) => `<div class="grp"><button class="mark" data-act="mark" data-m="${k}">${lab} <kbd>${key}</kbd></button><button class="n" data-act="nudge" data-m="${k}" data-d="-0.5" aria-label="${k} half a second earlier">−½</button><label class="sr" for="t-${k}">Clip ${k}</label><input id="t-${k}" data-time="${k}" value="${fmt(o[k])}" placeholder="${k === 'start' ? '0:00' : 'end'}"><button class="n" data-act="nudge" data-m="${k}" data-d="0.5" aria-label="${k} half a second later">+½</button></div>`;
    const cl = clipLen(o), sl = secLen(s, proj());
    h += `<div class="cap" data-k="${ui.slot}">${f('start', song ? 'Section starts' : 'Start here', 'S')}${f('end', song ? 'Section ends' : 'End here', 'E')}
      <div class="wide row">${song ? `<button data-act="split">Next section starts here <kbd>N</kbd></button>` : `<button class="go" data-act="pick" data-k="${ui.slot}" aria-pressed="${s.pick === ui.slot}">${s.pick === ui.slot ? 'Chosen for ' + esc(s.name) : 'Choose ' + ui.slot + ' for ' + esc(s.name)}</button>`}
      <span class="hint" style="margin:0">Now at <b id="clock">${fmt(o.start || 0)}</b>${!song && cl ? ` · clip ${secs(cl)}${sl ? `, section ${secs(sl)}` : ''}` : ''}</span></div>
      <p class="wide bad" id="timeerr" style="margin:0" hidden></p></div>`;
  }
  keep(() => e.innerHTML = h);
}
const searchText = s => s.search || [proj().name.replace(/^sample:?\s*/i, ''), 'dance choreography'].join(' ').trim();
const searchUrl = s => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(searchText(s));
function details() {
  const s = sec();
  $('#details').innerHTML = s ? `<div class="sechead"><label for="s-name"><span>Section</span><input id="s-name" data-f="name" value="${esc(s.name)}"></label>
    <label for="s-start"><span>From</span><input id="s-start" data-st="start" value="${fmt(s.start)}" placeholder="0:00"></label>
    <label for="s-end"><span>To</span><input id="s-end" data-st="end" value="${fmt(s.end)}" placeholder="0:20"></label>
    <label for="s-eights"><span>8-counts</span><input id="s-eights" data-st="eights" inputmode="decimal" value="${s.eights ?? ''}" placeholder="${guess8(s)}"></label></div><p class="bad" id="secerr" hidden></p>`
    : '<h2>No sections yet</h2><p>Add one to begin.</p>';
}
function guess8(s) { const p = proj(); return p.bpm && s.start != null && s.end > s.start ? '≈' + r1((s.end - s.start) * p.bpm / 480) : '4'; }
function cards() {
  const s = sec(), e = $('#cards'); if (!s) return e.innerHTML = '';
  const html = LET.map(l => {
    const o = s.opts[l];
    return `<div class="opt${ui.slot === l ? ' on' : ''}" data-k="${l}"><button class="let" data-act="slot" data-k="${l}" aria-label="Show option ${l}">${l}</button>` + (o ? `<div class="in"><img alt="" loading="lazy" src="https://i.ytimg.com/vi/${o.vid}/mqdefault.jpg">
      <div><div class="t">${esc(o.title || 'YouTube video')}</div><div class="m">${o.author ? esc(o.author) + '<br>' : ''}<a target="_blank" rel="noopener" href="${esc(watch(o))}">${clipText(o)}</a></div>${o.err != null ? `<div class="bad" style="font-size:14px">${BLOCK[o.err] ? 'Plays on YouTube only' : 'Not available'}</div>` : ''}</div>
      <div class="acts"><button class="pick" data-act="pick" data-k="${l}" aria-pressed="${s.pick === l}">${s.pick === l ? 'Chosen' : 'Choose'}</button><button class="quiet" data-act="rmopt" data-k="${l}" aria-label="Remove option ${l}">Remove</button></div></div>`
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

/* ---------- moving between things ---------- */
function show(play) {                          // put the current choice on the stage
  const o = cur(); card(o && BLOCK[o.err] ? o.err : undefined);
  if (!o) main.pause(); else if (!BLOCK[o.err]) main.load(o, play);
  controls(); nowLine();
}
function goView(v) {
  cmp.forEach(c => c.kill()); cmp = []; $('#compare').innerHTML = '';
  ui.view = v; ui.seq = -1; ui.stopped = null; draw();
  if (v === 'compare') compare(); if (v === 'build' && proj()) show(false); else main.pause();
  if (v === 'run') card();
}
function goSec(id, slot) {
  ui.sec = id; const s = sec();
  ui.slot = slot || (ui.slot === 'song' ? 'song' : s ? s.pick || LET.find(l => s.opts[l]) || 'A' : 'A');
  if (ui.view !== 'build') return goView('build');
  draw(); show(false);
}
function openProj(id) { db.current = id; ui.sec = null; ui.slot = 'A'; const s = sec(); if (s) { ui.sec = s.id; ui.slot = s.pick || LET.find(l => s.opts[l]) || 'A'; } save(false); goView('build'); }
function runAt(i) {
  const p = proj(); while (i < p.sections.length && !p.sections[i].pick) i++;
  if (i >= p.sections.length) { ui.seq = -1; ui.stopped = 'done'; main.pause(); draw(); return card(); }
  ui.seq = i; ui.stopped = null; draw(); show(true);
}
const nextInRun = () => runAt(ui.seq + 1);
function prevInRun() { const p = proj(); let i = ui.seq - 1; while (i >= 0 && !p.sections[i].pick) i--; runAt(Math.max(0, i)); }
function compare() {
  const s = sec(), L = LET.filter(l => s.opts[l]);
  $('#compare').innerHTML = `<div class="row"><h2>${esc(s.name)}, side by side</h2><button class="go" data-act="cmpall">Play all, sound off</button><button data-act="cmpstop">Pause all</button>${[.5, .75, 1].map(r => `<button data-act="rate" data-r="${r}" aria-pressed="${ui.rate === r}">${r === 1 ? 'Normal' : r + '×'}</button>`).join('')}<button data-act="flip" aria-pressed="${ui.flip}">Mirror</button><button class="quiet" data-act="back">Back to one at a time</button></div>
  <div class="cells">${L.map(l => `<div class="cell" data-k="${l}"><h3>${l}${s.pick === l ? ', chosen' : ''}</h3><div class="pl${ui.flip ? ' flip' : ''}"></div><p style="margin:8px 0 0"><a target="_blank" rel="noopener" href="${esc(watch(s.opts[l]))}">${esc(s.opts[l].title || 'YouTube video')}</a>${s.opts[l].author ? ' by ' + esc(s.opts[l].author) : ''}, ${clipText(s.opts[l])}</p><p class="bad" hidden></p><div class="row"><button data-act="cmpone" data-k="${l}">Play ${l} with sound</button><button data-act="pick" data-k="${l}" aria-pressed="${s.pick === l}">${s.pick === l ? 'Chosen' : 'Choose ' + l}</button></div></div>`).join('')}</div><p class="hint">Each clip loops between its own start and end.</p>`;
  cmp = L.map(l => {
    const cell = $(`.cell[data-k=${l}]`);
    const c = new Clip(cell.querySelector('.pl'), { error: code => { const b = cell.querySelector('.bad'); b.textContent = why(code); b.hidden = false; } });
    c.k = l; c.load(s.opts[l], false); return c;
  });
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
  o[m] = t;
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
function newDialog() {
  dlg.innerHTML = `<form data-form="new"><h2>New song</h2><label for="d-name"><span>Song or number</span><input id="d-name" name="name" required maxlength="200" autocomplete="off"></label>
  <fieldset><legend>Start with these sections (you can change them)</legend>${Object.entries(PRESETS).map(([k, [n, a]], i) => `<label for="d-${k}"><input type="radio" id="d-${k}" name="preset" value="${k}" ${i ? '' : 'checked'}><span style="margin:0;font-size:16px;font-weight:500">${n}: ${a.join(', ')}</span></label>`).join('')}</fieldset>
  <div class="row"><button class="go">Create</button><button type="button" data-act="close">Cancel</button></div></form>`;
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
async function openSample() {
  try { const d = await (await fetch('sample.json')).json(); const p = cleanProj(d.projects[0]); p.id = uid(); db.projects.push(p); openProj(p.id); save(); }
  catch { toast('The sample could not be loaded.'); }
}

/* ---------- actions ---------- */
const act = {
  new: newDialog, settings: settingsDialog, backup: backupDialog, sample: openSample, close: () => dlg.close(),
  import: () => $('#file').click(), backupall: () => exportFile(db.projects, true), backupone: () => exportFile([proj()], false),
  sec: d => ui.view === 'run' ? runAt(proj().sections.findIndex(s => s.id === d.id)) : ui.view === 'compare' ? (ui.sec = d.id, goView(LET.filter(l => sec().opts[l]).length > 1 ? 'compare' : 'build')) : goSec(d.id),
  choose: d => goSec(d.id),
  slot: d => { ui.slot = d.k; draw(); show(true); },
  addsec() { const p = proj(), last = p.sections.at(-1), s = newSec('Section ' + (p.sections.length + 1)); if (last && last.end != null) s.start = last.end; p.sections.push(s); save(); goSec(s.id, 'A'); $('#s-name').select(); },
  pick(d) { const s = sec(); s.pick = s.pick === d.k ? null : d.k; save(); if (ui.view === 'compare') { line(); cellPick(); } else draw(); },
  rmopt(d) { const b = snap(), s = sec(); delete s.opts[d.k]; if (s.pick === d.k) s.pick = null; save(); draw(); show(false); toast('Option ' + d.k + ' removed.', b); },
  play() { const o = cur(); if (cant()) return timeErr('This video only plays on YouTube.'); if (o && main.p && main.o) main.toggle(); else show(true); },
  jump: d => { if (cant()) return; const t = main.time(); if (t != null) main.seek(t + +d.d); },
  rate: d => { ui.rate = +d.r; [main, ...cmp].forEach(c => c.p && c.rate(ui.rate)); press('rate', b => +b.dataset.r === ui.rate); },
  loop: () => { ui.loop = !ui.loop; press('loop', () => ui.loop); },
  flip: () => { ui.flip = !ui.flip; document.querySelectorAll('#player,.cell .pl').forEach(e => e.classList.toggle('flip', ui.flip)); press('flip', () => ui.flip); },
  mark: d => mark(d.m),
  nudge(d) { const o = cur(), t = (o[d.m] ?? (cant() ? 0 : main.time()) ?? 0) + +d.d; setTimes(d.m, t); if (!cant()) main.seek(d.m === 'start' ? Math.max(0, t) : Math.max(o.start || 0, t - 1.5)); },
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
  undo() { if (!undoState) return; db = JSON.parse(undoState); undoState = null; $('#toast').hidden = true; const k = ui.sec; save(); if (proj() && proj().sections.some(s => s.id === k)) { draw(); show(false); } else openProj(db.current); },
  retry: () => { const o = cur(); if (!o) return; each(o, x => x.err = null); card(); main.load(cur(), true); },
  runfrom: d => runAt(+d.i), runnext: () => ui.view === 'run' && nextInRun(), runprev: prevInRun,
  compare: () => goView('compare'), back: () => goView('build'),
  cmpall: () => cmp.forEach(c => { if (c.p) { c.p.mute(); c.seek(c.o.start || 0); c.p.playVideo(); } }), cmpstop: () => cmp.forEach(c => c.p && c.p.pauseVideo()),
  cmpone: d => cmp.forEach(c => { if (!c.p) return; if (c.k === d.k) { c.p.unMute(); c.seek(c.o.start || 0); c.p.playVideo(); } else c.p.pauseVideo(); }),
  print: () => window.print(),
  tap() {
    const n = performance.now(); if (taps.length && n - taps.at(-1) > 2500) taps = []; taps.push(n); if (taps.length > 17) taps.shift();
    if (taps.length > 3) $('#d-bpm').value = Math.round(60000 * (taps.length - 1) / (n - taps[0]));
    $('#taphint').textContent = taps.length < 8 ? 'Keep going: ' + taps.length : 'Got it. Keep tapping to refine.';
  },
};
const press = (a, f) => document.querySelectorAll(`[data-act=${a}]`).forEach(b => b.setAttribute('aria-pressed', f(b)));
function cellPick() { const s = sec(); document.querySelectorAll('.cell').forEach(c => { const k = c.dataset.k, b = c.querySelector('[data-act=pick]'), on = s.pick === k; c.querySelector('h3').textContent = k + (on ? ', chosen' : ''); b.textContent = on ? 'Chosen' : 'Choose ' + k; b.setAttribute('aria-pressed', on); }); }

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
  if (f.dataset.form === 'new') { const p = newProj(d.get('name').trim() || 'Untitled song', PRESETS[d.get('preset')][1]); db.projects.push(p); dlg.close(); openProj(p.id); save(); }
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
  if (k === ' ' && !t.closest('button,a') && (build || ui.view === 'run')) { e.preventDefault(); return ui.view === 'run' && ui.seq < 0 ? runAt(0) : act.play(); }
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

load();
try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch {}
if (!proj() && db.projects[0]) db.current = db.projects[0].id;
if (proj()) openProj(db.current); else draw();
nag();
