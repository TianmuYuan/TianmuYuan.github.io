// The textbook lattice model of freezing. Each site is water or ice, neighbours like to match,
// and cold favours ice. The lattice is a honeycomb, as ice looks from above.
class Ice extends Stage {
  constructor(el, set, say) {
    super(el, say);
    this.beat = 30;
    this.set = Object.assign({ cold: 0.08, seed: 1, radii: null, pitch: 7 }, set);
    this.measure();
  }
  fit() {
    const a = this.set.pitch,
      sea = 16,
      nx = 2 * Math.round(this.w / (a * 0.8660254) / 2),
      ny = Math.max(12, Math.floor((this.h - sea) / (1.5 * a)));
    this.a = this.w / (nx * 0.8660254);
    this.top = this.h - sea - ny * 1.5 * this.a;
    if (nx !== this.nx || ny !== this.ny) {
      this.nx = nx;
      this.ny = ny;
      this.begin();
    } else this.run();
  }
  at(x, y) {
    return [(x + 0.5) * 0.8660254, (y + 0.5) * 1.5 + ((x + y) & 1 ? -0.25 : 0.25)];
  }
  begin() {
    const { nx, ny } = this,
      n = nx * ny,
      r = (this.r = this.rng(this.set.seed)),
      wide = nx * 0.8660254;
    // as many seeds as fit, small to large
    let radii = this.set.radii || [2.4, 3.3, 4.3, 5.4, 6.6, 7.9, 9.3];
    const room = (R) => 2 * R + 7.5;
    if (!this.set.radii)
      for (const less of [radii, [2.6, 3.9, 5.4, 7.2, 9.2], [3, 5.2, 7.8], [3, 7]]) {
        radii = less;
        if (less.reduce((s, R) => s + room(R), 0) <= wide) break;
      }
    const spare = (wide - radii.reduce((s, R) => s + room(R), 0)) / radii.length;
    let from = 0;
    this.seeds = radii.map((R) => {
      const w = room(R) + spare,
        c = from + w / 2;
      from += w;
      return { R, c, lo: from - w, hi: from, sizes: [], end: 0 };
    });
    this.s = new Uint8Array(n);
    this.u = new Float32Array(n);
    this.mine = new Uint8Array(n);
    this.phase = Uint8Array.from({ length: n }, () => r() * 256);
    this.lane = Uint8Array.from({ length: nx }, (_, x) =>
      Math.max(
        0,
        this.seeds.findIndex((q) => (x + 0.5) * 0.8660254 < q.hi + 1e-6),
      ),
    );
    this.seedMap = new Int8Array(n).fill(-1);
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const [X, Y] = this.at(x, y),
          dy = ny * 1.5 - Y;
        this.seeds.forEach((q, k) => {
          const dx = X - q.c;
          if (dx * dx + dy * dy <= q.R * q.R) this.seedMap[y * nx + x] = k;
        });
      }
    for (let k = 0; k < 24; k++) {
      this.hold();
      this.sweep();
    }
    this.hold();
    for (let i = 0; i < n; i++) {
      this.u[i] = this.s[i];
      this.mine[i] = this.seedMap[i] >= 0 ? 1 : 0;
    }
    this.time = 0;
    this.clock = 0;
    this.debt = 0;
    this.delay = 1.1;
    this.rest = 0;
    this.finished = false;
    this.sizes();
    this.tell();
    if (this.paused) {
      while (!this.finished && this.time < 6000) this.advance();
      for (let i = 0; i < n; i++) this.u[i] = this.s[i];
      this.tell();
    }
    this.run();
  }
  cool(h) {
    this.set.cold = h;
    this.begin();
  }
  again() {
    this.set.seed = 1 + Math.floor(Math.random() * 1e9);
    this.begin();
  }
  hold() {
    for (let i = 0; i < this.s.length; i++) if (this.seedMap[i] >= 0) this.s[i] = 1;
  }
  sweep() {
    const { nx, ny, s, r } = this,
      T = 0.8,
      h = this.set.cold,
      P = [-3, -2, -1, 0, 1, 2, 3].map((k) => 1 / (1 + Math.exp((-2 * (k + h)) / T)));
    for (let c = 0; c < 2; c++)
      for (let y = 0; y < ny; y++)
        for (let x = (y + c) & 1; x < nx; x += 2) {
          const i = y * nx + x,
            v = (x + y) & 1 ? y - 1 : y + 1;
          let k = (x ? (s[i - 1] ? 1 : -1) : 0) + (x < nx - 1 ? (s[i + 1] ? 1 : -1) : 0);
          if (v < 0) k -= 1;
          else if (v < ny) k += s[v * nx + x] ? 1 : -1;
          s[i] = r() < P[k + 3] ? 1 : 0;
          if (!s[i]) this.mine[i] = 0;
        }
  }
  // for each seed, the largest piece of ice in its own stretch of the surface
  sizes() {
    const { nx, ny, s } = this,
      m = this.seeds.length,
      seen = new Uint8Array(nx * ny),
      st = new Int32Array(nx * ny),
      best = new Array(m).fill(0),
      here = new Int32Array(m);
    for (let i = 0; i < s.length; i++) {
      if (!s[i] || seen[i]) continue;
      let top = 0;
      st[top++] = i;
      seen[i] = 1;
      here.fill(0);
      while (top) {
        const j = st[--top],
          x = j % nx,
          y = (j - x) / nx,
          v = (x + y) & 1 ? y - 1 : y + 1;
        here[this.lane[x]]++;
        for (const o of [x ? j - 1 : -1, x < nx - 1 ? j + 1 : -1, v >= 0 && v < ny ? v * nx + x : -1])
          if (o >= 0 && s[o] && !seen[o]) {
            seen[o] = 1;
            st[top++] = o;
          }
      }
      for (let k = 0; k < m; k++) if (here[k] > best[k]) best[k] = here[k];
    }
    this.seeds.forEach((q, k) => {
      if (q.end) return;
      const n = best[k];
      q.sizes.push([this.time, n]);
      if (q.sizes.length === 1) {
        q.start = n;
        return;
      }
      if (n < Math.max(6, 0.2 * q.start)) q.end = -1;
      else if (n > 2 * q.start + 60) q.end = 1;
    });
    if (this.seeds.every((q) => q.end)) this.finished = true;
  }
  advance() {
    for (let k = 0; k < 4; k++) this.sweep();
    this.time += 4;
    this.sizes();
  }
  tell() {
    const grew = this.seeds.filter((q) => q.end > 0);
    this.say({
      seeds: this.seeds.map((q) => ({ sizes: q.sizes.slice(), end: q.end })),
      grew: grew.length,
      all: this.seeds.length,
      least: grew.length ? Math.min(...grew.map((q) => q.start)) : 0,
      done: this.finished,
      time: this.time,
    });
  }
  busy() {
    return true;
  }
  frame(dt) {
    if (!this.s) return;
    this.clock += dt;
    if (this.delay > 0) this.delay -= dt;
    else if (dt) {
      this.debt += dt * 90;
      if (!this.finished) {
        let news = false;
        while (this.debt >= 4 && !this.finished) {
          this.debt -= 4;
          this.advance();
          news = news || this.time % 12 === 0;
        }
        if (news || this.finished) this.tell();
      } else {
        let ice = 0;
        for (let i = 0; i < this.s.length; i++) ice += this.s[i];
        while (this.debt >= 1) {
          this.debt -= 1;
          if (ice < 0.55 * this.s.length) this.sweep();
        }
        this.rest = (this.rest || 0) + dt;
        if (this.set.loop && this.rest > 9) {
          this.set.seed++;
          this.begin();
        }
      }
    }
    this.paint(dt);
  }
  paint(dt) {
    const g = this.el.getContext('2d'),
      { nx, ny, s, u, w, h, dpr, a, top, phase, mine } = this,
      n = nx * ny,
      ease = dt ? 1 - Math.exp(-dt / 0.13) : 0;
    if (!Ice.wave) Ice.wave = Float32Array.from({ length: 256 }, (_, k) => Math.sin((k * Math.PI) / 128));
    const W = Ice.wave,
      t = Math.floor(this.clock * 215),
      X = this.X || (this.X = []),
      Y = this.Y || (this.Y = []);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = '#0a2d45';
    g.fillRect(0, 0, w, h);
    // where every molecule is now: loose in water, on its site in ice
    for (let y = 0, i = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        u[i] += (s[i] - u[i]) * ease;
        const px = (x + 0.5) * 0.8660254,
          py = (y + 0.5) * 1.5 + ((x + y) & 1 ? -0.25 : 0.25),
          f = phase[i],
          loose = 0.42 * (1 - u[i]);
        X[i] = (px + loose * W[(t + f) & 255]) * a;
        Y[i] = top + (py + loose * W[(((t * 205) >> 8) + f * 7) & 255]) * a;
      }
    g.lineWidth = 0.27 * a;
    g.lineCap = 'butt';
    const bonds = (color, alpha, from, to, own) => {
      g.strokeStyle = color;
      g.globalAlpha = alpha;
      g.beginPath();
      for (let y = 0, i = 0; y < ny; y++)
        for (let x = 0; x < nx; x++, i++) {
          if (u[i] < from) continue;
          if (x < nx - 1) {
            const v = Math.min(u[i], u[i + 1]);
            if (v >= from && v < to && (mine[i] & mine[i + 1]) === own) {
              g.moveTo(X[i], Y[i]);
              g.lineTo(X[i + 1], Y[i + 1]);
            }
          }
          if (((x + y) & 1) === 0 && y < ny - 1) {
            const j = i + nx,
              v = Math.min(u[i], u[j]);
            if (v >= from && v < to && (mine[i] & mine[j]) === own) {
              g.moveTo(X[i], Y[i]);
              g.lineTo(X[j], Y[j]);
            }
          }
        }
      g.stroke();
      g.globalAlpha = 1;
    };
    // a round dot made of two small rectangles, far quicker to draw than thousands of circles
    const dots = (color, r, ice, own) => {
      const c = 0.56 * r;
      g.fillStyle = color;
      for (let i = 0; i < n; i++)
        if (u[i] >= 0.5 === ice && (!ice || mine[i] === own)) {
          g.fillRect(X[i] - r, Y[i] - c, 2 * r, 2 * c);
          g.fillRect(X[i] - c, Y[i] - r, 2 * c, 2 * r);
        }
    };
    dots('#4f95bd', 0.25 * a, false, 0);
    bonds('#e4f4ff', 0.3, 0.25, 0.5, 0);
    bonds('#e4f4ff', 0.6, 0.5, 0.75, 0);
    bonds('#e4f4ff', 1, 0.75, 2, 0);
    dots('#ffffff', 0.29 * a, true, 0);
    bonds('#ffa35c', 1, 0.25, 2, 1);
    dots('#ffa35c', 0.29 * a, true, 1);
    g.fillStyle = '#05192a';
    g.fillRect(0, h - 16, w, 16);
    g.fillStyle = '#31536b';
    g.beginPath();
    for (let x = 8; x < w + 8; x += 16) {
      g.moveTo(x + 7, h - 8);
      g.arc(x, h - 8, 7, 0, 6.2832);
    }
    g.fill();
  }
}
