// The navigation, following the story, and its menu. (The rest of what the bars do is in index.html and main.css:
// the names rise in and roll over, the ring turns in.)
//  - As the page goes through the story, the ring of the menu's button fills with ink (--p, 0 to 1), the chapter's
//    name beside it rolls over to the one the page is at (--stop), and in the menu each chapter's rule fills as the
//    page nears it (--fill). Where the story is comes from the scene (window.lab.story, once main.js has set it up:
//    `f`, a sprung follower of the scroll, 0 at the first stop, 1 at the second ...; `stop`, the one the page is at).
//    It is written every frame it changes, with no transition of its own: the follower is already smooth.
//  - The menu is a modal dialog: a sheet of paper folded in five, which unfolds out of the button's side of the window
//    one fold after another and folds back into it (the close button, or Escape). A link in it is gone to as a page
//    of a folded map is turned to: the chosen name grows into its heading's place, the page is put there under the
//    sheet, and the bare sheet folds away from it (see "going to a section" below).
const root = document.documentElement;
const bar = document.querySelector('.nav');
const toggle = bar && bar.querySelector(':scope > .menu-toggle');
const menu = bar && bar.querySelector('.menu');
const close = menu && menu.querySelector('.menu-close');
const hour = menu && menu.querySelector('.menu-hour');
const clock = document.getElementById('clock');
const still = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- every frame: the story ----------
let rings = [], names = [], ticks = [], seen = -1, frames = 0;
const was = { p: -1, stop: -1, fill: [] };
function find() {
  rings = [...document.querySelectorAll('.ring-ink')];                // the button's, the menu's own, and those of main.js's copy of the bar
  names = [...document.querySelectorAll('.now-name')];
  ticks = bar ? [...bar.querySelectorAll('.rail a')] : [];
  seen = rings.length;
  was.p = was.stop = -1;
  was.fill = [];
  for (const rail of document.querySelectorAll('.rail')) rail.classList.add('is-driven');
}
function follow() {
  const story = window.lab && window.lab.story;
  if (!story || !story.stops) return;
  if (seen < 0 || (++frames % 60 === 0 && document.querySelectorAll('.ring-ink').length !== seen)) find();
  // (the story names its chapter itself when it has more of them than stops: story.chapterF runs 0 = the tagline, 1 =
  // the site's start, ... along its chapters, and story.progress 0..1 round the loop)
  const end = story.chapterF !== undefined ? Math.max(1, ticks.length - 1) : Math.max(1, story.stops.length - 1);
  const f = Math.min(Math.max(story.chapterF !== undefined ? story.chapterF : +story.f || 0, 0), end);
  const p = Math.round((story.progress !== undefined ? story.progress : f / end) * 500) / 500;      // (a step of a quarter of a pixel round the ring: each change is a repaint, and at every finer step that was every frame of a scroll)
  if (p !== was.p) {
    was.p = p;
    for (const el of rings) el.style.setProperty('--p', p);
  }
  const stop = Math.min(Math.max((story.chapter !== undefined ? story.chapter : story.stop) | 0, 0), Math.max(0, ticks.length - 1));
  if (stop !== was.stop) {
    // (a jump of more than one, as at the loop's wrap from Join back to the tagline: only the name going and the name
    // coming roll; those between are put straight over to their other side, out of sight, instead of all rolling
    // through the name's one line together, a jumble of letters for a moment)
    const from = was.stop, jump = from >= 0 && Math.abs(stop - from) > 1;
    was.stop = stop;
    for (const el of names) {
      if (jump) for (const s of el.children) { const i = +s.style.getPropertyValue('--i'); if (i !== from && i !== stop) s.style.transition = 'none'; }
      el.style.setProperty('--stop', stop);
    }
    if (jump) requestAnimationFrame(() => { for (const el of names) for (const s of el.children) s.style.transition = ''; });
  }
  ticks.forEach((tick, i) => {
    const fill = i === 0 ? 1 : Math.round(Math.min(1, Math.max(0, f - i + 1)) * 1000) / 1000;      // the first chapter's is full from the start; each later one fills on the way to it
    if (fill !== was.fill[i]) {
      was.fill[i] = fill;
      tick.style.setProperty('--fill', fill);
    }
  });
}
function frame() {
  if (root.classList.contains('failed')) return;                     // the plain page: the ring and the rules stay as the css leaves them
  requestAnimationFrame(frame);
  if (document.hidden) return;
  try { follow(); } catch (err) { /* the bars only follow the story; a slip here must never take the page down with it */ }
}
requestAnimationFrame(frame);

// ---------- the menu: a sheet of paper folded in five, unfolded one fold after another, and folded back ----------
// The panels are a chain, as the panels of a folded map are: each hinged on the far edge of the one before it, the
// first on the window's edge by the button (on a phone held upright, on its top edge). A panel's fold opens from a
// quarter turn to flat; the folds turn alternately toward the room and away from it, so that the sheet zig-zags in
// depth while it opens, and each panel carries a little of the room's shade while it is still at an angle. One
// timeline, `t`, runs from 0 (folded into the button) to 1 (flat across the window) and back; each panel takes its own
// stretch of it, one after another. Closing runs the same timeline back from wherever it is, so the sheet always folds
// up the way it came. Open, the sheet lies flat with no transform at all (.is-flat: each panel in its own place in the
// layout, by --i), so that its words are drawn as crisply as any on the page.
const sheet = menu && menu.querySelector('.sheet');
const panels = sheet ? [...sheet.querySelectorAll('.panel')] : [];
panels.forEach((el, i) => el.style.setProperty('--i', i));
const rows = matchMedia('(max-width: 760px) and (min-height: 421px)');      // (as in main.css: on a phone on its side, or a page zoomed far in, they are columns)
let sizes = [], reach = 0;                                            // each panel's length along the chain (on a phone the first and last rows are longer);
const mark = bar && bar.querySelector(':scope > .wordmark');          // and how far out the sheet, as seen, must reach to touch the bar's wordmark
const PERSP = 1600;                                                   // (.sheet's perspective in main.css, from its origin at the chain's start)
const measure = () => {
  sizes = panels.map(el => parseFloat(getComputedStyle(el)[rows.matches ? 'height' : 'width']) || 0);
  const r = mark && mark.getBoundingClientRect();
  reach = !r ? 0 : rows.matches ? r.top : sheet.clientWidth - r.right;
};
const OPEN_MS = 1350, SHUT_MS = 1000, STAGGER = 0.11, SET_AT = 0.32;      // (SET_AT: when the close button comes up on the sheet; the chapters and the foot come once it lies flat)
const fold = { t: 0, from: 0, to: 0, start: 0, dur: 0, raf: 0, done: null };
const inOut = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);      // as a hand opens a sheet: gently off, gently down
// NIGHT (night.css): whether the sheet is the night's, from its own paper as a panel is drawn on it: inside the screen at
// night the bar takes the night ink only once the page under it is night (and after Join the day's again), and through
// a change of hour the two are mixed, so the room's hour alone can be wrong. (The colour as the browser resolves it:
// rgb(), or color(srgb ...) or color(srgb-linear ...) for a mix.)
function darkSheet() {
  const m = panels.length ? /^(rgba?|color)\((?:(srgb-linear|srgb)\s+)?([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(getComputedStyle(panels[0]).backgroundColor) : null;
  if (!m) return root.classList.contains('night');
  let v = [+m[3], +m[4], +m[5]];
  if (m[1] === 'color') v = v.map(x => 255 * (m[2] === 'srgb' ? x : x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] < 128;
}
function lay(t) {
  const n = panels.length;
  if (!n) return;
  const flat = t >= 1;
  sheet.classList.toggle('is-flat', flat);
  const byRows = rows.matches, span = 1 - STAGGER * (n - 1), night = darkSheet();
  let along = 0, depth = 0, seen = 0;                                 // where the next panel's hinge is: along the chain, and toward the room; how far out the sheet is seen to reach
  for (let k = 0; k < n; k++) {
    const i = byRows ? k : n - 1 - k, el = panels[i], size = sizes[i] || 0;      // (across the window the chain starts at the right, by the button)
    if (flat) {
      el.style.transform = '';
      el.style.setProperty('--shade', '0');
      el.style.setProperty('--open', '1');
      continue;
    }
    const p = inOut(Math.min(1, Math.max(0, (t - k * STAGGER) / span)));
    const theta = (1 - p) * Math.PI / 2, s = k % 2 ? -1 : 1, turn = (s * theta * 180 / Math.PI).toFixed(3);
    el.style.transform = byRows
      ? 'translate3d(0,' + along.toFixed(2) + 'px,' + depth.toFixed(2) + 'px) rotateX(' + turn + 'deg)'
      : 'translate3d(' + (-along).toFixed(2) + 'px,0,' + depth.toFixed(2) + 'px) rotateY(' + turn + 'deg)';
    // turned toward the room it catches the light; turned away, the shade (by night the ink laid over it is the pale
    // one, which lightens, so the two weights change places: the panel toward the room is still the lighter)
    el.style.setProperty('--shade', (((s > 0) !== night ? 0.04 : 0.16) * Math.sin(theta)).toFixed(3));
    el.style.setProperty('--open', Math.max(0, (p - 0.5) / 0.5).toFixed(3));                    // its words come up as it nears flat
    along += size * Math.cos(theta);
    depth += s * size * Math.sin(theta);
    seen = Math.max(seen, along * PERSP / (PERSP - depth));          // (a hinge toward the room is seen further out, one away from it nearer in)
  }
  menu.classList.toggle('is-under', flat || seen >= reach);          // (the menu's own wordmark is shown from the moment the sheet touches the bar's)
  if (clear !== null && !flat && seen <= clear) { title.style.opacity = '0'; clear = null; }      // (a name on its heading goes once the paper is off it: the heading is there, just where it was)
}
function run(to, ms, done) {
  cancelAnimationFrame(fold.raf);
  fold.from = fold.t;
  fold.to = to;
  fold.dur = still.matches ? 0 : ms * Math.abs(to - fold.t);
  fold.done = done;
  fold.start = performance.now();
  const step = now => {
    const k = fold.dur ? Math.min(1, (now - fold.start) / fold.dur) : 1;
    fold.t = fold.from + (fold.to - fold.from) * k;
    lay(fold.t);
    if (state === 'opening' && fold.t >= SET_AT) menu.classList.add('is-set');
    if (k < 1) fold.raf = requestAnimationFrame(step);
    else { fold.raf = 0; if (fold.done) fold.done(); }
  };
  fold.raf = requestAnimationFrame(step);
}
let state = 'shut', hourTimer = 0;                                   // shut | opening | open | going | closing
const showHour = () => { if (hour && clock) hour.textContent = clock.textContent; };
function openMenu() {
  if (!menu || state !== 'shut') return;
  showHour();
  hourTimer = setInterval(showHour, 1000);
  fold.t = 0;
  menu.showModal();
  measure();
  lay(0);                                                             // folded into the button's edge before it is first drawn
  toggle.setAttribute('aria-expanded', 'true');
  state = 'opening';
  run(1, OPEN_MS, () => {
    state = 'open';
    menu.classList.add('is-set');
    if (queued) { const link = queued; queued = null; travel(link); }      // (a link taken while the sheet was unfolding)
  });
}
function shut() {
  const was = state, t = trip;
  cancelAnimationFrame(fold.raf);
  fold.raf = 0;
  fold.t = 0;
  clearInterval(hourTimer);
  sheet.classList.remove('is-flat');                                  // (main.js draws the scene again)
  menu.classList.remove('is-set', 'is-going', 'is-under');
  for (const el of [title, ...panels]) for (const a of el.getAnimations()) a.cancel();
  title.removeAttribute('style');
  title.textContent = '';
  const chosen = menu.querySelector('.is-chosen');
  if (chosen) chosen.classList.remove('is-chosen');
  clear = queued = trip = null;
  if (menu.open) menu.close();
  toggle.setAttribute('aria-expanded', 'false');
  state = 'shut';
  if (t && t.cut) arrive(t, was === 'going');                         // (however the menu came to be shut, a trip the page has set out on arrives; one shut before that is let go)
}
function closeMenu(then) {
  if (!menu || state === 'shut' || state === 'closing' || state === 'going') return;
  state = 'closing';                                                  // (from wherever the sheet has got to, it folds back the way it came)
  menu.classList.remove('is-set');
  clearInterval(hourTimer);
  run(0, SHUT_MS, () => { shut(); if (then) then(); });
}
addEventListener('resize', () => { if (menu && menu.open) { measure(); lay(fold.t); } }, { passive: true });
// a link out of the menu takes the keyboard's focus with the page: a section down the page is focused, quietly,
// before the page is carried to it (a chapter's place in the story is only a mark, and keeps the focus on Menu)
function go(href) {
  const target = document.getElementById(href.slice(1));
  if (target && !target.classList.contains('mark')) {
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }
  if (target) target.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'start' });
  history.replaceState(null, '', href);
}

// ---------- going to a section: the page you chose ----------
// A section is gone to as a folded map is turned to a page. The other panels part to the window's edges and their
// words go, while the chosen name grows into the place its heading has on that page (below the story, the section's
// own heading; for a place in the story, a title of that size). The sheet now covers the whole window: under it the
// page is put there at once, and the story is told to start there (window.lab.story.fresh, as for a link straight to a
// chapter), so that no scene between is run through. Then the bare sheet folds back into the button, and the place is
// under it: the heading just where the name was, or the room, its camera coming the last of the way into the stop as
// the paper goes. (A link taken while the sheet is still unfolding goes as soon as it lies open; with less motion
// asked for, or where the page already is, the menu simply shuts.)
const PART_MS = 560, HOLD_MS = 110, REVEAL_MS = 900, GLIDE_MS = 1150, PRE = 0.22;      // (PRE: how far short of a place in the story, in window heights, the camera is put)
const smoother = t => t * t * t * (t * (6 * t - 15) + 10);
const title = menu ? menu.appendChild(document.createElement('p')) : null;
if (title) { title.className = 'menu-title'; title.setAttribute('aria-hidden', 'true'); }
let queued = null, glide = 0, clear = null, trip = null;               // (clear: how far back the sheet must fold for a name on its heading to be off it; trip: { href, target, goal, cut } on the way)
const after = ms => new Promise(done => { const t0 = performance.now(), tick = now => (now - t0 >= ms ? done() : requestAnimationFrame(tick)); requestAnimationFrame(tick); });
function glideTo(from, to) {                                          // the page carried the last of the way, gently off and gently in
  cancelAnimationFrame(glide);
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / GLIDE_MS);
    scrollTo({ top: from + (to - from) * smoother(k), behavior: 'instant' });
    glide = k < 1 ? requestAnimationFrame(step) : 0;
  };
  glide = requestAnimationFrame(step);
}
// the trip's end: a section takes the keyboard's focus (a place in the story leaves it on Menu, and its words are told
// to screen readers once the story is at rest there, now that the menu no longer hides the page from them), and the
// address says where the page is. (Cut short on the way, the page is put there at once.)
function arrive(t, abrupt) {
  const story = window.lab && window.lab.story;
  if (abrupt) { cancelAnimationFrame(glide); glide = 0; scrollTo({ top: t.goal, behavior: 'instant' }); if (story) story.fresh = true; }
  if (!t.target.classList.contains('mark')) {
    if (!t.target.hasAttribute('tabindex')) t.target.setAttribute('tabindex', '-1');
    t.target.focus({ preventScroll: true });
  } else if (story && !abrupt) {
    const status = document.getElementById('status');
    if (status) status.textContent = '';
    story.telling = document.querySelector('.chapter.is-on');
  }
  history.replaceState(null, '', t.href);
}
async function travel(link) {
  if (state === 'opening') { queued = link; return; }
  if (state !== 'open') return;
  const href = link.getAttribute('href'), target = document.getElementById(href.slice(1));
  const inStory = !!target && (target.classList.contains('mark') || target.classList.contains('stage'));
  const place = () => Math.min(target.getBoundingClientRect().top + scrollY, document.documentElement.scrollHeight - innerHeight);
  if (!target || still.matches || Math.abs(place() - scrollY) < 4) { closeMenu(() => go(href)); return; }
  state = 'going';
  trip = { href, target, goal: 0, cut: false };
  try { await journey(link, target, inStory, place); }
  catch (err) { if (state !== 'shut') shut(); }                       // (a slip on the way must never leave a menu that neither Escape nor Close will shut)
}
async function journey(link, target, inStory, place) {
  menu.classList.remove('is-set');                                    // the close button, the chapters and the notice go
  menu.classList.add('is-going');                                     // and the panels' words and rules (main.css)
  link.classList.add('is-chosen');
  clearInterval(hourTimer);
  if (!inStory) { target.style.transition = 'none'; target.classList.add('seen'); void target.offsetHeight; target.style.transition = ''; }      // (a section gone to is there at once, not still to rise into view)
  let goal = place();
  // the name, from its panel (or the chapter's line) to its heading's place on that page, or to a title's
  const own = link.querySelector('.panel-name') || (link.closest('.rail') ? link : null);
  const word = link.getAttribute('aria-label') || link.textContent.trim();
  const heading = !inStory && target.querySelector('h2');
  let lands = !!heading && heading.textContent.trim().toLowerCase() === word.toLowerCase();
  const moves = [];
  let to = null;
  if (own) {
    const cs = getComputedStyle(own), r = own.getBoundingClientRect(), px = parseFloat(cs.fontSize);
    if (lands) { const h = heading.getBoundingClientRect(); to = { x: h.left, y: h.top + scrollY - goal, px: parseFloat(getComputedStyle(heading).fontSize) }; }
    else { const big = Math.min(84, Math.max(40, innerWidth * 0.06)); to = { x: bar.getBoundingClientRect().left, y: Math.round(innerHeight * 0.42 - big * 0.625), px: big }; }
    to.end = 'translate3d(' + to.x + 'px,' + to.y + 'px,0)';
    title.textContent = word;
    title.style.fontSize = to.px + 'px';
    moves.push(title.animate([
      { transform: 'translate3d(' + (r.left + parseFloat(cs.paddingLeft)) + 'px,' + (r.top + parseFloat(cs.paddingTop)) + 'px,0) scale(' + px / to.px + ')', opacity: 1 },
      { transform: to.end, opacity: 1 },
    ], { duration: PART_MS, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' }));
  }
  // the other panels part to the window's edges, those on either side of the chosen one together, as two curtains
  const chosen = panels.indexOf(link), byRows = rows.matches, c = chosen >= 0 && link.getBoundingClientRect();
  if (chosen >= 0) panels.forEach((el, i) => {
    if (i === chosen) return;
    const d = byRows ? (i < chosen ? -c.top : innerHeight - c.bottom) : (i < chosen ? -c.left : innerWidth - c.right);
    moves.push(el.animate([{ transform: 'none' }, { transform: byRows ? 'translate3d(0,' + d + 'px,0)' : 'translate3d(' + d + 'px,0,0)' }],
      { duration: PART_MS, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' }));
  });
  await after(PART_MS);
  if (state !== 'going') return;                                      // (shut meanwhile, by the browser)
  // the cut: under the sheet the page is put where it is going (a little short of a place in the story, on the way
  // it was going), and the story is told to start there
  if (own) { title.style.transform = to.end; title.style.opacity = '1'; }
  for (const a of moves) a.cancel();                                  // (the panels, bare now, back in their places)
  goal = trip.goal = place();                                         // (again: the window, and the story's length with it, may have changed meanwhile)
  if (lands) { const h = heading.getBoundingClientRect(); lands = Math.abs(h.left - to.x) < 2 && Math.abs(h.top + scrollY - goal - to.y) < 2; }
  const dir = Math.sign(goal - scrollY) || 1, from = inStory ? Math.max(0, goal - dir * PRE * innerHeight) : goal;
  const story = window.lab && window.lab.story, stage = document.querySelector('.stage');
  trip.cut = true;
  if (story && stage && !inStory) {
    // out of the story to a section past it: the page first stands where the story still sees it go by, so that its
    // scene steps aside for the page below (.beyond), as it does when the page is scrolled past it. (story.js does
    // that from 0.55 of a window short of the stage's end; this stands well past it, with the scene still in view.)
    const past = stage.getBoundingClientRect().bottom + scrollY - 0.08 * innerHeight;
    if (scrollY < past && goal >= past) { scrollTo({ top: past, behavior: 'instant' }); story.fresh = true; await after(48); }
    if (state !== 'going') return;
  }
  scrollTo({ top: from, behavior: 'instant' });
  if (story) story.fresh = true;
  await after(HOLD_MS);
  if (state !== 'going') return;
  // the reveal: the bare sheet folds back into the button, and the page is under it
  if (from !== goal) glideTo(from, goal);
  if (own && lands) clear = byRows ? to.y : sheet.clientWidth - (to.x + title.getBoundingClientRect().width);
  else if (own) title.animate([{ transform: to.end, opacity: 1 }, { transform: to.end + ' translate3d(0,-10px,0)', opacity: 0 }], { duration: 380, easing: 'ease', fill: 'forwards' });
  state = 'closing';
  run(0, REVEAL_MS, shut);                                            // (shut() sees the trip to its end)
}
// (the visitor's own hand stops the page being carried, once the menu is no longer there to keep the page still)
const handsOn = () => { if (menu && menu.open) return; cancelAnimationFrame(glide); glide = 0; };
for (const type of ['wheel', 'touchstart', 'pointerdown']) addEventListener(type, handsOn, { passive: true });
addEventListener('keydown', ev => { if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' '].includes(ev.key)) handsOn(); }, { passive: true });
if (menu && toggle) {
  toggle.addEventListener('click', openMenu);
  if (close) close.addEventListener('click', ev => { if (ev.detail < 2) closeMenu(); });      // (the second click of a double click on Menu lands on Close, which stands over it: it is not a wish to close)
  menu.addEventListener('cancel', ev => { ev.preventDefault(); closeMenu(); });      // Escape: rolled back up, not snapped shut
  menu.addEventListener('close', () => { if (state !== 'shut') shut(); });            // (shut by the browser itself: keep the state true)
  // While it is open the story under it stays where it is: a wheel or a finger on the menu moves nothing (the sheet
  // always fits the window, its panels set smaller in a small one, so there is nothing in it to scroll). (The page's
  // own overflow is left alone, so its width, and with it the room's, never changes.)
  // (a zoom, by Ctrl and the wheel or by two fingers, is always let through)
  const hold = ev => { if (!ev.ctrlKey && !(ev.touches && ev.touches.length > 1)) ev.preventDefault(); };
  menu.addEventListener('wheel', hold, { passive: false });
  menu.addEventListener('touchmove', hold, { passive: false });
  // and the keys that would carry the page on are kept from doing so (Space only off a button, which it presses)
  const keys = ['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp'];
  menu.addEventListener('keydown', ev => { if (keys.includes(ev.key) || (ev.key === ' ' && ev.target.tagName !== 'BUTTON')) ev.preventDefault(); });
  menu.addEventListener('click', ev => {
    const link = ev.target.closest('a[href^="#"]');
    if (!link || !menu.contains(link)) return;
    ev.preventDefault();
    travel(link);
  });
}
