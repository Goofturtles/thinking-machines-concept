// The story the scroll tells, and the words that go with it.
// The hero is pinned while the page scrolls through it. Part one is the room: three machines on a bench.
// Part two is the lab where they are made. The camera goes to the largest machine and on into its screen, until
// the page on that screen is the whole window, and on again into the full stop of its "is human.", until that dot
// is all there is; out of it the lab develops, brightest light first (hall.js). "Why this lab exists" and the
// lab's three aims are then stops on a walk through the lab, each told on a panel standing at its station.
// Scrolling back up walks back and comes out of the dot, the page and the screen, the way it went in.
//
// The camera's place is a smooth curve of how far the page has been scrolled. On the way in the screen grows at
// a steady rate (each equal step of the way magnifies it by the same factor), so it never arrives in a rush, and
// the camera is square to it well before it gets there. Among the three aims, when the page comes to rest
// between two stops it is carried gently on to one of them: the next, for a step away from the stop it was
// resting on (a press of an arrow key, a notch of the wheel: up from the first aim that is "Why"); the nearer,
// otherwise.
//
// The words of part two are set over that page, so they are ink on its paper whatever the hour in the room, and
// they wait until the screen has taken the window over (the `inside` class) before they rise.

import * as THREE from '../vendor/three187/build/three.module.js';


// The page is one loop: the way into the middle screen (WAY_IN window heights), the site inside it (as long as it is),
// the way back out (1.6), and then the next lap's way in again, of which the stage holds TAIL window heights so that
// no wheel ever reaches its end before the page has quietly been put back a lap (see update()).
const WAY_IN = 1.7, WAY_OUT = 1.6, TAIL = 1.5;
const ARC = 0.11;               // the way out bows this far (metres) to the left of the way in, so the room's sentence comes back in reading order
const TRAVEL = 0.95;            // (the room's measure of a stop, for the opening walk's hand-off)
const ROOM = 0.96;              // along the way in, the screen's page has taken the window over by here (just short of the site, which begins at 1)
const DOT = [0.4512, 0.4906];   // the letter the camera goes through: the thickest stroke of "human" (uv, from the page's bottom left)
export const DIVE = 1 / 120;    // the scale of the steady push: by k = 1 it would be this near the page, as a share of where the page just fills the window
// Past KEEP the letter's stroke is wider than the window, so the page's growth no longer has to stay steady: the camera
// gathers speed instead, goes through the page, and comes out PAST beyond it moving at PUSH (shares of that same
// distance per unit of the dive's k). The lab's walk takes that speed on (hall.js), so there is no stop at the page.
const KEEP = 0.78, PAST = 0.02, PUSH = 0.4;
// From ROOM the picture is the lab's: the screen's page is carried into the lab exactly as it is (main.js, the
// portal), so nothing changes at that moment. Its letters then open onto the lab, the paper melts, and by THROUGH the
// camera is at the page; from there it flies on to the first stop.
export const CUT = ROOM;
export const THROUGH = 0.82;
const DK = 1 / (0.875 * (THROUGH - ROOM));        // (how fast the dive's k runs per unit of f, once it is under way)
/** Where the dive ends, past the page (a share of `way.stand` along the page's normal: negative is beyond it), and how
 *  fast it is going then, in those shares per unit of f. */
export const DIVE_END = -PAST, DIVE_SPEED = PUSH * DK;
const FOLLOW = 8.5;             // how closely the story keeps up with the scroll (1 / seconds): a sprung mass, so a notch of the wheel never jerks it
const SNAP_FROM = 1.5;          // the page is carried on to a stop only when it rests from here on: among the three aims, each of which is one arrangement of words and ink (and from the first of them back to "Why", for a step up)
const SNAP_AFTER = 260;         // ... and only once it has rested this long (milliseconds), so a pause in the middle of scrolling is not taken for the end of it
const SNAP_TIME = [0.7, 1.3];   // seconds that takes: for the shortest way, and for half a stop or more
const STEP_ON = 24;             // a rest this many pixels or more from the stop the page was resting on is a step toward the next one, and is carried on to it (a notch of a wheel moves the page about 100)
const KEY_STEP = 1500;          // ... and so is any rest that follows a press of an arrow key within this long (milliseconds), however short: with the page zoomed in, a press moves it less than a nudge
const OPENING = { at: [-0.04, 1.03, 3.02], to: [-0.04, 1.00, 0.00] };  // where the camera starts: standing back from the bench (the loader's still is taken from here)
const OPENING_TIME = 5.2;       // seconds it takes to walk in
const INTO = 1;                 // the machine whose screen the story goes into: the middle one, "worth building"
const COVER = 1.1;              // once inside, that screen is drawn this much larger than it need be to fill the window, so none of its rim shows as the camera breathes and glances
const TURNED_BY = 0.6;          // the camera has turned to the screen by this far along the way in
const AWAY = [0.035, 0.06];     // the camera has set off for the screen once it is this far along the way in (the second), and is back in its place above the first
const INSIDE = [0.84, 0.9];     // it counts as inside once it is this far along (the second), and as out again when it is back above the first
const GLANCE = [0.009, 0.006];  // inside, how far the camera moves aside as the pointer does (metres, across and up): the glass is seen to lie over the page

// Each stop: which page each machine in the room shows. (In the lab the largest keeps "is human." on its screen:
// the camera comes back out through it.)
export const STOPS = [
  { name: 'hero', pages: [0, 0, 0] },
  { name: 'site', pages: [0, 0, 0] },      // inside the middle screen: its page stays, its printed words are handed to the site
];

/** Where along the room's own way in a story position stands (the camera's place): the way in itself, then still
 *  inside the screen for the whole site, then the way in run backwards for the way out, then the next lap. */
export function roomPos(f) {
  if (f < 1) return f;
  if (f <= 2) return 1;
  if (f < 3) return ROOM * (3 - f);
  return f - 3;
}

const smoother = t => t * t * t * (t * (6 * t - 15) + 10);
const step = (t, from, to) => THREE.MathUtils.smoothstep(t, from, to);

export class Story {
  constructor(lab) {
    this.lab = lab;
    this.stops = STOPS;
    this.into = INTO;
    this.legs = [WAY_IN, 4, WAY_OUT, WAY_IN];      // (the site's length is measured in resize(); the last is the next lap's way in)
    this.site = document.getElementById('site');
    this.fe = 0;                // where the camera stands along the way in (roomPos of f)
    this.lap = 0;               // how many times the page has looped
    this.lastScroll = 0;        // when the visitor last scrolled (the loop waits for a pause before it puts the page back)
    this.stage = document.getElementById('hero');
    this.articles = [...document.querySelectorAll('.chapter')];
    this.ticks = [...document.querySelectorAll('.rail a')];
    this.links = [...document.querySelectorAll('.nav nav a')];
    this.marks = [...document.querySelectorAll('.mark')];
    this.nav = document.querySelector('.nav');
    this.status = document.getElementById('status');
    // A narrow window gives the room its upper half and the room's words the lower, on a sheet of the page's own
    // paper (.under). That sheet draws back as the camera goes in: the screen's page has the whole window.
    this.narrow = matchMedia('(max-width: 760px)');
    this.under = document.querySelector('.under');
    this.drawn = 0;             // how far back that sheet has been drawn (0 = in place, 1 = gone), as it was last set
    // a link to a chapter lands on its place along the scroll (a mark), not on its caption, which is pinned with the scene
    for (const mark of this.marks) {
      const article = this.articles.find(a => a.dataset.name === mark.dataset.name);
      if (article && article.id) { mark.id = article.id; article.removeAttribute('id'); }
    }
    this.opening = { at: new THREE.Vector3().fromArray(OPENING.at), to: new THREE.Vector3().fromArray(OPENING.to) };
    // The way in: from where the camera stands in the room (`from`, looking at `fromTo`) to a place straight out
    // from the middle of the screen (`near`, looking at `centre`), where it is turned onto the screen's own axes
    // (`square`). measure() works out how near that place must be for this window; `ratio` is how many times
    // nearer it is than the camera's place in the room.
    const face = lab.machines[INTO].frame;
    this.way = {
      from: new THREE.Vector3().fromArray(lab.data.camera.position), fromTo: new THREE.Vector3().fromArray(lab.data.camera.target),
      centre: face.fit.centre.clone(), near: face.fit.centre.clone().add(face.normal), ratio: 0.5,
      right: face.right.clone(), up: face.up.clone(),
      square: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(face.right, face.up, face.normal)),
    };
    this.views = [{ s: 1, x: 0, y: 0 }, { s: 1, x: 0, y: 0 }];      // how the picture is scaled and placed in the room, and inside the screen (see measure())
    this.seen = { u0: 0, u1: 1, v0: 0, v1: 1 };                     // the part of the screen's page that is in the window once the camera is inside (page uv)
    this.eye = new THREE.PerspectiveCamera(lab.refFov, lab.REF[0] / lab.REF[1], 0.1, 40);      // the camera with no window to fit: what measure() looks through
    this.at = new THREE.Vector3();
    this.to = new THREE.Vector3();
    this.was = new THREE.Vector3();
    this.sway = new THREE.Vector3();      // the camera's breath, as a step aside from its place
    this.aside = new THREE.Vector2();     // its breath and its glance toward the pointer together: how far it stands from its place right now, along the screen's own axes (metres across, and up)
    this.f = 0;               // where along the stops the story is (0 = the first, 1 = the second ...)
    this.speed = 0;             // how fast that is changing (stops a second)
    this.stop = 0;              // the stop the page is at
    this.deep = 0;              // how far the screen has taken the window over (0 = the room, 1 = nothing but its page)
    this.away = false;          // whether the camera has set off from its place in the room
    this.inside = false;        // whether the walk has come to a stop in the lab: its words are on the panel there
    this.hall = false;          // whether the picture is the lab's (past the full stop)
    this.ready = () => true;    // whether the lab can be shown yet (main.js: once it is loaded); until then the dive waits at the page
    this.noLab = false;         // the lab could not be loaded: part two is told on the page in the screen, as it was before there was a lab
    this.beyond = false;        // whether the page has been scrolled on past the stage
    this.fresh = true;          // nothing has been shown yet: the first picture is where the page already is, not a run-up to it
    this.late = false;          // the page was opened already scrolled into the story: there is no opening walk (main.js sets it as the scene is first shown)
    this.moved = true;          // whether anything moved this frame (the pointer then needs looking up again)
    this.top = 0;
    this.height = 0;
    this.carry = null;          // { stop, from, to, began, takes } while the page is being carried on to a stop
    this.rested = -1;           // the stop the page last came to rest on, where stops are kept to (-1 = it is not on one)
    this.heading = 0;           // which way the visitor last moved the page themselves (1 = down, -1 = up)
    this.keyed = -1e9;          // when an arrow key was last pressed
    this.telling = null;        // the caption screen readers are still to be told, once the story has come to rest on it
    this.glance = { x: 0, y: 0, tx: 0, ty: 0 };      // where the pointer is in the window (-1..1), and where the camera's glance has got to
    if (!lab.still && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      // (while a knob is held or the ink is being dragged the glance stays where it is: what the hand is on must not slide from under it)
      addEventListener('pointermove', ev => { if (lab.controls && lab.controls.drag) return; this.glance.tx = ev.clientX / innerWidth * 2 - 1; this.glance.ty = ev.clientY / innerHeight * 2 - 1; }, { passive: true });
      document.documentElement.addEventListener('pointerleave', () => { this.glance.tx = this.glance.ty = 0; });
    }
    this.show(0, true);

    // Among the aims, when the page comes to rest between two stops it is carried on to one of them (settle()). The
    // page has come to rest when nothing has scrolled it for a while and no finger is on it.
    let quiet = 0, fingers = 0, lastY = scrollY;
    const rested = () => { if (!fingers) this.settle(); };
    const wait = () => { clearTimeout(quiet); quiet = setTimeout(rested, SNAP_AFTER); };
    addEventListener('scroll', () => {
      this.lastScroll = performance.now();
      if (!this.carry) { this.heading = Math.sign(scrollY - lastY) || this.heading; wait(); }      // (while the page is being carried, its movement is not the visitor's)
      lastY = scrollY;
    }, { passive: true });
    addEventListener('touchstart', () => { fingers++; this.carry = null; clearTimeout(quiet); }, { passive: true });
    const lifted = () => { fingers = Math.max(0, fingers - 1); if (!fingers) wait(); };
    addEventListener('touchend', lifted, { passive: true });
    addEventListener('touchcancel', lifted, { passive: true });
    for (const type of ['wheel', 'pointerdown', 'keydown']) addEventListener(type, () => { this.carry = null; }, { passive: true });      // the visitor's own hand always wins
    addEventListener('keydown', ev => { if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') this.keyed = performance.now(); }, { passive: true });
  }

  /** How far down the stage (pixels) story position `f` is, and back. */
  yOf(f) {
    let y = 0;
    for (let i = 0; i < this.legs.length; i++) { const leg = Math.min(1, Math.max(0, f - i)); y += leg * this.legs[i] * this.height; if (f < i + 1) break; }
    return y;
  }
  fOf(y) {
    if (!this.height) return 0;                                // (not measured yet)
    let f = 0;
    for (let i = 0; i < this.legs.length; i++) { const h = this.legs[i] * this.height; if (y <= h) return f + Math.max(0, y) / h; y -= h; f++; }
    return f;
  }

  /** Measure the stage, set its length, and place the anchors the navigation jumps to. A change of window
   *  height keeps the story where it was. */
  resize() {
    const lab = this.lab, was = this.height, first = was === 0;
    const held = first ? 0 : this.fOf(scrollY - this.top);
    const pinned = !first && held > 0.002;                    // (the scene is pinned the whole way round)
    this.height = lab.pin.offsetHeight || innerHeight;
    if (this.site) this.legs[1] = Math.max(1, this.site.offsetHeight / this.height);      // the site is as long as it is
    this.stage.style.height = Math.round((WAY_IN + this.legs[1] + WAY_OUT + TAIL + 1) * this.height) + 'px';
    if (this.site) this.site.style.top = Math.round(this.yOf(1)) + 'px';
    this.top = this.stage.getBoundingClientRect().top + scrollY;
    for (const mark of this.marks) {
      const stop = STOPS.findIndex(s => s.name === mark.dataset.name);
      if (stop >= 0) mark.style.top = Math.round(this.yOf(stop)) + 'px';
    }
    this.carry = null;
    if (pinned && Math.abs(this.height - was) > 1) scrollTo({ top: this.top + this.yOf(held), behavior: 'instant' });
    if (first && location.hash.length > 1) {                    // a link straight to a chapter: go there now that it has a place
      const id = decodeURIComponent(location.hash.slice(1));
      const mark = this.marks.find(m => m.id === id) || (this.site && this.site.querySelector('[id="' + id.replace(/"/g, '') + '"]'));      // (a chapter of the site inside the screen, too)
      if (mark) scrollTo({ top: mark.getBoundingClientRect().top + scrollY, behavior: 'instant' });
    }
    if (first) {                                                // a page opened on one of the stops (a reload, a link) is resting on it: nothing will have scrolled it there for settle() to see
      const raw = this.fOf(scrollY - this.top), near = Math.min(STOPS.length - 1, Math.round(raw));
      if (raw >= SNAP_FROM && Math.abs(raw - near) < 0.012) this.rested = near;
    }
    this.measure();
  }

  /** How the picture is scaled and where it is put (a view = { s, x, y }: the picture as the camera sees it,
   *  lab.REF pixels across and down, is drawn s times that size with its top left corner at x, y), in the room
   *  and inside the screen; and how near the screen the camera must come for its page to fill this window. */
  measure() {
    const lab = this.lab, [RW, RH] = lab.REF, W = lab.size.w, H = lab.size.h, way = this.way;
    if (!W || !H) return;
    const pad = THREE.MathUtils.clamp(0.022 * W, 12, 32);
    const top = this.nav.offsetTop + this.nav.offsetHeight + pad * 0.5;
    const v = new THREE.Vector3();
    // The room keeps the whole width of the window, unless that would push the machines up under the navigation
    // or their feet down past the foot of the picture (a window much wider than it is tall): then the picture is
    // as large as leaves them clear of both.
    this.eye.position.copy(way.from);
    this.eye.lookAt(way.fromTo);
    this.eye.updateMatrixWorld(true);
    let highest = RH, lowest = 0;
    lab.machines.forEach(m => {
      m.group.updateMatrixWorld(true);
      for (const p of m.outline()) {
        const y = (-v.copy(p).applyMatrix4(m.group.matrixWorld).project(this.eye).y * 0.5 + 0.5) * RH;
        highest = Math.min(highest, y);
        lowest = Math.max(lowest, y);
      }
    });
    const HR = this.narrow.matches ? H / 2 : H;                 // the height the room has: in a narrow window, the upper half
    const low = W / HR < 1.2 ? 0.1 * HR : 0;                    // where that is tall the bench sits a little low, under the navigation
    const s0 = Math.max(0.2 * W / RW, Math.min(W / RW, (HR / 2 + low - top - 6) / Math.max(RH / 2 - highest, 1), (HR / 2 - low - 10) / Math.max(lowest - RH / 2, 1)));      // (the loader's still is placed by this same rule: see index.html)
    this.views[0] = { s: s0, x: (W - RW * s0) / 2, y: (HR - RH * s0) / 2 + low };

    // Inside the screen the window is the picture's whole width again, with the middle of the screen at its
    // middle. The face of a tube is a rounded square, |x / A|^5 + |y / B|^5 = 1 (A, B = half its width and height):
    // the camera stands where the window's corners fall just inside that edge, and then COVER times nearer.
    const face = lab.machines[INTO].frame, s1 = W / RW;
    const focal = RH / 2 / Math.tan(THREE.MathUtils.degToRad(lab.refFov) / 2);      // how many of the picture's pixels a metre takes up, a metre away
    const halfW = W / s1 / 2, halfH = H / s1 / 2, A = face.fit.across.length() / 2, B = face.fit.along.length() / 2;
    const perMetre = COVER * Math.pow(Math.pow(halfW / A, 5) + Math.pow(halfH / B, 5), 0.2);
    const stand = focal / perMetre;
    this.views[1] = { s: s1, x: 0, y: (H - RH * s1) / 2 };
    way.near.copy(way.centre).addScaledVector(face.normal, stand);
    way.ratio = stand / way.from.distanceTo(way.centre);
    way.stand = stand;
    way.normal = face.normal.clone();
    // the full stop's place on the glass: the page's uv, out through the tube's bulge (makeTube), onto the face
    const qx = (DOT[0] - 0.5) * 2 * lab.INSET[0], qy = (DOT[1] - 0.5) * 2 * lab.INSET[1];
    let px = qx, py = qy;
    for (let i = 0; i < 6; i++) { const k = (1 + lab.BARREL) / (1 + lab.BARREL * (px * px + py * py)); px = qx * k; py = qy * k; }
    way.dot = face.fit.centre.clone().addScaledVector(face.fit.across, px * 0.5).addScaledVector(face.fit.along, py * 0.5);
    // what of the page is then in the window: the picture reaches lab.INSET of the way across the face (see makeTube)
    const reachU = halfW / (A * perMetre) / lab.INSET[0] / 2, reachV = halfH / (B * perMetre) / lab.INSET[1] / 2;
    this.seen = { u0: 0.5 - reachU, u1: 0.5 + reachU, v0: 0.5 - reachV, v1: 0.5 + reachV };
  }

  /** How far the page has been scrolled into the stage, in stops. */
  scrolled() {
    return Math.max(0, this.fOf(scrollY - this.top));
  }

  /** The page has come to rest. In the dive (past the page, into the full stop, and the lab developing out of
   *  it) it never stays: it is carried on into the lab, or back to the page, whichever way the visitor was going.
   *  Everywhere else, the room and the walk alike, it stays wherever the visitor left it. */
  settle() {
    if (this.lab.still || this.carry || !this.height) return;   // asked for less motion: the picture already keeps to the stops by itself
    const raw = this.fOf(scrollY - this.top);
    if (!this.noLab && raw > ROOM + 0.01 && raw < 0.995) {
      const to = this.heading < 0 ? ROOM - 0.04 : 1;
      this.carry = { stop: to >= 1 ? 1 : -1, from: scrollY, to: this.top + this.yOf(to), began: performance.now(), takes: SNAP_TIME[1] };
      return;
    }
    const last = STOPS.length - 1;
    if (raw < SNAP_FROM || raw > last + 0.015) { this.rested = -1; return; }      // the room and the way into the screen are the visitor's to stop anywhere in; so is the way out of the stage
    const near = Math.min(last, Math.round(raw)), off = raw - near;
    if (Math.abs(off) < 0.012) { this.rested = near; return; }
    // Still nearer the stop it was resting on than any other, the page goes the way the visitor last moved it: on
    // to the next stop for a step that way, which is never taken back (a keyboard's arrow moves the page a twentieth
    // of the way and no further, and less than that when the page is zoomed in), or home again if they turned
    // round. A nudge too small to be a step is taken back. From anywhere else it goes to the nearer stop.
    // (A step up from the first aim goes to "Why", the one stop outside the aims the page is ever carried to.)
    let stop = near;
    const stepped = performance.now() - this.keyed < KEY_STEP || Math.abs(off) * TRAVEL * this.height >= STEP_ON;
    if (near === this.rested && this.heading && stepped) stop = Math.min(last, this.heading > 0 ? Math.ceil(raw) : Math.floor(raw));
    const away = Math.abs(raw - stop);
    this.carry = { stop, from: scrollY, to: this.top + this.yOf(stop), began: performance.now(), takes: SNAP_TIME[0] + (SNAP_TIME[1] - SNAP_TIME[0]) * Math.min(1, away / 0.5) };
  }

  /** Put the camera where position `f` has it, with `opened` of the opening walk done (0..1). */
  pose(f, opened, arc = 0) {
    const lab = this.lab, way = this.way, t = THREE.MathUtils.clamp(f / ROOM, 0, 1), p = smoother(t);
    // The way in: off gently and gently in, and by equal factors (so the screen grows steadily all the way).
    const gone = (1 - Math.pow(way.ratio, p)) / (1 - way.ratio);
    this.at.lerpVectors(way.from, way.near, gone);
    this.to.lerpVectors(way.fromTo, way.centre, smoother(Math.min(1, t / TURNED_BY)));
    // The dive: on from where the page fills the window, toward the full stop, the page growing by equal factors
    // all the way (as the screen did), the dot drifting to the middle of the window as it comes.
    let dive = 1;
    if (f > ROOM) {
      // (in from rest, then the page grows by equal factors until the letter is wider than the window: a steady push,
      // never a lunge; only then does it gather speed, and go on through)
      const raw = THREE.MathUtils.clamp((f - ROOM) / (THROUGH - ROOM), 0, this.ready() && !this.noLab ? 1 : 0);
      const k = (raw < 0.25 ? 2 * raw * raw : raw - 0.125) / 0.875;
      if (k <= KEEP) dive = Math.pow(DIVE, k);
      else {
        // from the steady push (its place and its speed at KEEP) on through the page, a smooth curve to PAST at PUSH
        const L = 1 - KEEP, t = (k - KEEP) / L, t2 = t * t, t3 = t2 * t, g0 = Math.pow(DIVE, KEEP), m0 = -Math.log(1 / DIVE) * g0 * L;
        dive = g0 * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) - PAST * (3 * t2 - 2 * t3) - PUSH * L * (t3 - t2);
      }
      this.at.lerpVectors(way.centre, way.dot, smoother(Math.min(1, k * 1.5))).addScaledVector(way.normal, way.stand * dive);
    }
    lab.camera.near = Math.max(0.0004, Math.min(0.1, way.stand * dive * 0.3));
    dive = Math.max(dive, 0);                                   // (past the page, the breath and the glance below are at their least)
    lab.camera.updateProjectionMatrix();
    if (arc) this.at.addScaledVector(way.right, -ARC * arc);      // (the way out bows left: the room comes back from "The future")
    if (opened < 1) {
      this.at.lerpVectors(this.opening.at, this.at, opened);
      this.to.lerpVectors(this.opening.to, this.to, opened);
    }
    this.deep = step(t, 0.66, 1);
    // its breath and its glance: in the room a small step aside, inside the screen a step across the page's own axes
    const sway = this.sway, g = this.glance, aside = this.aside.set(sway.x - g.x * GLANCE[0] * this.deep, sway.y + g.y * GLANCE[1] * this.deep).multiplyScalar(dive);
    lab.camera.position.copy(this.at).addScaledVector(way.right, aside.x).addScaledVector(way.up, aside.y);
    lab.camera.lookAt(this.to);
    if (t > 0.5) lab.camera.quaternion.slerp(way.square, smoother((t - 0.5) / 0.5));      // square to the screen by the time it is reached
    lab.camera.updateMatrixWorld();                             // (lookAt leaves the camera's matrix as it was before the turn: whatever looks through the camera before the next draw, the pointer and the words' places among them, needs it as it stands now)
    // In a narrow window the picture keeps to the upper half until the screen has grown to fill it, then comes
    // down to the middle of the window as the sheet under it draws back.
    const narrow = this.narrow.matches, e = narrow ? step(p, 0.5, 0.92) : p, a = this.views[0], b = this.views[1];
    lab.setView(a.s + (b.s - a.s) * e, a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e);
    const drawn = narrow ? e : 0;
    if (this.under && drawn !== this.drawn) {
      this.drawn = drawn;
      this.under.style.transform = drawn > 0 && drawn < 1 ? 'translateY(' + (100 * drawn).toFixed(2) + '%)' : '';
      this.under.style.display = drawn >= 1 ? 'none' : '';      // all the way back, it is not there at all
    }
  }

  update(dt, time) {
    const lab = this.lab, root = document.documentElement;
    if (this.carry) {                                           // carrying the page on to the stop it came to rest short of: off gently, and gently in
      const t = Math.min(1, (performance.now() - this.carry.began) / (1000 * this.carry.takes));
      scrollTo({ top: this.carry.from + (this.carry.to - this.carry.from) * smoother(t), behavior: 'instant' });
      if (t >= 1) { this.rested = this.carry.stop; this.carry = null; }
    }
    let goal = this.scrolled();
    // The loop: once the page is past the way out (in the next lap's way in, which looks the same as the first), it is
    // put back one lap, scroll and story together in the same frame, so nothing moves. It waits for a pause in the
    // scrolling (moving the page under a running wheel would cut it short), unless it is near the stage's end.
    // (Under the glide the page can be put back at once: the glide carries on from the new place.)
    const gliding = !!(this.glide && this.glide.active);
    if (goal >= 3 && !lab.still && (gliding || performance.now() - this.lastScroll > 140 || goal >= 3 + 0.6 * TAIL / WAY_IN)) {
      const P = this.yOf(3);
      scrollTo({ top: scrollY - P, behavior: 'instant' });
      if (this.glide) this.glide.shift(-P);
      goal -= 3;
      this.f -= 3;
      this.lap++;
    }
    const before = this.f;
    // past the stage the navigation, which floats over the scene, steps aside for the page below
    const beyond = scrollY > this.top + this.stage.offsetHeight - 0.55 * this.height;
    if (beyond !== this.beyond) {
      this.beyond = beyond;
      root.classList.toggle('beyond', beyond);
      this.here();
    }
    // the page moves on to the next stop a little past the half-way point, in either direction, so it never flutters at the boundary
    const want = goal > 0.9 && goal < 2.02 ? 1 : 0;           // inside the screen, or in the room
    if (want !== this.stop) this.show(want, false);
    if (lab.still) { this.f = this.stop; this.speed = 0; }      // asked for less motion: nothing travels, each stop's picture simply takes the last one's place
    else if (this.fresh) { this.f = goal; this.speed = 0; }     // arrived part-way down the page (a link to a chapter, a reload): start there
    else if (gliding) { this.speed = dt > 0 ? (goal - this.f) / dt : 0; this.f = goal; this.springing = false; }      // the glide has already smoothed the scroll: the story keeps to it exactly
    else {
      // The browser's own scrolling (a finger above all) is kept to exactly too: the site's words scroll with the page
      // itself, so a story trailing the finger would leave the drops, the drum and every scrubbed motion behind them.
      // Only a jump (Home, End, a link) is crossed on the spring, and the spring then runs until it has arrived.
      if (Math.abs(this.yOf(goal) - this.yOf(this.f)) > 0.5 * this.height) this.springing = true;
      if (!this.springing) { this.speed = dt > 0 ? (goal - this.f) / dt : 0; this.f = goal; }
      else {
        // a critically damped spring, stepped exactly: it sets off without a jerk and arrives without overshooting
        const x = this.f - goal, e = Math.exp(-FOLLOW * dt), c = (this.speed + FOLLOW * x) * dt;
        this.f = goal + (x + c) * e;
        this.speed = (this.speed - FOLLOW * c) * e;
        if (Math.abs(goal - this.f) < 0.0002 && Math.abs(this.speed) < 0.001) { this.f = goal; this.speed = 0; this.springing = false; }
      }
    }
    this.fresh = false;
    // Screen readers hear the caption the eye is shown, once the story has come to rest on it: not each caption a
    // link to a section further down scrolls past, and none that belongs to a scene the page has gone on beyond.
    if (this.telling && (this.beyond || Math.abs(this.speed) < 0.02)) {
      if (!this.beyond && this.status) this.status.textContent = [...this.telling.querySelectorAll('.no, h2, .say, .more, .touch')].map(el => el.textContent.trim().replace(/\.$/, '')).join('. ').replace(/\s+/g, ' ') + '.';
      this.telling = null;
    }
    // The room's own words belong to the room as it stands: they leave as the camera sets off (`away`), and are
    // back when it returns. The words of part two wait until it is inside the screen (`inside`). Both have some
    // give, so neither flutters.
    const fe = this.fe = roomPos(this.f);
    const away = fe > (this.away ? AWAY[0] : AWAY[1]);
    const hall = this.f >= CUT && this.ready() && !this.noLab, near = Math.round(this.f);
    const inside = this.noLab ? fe >= (this.inside ? INSIDE[0] : INSIDE[1]) : hall && near >= 1 && Math.abs(this.f - near) < (this.inside ? 0.3 : 0.2) && this.f > (this.inside ? 0.86 : 0.92);      // (the first stop's words wait until the lab has all but developed)
    if (hall !== this.hall) {
      this.hall = hall;
      root.classList.toggle('inhall', hall);
    }
    if (away !== this.away) {
      this.away = away;
      root.classList.toggle('away', away);
    }
    // (the room's caption alone: in a narrow window, on the way out, it is back as soon as the sheet is home under it,
    // not a window of empty sheet later; `away` keeps its other meanings, main.js)
    const wordsOff = this.narrow.matches && this.f > 2 && this.f < 3 ? fe > (this.wordsOff ? 0.44 : 0.48) : away;
    if (wordsOff !== this.wordsOff) {
      this.wordsOff = wordsOff;
      root.classList.toggle('words-off', wordsOff);
    }
    if (inside !== this.inside) {
      this.inside = inside;
      root.classList.toggle('inside', inside);
    }

    // The opening walk: off from rest, most of the way in the first seconds, a long soft landing. It is the
    // room's: a page opened part-way into the story has none (`late`), and one scrolled on while the camera is
    // still walking in leaves the walk behind by half-way to the screen.
    const opened = lab.still || this.late ? 1 : Math.max(smoother(THREE.MathUtils.clamp(time / OPENING_TIME, 0, 1) ** 0.72), smoother(Math.min(1, this.f / 0.5)));
    const g = this.glance;
    if (lab.still) this.sway.set(0, 0, 0);
    else {
      this.sway.set(Math.sin(time * 0.23) * 0.003, Math.sin(time * 0.31) * 0.002, 0);      // the faintest breath, so the picture is never frozen
      const ease = 1 - Math.exp(-dt * 2.6);
      g.x += (g.tx - g.x) * ease; g.y += (g.ty - g.y) * ease;
    }
    this.pose(fe, opened, this.f > 2 && this.f < 3 ? Math.sin(Math.PI * (this.f - 2)) : 0);
    this.moved = this.f !== before || this.was.distanceToSquared(lab.camera.position) > 1e-10 || Math.abs(g.tx - g.x) + Math.abs(g.ty - g.y) > 1e-4;      // (a glance still easing turns the picture under a pointer that has stopped)
    this.was.copy(lab.camera.position);
  }

  /** Mark, in the navigation, the part of the page the reader is in: "Why" for all of part two, nothing once the stage is behind them. */
  here() {
    this.links.forEach(l => {
      const here = l.getAttribute('href') === '#why' && this.stop > 0 && !this.beyond;
      l.classList.toggle('is-here', here);
      if (here) l.setAttribute('aria-current', 'location'); else l.removeAttribute('aria-current');
    });
  }

  /** Show the caption that goes with a stop, mark it in the rail and the navigation, and tell the scene what the stop asks of it. */
  show(stop, quiet) {
    const s = STOPS[stop];
    let shown = null;
    this.articles.forEach(a => {
      const at = STOPS.findIndex(x => x.name === a.dataset.name), on = at === stop;
      a.classList.toggle('is-on', on);
      a.classList.toggle('is-past', at < stop);
      if (on) shown = a;
      // a caption that is not showing stays in the page for readers that do not use the eye; only its controls are put out of reach
      for (const b of a.querySelectorAll('button')) b.tabIndex = on ? 0 : -1;
    });
    // (the rail's current chapter is marked by site.js, which knows the site's chapters)
    this.stop = stop;
    this.here();
    if (stop > 0) document.documentElement.classList.remove('opening');      // scrolled on before the opening was over: its captions are no longer held back for the screens
    if (quiet) return;
    this.telling = shown;                                       // (update() tells screen readers, when the story has come to rest)
    this.lab.setScene(s);
  }
}
