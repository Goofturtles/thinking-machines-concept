// A wheel's notches, glided. The wheel no longer scrolls the page itself: each notch moves a goal, and the page is
// carried toward it in two easings, a notch's push taken up over a few frames and then a long settle (it sets off
// without a jerk and arrives without overshooting), so the site, the camera and every scrubbed motion move as one
// smooth thing. The scrolling keys glide too, briskly (Home and End keep their jump). Everything else (the scroll bar,
// touch, a press, a link to a chapter) scrolls the page as the browser does, and the glide steps aside for it. main.js
// steps it once a frame, before the story reads the scroll; the story's loop moves it with the page (shift()).
const RATE = 1.05;                         // how quickly a mouse wheel's glide catches its goal while far from it (1 / seconds): one notch carries on and slows gradually (1.35 was a touch fast for him)
const QUICK = 3.4;                         // the same for every other glide (keys, a trackpad's own momentum, a page-at-a-time wheel): they arrive briskly, as before
const BRAKE = 200;                         // the gentle braking at the very end (px / s²): the page comes to rest on its goal in finite time, with no dead stop from speed
const TAKE = 16;                           // how quickly a notch's push is taken up (1 / seconds): the page's speed eases up over a few frames, never jumps
const NOTCH = 1.25;                        // a mouse wheel's notch carries the page this much further than its own delta (one notch: ~125 px over ~1.1 s, top speed ~20% below the old settings')

// PACE: resting places (detents). A notch or a scrolling key that reaches a resting place glides the page onto it, briskly
// with a soft landing, and the page holds there HOLD s, scrolling doing nothing. A hard place (each project of the reel)
// is never passed: a notch on the way to it, or during the hold, is kept (one, at most) and moves on after the hold. A soft place (a title in,
// the site's start) catches a notch that reaches it or lands within SOFT of it, but a further notch on the way passes on.
// The places come from the layout (site.rests(), wired in main.js). Touch, the scroll bar and a trackpad's own momentum
// have none. And two caps keep any spin or flick followable: the goal leads the page by at most LEAD windows, and the
// page moves at most VMAX windows a second.
const HOLD = 0.1;                          // the hold at a resting place (seconds)
const DRATE = 4.4, DBRAKE = 600;             // a glide onto a resting place: brisk approach (1 / s), soft landing (px / s²): a reel step in ~0.8 s
const SOFT = 0.15, HARD = 0.6;             // how far short of a soft place a notch may land and still be caught; how far ahead a hard place catches one (windows)
const LEAD = 1.0, VMAX = 1.3;              // speed caps: the goal's lead (windows) and the page's top speed (windows / s)
const AMAX = 4;                            // and how fast the page may gather speed (windows / s²): a glide sets off smoothly, never kicked

export class Glide {
  constructor(still) {
    this.root = document.documentElement;
    this.y = this.goal = this.aim = scrollY;      // (aim: the goal, eased; the page eases toward it)
    this.v = 0;
    this.active = false;                // gliding now (else the browser has the page)
    this.wrote = scrollY;               // where the glide last put the page (any other place is someone else's scroll)
    this.off = still;                   // asked for less motion: the browser's own scrolling, unchanged
    addEventListener('wheel', e => this.wheel(e), { passive: false });
    addEventListener('scroll', () => { if (this.active && Math.abs(scrollY - this.wrote) > 2) this.stop(); }, { passive: true });
    addEventListener('keydown', e => this.key(e));
    addEventListener('touchstart', () => this.stop(), { passive: true });
    addEventListener('pointerdown', () => this.stop(), { passive: true });      // (a press holds the page where it is: the menu opens over a still page, a drag starts from rest)
  }

  stop() { this.active = false; this.y = this.goal = this.aim = this.wrote = scrollY; this.v = 0; this.rest = null; this.hold = 0; this.pending = 0; }

  /** A notch or a key's step of `d` px: to the next resting place it reaches, else on by d (the goal's lead capped). */
  move(d) {
    const dir = Math.sign(d), h = innerHeight, end = this.root.scrollHeight - h;
    if (!dir) return;
    const ahead = this.goal - this.y, going = Math.abs(ahead) > 0.5 ? Math.sign(ahead) : 0;
    if (this.hold || (this.rest && this.rest.hard && dir * (this.rest.y - this.y) >= 0)) { this.pending = dir; this.pd = d; return; }      // (holding, or on the way to a project: kept, one at most)
    const base = going === -dir ? this.y : this.goal;      // (a reverse notch turns back at once, from where the page is)
    this.pending = 0;
    const t = base + d;
    let r = null;
    for (const p of (this.rests && this.rests()) || []) {
      if (p.y < 0 || p.y > end || dir * (p.y - base) <= 0.5) continue;
      if (!r || dir * (p.y - r.y) < 0) r = p;
    }
    if (r && dir * (r.y - t) > (r.hard ? HARD : SOFT) * h) r = null;
    this.rest = r;
    const lead = LEAD * h;
    this.goal = r ? r.y : Math.min(end, Math.max(0, Math.min(this.y + lead, Math.max(this.y - lead, t))));
  }

  /** The keys that scroll the page glide it too (not while typing, on a control, in the menu, or with a modifier). */
  key(e) {
    const t = e.target, h = innerHeight;
    const by = { ArrowDown: 0.14 * h, ArrowUp: -0.14 * h, PageDown: 0.85 * h, PageUp: -0.85 * h, ' ': (e.shiftKey ? -0.85 : 0.85) * h }[e.key];      // (Home and End keep their jump: a glide across the whole loop is no help)
    const busy = t && t.closest && (t.isContentEditable || t.closest('input, textarea, select, button, [role="group"], .menu'));
    if (by === undefined || busy || e.defaultPrevented || this.off || e.ctrlKey || e.metaKey || e.altKey || this.root.classList.contains('failed')) { this.stop(); return; }
    e.preventDefault();
    if (!this.active) { this.y = this.goal = this.aim = this.wrote = scrollY; this.v = 0; this.active = true; this.notch = false; this.rate = QUICK; this.rest = null; this.pending = 0; }
    this.move(by);
  }

  wheel(e) {
    // (a wheel something else has used, a knob turned or the open menu, is not the page's; a pinch on a trackpad
    // comes as a wheel with ctrl; a sideways swipe is not the page's either; nor is a real wheel that cannot be held
    // back, as the rest of a trackpad's gesture once its first event went by: the browser scrolls it, so the glide
    // lets go at once rather than fight it)
    if (e.isTrusted && !e.cancelable) { if (this.active) this.stop(); return; }
    if (e.defaultPrevented || this.off || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || this.root.classList.contains('failed')) return;
    e.preventDefault();
    const raw = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1);
    if (!this.active) {
      this.rest = null; this.pending = 0;
      this.y = this.goal = this.aim = this.wrote = scrollY; this.v = 0; this.active = true;
      // (what starts a glide sets its feel, once, so its pace never changes on the way: a mouse's notch, a big delta or
      // one counted in lines, glides far and slows gradually; a trackpad's small deltas already bring their own momentum,
      // and a page-at-a-time wheel its own distance, so those keep the brisk arrival)
      this.notch = e.deltaMode === 1 || (e.deltaMode === 0 && Math.abs(raw) >= 50);
      this.rate = this.notch ? RATE : QUICK;
    }
    const d = raw * (this.notch && e.deltaMode !== 2 ? NOTCH : 1);
    if (this.notch) { this.move(d); return; }
    if (this.hold) return;      // (a mouse's notch: the resting places, and the caps)
    const end = this.root.scrollHeight - innerHeight, lead = LEAD * innerHeight;
    this.goal = Math.min(end, Math.max(0, Math.min(this.y + lead, Math.max(this.y - lead, this.goal + d))));      // (a trackpad's own momentum: no resting places, only the caps)
  }

  /** One refresh, at `now` (milliseconds, the frame's own time). */
  step(now) {
    const dt = this.last ? Math.min(0.05, Math.max(0, now - this.last) / 1000) : 1 / 60;
    this.last = now;
    if (!this.active) return;
    if (this.hold) {                       // holding at a resting place; then a kept notch moves on, or the glide is done
      if (now < this.hold) { this.v = 0; return; }
      this.hold = 0;
      if (this.pending) { const d = this.pd; this.pending = 0; this.move(d); }
      if (Math.abs(this.goal - this.y) < 0.05) { this.active = false; return; }
    }
    const y0 = this.y;
    this.aim += (this.goal - this.aim) * (1 - Math.exp(-TAKE * dt));      // (a notch's push taken up over a few frames: a wheel's notches never kick the page)
    // The page's speed for the distance still to go, r: rate·r while far (it slows gradually, as Lenis, without overshoot),
    // and near the end sqrt(2·BRAKE·r), a gentle constant braking, so it lands on its goal in finite time. The two are
    // joined as sqrt((rate·r)² + 2·BRAKE·r): the braking eases smoothly from one to the other, never a dead stop from
    // speed. (Easing to rest, the last few pixels move under a pixel a frame: at 60 Hz the last ~8 px, at 240 Hz the last
    // ~100 px over ~0.9 s, in single device-pixel steps that read as a slow creep, not a stutter.) Turning back, it passes through rest.
    const r = this.aim - this.y, ar = Math.abs(r), rate = this.rest ? DRATE : this.rate || RATE, brake = this.rest ? DBRAKE : BRAKE;
    let speed = Math.min(VMAX * innerHeight, Math.sqrt(rate * rate * ar * ar + 2 * brake * ar));
    const gather = AMAX * innerHeight * dt;      // (speeding up is capped; slowing down never is, so it never overshoots)
    speed = Math.min(speed, Math.sign(this.v) === Math.sign(r) ? Math.max(Math.abs(this.v), Math.abs(this.v) + gather) : gather);
    this.y += Math.sign(r) * Math.min(ar, speed * dt);
    this.v = dt > 0 ? (this.y - y0) / dt : 0;
    if (Math.abs(this.y - this.goal) < 0.05 && Math.abs(this.aim - this.goal) < 0.05) { this.y = this.aim = this.goal; this.v = 0; if (this.rest) { this.rest = null; this.hold = now + HOLD * 1000; } else this.active = false; }
    this.wrote = this.y;
    scrollTo({ top: this.y, behavior: 'instant' });
  }

  /** The page has been moved by `by` pixels under the glide (the story's loop): the glide goes on from there. */
  shift(by) { this.y += by; this.aim += by; this.goal += by; this.wrote += by; }
}
