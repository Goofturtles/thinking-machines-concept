// Pages without live ink, for graphics cards that cannot run the fluid. Same calls as InkPages (see ink.js),
// so the scene does not care which one it has: each page is a plain picture of paper and type, and the first
// page of each machine also shows the ink it has in the still.

import * as THREE from '../vendor/three187/build/three.module.js';

export class StaticPages {
  /** These pages are single pictures, type and all (InkPages keeps the type apart, in alpha). */
  get layered() { return false; }

  /**
   * @param pages     [{ type: THREE.Texture, lines }] one per machine, the page each starts on
   * @param size      [width, height] of a page in pixels
   * @param paper     paper colour (css)
   * @param finished  urls of each machine's first page with its ink already in it
   */
  constructor(pages, size, paper, finished) {
    this.paper = paper;
    this.finished = [];
    this.shown = pages.map(p => p.type);
    this.lit = pages.map(() => false);
    this.first = pages.map(p => p.type);
    this.canvases = pages.map(() => Object.assign(document.createElement('canvas'), { width: size[0], height: size[1] }));
    this.textures = this.canvases.map(c => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    });
    pages.forEach((p, i) => this.draw(i));
    finished.forEach((url, i) => {
      const im = new Image();
      im.onload = () => { this.finished[i] = im; this.draw(i); };
      im.src = url;
    });
  }

  draw(i) {
    const c = this.canvases[i], g = c.getContext('2d'), type = this.shown[i];
    g.fillStyle = this.paper;
    g.fillRect(0, 0, c.width, c.height);
    if (this.lit[i]) {
      if (type === this.first[i] && this.finished[i]) g.drawImage(this.finished[i], 0, 0, c.width, c.height);
      else g.drawImage(type.image, 0, 0, c.width, c.height);
    }
    this.textures[i].needsUpdate = true;
  }

  setPage(i, page) { this.shown[i] = page.type; this.draw(i); }
  write(i) { this.lit[i] = true; this.draw(i); }
  blank(i) { this.lit[i] = false; this.draw(i); }
  clear() { this.lit.fill(false); this.canvases.forEach((c, i) => this.draw(i)); }
  writeAll() { this.canvases.forEach((c, i) => this.write(i)); }
  update() {}
  pointer() {}
  drop() {}
  dropAt() {}
  swirl() {}
  slosh() {}
  setIdle() {}
  setDropZone() {}
  setInk() {}
  setCover() {}
  setCoverShift() {}
  setDetail() {}
  flush() {}
  setColour() {}
  setThrift() {}
  dispose() { this.textures.forEach(t => t.dispose()); }
}
