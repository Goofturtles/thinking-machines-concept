// The site inside the middle machine's screen (BUILD-PLAN-inside.md). It lies over the screen's page in the pinned
// stage; main.js calls update() once a frame, after the story has placed the camera and before the picture is drawn.
// Scrubbed motion follows the story's own position (the scroll as glide.js and the story smooth it), so the site,
// the camera and the page move as one; reveals are triggered and run on their own clock (CSS, one expo curve). Only
// transforms, opacity and one gradient stop change from frame to frame; nothing is measured in the loop.

import { Ink3D } from './ink3d.js';
import { DiveEvery } from './dive_every.js';
import { DiveFound } from './dive_found.js';
import { Bleed } from './bleed.js';
const PAGE = [1600, 1280];
// The page's own printed words, as blender/make_screens.py sets them (page pixels): Archivo, each glyph's origin on
// its baseline, no kerning (Pillow's basic layout) but the tracking and the one hand-kerned pair it adds.
const PRINTED = [
  { size: 384, weight: 500, base: 452, x: [127.0, 396.41, 605.82, 724.22, 827.63] },                                     // worth
  { size: 384, weight: 500, base: 812, x: [127.0, 335.41, 540.82, 618.22, 695.63, 903.04, 980.45, 1185.86] },           // building
  { size: 68, weight: 450, base: 1142, x: [144.0, 177.14, 214.33, 261.51, 274.7, 310.88, 346.06, 366.25, 381.43, 415.62, 452.8,
    465.98, 504.17, 540.35, 562.54, 598.72, 656.9, 694.09, 714.27, 751.46, 773.64] },                                    // 17B active parameters
];
const ASC = 338 / 384, DESC = 81 / 384;         // Archivo's ascender and descender (em), as the page was set with them
const STEMS = [[172, 580], [663, 580], [872, 580]];      // the middles of building's b, l and d stems (page px): where the screen's ink is read
const MX_READERS = '.s-chapter .title .caps, .site .statement, .site .who, .one-by-one, .wordmark-big';      // (LAG: the elements site.css reads --mx/--my on, which are given them each, as non-inherited properties)
const PAPER_AT = [[330, 580], [775, 580]];      // (and the paper between them, above the letters without ascenders: where its paper is read)
const NAMES = ['Tagline', 'Mission', 'Science', 'Everyone', 'Foundations', 'Learning', 'Join'];
const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// 2D affine maps as CSS has them, [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f
const compose = (P, Q) => [P[0] * Q[0] + P[2] * Q[1], P[1] * Q[0] + P[3] * Q[1], P[0] * Q[2] + P[2] * Q[3], P[1] * Q[2] + P[3] * Q[3],
  P[0] * Q[4] + P[2] * Q[5] + P[4], P[1] * Q[4] + P[3] * Q[5] + P[5]];
const invert = Q => { const k = Q[0] * Q[3] - Q[1] * Q[2], a = Q[3] / k, b = -Q[1] / k, c = -Q[2] / k, d = Q[0] / k; return [a, b, c, d, -(a * Q[4] + c * Q[5]), -(b * Q[4] + d * Q[5])]; };
/** The affine map that best takes each [X, Y, x, y] of `pts` from (X, Y) to (x, y) (least squares). */
function fitAffine(pts) {
  let sXX = 0, sXY = 0, sYY = 0, sX = 0, sY = 0, n = pts.length;
  const r = [[0, 0, 0], [0, 0, 0]];
  for (const [X, Y, x, y] of pts) {
    sXX += X * X; sXY += X * Y; sYY += Y * Y; sX += X; sY += Y;
    r[0][0] += X * x; r[0][1] += Y * x; r[0][2] += x; r[1][0] += X * y; r[1][1] += Y * y; r[1][2] += y;
  }
  const M = [[sXX, sXY, sX], [sXY, sYY, sY], [sX, sY, n]];
  const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M);
  if (Math.abs(D) < 1e-9) return null;
  const solve = v => [0, 1, 2].map(j => det(M.map((row, i) => row.map((x, k) => (k === j ? v[i] : x)))) / D);
  const [a, c, e] = solve(r[0]), [b, d, f] = solve(r[1]);
  return [a, b, c, d, e, f];
}
const clamp01 = t => Math.min(1, Math.max(0, t));
// The who section's tiles go round its wheel on this curve: u is a tile's place from the one in front (-2 gone above, -1
// leaving, 0 in front, 1 coming, 2 not yet come). [x, y (of the window, from the wheel's middle), z (px), turned about x,
// y and z (degrees), scale, opacity]; between the places, a Catmull-Rom curve through them.
// (a drum on the right, as the reference's: a tile leaving goes up and away over the top, never back across the words)
const WHEEL = [[0.37, -0.46, -560, 54, -18, -8, 0.7, 0], [0.33, -0.24, -150, 28, -15, -4, 0.84, 0.85], [0.25, 0, 0, 0, -12, 4, 1.06, 1],
  [0.33, 0.24, -150, -28, -15, 10, 0.84, 0.85], [0.37, 0.46, -560, -54, -18, 14, 0.7, 0]];
const wheelAt = u => {
  const f = Math.max(0, Math.min(3.9999, u + 2)), i = Math.floor(f), s = f - i, P = j => WHEEL[Math.max(0, Math.min(4, j))];
  return P(i).map((_, c) => {
    const p0 = P(i - 1)[c], p1 = P(i)[c], p2 = P(i + 1)[c], p3 = P(i + 2)[c];
    return 0.5 * (2 * p1 + (p2 - p0) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (3 * p1 - p0 - 3 * p2 + p3) * s * s * s);
  });
};
// ... and in the middle of the window its reel: a drum with a face for each project, turned about its level axis. The
// face in front is square to the window, the one before it STEP degrees up round the drum and the next STEP down, seen
// in a perspective of EYE px. The drum turns to the project in front in its own time, on a critically damped spring of
// TURN (1 / seconds): it sets off without a jolt and comes to rest on the face without overshooting, a face in 0.8 s.
const STEP = 40, EYE = 640, TURN = 7;

export class Site {
  constructor(lab, story) {
    this.lab = lab;
    this.story = story;
    this.root = document.documentElement;
    this.el = document.getElementById('site');
    this.still = lab.still;
    this.hide = 0;                      // 1 while the site holds the page's printed words (main.js takes them off the screen)
    this.cover = false;                 // a colour fills the whole window: nothing of the scene shows
    this.active = false;
    this.wantSample = false;            // the screen's ink is to be read after this frame is drawn (main.js)
    this.sampled = false;
    this.ch = -1;
    this.flags = {};
    if (!this.el) return;
    const q = s => this.el.querySelector(s), qa = s => [...this.el.querySelectorAll(s)];
    this.handoff = q('.handoff');
    this.wordmark = q('.wordmark-big');
    this.statement = q('.s-hero .statement');
    this.soak = q('.soak');
    this.who = q('.s-who');
    this.cards = qa('.card');
    this.names = qa('.who a[data-card]');
    this.chapters = qa('.s-chapter');
    this.sections = qa('section[data-chapter]');
    this.zoomEl = q('.s-zoom');                         // the photograph that comes up to the whole window
    this.pm = { x: 0, y: 0, tx: 0, ty: 0 };             // the pointer, smoothed (-1 to 1 across the window): the site's depth answers it
    addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; this.pm.tx = e.clientX / innerWidth * 2 - 1; this.pm.ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
    this.ticks = [...document.querySelectorAll('.rail a')];
    this.names.forEach(a => { const c = this.cards[+a.dataset.card]; a.style.setProperty('--front', c.classList.contains('k-product') ? 'var(--s-red)' : c.classList.contains('k-weights') ? 'var(--s-amber)' : 'var(--s-azure)'); });
    this.chapters.forEach(c => c.querySelectorAll('.cl > span').forEach((s, i) => s.style.setProperty('--i', i)));
    // the layout's moving parts (site.css): the chapters' outline numbers, each at its own depth; the index rows; the
    // headings running across the colours and the band; the deck's counter; and the chapters' own places for their
    // drops (visuals.js shapes a cluster of drops in each, see FORMS there)
    this.frozen = new URLSearchParams(location.search).has('freeze');      // (for frame-difference films: nothing moves of itself)
    this.nums = qa('.numeral').map(el => ({ el, speed: parseFloat(el.dataset.speed) || 0.72, drift: 0 }));
    this.slotEls = qa('.drop-slot');
    this.ixs = qa('.ix');
    this.mqs = qa('.mq, .band-row').map((el, i) => ({ el, track: el.querySelector('.mq-track'), dir: +el.dataset.dir || -1, x: i * 173, w: 0, band: el.classList.contains('band-row') }));
    this.deckN = q('.deck-n');
    this.deckK = q('.deck-n b');
    this.vel = 0;
    this.lastSy = null;
    for (const k of ['top', 'foot']) {                  // paper veils at the window's top and foot, so words passing under the navigation and the notice fade out
      const v = document.createElement('div');
      v.className = 'site-veil veil-' + k + '-el';
      v.setAttribute('aria-hidden', 'true');
      this.el.appendChild(v);
    }
    // who: the projects' reel (aria-hidden: the paragraph's own links are the ones read and followed), a face on its
    // drum for each project (its number, name, kind and place) and under it one button, for the project in front; and
    // their cards as tiles going round it, each with its number in place of its name
    this.wheel = null;
    if (this.cards.length && this.who) {
      this.projects = this.cards.map((c, i) => {
        const a = this.names.find(x => +x.dataset.card === i), b = c.querySelector('b'), k = c.querySelector('i');
        return { name: b ? b.textContent : '', kind: k ? k.textContent : '', href: a ? a.href : '' };
      });
      const w = document.createElement('div'), drum = document.createElement('div'), pad = x => String(x).padStart(2, '0');
      const span = (cls, text) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; };
      w.className = 'wheel';
      w.setAttribute('aria-hidden', 'true');
      drum.className = 'wh-drum';
      this.faces = this.projects.map((p, i) => {
        let host = '';
        try { const u = new URL(p.href); host = u.hostname.replace(/^www\./, ''); if (host === 'github.com') host = 'github/' + u.pathname.split('/').filter(Boolean).pop(); } catch (e) { host = ''; }      // (a repository by its own name: three of the seven are on github.com)
        const face = document.createElement('div'), name = span('wh-name', p.name), tags = span('wh-tags', '');
        face.className = 'wh-face';
        tags.append(span('wh-pill', p.kind), span('wh-pill', host || p.kind));
        face.append(span('wh-eye', 'Nº' + pad(i + 1) + ' / ' + pad(this.projects.length)), name, tags);
        drum.appendChild(face);
        return { el: face, name, tags, w: 0, op: -1, tv: '' };
      });
      this.cta = document.createElement('a');
      this.cta.className = 'wh-cta';
      this.cta.tabIndex = -1;
      this.ctaGo = span('wh-go', 'View project');
      this.cta.appendChild(this.ctaGo);
      w.append(drum, this.cta);
      (this.who.querySelector('.pin-box') || this.who).appendChild(w);
      this.wheel = w;
      this.drum = drum;
      this.cards.forEach((c, i) => { const b = c.querySelector('b'); if (b) b.textContent = String(i + 1).padStart(2, '0'); });
    }
    // who: its paragraph in two, over and under the wheel (the same words, in the same order: only parted, at "including")
    const who = q('.who');
    if (who && !who.querySelector('.who-a')) {
      const a = document.createElement('span'), b = document.createElement('span');
      a.className = 'who-a'; b.className = 'who-b';
      let into = a;
      for (const n of [...who.childNodes]) {
        const k = into === a && n.nodeType === 3 ? n.textContent.indexOf('including') : -1;
        if (k >= 0) { a.appendChild(document.createTextNode(n.textContent.slice(0, k))); b.appendChild(document.createTextNode(n.textContent.slice(k))); into = b; n.remove(); continue; }
        into.appendChild(n);
      }
      who.append(a, b);
    }
    // the ink that comes up to the whole window: its bloom drawn live in 3D in a canvas of its own (ink3d.js)
    const frame = q('.zoom-frame');
    this.bloomer = frame && !this.still ? new Ink3D(frame) : null;
    this.pairs();
    this.buildHandoff();
    this.footCopy();
    this.split();
    // Everyone and Foundations: worlds of their own, drawn live in 3D in their fields (dive_every.js: a lacquer ball
    // opens into a sphere of gilt panels, each a print; dive_found.js: the camera dives into a ball). Each is made ready in idle moments well
    // before it is near, then told how far its field has been read; once it has drawn, site.css lays its paragraphs
    // out round it. Without WebGL2 a chapter keeps the site's own layout.
    const pinOf = id => q('#' + id + ' .field-pin');
    this.dives = new Map();
    if (pinOf('everyone')) this.dives.set('everyone', new DiveEvery(pinOf('everyone')));
    if (pinOf('foundations')) this.dives.set('foundations', new DiveFound(pinOf('foundations')));
    this.measure();
    // (BLEND: the chapters' divisions as a liquid, bleed.js: made ready in idle moments; without WebGL2 the edges stay)
    try { this.bleed = new Bleed(this); } catch (e) { this.bleed = null; }
    let width = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; this.split(); } this.measure(); this.corr = null; for (const d of this.dives.values()) d.resize(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.split(); this.measure(); story.resize(); for (const d of this.dives.values()) d.resize(); });
  }

  // ---------- built once ----------

  /** The page's words again, glyph by glyph where the page has them, each line in its own mask. */
  buildHandoff() {
    const p = this.handoff;
    if (!p) return;
    const texts = [...p.querySelectorAll('.ho-line, .ho-foot')].map(e => e.textContent);
    p.textContent = '';
    this.movers = PRINTED.map((line, i) => {
      const mask = document.createElement('span'), move = document.createElement('span');
      mask.className = 'ho-mask';
      move.className = 'ho-move';
      const pad = 0.1 * line.size;
      mask.style.top = (line.base - ASC * line.size - pad).toFixed(2) + 'px';
      mask.style.height = ((ASC + DESC) * line.size + 2 * pad).toFixed(2) + 'px';
      mask.style.fontSize = line.size + 'px';
      mask.style.fontWeight = line.weight;
      [...(texts[i] || '')].forEach((c, j) => {
        if (c === ' ' || line.x[j] === undefined) return;
        const g = document.createElement('i');
        g.textContent = c;
        g.style.left = line.x[j] + 'px';
        move.appendChild(g);
      });
      mask.appendChild(move);
      p.appendChild(mask);
      return { move, line, pad, glyphs: [...move.children], at: null };
    });
  }

  /** In the pair, each paragraph's words apart from its lead-in (laid out on their own). */
  pairs() {
    for (const p of this.el.querySelectorAll('.pair p')) {
      const em = p.querySelector('em');
      if (!em || p.querySelector('.rest')) continue;
      const rest = document.createElement('span');
      rest.className = 'rest';
      while (em.nextSibling) rest.appendChild(em.nextSibling);
      p.appendChild(rest);
    }
  }

  /** The foot's notice again, over the site, in the same place (the original lies under the site's colours). */
  footCopy() {
    const foot = document.querySelector('.pin .foot');
    if (!foot) return;
    const box = document.createElement('div');
    box.className = 'site-foot';
    box.setAttribute('aria-hidden', 'true');
    const copy = foot.cloneNode(true);
    copy.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
    box.appendChild(copy);
    document.body.appendChild(box);
  }

  /** The wordmark into letters, each in a mask; the statement and the soak paragraph into lines (spans are added
   *  round the words, the words never change). Again whenever the width changes. */
  split() {
    if (!this.letters) {
      for (const line of this.el.querySelectorAll('.wm-line')) {
        const text = line.textContent;
        line.textContent = '';
        for (const c of text) {
          const ch = document.createElement('span'), g = document.createElement('i');
          ch.className = 'ch';
          g.textContent = c;
          ch.appendChild(g);
          line.appendChild(ch);
        }
      }
      this.letters = [...this.el.querySelectorAll('.wm-line .ch > i')];
      this.letters.forEach((g, i) => { g.style.setProperty('--d', (i * 0.034).toFixed(3) + 's'); g.style.setProperty('--li', i); });
    }
    for (const p of [this.statement, this.soak]) {
      if (!p) continue;
      const text = p.dataset.text || p.textContent.replace(/\s+/g, ' ').trim();
      p.dataset.text = text;
      p.textContent = '';
      const words = text.split(' ').map((w, i, a) => { const s = document.createElement('span'); s.textContent = w + (i < a.length - 1 ? ' ' : ''); p.appendChild(s); return s; });
      const lines = [];
      let top = null;
      for (const w of words) { if (top === null || Math.abs(w.offsetTop - top) > 4) { lines.push(''); top = w.offsetTop; } lines[lines.length - 1] += w.textContent; }
      p.textContent = '';
      lines.forEach((l, i) => { const ln = document.createElement('span'), inner = document.createElement('span'); ln.className = 'ln2'; inner.textContent = l; inner.style.setProperty('--i', i); ln.appendChild(inner); p.appendChild(ln); });
      p.style.setProperty('--n', lines.length);      // (so the scrubbed statement's last line is up when its scroll is done, however many lines a width gives it)
    }
    this.soakLines = this.soak ? [...this.soak.querySelectorAll('.ln2 > span')] : [];
    this.soakAt = this.soakLines.map(() => -1);
    // the chapters' paragraphs come up line by line: each word in a box of its own, in place, so a paragraph keeps its
    // italics and its links (a link, and a label or a numeral, moves as one); which line each word is on is measured
    // in measure(), and site.css staggers the lines by it
    if (!this.split1) {
      this.split1 = [...this.el.querySelectorAll('.one-by-one .sn, .pair p, .stack-text p, .hang p, .join p:not(.roles)')];      // (the big link keeps its own reveal)
      const unit = n => n.tagName === 'A' || n.classList.contains('pk') || n.classList.contains('num') || n.classList.contains('sk');
      const walk = node => {
        for (const n of [...node.childNodes]) {
          if (n.nodeType === 3) {
            const frag = document.createDocumentFragment();
            for (const t of n.textContent.split(/(\s+)/)) {
              if (!t) continue;
              if (/^\s+$/.test(t)) { frag.appendChild(document.createTextNode(t)); continue; }
              const w = document.createElement('span');
              w.className = 'w';
              w.textContent = t;
              frag.appendChild(w);
            }
            n.replaceWith(frag);
          } else if (n.nodeType === 1) { if (unit(n)) n.classList.add('w'); else walk(n); }
        }
      };
      for (const p of this.split1) { walk(p); p.classList.add('split'); }
    }
    // and the chapters' titles come up letter by letter, each line a beat after the one above (site.css)
    if (!this.split2) {
      this.split2 = [...this.el.querySelectorAll('.s-chapter .caps .cl > span')];
      for (const line of this.split2) {
        let k = 0;
        const walk = node => {
          for (const n of [...node.childNodes]) {
            if (n.nodeType === 3) {
              const frag = document.createDocumentFragment();
              for (const ch of n.textContent) {
                if (/\s/.test(ch)) { frag.appendChild(document.createTextNode(ch)); continue; }
                const c = document.createElement('span');
                c.className = 'c';
                c.textContent = ch;
                c.style.setProperty('--c', k++);
                frag.appendChild(c);
              }
              n.replaceWith(frag);
            } else if (n.nodeType === 1) walk(n);
          }
        };
        walk(line);
      }
    }
  }

  /** Where every part is along the site (pixels from its top), once per resize; and the glyphs on their baselines. */
  /** PACE: the resting places for the glide's detents (glide.js), page pixels, from the layout: the site's start; each
   *  project of the reel at its face (hard: never passed); each chapter's title fully in, its last line's foot at 60% of
   *  the window; and a dive world's own still places (its `rests`: p over the pinned field, from/to). */
  rests() {
    const at = this.at, st = this.story;
    if (!at || !st.height) return [];
    const base = st.top + st.yOf(1), H = this.H, n = this.cards.length, out = [{ y: base, hard: false }];
    if (n > 1) for (let k = 0; k < n; k++) out.push({ y: Math.round(base + at.who + (k + 0.04) / ((n - 1) * 1.08) * Math.max(0, at.whoH - H)), hard: true });
    for (const c of at.chapters) {
      const l = c.lines[c.lines.length - 1];
      if (l) out.push({ y: Math.round(base + Math.max(c.top, l.top + l.h - 0.6 * H)), hard: false });
      const dv = this.dives.get(c.id);
      if (dv && dv.rests && c.field !== null) for (const r of dv.rests) out.push({ y: Math.round(base + c.field + 0.5 * (r.from + r.to) * Math.max(0, c.fieldH - H)), hard: false });      // (a dive world's own still places, its cards whole: dive_found.js)
    }
    return out;
  }

  measure() {
    if (!this.el) return;
    if (this.mxEls) { this.mxEls = null; this.mxs = this.mys = undefined; }      // (LAG: the pointer's readers are found again, and given the pointer's place again)
    const top = el => { let y = 0; for (let e = el; e && e !== this.el; e = e.offsetParent) y += e.offsetTop; return y; };
    const H = this.H = this.story.height || innerHeight;
    this.W = innerWidth;
    this.fitWordmark();
    this.fitTitles();
    const dome = f => { const v = parseFloat(getComputedStyle(f).getPropertyValue('--dome')); return (isNaN(v) ? 46 : v) / 100 * H; };
    this.at = {
      soak: this.soakLines.map(l => top(l) + l.offsetHeight / 2),
      who: top(this.who), whoH: this.who.offsetHeight,
      chapters: this.chapters.map(c => {
        const f = c.querySelector('.field'), t = c.querySelector('.title');
        return { el: c, id: c.id, top: top(c), bot: top(c) + c.offsetHeight, near: false, title: t ? top(t) : null, field: f ? top(f) : null, fieldH: f ? f.offsetHeight : 0, dome: f ? dome(f) : 0,
          lines: t ? [...t.querySelectorAll('.caps .cl')].map(l => ({ el: l, top: top(l), h: l.offsetHeight, on: l.classList.contains('is-in') })) : [],
          sn: [...c.querySelectorAll('.sn')], part: [...c.querySelectorAll('.pair p, .stack-text p')], dive: this.dives.get(c.id) || null,
          hang: [...c.querySelectorAll('.hang p')].map(p => ({ el: p, top: top(p) })), join: c.querySelector('.join'),
          numeral: c.querySelector('.numeral'), count: c.querySelector('.field-pin .ix-k'), marks: [...c.querySelectorAll('.field-pin .ix-m')],
          fill: c.querySelector('.field-pin .ix-rule > i'), shown: false, k: -2, p: -1 };
      }),
      starts: this.sections.map(s => ({ top: top(s), k: Math.max(1, NAMES.indexOf(s.dataset.chapter)) })),
      total: this.el.offsetHeight,
      zoom: this.zoomEl ? top(this.zoomEl) : null, zoomH: this.zoomEl ? this.zoomEl.offsetHeight : 0,
    };
    for (const p of this.split1 || []) {
      let line = -1, prev = null;
      for (const w of p.querySelectorAll('.w')) {
        const t = top(w);
        if (prev === null || Math.abs(t - prev) > 6) { line++; prev = t; }
        w.style.setProperty('--i', line);
      }
    }
    // The words' boxes, for the visuals (visuals.js keeps its drops out of them). A box inside a pinned part is kept as
    // its place within the pin, and `pin` = [top, bottom] of what it is pinned within, so its place in the window is
    // arithmetic in update(); x and width never change with scroll.
    const blocks = [], left = el => el.getBoundingClientRect().left;
    const add = (el, pinSel, from) => {
      if (!el || !el.offsetWidth) return;
      const pin = pinSel ? el.closest(pinSel) : null, b = { x: left(el), w: el.offsetWidth, h: el.offsetHeight };
      if (from) { b.y = top(from); b.h = from.offsetHeight; }
      else if (pin) { let y = 0; for (let e = el; e && e !== pin; e = e.offsetParent) y += e.offsetTop; const host = pin.parentElement; b.y = y; b.pin = [top(host), top(host) + host.offsetHeight]; }
      else b.y = top(el);
      blocks.push(b);
      return b;
    };
    add(this.wordmark, '.pin-box'); add(this.statement, '.pin-box'); add(this.soak); add(this.el.querySelector('.who-a') || this.el.querySelector('.who'), '.pin-box'); add(this.el.querySelector('.who-b'), '.pin-box'); add(this.deckN, '.pin-box');
    for (const e of this.el.querySelectorAll('.ix-n, .ix-name, .ix-end, .cue')) add(e, '.pin-box, .field-pin');      // (the index's labels too, and the cue)
    for (const e of this.el.querySelectorAll('.band-row')) add(e);      // (and the band: it is all rhythm, nothing over it)
    const media = add(this.el.querySelector('.split-media'), '.field-pin');      // (and Everyone's photographs, a half of the window: a photograph, so a drop behind the words passes behind it)
    if (media) media.photo = true;
    for (const c of this.chapters) {
      const t = c.querySelector('.title'), caps = t && t.querySelector('.caps');
      if (caps) {
        // a title's lines, each its own box, so the drops may float beside a short line (where the caps stand is worked
        // out from the title's place in visuals(); were they made sticky in their title, that is followed too)
        const cs = getComputedStyle(caps), ix = t.querySelector('.ix');
        const nat = parseFloat(getComputedStyle(t).paddingTop) + (ix ? ix.offsetHeight + parseFloat(getComputedStyle(ix).marginBottom) : 0);
        const stick = { tt: top(t), nat, top: cs.position === 'sticky' ? parseFloat(cs.top) || nat : -1e9, hT: t.offsetHeight, hC: caps.offsetHeight };
        for (const l of caps.querySelectorAll('.cl')) blocks.push({ x: left(l), w: l.offsetWidth, h: l.offsetHeight, y: l.offsetTop, stick });
      }
      for (const e of c.querySelectorAll('.one-by-one .sn, .pair em, .pair .rest, .stack-text, .join > :not(.shot):not(.ix)')) add(e, '.field-pin');      // (each sentence its own box: on a phone one is taller than their shared box)
      for (const e of c.querySelectorAll('.hang p, .hang em, .hang .num')) add(e);      // (the lead-ins and numerals hang outside their paragraphs' boxes)
    }
    this.at.blocks = blocks;
    // who: the right edge of its paragraph's column (the tiles keep right of it), and the reel in the middle of the room
    // left between the paragraph's two parts
    const wa = this.el.querySelector('.who-a'), wb = this.el.querySelector('.who-b');
    this.whoRight = Math.max(wa ? wa.getBoundingClientRect().right : 0, wb ? wb.getBoundingClientRect().right : 0);
    const nw = document.querySelector('.nav > .wordmark');      // (the bar's own name: where it stands in the window, for the page's 'worth' passing under it)
    this.navBox = nw ? nw.getBoundingClientRect() : null;
    if (this.wheel) {
      // (the drum's radius from its faces' height, each face a gap clear of the next round it; the button just under
      // where the face below the front one is seen to end; and the whole, from the face above to the button, set in the
      // middle of that room, made smaller where the room is short)
      const h = this.drum.offsetHeight, a = STEP * Math.PI / 180, R = this.whR = (h + 24) / (2 * Math.sin(a / 2));
      const y = h / 2 * Math.cos(a) + R * Math.sin(a), z = R * Math.cos(a) - h / 2 * Math.sin(a) - R, edge = y * EYE / (EYE - z);
      const ch = this.cta.offsetHeight, under = edge + 36, bot = ch ? under + ch : edge;      // (a clear gap: the button is the reel's, never the face above it)
      const lo = wa && wb ? wa.offsetTop + wa.offsetHeight : 0, hi = wa && wb ? wb.offsetTop : H;
      const s = this.whS = Math.max(0.5, Math.min(1, (hi - lo - 36) / (bot + edge)));
      this.whY = (lo + hi) / 2 - (bot - edge) / 2 * s;
      this.whTop = -edge;
      this.whBot = bot;
      this.wheel.style.setProperty('--wh-y', this.whY.toFixed(1) + 'px');
      this.wheel.style.setProperty('--wh-s', s.toFixed(3));
      this.wheel.style.setProperty('--wh-cta', under.toFixed(1) + 'px');
      for (const f of this.faces) f.w = Math.max(f.name.offsetWidth, f.tags.offsetWidth);      // (for the drops' box)
    }
    // The moving parts: where each lies (in a pinned part, its place in the pin and the span its pin is held for; in
    // the flow, its place in the site), its size, and what reveals it.
    const xOf = el => { let x = 0; for (let e = el; e && e !== this.el; e = e.offsetParent) x += e.offsetLeft; return x; };
    const place = (o, el) => {
      const pin = el.closest('.pin-box, .field-pin');
      o.x = xOf(el); o.w = el.offsetWidth; o.h = el.offsetHeight;
      o.pin = null; o.field = null; o.hero = !!el.closest('.s-hero');
      if (pin) {
        let y = 0;
        for (let e = el; e && e !== pin; e = e.offsetParent) y += e.offsetTop;
        const host = pin.parentElement;
        o.y = y; o.pin = [top(host), top(host) + host.offsetHeight];
        if (pin.classList.contains('field-pin')) o.field = this.at.chapters.find(m => m.el.contains(pin)) || null;
      } else o.y = top(el);
      return o;
    };
    this.slots = this.slotEls.filter(el => el.offsetWidth).map(el => place({ el, form: el.dataset.form }, el));
    for (const n of this.nums) place(n, n.el);
    this.ixAt = this.ixs.map(el => place({ el }, el));
    if (this.deckN) this.deckAt = place({ el: this.deckN }, this.deckN);
    for (const m of this.mqs) {
      place(m, m.el);
      const spans = m.track ? m.track.children : [];
      const k = m.band ? 4 : 1;                                       // (the band runs four headings over and over; a colour, its own)
      m.w = spans.length > k ? spans[k].offsetLeft - spans[0].offsetLeft : 0;
    }
    // Each line's glyphs on its baseline: where the browser puts the baseline in a glyph's own box is measured at that
    // very size (it rounds the font's ascent and descent at each size), with the copy untransformed for the moment.
    if (this.handoff && this.movers) {
      const was = this.handoff.style.transform;
      this.handoff.style.transform = 'none';
      for (const mv of this.movers) {
        const g = mv.glyphs[0];
        if (!g) continue;
        g.style.top = '0px';
        const m = document.createElement('span');
        m.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        g.appendChild(m);
        const base = m.getBoundingClientRect().top - g.getBoundingClientRect().top;
        m.remove();
        for (const e of mv.glyphs) e.style.top = (ASC * mv.line.size + mv.pad - base).toFixed(2) + 'px';
      }
      this.handoff.style.transform = was;
    }
  }

  // ---------- every frame ----------

  update(dt, time) {
    if (!this.el) return;
    const story = this.story, f = story.f, H = this.H;
    const siteTop = story.yOf(1);
    const sy = this.still ? scrollY - story.top - siteTop : story.yOf(f) - siteTop;      // how far the window's top is into the site
    const active = f > 0.96 && f < 2.08;
    if (active) this.pointerStep(dt);
    if (active !== this.active) {
      this.active = active;
      this.root.classList.toggle('in-site', active);
      if (!active) this.reset();
    }
    // the screen's ink is read once on the way in, the frame before the page's words are handed over
    if (f < 0.8 || f > 2.2) { this.sampled = false; this.tries = 0; }
    this.wantSample = !this.sampled && !this.still && f > 0.9 && f < 0.981 && story.deep > 0.995;      // (while the screen still prints its own words: the copy takes them over from f 0.981)
    this.chaptersAt(f, sy);
    this.cover = false;
    const bl = this.bleed ? this.bleed.update(active) : null;      // (BLEND, bleed.js: the divisions' liquid; where it lies under the bar's rows and the notice's: no veil there, no slip under the notice)
    // in the site no ink falls, and what the room left on the page fades away within a few seconds
    const zone = active ? 'none' : 'all', key = zone + story.stop;
    this.lab.ink.dyeLife = active ? 2.5 : 0;
    if (key !== this.zoneKey && this.lab.ink.setDropZone) {
      this.zoneKey = key;
      const s = story.seen, u = x => s.u0 + x * (s.u1 - s.u0);
      this.lab.ink.setDropZone(story.into, zone === 'side' ? [u(0.845), u(0.955)] : null);      // (the last two columns: the site's words keep out of them on the paper)
      if (zone !== 'all') this.lab.ink.setIdle(story.into, zone === 'side' && !this.still);
    }
    if (!active) { this.visual = { active: false, f, sy, W: this.W, H: this.H, ground: 'paper', next: null, rects: [], still: this.still, total: this.at.total }; this.hide = 0; this.flag('on-ink', false); this.flag('on-ink-foot', false); this.flag('top-field', false); this.flag('in-world', false); this.flag('veil-top', false); this.flag('veil-foot', false); this.flag('paper-foot', false);
      // (out of the site, the bar's name steps aside while the screen's 'worth' is under it, on the way in and out)
      const to = this.lab.pageToScreen, nb = this.navBox;
      let under = false;
      if (to && nb && story.away) { const a = to(127, 114), b = to(1030, 533); under = Math.min(a.y, b.y) < nb.bottom + 30 && Math.max(a.y, b.y) > nb.top - 30 && Math.min(a.x, b.x) < nb.right + 30 && Math.max(a.x, b.x) > nb.left - 30; }
      this.flag('hero-on', story.inside || under);
      if (this.handoff && this.hoOp !== 0) { this.hoOp = 0; this.handoff.style.opacity = '0'; this.handoff.style.visibility = 'hidden'; this.corr = null; }      // (a fast flick can leave the site in one frame)
      return; }

    // ---- the hand-over: the page's words, then (as they go up out of their masks) THINKING MACHINES, then the statement ----
    const held = f >= 1 && f <= 2;                                      // the site holds the page's words (on the screen they are taken away)
    // (never cut from one to the other: with the camera parked, the copy first comes up over the screen's own words,
    // then the screen's words go from under it; at the end the same, backward. The ink never thins on the way.)
    const end0 = this.at.total, a = this.still ? (held ? 1 : 0) : sy < end0 / 2 ? clamp01((f - 0.962) / 0.038) : clamp01((end0 - sy) / (0.2 * H));
    this.hide = this.still ? a : smooth(clamp01(a * 2 - 1));
    if (this.handoff) {
      let shown = a > 0 && !this.still;                                 // (asked for less motion: the words simply are not there)
      if (!shown) this.corr = null;
      if (shown) {
        const end = this.at.total;
        if (sy < end / 2) {                                             // at the start they leave, upward, one after another
          const r = clamp01(sy / (0.55 * H));
          this.movers.forEach((m, i) => this.move(m, -112 * smooth(clamp01(r * 1.9 - i * 0.28))));
        } else {                                                        // at the end they come back up into their place
          const r = clamp01((sy - (end - 0.95 * H)) / (0.83 * H));      // (over most of a window of paper, so each word rises at the pace of the rest)
          this.movers.forEach((m, i) => this.move(m, 112 * (1 - smooth(clamp01(r * 1.6 - (2 - i) * 0.2)))));
        }
        if (this.movers.every(m => Math.abs(m.at) >= 112)) shown = false;      // (every line out of its mask: nothing of the copy shows, so it is not placed, frame after frame, for nothing)
        else this.place();
      }
      this.handoff.style.visibility = shown ? 'visible' : 'hidden';
      const op = shown ? Math.round(1000 * smooth(clamp01(a * 2))) / 1000 : 0;
      if (op !== this.hoOp) { this.hoOp = op; this.handoff.style.opacity = String(op); }
    }
    const r = sy / (0.55 * H);
    // (the name comes up letter by letter only once the page's words have gone, in step with the scroll, so going back
    // runs the very same motion backward and the two never meet; the statement follows once the name is whole)
    const wp = this.still ? (sy > -0.5 * H ? 1 : 0) : clamp01((r - 0.5) / 0.5);      // (its first letters stand up as 'building' is clipped, so no blank page between, and whole as the statement sets off)
    const wv = Math.round(wp * 1000) / 1000;
    if (this.wordmark && wv !== this.wmV) { this.wmV = wv; this.wordmark.style.setProperty('--wp', wv); }
    this.flag('wm-in', this.wordmark, wp > 0.001);
    this.flag('st-in', this.statement, this.still ? wp > 0.5 : wp > (this.flags['st-in'] ? 0.6 : 0.9));
    // (the statement and its index row in step with the scroll too, from where the name is whole: going back up they
    // are gone before any of the page's words come back, at any speed)
    const sp = this.still ? (wp > 0.5 ? 1 : 0) : clamp01((r - 1.0) / 0.45), spv = Math.round(sp * 1000) / 1000;
    if (this.statement && spv !== this.spV) { this.spV = spv; this.statement.parentNode.style.setProperty('--sp', spv); }

    // ---- the gaps: each line soaks up the ink, left to right, as it rises through the lower part of the window ----
    if (sy > this.at.soak[0] - 2 * H && sy < this.at.soak[this.at.soak.length - 1] + H) this.soakLines.forEach((l, i) => {
      const k = Math.round(100 * clamp01((0.86 * H - (this.at.soak[i] - sy)) / (0.36 * H)));
      if (k !== this.soakAt[i]) { this.soakAt[i] = k; l.style.setProperty('--k', k + '%'); }
    });

    // ---- who: the projects as a reel in the middle of the window, a drum with a face for each, and their tiles going
    // round beside it. Scrolling turns both on to the next project; the name of the one in front is marked in the words ----
    this.deckBox = null;
    this.tileBox = null;
    if (this.cards.length && sy > this.at.who - H && sy < this.at.who + this.at.whoH) {      // (only while the section is in the window)
      const n = this.cards.length, wide = this.W > 760;
      const wp = clamp01((sy - this.at.who) / Math.max(1, this.at.whoH - H));
      const base = Math.max(0, Math.min(n - 1, wp * (n - 1) * 1.08 - 0.04)), k0 = Math.floor(base);
      const front = Math.max(0, Math.min(n - 1, Math.round(k0 + smooth(clamp01((base - k0 - 0.3) / 0.4)))));
      // (the reel and the tiles turn to the one in front in their own time, as the reference's wheel turns, on a
      // critically damped spring: never jolted by the scroll; asked for less motion, they are simply at it)
      if (this.whT === undefined || this.still) { this.whT = front; this.whV = 0; }
      else { const x = this.whT - front, e = Math.exp(-TURN * dt), c = (this.whV + TURN * x) * dt; this.whT = front + (x + c) * e; this.whV = (this.whV - TURN * c) * e; }
      const t = this.whT, cx = this.W * 0.5, cy = H * 0.5, pm = this.still ? { x: 0, y: 0 } : this.pm;
      const pt = Math.min(Math.max(this.at.who - sy, 0), this.at.who + this.at.whoH - H - sy);      // (the pin's own place in the window, as it comes and goes)
      this.cards.forEach((c, i) => {
        const u = i - t;
        if (!wide || Math.abs(u) > 2.1) { if (c.op !== 0) { c.op = 0; c.style.opacity = '0'; } return; }
        const [x, y, z, rx, ry, rz, sc, o] = wheelAt(u), near = Math.max(0, 1 - Math.abs(u));
        // (in a narrower window the tiles off the front are pushed right, clear of the paragraph's measured column, by a
        // push that comes and goes smoothly: a tile never turns about sideways in a frame as it passes the front)
        const X0 = cx + x * this.W, need = this.whoRight ? this.whoRight + 24 + 95 * sc * 1200 / (1200 - z) : 0, d = need - X0, X = X0 + 0.5 * (d + Math.sqrt(d * d + 400)) * smooth(Math.abs(u));
        const v = 'translate3d(' + X.toFixed(1) + 'px,' + (cy + y * H).toFixed(1) + 'px,0) translate(-50%,-50%) perspective(1200px) translate3d(0,0,' + z.toFixed(1) + 'px) rotateX(' + (rx - pm.y * 9 * near).toFixed(2) + 'deg) rotateY(' + (ry + pm.x * 12 * near).toFixed(2) + 'deg) rotateZ(' + rz.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
        if (v !== c.tv) { c.tv = v; c.style.transform = v; }
        const op = Math.round(1000 * clamp01(o)) / 1000;
        if (op !== c.op) { c.op = op; c.style.opacity = String(op); }
        const zi = 100 - Math.round(Math.abs(u) * 10);
        if (c.z !== zi) { c.z = zi; c.style.zIndex = String(zi); }
      });
      // the reel: each face its place round the drum, the one in front in full ink and those round from it quieter,
      // fading as they turn away (gone beyond the next); its button a link to the one in front, its words rolled round
      // with the drum (out of sight half-way between two faces)
      const at = Math.max(0, Math.min(n - 1, Math.round(t))), R = this.whR;
      this.faces.forEach((f, i) => {
        const u = i - t, a = Math.abs(u), op = a >= 2 ? 0 : Math.round(1000 * (a < 1 ? 1 - 0.7 * smooth(a) : 0.3 * (1 - smooth(a - 1)))) / 1000;
        if (op !== f.op) { f.op = op; f.el.style.opacity = String(op); f.el.style.setProperty('--fo', op); }      // (NIGHT: --fo, night.css: a face turned away is pale, the one in front amber)
        if (!op) return;
        const v = 'perspective(' + EYE + 'px) translate3d(0,0,' + (-R).toFixed(1) + 'px) rotateX(' + (-u * STEP).toFixed(3) + 'deg) translate3d(0,0,' + R.toFixed(1) + 'px)';
        if (v !== f.tv) { f.tv = v; f.el.style.transform = v; }
      });
      if (at !== this.whAt) { this.whAt = at; const href = this.projects[at].href; if (href) this.cta.href = href; else this.cta.removeAttribute('href'); }
      const lv = ((at - t) * 4).toFixed(3);
      if (lv !== this.ctaV) { this.ctaV = lv; this.ctaGo.style.transform = +lv ? 'translate3d(0,' + lv + 'em,0)' : 'none'; }
      const s = this.whS, hw = Math.max(170, Math.max(...[at - 1, at, at + 1].map(k => (this.faces[k] ? this.faces[k].w : 0))) / 2 + 14);
      this.deckBox = [cx - hw * s, pt + this.whY + this.whTop * s, 2 * hw * s, (this.whBot - this.whTop) * s];      // (for the drops: the reel's words, from the face above to its button)
      this.tileBox = wide ? [cx + 0.25 * this.W - 105, pt + cy - 105, 210, 210] : null;       // (and the tile in front, which a drop keeps out of at rest)
      const lit = wp > 0.005 && wp < 0.995 ? front : -1;
      this.names.forEach(a => a.classList.toggle('is-front', +a.dataset.card === lit));
    }

    // ---- between the mission and the chapters: a drop of red ink falls in from above the window and blooms (live 3D,
    // ink3d.js), its cloud spreading out across the window while the section is held; the frame is the whole window
    // throughout, never scaled; then it is carried away, still spreading, and plays until its frame is wholly gone ----
    this.zoomBox = null;
    if (this.bloomer && sy > this.at.who - H) this.bloomer.prime();      // (its programs and noise are made while the page is on its way to it)
    if (this.zoomEl && this.at.zoom !== null && sy > this.at.zoom - H && sy < this.at.zoom + this.at.zoomH) {      // (while any of its frame is in the window: coming up, held, or going)
      const z0 = this.at.zoom, hold = Math.max(H, this.at.zoomH - H);
      const bp = Math.max(0, (sy - z0) / (hold + 0.4 * H));                     // its course, over the hold and a little more, and on past it as it goes (never held at its end)
      const pinTop = Math.min(Math.max(z0 - sy, 0), z0 + this.at.zoomH - H - sy);
      // the caption, near the end; and gone again as its frame is carried off, before it can pass under the bar (in a
      // narrow window it stands higher, and the bar's chapter name and the caption ran into each other there)
      const cap = smooth(clamp01((sy - z0 - 0.75 * hold) / (0.15 * hold))) * (1 - smooth(clamp01((-pinTop - 0.45 * H) / (0.2 * H))));
      const v = cap.toFixed(3);
      if (v !== this.zoomV) { this.zoomV = v; this.zoomEl.style.setProperty('--zc', v); }
      this.zoomBox = [0, pinTop, this.W, H];      // (the ink's frame: the whole window)
      if (this.bloomer) this.bloomer.update(bp, [clamp01(-pinTop / H), clamp01((H - pinTop) / H)]);      // (only what of the frame is in the window is drawn)
      this.bloomOn = true;
    } else if (this.bloomOn) {      // (its frame wholly out of the window: it stops, and lets go of what is quick to make again)
      this.bloomOn = false;
      if (this.bloomer) this.bloomer.idle();
    }

    // ---- the chapters: each title rises on the paper, its colour domes up with its words, and each device follows ----
    let topField = false, ink = false, inkFoot = false, colourTop = false, colourFoot = false, footKey = null, footWhole = false, colourBand = false, dark = false, bare = false, dfFoot = false, dfPale = false;
    for (const m of this.at.chapters) {
      // (only a chapter near the window keeps its hidden words and letters posed in depth, ready to come: posed
      // so, each is a layer of its own for the compositor, and hundreds of them across the site cost every frame)
      const near = m.top - sy < 1.6 * H && m.bot - sy > -0.5 * H;
      if (near !== m.near) {
        m.near = near; m.el.classList.toggle('near', near);
        if (near) for (const img of m.el.querySelectorAll('img')) if (!img.dataset.dec) { img.dataset.dec = '1'; img.loading = 'eager'; if (img.decode) img.decode().catch(() => {}); }      // (decoded a window ahead: never a hitch as it comes in)
      }
      if (m.title !== null) {
        const t = m.title - sy;
        if (t < 0.72 * H) { if (m.numeral && !m.numeral.classList.contains('is-in')) m.numeral.classList.add('is-in'); }      // (LAG: set only when it changes: never a class written every frame at rest)
        else if (t > H) { if (m.numeral && m.numeral.classList.contains('is-in')) m.numeral.classList.remove('is-in'); }
        // (each line of the title stands up once its words are clear above the notice, the next as it comes: never
        // rising under the notice's slip; back below the window, each is put back)
        for (const l of m.lines) {
          const lt = l.top - sy;
          if (!l.on && lt + 0.8 * l.h < H - 90) { l.on = true; l.el.classList.add('is-in'); }
          else if (l.on && lt > H) { l.on = false; l.el.classList.remove('is-in'); }
        }
      }
      for (const h of m.hang) {
        const t = h.top - sy;
        const hin = h.el.classList.contains('is-in');      // (LAG: set only when it changes: never a class written every frame at rest)
        if (t < 0.84 * H) { if (!hin) h.el.classList.add('is-in'); } else if (t > H && hin) h.el.classList.remove('is-in');
        const np = t < 1.4 * H && t > -1.2 * H;      // (only the paragraphs about to come are posed in depth)
        if (h.np !== np) { h.np = np; h.el.classList.toggle('near-p', np); }
      }
      if (m.field === null) continue;
      const ft = m.field - sy, fb = ft + m.fieldH, d = m.dome;
      if (ft <= -d && fb - d >= H) this.cover = true;                  // the colour fills the window
      if (ft < 70 && fb - d > 0) { colourTop = true; if (/\bc-(red|azure)\b/.test(m.el.className)) topField = true; }      // colour under the navigation, or under the foot: no paper veil there (NIGHT: and which, for the bar's ink through a change of hour)
      if (ft < H && fb - d > H - 90) colourFoot = true;
      if (ft < H && fb - 0.62 * d > H - 84) colourBand = true;      // (colour anywhere in the foot's veil band: a lifting dome still covers its corners, 0.62 of the dome above the field's foot)
      if (ft + 0.19 * d < H - 40 && fb - 0.81 * d > H - 40) { footKey = (m.el.className.match(/\bc-(red|amber|azure|ink)\b/) || [])[1] || footKey; footWhole = ft + 0.32 * d < H - 90 && fb - 0.9 * d > H; }      // (whole: the colour under all of the notice's slip, its domed edges included)
      if (m.id === 'join-us') {
        // (the dome's edge where the navigation's words are, near the window's sides, and where the notice is)
        ink = ft + 0.21 * d < 40 && fb - 0.79 * d > 40;
        inkFoot = ft + 0.19 * d < H - 40 && fb - 0.81 * d > H - 40;
      }
      const p = clamp01(-ft / Math.max(1, m.fieldH - H));             // how far through its pinned part
      m.read = p;
      const shown = ft < Math.min(0.3 * H, -0.4 * d) && fb > 0.85 * H;            // (its words show while its part of the window is pinned, and leave as it lets go)
      m.shown = shown;
      m.fb = fb;
      let k = -1;
      if (m.sn.length) { k = shown ? Math.min(m.sn.length - 1, Math.floor(p * m.sn.length * 1.04)) : ft >= Math.min(0.3 * H, -0.4 * d) ? -1 : m.sn.length; m.sn.forEach((s, i) => { s.classList.toggle('is-on', i === k); s.classList.toggle('is-past', i < k); }); }
      // Everyone's and Foundations' paragraphs: each chapter's world is made ready well before it is near and then told
      // how far its field has been read (it draws only when that changes); until it has drawn, or without WebGL2, the
      // paragraphs come one at a time, each in its share of the field
      if (m.part.length) {
        k = shown ? Math.min(m.part.length - 1, Math.floor(p * m.part.length)) : ft >= Math.min(0.3 * H, -0.4 * d) ? -1 : m.part.length;      // (before the field, waiting below; after it, gone above: never against the scroll)
        if (m.dive && ft < 6 * H && fb > -6 * H) m.dive.prewarm();      // (made ready within six windows of it; again after a release)
        else if (m.dive && m.dive.release && (ft > 7 * H || fb < -7 * H)) m.dive.release();      // (further off, a world lets go of its big buffers)
        if (m.dive && near && !m.dive.failed) {
          m.dive.update(p, fb);      // (and where the field's foot is in the window, px: Everyone's world fades its shadow as its ball leaves the top)
          // (as the field lets go, in step with the scroll: Everyone's words leave before they reach the navigation, and
          // in a narrow window each world's ball draws itself in before it passes under the bar; site.css --leave)
          const leave = Math.round(1000 * smooth(clamp01((H - fb) / (0.25 * H)))) / 1000;
          if (leave !== m.leave) { m.leave = leave; m.dive.pin.style.setProperty('--leave', leave); }
        }
        if (!(m.dive && m.dive.ready)) m.part.forEach((s, i) => { s.classList.toggle('is-on', i === k); s.classList.toggle('is-past', i < k); });
        if (m.dive && near && m.dive.dark > 0.5) dark = true;
        // (Foundations' world under the notice: the notice has no slip there, its words pale once the ball's dark is
        // under them; set on the notice itself, so the turn restyles nothing else)
        if (m.id === 'foundations' && m.dive && m.dive.ready && ft < H && fb > H - 84) { dfFoot = true; if (m.dive.darkFoot > 0.5) dfPale = true; }
        if (m.dive && m.dive.ready && ft < H && fb > H - 84) bare = true;      // (no veil over the window's foot while a world lies under it: nothing goes down under the notice there, and its ball is no colour to veil)
      }
      if (m.join) {      // (and they leave, upward, before the ink's arch lifts into the window; back down into place going up)
        const jout = ft < 0.4 * H && fb - d <= 1.3 * H;
        m.join.classList.toggle('is-in', ft < 0.4 * H && !jout);
        m.join.classList.toggle('is-out', jout);
      }
      // its index row: the count of the part being read, and the hairline filling as the colour is read
      if (k !== m.k) {
        m.k = k;
        if (m.count) m.count.textContent = String(Math.max(0, Math.min(m.sn.length - 1, k)) + 1).padStart(2, '0');
        m.marks.forEach((b, i) => b.classList.toggle('is-on', i === k));
      }
      if (m.fill && ft < H && fb > 0) { const q = Math.round(p * 1000) / 1000; if (q !== m.p) { m.p = q; m.fill.style.transform = 'scaleX(' + q + ')'; } }
    }
    // (inside Foundations' ball the window is its dark world: the navigation turns to it, as on the ink, and the notice
    // too, by site.css's in-world rule; the notice's colours on the root are left as the field set them, so the flip is
    // a class, never a change of the root's custom properties, which restyled the whole page in one frame)
    if (dark) ink = true;
    this.flag('in-world', dark);
    const note = this.dfNote || (this.dfNote = document.querySelector('.site-foot .note'));
    if (note) { this.flag('df-foot', note, dfFoot); this.flag('df-pale', note, dfPale || (dfFoot && dark)); }
    this.flag('on-ink', ink);
    this.flag('on-ink-foot', inkFoot);
    this.flag('top-field', topField && !dark);      // (NIGHT: Science's red or Foundations' azure under the bar: night.css turns its words with that ground)
    // (never while the page's own words are in the window: the screen showed them to its edges; nor while a block is held
    // still in the window, the hero's or the who's, whose words then pass under nothing)
    const holding = sy < 1.5 * H || (sy > this.at.who - 0.02 * H && sy < this.at.who + this.at.whoH - 0.98 * H);
    const free = !holding && sy < this.at.total - 0.9 * H;
    const zb = this.zoomBox, zt = !!zb && zb[1] < 100, zf = !!zb && zb[1] + zb[3] > H - 100;      // (a veil steps aside only where the ink itself reaches the bar or the notice)
    this.flag('veil-top', free && !colourTop && !zt && !(bl && bl.top));
    // (over a colour under the whole of the notice's band the foot's veil is that colour, so words going down under the
    // notice fade there as on the paper rather than being cut by its slip; while an edge crosses the band it steps
    // aside, keeping its last colour as it goes)
    const tint = !!footKey && footWhole, vc = tint ? 'var(--s-' + (footKey === 'ink' ? 'join' : footKey) + ')' : colourBand ? null : 'var(--gl-paper, rgb(239, 236, 229))';      // (NIGHT: Join's own field colour, --s-join, the ink by day and the paper at night: after Join's middle --s-ink is the day's ink again)
    if (vc && vc !== this.veilC) { this.veilC = vc; for (const v of this.veilEls || (this.veilEls = document.querySelectorAll('.veil-foot-el'))) v.style.setProperty('--veil-foot', vc); }      // (LAG: on the veil itself, never the root: a root custom property restyled the whole page)
    this.flag('veil-foot', free && (tint || !colourBand) && !zf && !bare && !(bl && bl.footVeil));
    this.flag('paper-foot', !colourFoot);                               // (the notice on a slip of the page's paper wherever paper is under it)
    if (this.bleed && this.bleed.foot) this.flag('bl-foot', this.bleed.foot, !!(bl && bl.foot));      // (BLEND: the liquid under the notice: no slip, its second line in whole ink; on the notice's copy, never the root)
    if (bl && bl.shown) this.cover = false;      // (BLEND: the liquid is laid over the page's own paper, so the page is drawn while it is in the window)
    const fk = footKey && footKey !== 'ink' && footWhole ? footKey + '!' : footKey;
    if (fk !== this.footKey) {                                          // (the slip under the notice is the colour under it: unseen, but it keeps the drops and words from under the notice; clear only while an edge crosses it)
      this.footKey = fk;
      for (const n of this.footNotes || (this.footNotes = document.querySelectorAll('.site-foot .note'))) {      // (LAG: on the notice's copy, which alone reads them, never the root: a root custom property restyled the whole page)
      const st = n.style;
      st.setProperty('--foot-bg', footKey === 'ink' ? 'var(--s-join)' : footKey ? (footWhole ? 'var(--s-' + footKey + ')' : 'transparent') : 'var(--gl-paper, rgb(239, 236, 229))');
      st.setProperty('--foot-fg', footKey === 'ink' ? 'var(--s-join-ink-n, var(--s-join-ink))' : footKey === 'red' || footKey === 'azure' ? 'var(--s-ink-fn, var(--s-ink-f, var(--s-ink)))' : 'var(--s-ink-n, var(--s-ink))');      // (NIGHT: on red and azure the words turn with that ground; the notice's own at a step, night.css --s-ink-n)
      st.setProperty('--foot-dim', footKey ? '100%' : '66%');
      }
    }
    this.flag('hero-on', sy < 1.7 * H || sy > this.at.total - 0.95 * H);      // (the bar's own wordmark steps aside while the page's 'worth' or the hero's name is under it: no test of a band, so it never pulses)
    this.layout(sy, dt, time);
    this.visuals(f, sy);
  }

  /** The layout's moving parts, this frame: each photograph and outline number at its own depth (in the flow, faster
   *  or slower than the words; in a pinned part, drifting as the part is read) with a slow sway of its own; the index
   *  rows and the photographs revealed as they come in; the headings running across, faster as the page is scrolled
   *  faster, the band's leaning with it. Transforms and classes only: every place was measured in measure(). */
  layout(sy, dt, time) {
    const H = this.H, still = this.still, sway = !still && !this.frozen;
    // the page's speed (px a second, smoothed), for the running headings
    const v = dt > 0 && this.lastSy !== null ? (sy - this.lastSy) / dt : 0;
    this.lastSy = sy;
    if (dt > 0) this.vel += (Math.max(-6000, Math.min(6000, v)) - this.vel) * (1 - Math.exp(-dt * 5));
    // where a part's box is in the window, before its own motion
    const winY = o => (o.pin ? Math.min(Math.max(o.pin[0] - sy, 0), o.pin[1] - sy - H) + o.y : o.y - sy);
    const depth = (o, y0) => {
      if (still) return 0;
      if (o.pin) { const span = o.pin[1] - o.pin[0] - H, mid = o.pin[0] + span / 2; return -Math.max(-span / 2, Math.min(span / 2, sy - mid)) * o.drift; }
      return (y0 + o.h / 2 - H / 2) * (o.speed - 1);
    };
    this.winY = winY;
    for (const n of this.nums) {
      const y0 = winY(n);
      if (y0 > 1.5 * H || y0 + n.h < -0.5 * H) continue;
      const t = depth(n, y0);
      if (t !== n.t) { n.t = t; n.el.style.transform = 'translate3d(0,' + t.toFixed(1) + 'px,0)'; }
    }
    for (const o of this.ixAt) {
      let inn;
      if (o.field) inn = o.field.shown && o.field.fb > H - 24;      // (in a colour: gone as soon as its part lets go, before it reaches the navigation)
      else if (o.hero) inn = !!this.flags['st-in'];
      else { const y = winY(o); inn = y < 0.9 * H ? true : y > H ? false : o.el.classList.contains('is-in'); }
      if (inn !== o.inn) { o.inn = inn; o.el.classList.toggle('is-in', inn); }
    }
    if (this.deckAt) { const y = winY(this.deckAt) - this.deckAt.y, on = y < 0.2 * H && y > -0.8 * H; if (on !== this.deckOn) { this.deckOn = on; this.deckN.classList.toggle('is-in', on); if (this.wheel) this.wheel.classList.toggle('is-in', on); } }
    // the running headings: a colour's while its words show, the band's while it is in the window
    const lean = still ? 0 : Math.max(-2.5, Math.min(2.5, this.vel * 0.0009));
    for (const m of this.mqs) {
      if (!m.track || !m.w) continue;
      let on;
      if (m.field) {
        on = m.field.shown && m.field.fb - m.field.dome > H - 90;      // (and gone before the paper rising under the colour reaches it)
        if (on !== m.on) { m.on = on; m.el.classList.toggle('is-on', on); }
      }
      else { const y = winY(m); on = y < H && y + m.h > 0; }
      if (!on) continue;
      if (sway) m.x += dt * 24 * (1 + Math.abs(this.vel) / 600) * m.dir;
      const x = ((m.x % m.w) + m.w) % m.w - m.w;
      m.track.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)' + (m.band ? ' skewX(' + (-m.dir * lean).toFixed(2) + 'deg)' : '');
    }
  }

  /** The wordmark across the measure: its size set so that THINKING MACHINES (one line; on a phone each word a line)
   *  runs from the left edge to the right. On resize only. */
  fitWordmark() {
    const wm = this.wordmark;
    if (!wm || !this.letters) return;
    const gut = parseFloat(getComputedStyle(this.el).getPropertyValue('--gut')) || 56, narrow = innerWidth <= 760;
    wm.style.fontSize = '100px';
    const lines = [...wm.querySelectorAll('.wm-line')].map(l => { const c = l.querySelectorAll('.ch'); return [c[0], c[c.length - 1]]; }).filter(l => l[0]);
    if (!lines.length) return;
    const span = (a, b) => b.offsetLeft + b.offsetWidth - a.offsetLeft;
    const stacked = lines.length > 1 && lines[1][0].offsetTop - lines[0][0].offsetTop > 20;      // (on a phone each word a line; from about 560 px wide the name keeps to one)
    const w = stacked ? Math.max(...lines.map(([a, b]) => span(a, b))) : span(lines[0][0], lines[lines.length - 1][1]);
    let size = 100 * (innerWidth - 2 * gut) / Math.max(1, w - 4);      // (less the last letter's tracking, 0.04 em)
    const H = this.H || innerHeight;
    if (narrow) size = Math.min(size, 0.15 * H);      // (in a narrow window never so tall that it runs into the row and the statement)
    else {      // (in a wide window it runs edge to edge unless the window is so short that the row and the statement could not stand whole under it: then it is only as tall as leaves them room)
      // (the name's box at the trial 100 px gives its height per px of type; under it come 1.5% of the window, the row's 58 px, the statement, and 6% of the window left clear at the foot)
      const st = (this.statement && this.statement.offsetHeight) || 0.2 * H, per = Math.max(1, wm.offsetHeight / 100);
      size = Math.min(size, Math.max(56, (0.805 * H - 58 - st) / per));
    }
    wm.style.fontSize = size.toFixed(2) + 'px';
    this.el.style.setProperty('--wm-b', (wm.offsetTop + wm.offsetHeight).toFixed(1) + 'px');      // (and the row and the statement stand under where it ends, in any window: site.css. The name's words never lie over them.)
  }

  /** Each chapter's title as large as its widest line lets it be (in whatever face is set: measured, never assumed),
   *  and no taller than a share of the window. A line set flush right takes the whole measure; one set in from the
   *  left keeps its indent, which does not grow with the type. */
  fitTitles() {
    const H = this.H || innerHeight;
    for (const caps of this.el.querySelectorAll('.s-chapter .title .caps')) {
      caps.style.fontSize = '100px';
      const lines = [...caps.querySelectorAll('.cl')], avail = caps.clientWidth;
      if (!lines.length || !avail) continue;
      let f = 0.17 * innerWidth;
      for (const cl of lines) {
        const l = cl.firstElementChild || cl;      // (the line's words, not its mask: the mask is padded past them so no glyph's overhang is cut)
        const w = l.offsetWidth, right = l.offsetLeft + w, indent = Math.abs(right - avail) < 1.5 ? 0 : l.offsetLeft;
        if (w > 0) f = Math.min(f, 100 * (avail - indent) / w * 0.98);
      }
      f = Math.max(40, Math.min(f, (0.66 * H - 80) / (lines.length * 0.94)));
      caps.style.fontSize = f.toFixed(1) + 'px';
    }
  }

  /** A line of the page's words, `pc` percent of its mask's height up (−) or down (+). */
  move(m, pc) {
    const v = Math.round(pc * 100) / 100;
    if (m.at === v) return;
    m.at = v;
    m.move.style.transform = v ? 'translate3d(0,' + v + '%,0)' : 'none';
    m.move.style.setProperty('--ho-q', Math.min(1, Math.abs(v) / 112).toFixed(3));      // (NIGHT: how far out of its mask; night.css fades it as it goes)
  }

  /** The copy of the page's words laid exactly over the page as the camera sees it right now. */
  place() {
    const to = this.lab.pageToScreen;
    if (!to) return;
    const o = to(0, 0), ox = o.x, oy = o.y, a = to(PAGE[0], 0), ax = a.x, ay = a.y, b = to(0, PAGE[1]);
    const flat = [(ax - ox) / PAGE[0], (ay - oy) / PAGE[0], (b.x - ox) / PAGE[1], (b.y - oy) / PAGE[1], ox, oy];
    // the face is not quite flat: once a visit, rays onto it give the page's true place, kept as a correction to the
    // flat one (which then follows the camera's breath and glance from frame to frame)
    if (!this.corr) {
      const pts = this.lab.pageRay && this.lab.pageRay(), fit = pts && fitAffine(pts);
      this.corr = fit ? compose(fit, invert(flat)) : [1, 0, 0, 1, 0, 0];
    }
    this.handoff.style.transform = 'matrix(' + compose(this.corr, flat).map(v => v.toFixed(5)).join(',') + ')';
  }

  /** Read the colour the screen gives its ink (bloom, tone and all), so the copy is set in exactly that colour. */
  sample(renderer) {
    this.wantSample = false;
    this.sampled = true;
    const to = this.lab.pageToScreen, size = this.lab.size;
    if (!to || !this.handoff || !size.w) return;
    const gl = renderer.getContext(), N = 6, px = new Uint8Array(N * N * 4), sx = gl.drawingBufferWidth / size.w, sy = gl.drawingBufferHeight / size.h;
    const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    let mean = null;
    const night = this.root.classList.contains('night') && (this.root.classList.contains('night-in') || this.root.classList.contains('night-wipe'));      // (NIGHT: under the night's dome the type is pale)
    for (const [u, v] of STEMS) {
      const at = to(u, v), x = Math.round(at.x * sx) - N / 2, y = Math.round(gl.drawingBufferHeight - at.y * sy) - N / 2;
      if (x < 0 || y < 0 || x + N > gl.drawingBufferWidth || y + N > gl.drawingBufferHeight) continue;
      gl.readPixels(x, y, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const all = [];
      for (let i = 0; i < N * N; i++) all.push([px[4 * i], px[4 * i + 1], px[4 * i + 2]]);
      all.sort((p, q) => lum(p) - lum(q));
      const half = night ? all.slice(Math.floor(all.length / 2)) : all.slice(0, Math.ceil(all.length / 2)), m = [0, 1, 2].map(j => Math.round(half.reduce((t, c) => t + c[j], 0) / half.length));
      this.inkRead = m;
      // (only a dark, colourless reading is the type: a pale one is paper and a coloured one is ink; at night, a pale one)
      if ((night ? lum(m) > 180 : lum(m) < 60) && Math.max(...m) - Math.min(...m) < 18) { mean = m; break; }
    }
    if (!mean) { this.sampled = (this.tries = (this.tries || 0) + 1) >= 8; return; }      // (read again next frame, up to eight times a lap)
    this.handoff.style.setProperty(night ? '--ho-ink-night' : '--ho-ink', 'rgb(' + mean.join(',') + ')');
    if (night) return;      // (NIGHT: the night paper is night.css's own)
    // and the paper's own colour, by the words (the palest of a few pixels between the ascenders' stems, in the window
    // when they are), for the slips and the veils over the site's edges
    let best = null;
    for (const [u, v] of PAPER_AT) {
      const P = this.lab.pageToScreen(u, v), qx = Math.round(P.x * gl.drawingBufferWidth / size.w) - N / 2, qy = Math.round(gl.drawingBufferHeight - P.y * gl.drawingBufferHeight / size.h) - N / 2;
      if (qx < 0 || qy < 0 || qx + N > gl.drawingBufferWidth || qy + N > gl.drawingBufferHeight) continue;
      gl.readPixels(qx, qy, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < N * N; i++) { const c = [px[4 * i], px[4 * i + 1], px[4 * i + 2]]; if (!best || lum(c) > lum(best)) best = c; }
    }
    if (best && lum(best) > 180) this.root.style.setProperty('--gl-paper', 'rgb(' + best.join(',') + ')');
  }

  /** The chapter the reader is in, for the bar, the menu's ring and the rail: 0 = the tagline (the room), 1 to 6 the
   *  site's chapters, continuous between them; on the way out the ring winds back to the room. */
  chaptersAt(f, sy) {
    const story = this.story;
    let cf, ch;
    if (f < 1) { cf = Math.max(0, f); ch = f > 0.97 ? 1 : 0; }
    else if (f <= 2) {
      const at = sy + 0.5 * this.H, s = this.at.starts;
      let i = 0;
      while (i + 1 < s.length && s[i + 1].top <= at) i++;
      ch = s[i].k;
      let j = i + 1;
      while (j < s.length && s[j].k === ch) j++;
      const next = j < s.length ? s[j].top : this.at.total, from = s.findIndex(x => x.k === ch);
      cf = ch >= 6 ? 6 : ch + clamp01((at - s[from].top) / Math.max(1, next - s[from].top));
    } else if (f < 3) { cf = 6 * (3 - f); ch = story.fe > 0.5 ? 6 : 0; }
    else { cf = f - 3; ch = 0; }
    story.chapterF = cf;
    story.chapter = ch;
    story.progress = cf / 6;
    if (ch !== this.ch) {
      this.ch = ch;
      this.ticks.forEach((t, i) => { if (i === ch) t.setAttribute('aria-current', 'step'); else t.removeAttribute('aria-current'); });
    }
  }

  /** A class on the page (or on `el`), changed only when it changes. */
  flag(name, el, on) {
    if (on === undefined) { on = el; el = this.root; }
    if (this.flags[name] === on) return;
    this.flags[name] = on;
    if (el) el.classList.toggle(name === 'wm-in' || name === 'st-in' ? 'is-in' : name, on);
  }

  /** Out of the site (in the room, or on the way out): every reveal is put back for the next lap. */
  reset() {
    this.el.querySelectorAll('.is-in, .is-on, .is-past, .is-front, .is-out').forEach(e => e.classList.remove('is-in', 'is-on', 'is-past', 'is-front', 'is-out'));
    this.flags['wm-in'] = this.flags['st-in'] = false;
    this.soakAt = this.soakLines.map(() => -1);
    for (const o of this.ixAt || []) o.inn = false;
    for (const m of this.mqs) m.on = false;
    for (const m of this.at ? this.at.chapters : []) { m.k = -2; m.shown = false; }
    this.deckOn = false;
    this.footKey = undefined;
    this.zoomV = null;
    this.whT = undefined;
    this.wmV = undefined;
    this.spV = undefined;
    for (const m of this.at ? this.at.chapters : []) { m.near = false; m.el.classList.remove('near'); for (const l of m.lines || []) l.on = false; }
  }

  covered() { return this.cover; }

  /** The pointer eased (so the depth it gives drifts, never snaps), and handed to site.css as --mx and --my. */
  pointerStep(dt) {
    const p = this.pm, k = this.still ? 0 : 1 - Math.exp(-dt * 3.5);
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
    const mx = p.x.toFixed(3), my = p.y.toFixed(3);
    if (mx !== this.mxs || my !== this.mys) { this.mxs = mx; this.mys = my; for (const e of this.mxEls || (this.mxEls = document.querySelectorAll(MX_READERS))) { e.style.setProperty('--mx', mx); e.style.setProperty('--my', my); } }      // (LAG: on the few that read them, never the root: a root custom property restyled the whole page on every move)
  }

  /** What the visuals (visuals.js) need this frame, as `this.visual`: whether the site is on, where the reader is,
   *  the ground under the middle of the window ('paper', 'red', 'amber', 'azure' or 'ink'), the colour of the next
   *  chapter below it (or null), and the words' boxes in the window, [x, y, w, h] in CSS pixels. */
  visuals(f, sy) {
    const H = this.H, rects = [];
    let ground = 'paper', next = null;
    for (const m of this.at.chapters) {
      if (m.field === null) continue;
      const key = (m.el.className.match(/\bc-(red|amber|azure|ink)\b/) || [])[1];
      const ft = m.field - sy, fb = ft + m.fieldH;
      if (ft < H / 2 && fb - m.dome > H / 2) ground = key;
      if (!next && ft > H / 2 && key) next = key;
    }
    for (const b of this.at.blocks) {
      let y;
      if (b.stick) { const s = b.stick, tt = s.tt - sy; y = Math.min(Math.max(tt + s.nat, s.top), tt + s.hT - s.hC) + b.y; }
      else y = b.pin ? Math.min(Math.max(b.pin[0] - sy, 0), b.pin[1] - sy - H) + b.y : b.y - sy;
      if (y + b.h > 0 && y < H) rects.push(b.stick ? [b.x, y, b.w, b.h, 1] : b.photo ? [b.x, y, b.w, b.h, 2] : [b.x, y, b.w, b.h]);
    }
    if (this.deckBox) rects.push(this.deckBox);              // (the who section's wheel: its words)
    if (this.tileBox) rects.push([...this.tileBox, 3]);      // (its tile in front: not words, but a drop keeps out of it at rest)
    if (this.zoomBox) rects.push([...this.zoomBox, 3]);      // (and the photograph coming up)
    // the chapters' own places for their drops, where they are in the window, with how far each chapter has been read
    // (off: in a chapter drawn as a world of its own, whose own ball stands in for them)
    const slots = [], world = s => !!(s.field && s.field.dive && !s.field.dive.failed);
    for (const s of this.slots || []) {
      const y = this.winY ? this.winY(s) : s.y - sy;
      if (y > 1.6 * H || y + s.h < -0.6 * H) continue;
      const p = s.field ? (s.field.read || 0) : clamp01(1 - (y + s.h / 2) / H);
      slots.push({ x: s.x, y, w: s.w, h: s.h, form: s.form, p, off: world(s) });
    }
    // and the page's own balls leave, in step with the scroll, as the first of those worlds comes up into the window,
    // and come back as the last one goes (away: 0 to 1)
    let lo = Infinity, hi = -Infinity;
    for (const m of this.at.chapters) if (m.dive && !m.dive.failed) { lo = Math.min(lo, m.field); hi = Math.max(hi, m.field + m.fieldH); }
    const away = lo < hi ? smooth(clamp01((sy + H - lo) / (0.8 * H))) * (1 - smooth(clamp01((sy + H - hi) / (0.8 * H)))) : 0;
    this.visual = { active: this.active, f, sy, W: this.W, H, ground, next, rects, slots, away, still: this.still, total: this.at.total };
  }
}
