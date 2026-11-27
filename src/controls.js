// What a hand can do on the bench.
//   a knob      hover it and scroll, drag it up and down, or just press it: it turns in clicks (main.js says what a click does)
//   a lamp      press it: that machine's tube switches off or on
//   a screen    drag across it to stir the ink and leave a trail of it; press without dragging for one drop
//   a case      press it: the machine rocks on its feet and its ink sloshes
// In the room, moving the pointer by itself changes nothing in the scene. It only finds out what is under it, so
// the cursor and a one-word label can say what can be done there. Inside the screen the story goes into, the
// whole window is that screen's page, and a mouse that only moves over it pushes its water along (wade()).

import * as THREE from '../vendor/three187/build/three.module.js';

const LABELS = ['Page', 'Ink', 'Time of day'];

export class Controls {
  constructor(lab) {
    this.lab = lab;
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.x = 0; this.y = 0;            // where the pointer is, in window pixels
    this.inside = false;               // whether it is over the canvas
    this.fresh = false;                // whether it has moved since it was last looked up
    this.over = null;                  // what it is over: { knob } | { lamp } | { tube } | { shell } | null
    this.drag = null;                  // { id, knob, y, moved } while a knob is held, { id, tube, moved, u, v } while ink is stirred
    this.tap = null;                   // a finger that came down on a case: it knocks when it lifts, unless the page was scrolled instead
    this.wading = false;               // whether a moving mouse is pushing the water of the screen the story has gone into (see wade())
    this.lastMove = 0;                 // when the pointer itself last moved
    this.pageWheel = -1e9;             // when the wheel last scrolled the page
    this.tip = document.getElementById('tip');
    this.rect = lab.canvas.getBoundingClientRect();
    this.spot = new THREE.Vector3();

    const canvas = lab.canvas;
    this.onWheel = ev => this.wheel(ev);
    // every turn of the wheel that a knob did not take has scrolled the page (this runs after the canvas's own listener)
    addEventListener('wheel', ev => { if (!ev.defaultPrevented) this.pageWheel = performance.now(); }, { passive: true });
    addEventListener('scroll', () => { this.fresh = true; this.tap = null; }, { passive: true });
    canvas.addEventListener('pointermove', ev => this.move(ev));
    canvas.addEventListener('pointerleave', () => { if (!this.drag) { this.inside = false; this.set(null); if (this.wading) { this.wading = false; lab.ink.pointer(-1, 0, 0); } } });
    canvas.addEventListener('pointerdown', ev => this.down(ev));
    canvas.addEventListener('pointerup', ev => this.up(ev));
    canvas.addEventListener('pointercancel', ev => { this.tap = null; this.release(ev); });
    canvas.addEventListener('lostpointercapture', ev => this.release(ev));
    // touch: a finger that lands on a knob or a lamp works it instead of scrolling the page. On a screen the finger
    // may still scroll up and down (the browser takes those); a sideways drag stirs the ink.
    canvas.addEventListener('touchstart', ev => {
      const t = ev.changedTouches[0];
      const hit = this.find(t.clientX, t.clientY, false);
      if (hit && (hit.knob || hit.lamp) && ev.cancelable) ev.preventDefault();
    }, { passive: false });
  }

  dragging(knob) { return !!this.drag && this.drag.knob === knob; }

  /** What is at window position (x, y). `all` also tests the cases themselves (more work, so only when asked). */
  find(x, y, all) {
    const lab = this.lab, r = this.rect = lab.canvas.getBoundingClientRect();
    if (lab.story && lab.story.hall) return null;            // (in the lab the room's knobs and lamps are not in the picture)
    if (document.documentElement.classList.contains('in-site')) return null;      // (inside the site the screen's page is its paper: a press there let a drop of the room's ink fall through the site's paper, hanging from a field's edge as a red streak, cut off by it)
    if (!r.width || !r.height) return null;
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    if (Math.abs(this.ndc.x) > 1 || Math.abs(this.ndc.y) > 1) return null;
    this.ray.setFromCamera(this.ndc, lab.camera);
    const small = this.ray.intersectObjects(this.reaches || (this.reaches = [...lab.knobs.map(k => k.reach), ...lab.lamps]), false)[0];
    if (small) return small.object.userData.knob ? { knob: small.object.userData.knob, object: small.object } : { lamp: small.object.userData.lamp, object: small.object };
    const tube = this.ray.intersectObjects(lab.tubes, false)[0];
    if (tube) {
      // from a point on the tube face to a point on the page, undoing the bulge and the surround
      const px = tube.uv.x * 2 - 1, py = tube.uv.y * 2 - 1, f = (1 + lab.BARREL * (px * px + py * py)) / (1 + lab.BARREL);
      const u = px * f / lab.INSET[0] * 0.5 + 0.5, v = py * f / lab.INSET[1] * 0.5 + 0.5;
      if (u > 0 && u < 1 && v > 0 && v < 1) return { tube: tube.object.userData.machine, u, v, object: tube.object };
    }
    for (const m of lab.machines) {
      // a case: its own box first (it turns with the machine), and only when that is hit and it matters, the case itself
      if (!m.overBox(this.ray.ray)) continue;
      if (!all) return { shell: m.index, point: null };
      const shells = this.shells || (this.shells = lab.machines.map(mm => mm.group.children.filter(o => o.isMesh && o.name.endsWith('_shell'))));
      const hit = this.ray.intersectObjects(shells[m.index], false)[0];
      if (hit) return { shell: m.index, point: hit.point };
    }
    return null;
  }

  /** Note what the pointer is over, for the cursor, the label and the wheel. */
  set(over) {
    const was = this.over, cls = document.body.classList;
    const same = (was && over) ? (was.knob === over.knob && was.lamp === over.lamp && was.tube === over.tube && was.shell === over.shell) : was === over;
    this.over = over;
    const knob = over && over.knob, lamp = over && over.lamp;
    cls.toggle('over-ink', !!(over && over.tube !== undefined && this.lab.machines[over.tube].on > 0.95));      // a screen may light up under a resting pointer
    if (same) return;
    cls.toggle('over-knob', !!knob);
    cls.toggle('over-lamp', !!lamp);
    cls.toggle('over-case', !!(over && over.shell !== undefined));
    // the wheel is only listened to (and so only ever held back from scrolling the page) while a knob is under the pointer
    if (knob && !(was && was.knob)) this.lab.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    if (!knob && was && was.knob) this.lab.canvas.removeEventListener('wheel', this.onWheel);
    if (knob || lamp) {
      this.tip.textContent = knob ? (this.lab.custom() === knob.machine ? 'Colour' : LABELS[knob.index]) : (lamp.power ? 'Switch off' : 'Switch on');
      this.tipAt = over.object;
      this.tip.classList.add('is-on');
    } else {
      this.tipAt = null;
      this.tip.classList.remove('is-on');
    }
  }

  move(ev) {
    this.x = ev.clientX; this.y = ev.clientY;
    this.inside = true;
    this.fresh = true;
    this.lastMove = performance.now();
    const d = this.drag;
    if (!d) this.wade(ev);
    if (!d || ev.pointerId !== d.id) return;
    d.moved += Math.abs(ev.clientX - d.x) + Math.abs(ev.clientY - d.y);
    if (d.knob) {
      this.lab.turn(d.knob, (ev.clientY - d.y) * 0.02);
    } else {
      const hit = this.find(ev.clientX, ev.clientY, false);
      if (hit && hit.tube === d.tube) { d.u = hit.u; d.v = hit.v; if (d.moved > 3) this.lab.ink.pointer(d.tube, hit.u, hit.v); }
      else this.lab.ink.pointer(-1, 0, 0);
    }
    d.x = ev.clientX; d.y = ev.clientY;
  }

  /** Inside the screen the story has gone into, a mouse that is only moving over the page pushes its water along (no ink is left: that takes a drag). */
  wade(ev) {
    const lab = this.lab, story = lab.story;
    let hit = null;
    if (story && story.inside && ev.pointerType === 'mouse') {
      hit = this.find(ev.clientX, ev.clientY, false);
      if (!hit || hit.tube !== story.into || lab.machines[hit.tube].on < 0.95) hit = null;
    }
    if (this.wading !== !!hit) lab.ink.pointer(-1, 0, 0);     // (coming onto the page, or leaving it: no stroke joins where the pointer was before to where it is now)
    if (hit) lab.ink.pointer(hit.tube, hit.u, hit.v, false);
    this.wading = !!hit;
  }

  down(ev) {
    if (ev.button !== 0 || this.drag) return;
    const lab = this.lab, hit = this.find(ev.clientX, ev.clientY, true);
    this.x = ev.clientX; this.y = ev.clientY;
    this.set(hit);
    if (!hit) return;
    if (hit.knob) {
      this.drag = { id: ev.pointerId, knob: hit.knob, moved: 0, x: ev.clientX, y: ev.clientY };
    } else if (hit.lamp) {
      lab.power(hit.lamp.index);
      this.tip.textContent = hit.lamp.power ? 'Switch off' : 'Switch on';
      return;
    } else if (hit.tube !== undefined) {
      if (lab.machines[hit.tube].on < 0.95) return;
      this.drag = { id: ev.pointerId, tube: hit.tube, moved: 0, x: ev.clientX, y: ev.clientY, u: hit.u, v: hit.v };
      lab.ink.pointer(hit.tube, hit.u, hit.v);
      document.body.classList.add('stirring');
      if (ev.pointerType === 'touch') return;             // a finger keeps the right to scroll the page: no capture, no claim on the gesture
    } else if (hit.shell !== undefined && hit.point) {
      if (ev.pointerType === 'touch') this.tap = { id: ev.pointerId, shell: hit.shell, point: hit.point };      // a finger knocks when it lifts, so that a swipe to scroll does not
      else lab.knock(hit.shell, hit.point);
      return;
    } else return;
    try { lab.canvas.setPointerCapture(ev.pointerId); } catch (e) { /* the pointer is already gone */ }
    ev.preventDefault();
  }

  up(ev) {
    const d = this.drag, lab = this.lab;
    if (d && ev.pointerId === d.id && d.moved <= 3) {
      if (d.tube !== undefined) lab.ink.dropAt(d.tube, d.u, d.v);       // a press on a screen without a drag: one drop, right there
      else if (d.knob) lab.turn(d.knob, lab.STEP);                      // a press on a knob without a drag: one click
    }
    if (this.tap && ev.pointerId === this.tap.id) { lab.knock(this.tap.shell, this.tap.point); this.tap = null; }
    this.release(ev);
  }

  release(ev) {
    const d = this.drag;
    if (!d || (ev && ev.pointerId !== d.id)) return;
    this.drag = null;
    if (d.tube !== undefined) this.lab.ink.pointer(-1, 0, 0);
    document.body.classList.remove('stirring');
    this.fresh = true;
  }

  // The wheel turns a knob only once the pointer itself has been moved onto it. A knob that slides under a resting
  // pointer while the page is being scrolled is left alone, however long the scroll goes on, and so is a pinch-zoom.
  wheel(ev) {
    const knob = this.over && this.over.knob;
    if (!knob || !ev.cancelable || ev.ctrlKey || this.lastMove < this.pageWheel) return;
    ev.preventDefault();
    const pixels = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaMode === 2 ? ev.deltaY * 300 : ev.deltaY;
    this.lab.turn(knob, THREE.MathUtils.clamp(pixels, -420, 420) / 100 * this.lab.STEP);        // one notch of a mouse wheel is one click of the knob
  }

  /** Once a frame: look up what is under the pointer if it or the scene moved, and keep the label by its control. */
  frame() {
    const lab = this.lab;
    if (this.inside && !this.drag && (this.fresh || lab.story && lab.story.moved)) this.set(this.find(this.x, this.y, false));
    this.fresh = false;
    if (this.tipAt) {
      this.tipAt.getWorldPosition(this.spot).project(lab.camera);
      const r = this.rect;
      this.tip.style.transform = 'translate(' + Math.round((this.spot.x * 0.5 + 0.5) * r.width) + 'px,' + Math.round((-this.spot.y * 0.5 + 0.5) * r.height) + 'px) translate(-50%, -100%)';
    }
  }
}
