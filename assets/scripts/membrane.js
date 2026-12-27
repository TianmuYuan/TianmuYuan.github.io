// The model membrane: gas that flows through a polymer with flakes. Flow holds the physics, and Membrane draws it.

// Particles hopping on a square lattice, nx by ny, that repeats top to bottom. Mean-field hopping
// with site exclusion gives J(i to j) = w (rho_i - rho_j), so the steady state is a linear problem.
// Density is 1 on one side and 0 on the other. open[i] is 1 where a particle can be.
class Flow extends Stage {
  reach(open, left) {
    const { nx, ny } = this,
      n = nx * ny,
      seen = new Uint8Array(n),
      st = new Int32Array(n),
      x0 = left ? 0 : nx - 1;
    let s = 0;
    for (let y = 0; y < ny; y++) {
      const i = x0 * ny + y;
      if (open[i]) {
        seen[i] = 1;
        st[s++] = i;
      }
    }
    while (s) {
      const i = st[--s],
        x = (i / ny) | 0,
        y = i - x * ny,
        nb = [
          x > 0 ? i - ny : -1,
          x < nx - 1 ? i + ny : -1,
          x * ny + ((y + 1) % ny),
          x * ny + ((y + ny - 1) % ny),
        ];
      for (const j of nb)
        if (j >= 0 && !seen[j] && open[j]) {
          seen[j] = 1;
          st[s++] = j;
        }
    }
    return seen;
  }
  solve(open) {
    // banded Cholesky, half bandwidth ny
    const { nx, ny } = this,
      n = nx * ny,
      b = ny,
      w = b + 1,
      L = this.reach(open, true),
      R = this.reach(open, false),
      on = new Uint8Array(n),
      rho = new Float64Array(n);
    let any = false;
    for (let i = 0; i < n; i++) {
      on[i] = L[i] & R[i];
      if (on[i]) any = true;
    }
    if (!any) return { rho, on, L, Q: 0 };
    const A = new Float64Array(n * w);
    for (let i = 0; i < n; i++) {
      const d = i * w + b;
      if (!on[i]) {
        A[d] = 1;
        continue;
      }
      const x = (i / ny) | 0,
        y = i - x * ny,
        up = x * ny + ((y + 1) % ny),
        dn = x * ny + ((y + ny - 1) % ny);
      let deg = 0;
      if (x === 0) {
        deg++;
        rho[i] = 1;
      } else if (on[i - ny]) {
        deg++;
        A[d - ny] -= 1;
      }
      if (x === nx - 1 || on[i + ny]) deg++;
      if (on[up]) {
        deg++;
        if (up < i) A[d + up - i] -= 1;
      }
      if (on[dn]) {
        deg++;
        if (dn < i) A[d + dn - i] -= 1;
      }
      A[d] = deg;
    }
    for (let i = 0; i < n; i++) {
      const ri = i * w + b - i,
        j0 = i > b ? i - b : 0;
      for (let j = j0; j <= i; j++) {
        const rj = j * w + b - j;
        let k = j - b > j0 ? j - b : j0,
          s = A[ri + j];
        for (; k < j; k++) s -= A[ri + k] * A[rj + k];
        A[ri + j] = j < i ? s / A[rj + j] : Math.sqrt(s);
      }
    }
    for (let i = 0; i < n; i++) {
      const ri = i * w + b - i;
      let s = rho[i];
      for (let k = i > b ? i - b : 0; k < i; k++) s -= A[ri + k] * rho[k];
      rho[i] = s / A[ri + i];
    }
    for (let i = n - 1; i >= 0; i--) {
      rho[i] /= A[i * w + b];
      const v = rho[i],
        ri = i * w + b - i;
      for (let k = i > b ? i - b : 0; k < i; k++) rho[k] -= A[ri + k] * v;
    }
    let Q = 0;
    for (let i = n - ny; i < n; i++) if (on[i]) Q += rho[i];
    return { rho, on, L, Q };
  }
  // where a particle goes next from each site: right, left, down or up. dir -1 turns every flow round
  route(s, dir) {
    const { nx, ny } = this,
      n = nx * ny,
      r = dir < 0 ? s.rho.map((v, i) => (s.on[i] ? 1 - v : 0)) : s.rho;
    const to = new Int32Array(n * 4).fill(-1),
      cum = new Float64Array(n * 4),
      thru = new Float64Array(n),
      last = dir < 0 ? 0 : nx - 1,
      first = nx - 1 - last;
    for (let i = 0; i < n; i++) {
      if (!s.on[i]) continue;
      const x = (i / ny) | 0,
        y = i - x * ny,
        nb = [
          x < nx - 1 ? i + ny : -1,
          x > 0 ? i - ny : -1,
          x * ny + ((y + 1) % ny),
          x * ny + ((y + ny - 1) % ny),
        ];
      let c = 0;
      if (x === last) nb[dir < 0 ? 1 : 0] = -2;
      for (let k = 0; k < 4; k++) {
        const j = nb[k];
        let f = 0;
        if (j === -2) f = r[i];
        else if (j >= 0 && s.on[j]) f = Math.max(0, r[i] - r[j]);
        c += f;
        to[i * 4 + k] = j;
        cum[i * 4 + k] = c;
      }
      thru[i] = c;
    }
    const inlet = new Float64Array(ny);
    let acc = 0;
    for (let y = 0; y < ny; y++) {
      const i = first * ny + y;
      if (s.on[i]) acc += 1 - r[i];
      inlet[y] = acc;
    }
    this.path = { to, cum, thru, inlet, acc, first };
  }
  scatter(count) {
    const { thru } = this.path,
      n = thru.length,
      total = new Float64Array(n);
    let t = 0;
    for (let i = 0; i < n; i++) {
      t += thru[i];
      total[i] = t;
    }
    this.dots = Array.from({ length: t > 0 ? count : 0 }, () => {
      const v = Math.random() * t;
      let lo = 0,
        hi = n - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (total[m] < v) lo = m + 1;
        else hi = m;
      }
      return { at: lo, tail: [], t: Math.random() };
    });
    for (const d of this.dots)
      for (let k = 0; k < 5; k++) {
        const j = this.next(d.at);
        if (j < 0) break;
        d.tail.push(d.at);
        d.at = j;
      }
  }
  next(i) {
    const { to, cum } = this.path,
      v = Math.random() * cum[i * 4 + 3];
    for (let k = 0; k < 4; k++) if (v < cum[i * 4 + k]) return to[i * 4 + k];
    return -2;
  }
  enter() {
    const { inlet, acc, first } = this.path,
      v = Math.random() * acc;
    let y = 0;
    while (y < this.ny - 1 && inlet[y] <= v) y++;
    return first * this.ny + y;
  }
  // sites drawn as discs, in batches of equal strength
  discs(g, color, pick, size) {
    const { ny, p, q, x0 } = this,
      r = Math.min(p, q) * size,
      sets = Array.from({ length: 13 }, () => []),
      n = this.nx * ny;
    for (let i = 0; i < n; i++) {
      const a = pick(i);
      if (a > 0) sets[Math.max(1, Math.round(a * 12))].push(i);
    }
    g.fillStyle = color;
    sets.forEach((s, k) => {
      if (!s.length) return;
      g.globalAlpha = k / 12;
      g.beginPath();
      for (const i of s) {
        const x = (i / ny) | 0,
          X = x0 + (x + 0.5) * p,
          Y = (i - x * ny + 0.5) * q;
        g.moveTo(X + r, Y);
        g.arc(X, Y, r, 0, 6.2832);
      }
      g.fill();
    });
    g.globalAlpha = 1;
  }
  busy() {
    return !!(this.dots && this.dots.length);
  }
  frame(dt) {
    if (!this.back || !this.path) return;
    const g = this.el.getContext('2d'),
      { ny, p, q, x0, dpr } = this,
      r = Math.min(p, q);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(this.back, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = this.mark || '#ffffff';
    for (const d of this.dots || []) {
      d.t += dt * 18;
      while (d.t >= 1) {
        d.t -= 1;
        const j = this.next(d.at);
        if (j === -2) {
          d.at = this.enter();
          d.tail = [];
        } else {
          d.tail.push(d.at);
          if (d.tail.length > 5) d.tail.shift();
          d.at = j;
        }
      }
      const run = [...d.tail, d.at];
      for (let k = 0; k < run.length; k++) {
        const x = (run[k] / ny) | 0,
          y = run[k] - x * ny,
          end = k === run.length - 1;
        g.globalAlpha = end ? 1 : (k + 1) / (run.length + 0.5);
        g.beginPath();
        g.arc(x0 + (x + 0.5) * p, (y + 0.5) * q, r * (end ? 0.56 : 0.47), 0, 6.2832);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }
}

// Gas through a polymer with flakes. One gas, no attraction to the walls.
class Membrane extends Flow {
  constructor(el, set, say) {
    super(el, say);
    this.set = Object.assign({ flakes: 0.83, gap: 1, seed: 25, chart: false }, set);
    this.measure();
  }
  fit() {
    const ny = Math.max(24, Math.min(50, Math.round(this.h / 6.2))),
      nx = Math.max(40, Math.round(this.w / (this.h / ny)));
    if (nx !== this.nx || ny !== this.ny) {
      const len = nx >= 150 ? 20 : 14,
        max = Math.max(4, Math.round((0.072 * nx * ny) / len)),
        share = this.max ? this.count0 / this.max : this.set.flakes;
      Object.assign(this, { nx, ny, len, max, poly: null });
      this.count0 = Math.round(share * max);
    }
    this.p = this.w / nx;
    this.q = this.h / ny;
    this.x0 = 0;
    this.compute();
  }
  flakes(n) {
    this.count0 = n;
    this.soon();
  }
  gap(n) {
    this.set.gap = n;
    this.soon();
  }
  again() {
    this.set.seed = 1 + Math.floor(Math.random() * 1e9);
    this.poly = null;
    this.soon();
  }
  soon() {
    cancelAnimationFrame(this.job);
    this.job = requestAnimationFrame(() => this.compute());
  }
  draw() {
    // a random polymer (38% of sites) that lets some gas through on its own, and places for the flakes
    const { nx, ny, len, max } = this,
      n = nx * ny;
    for (let tries = 0; tries < 400; tries++) {
      const r = this.rng(this.set.seed + tries),
        poly = new Uint8Array(n),
        idx = new Int32Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      for (let i = 0, m = Math.round(0.38 * n); i < m; i++) {
        const j = i + Math.floor(r() * (n - i)),
          t = idx[i];
        idx[i] = idx[j];
        idx[j] = t;
        poly[idx[i]] = 1;
      }
      const taken = new Uint8Array(n),
        spots = [];
      for (let k = 0; k < 20000 && spots.length < max; k++) {
        const y = Math.floor(r() * ny),
          x = 1 + Math.floor(r() * (nx - len - 2));
        let ok = true;
        for (let a = x - 2; a < x + len + 2 && ok; a++)
          for (let b = -2; b <= 2; b++)
            if (a >= 0 && a < nx && taken[a * ny + ((y + b + ny) % ny)]) {
              ok = false;
              break;
            }
        if (!ok) continue;
        for (let a = x; a < x + len; a++) taken[a * ny + y] = 1;
        spots.push([x, y]);
      }
      const q = this.solve(poly.map((v) => 1 - v)).Q;
      if (q > 0.0001 && spots.length === max) {
        this.poly = poly;
        this.spots = spots;
        this.q0 = q;
        return;
      }
    }
  }
  build(count, gap) {
    const { nx, ny, len } = this,
      kind = Uint8Array.from(this.poly);
    for (let f = 0; gap && f < count; f++) {
      const [x, y] = this.spots[f];
      for (let a = x - gap; a < x + len + gap; a++)
        for (let b = -gap; b <= gap; b++) if (a >= 0 && a < nx) kind[a * ny + ((y + b + ny) % ny)] = 0;
    }
    for (let f = 0; f < count; f++) {
      const [x, y] = this.spots[f];
      for (let a = x; a < x + len; a++) kind[a * ny + y] = 2;
    }
    return kind;
  }
  flow(count, gap) {
    return this.solve(this.build(count, gap).map((v) => (v ? 0 : 1))).Q / this.q0;
  }
  compute() {
    if (!this.nx) return;
    const fresh = !this.poly;
    if (fresh) this.draw();
    if (!this.poly) return;
    const kind = this.build(this.count0, this.set.gap),
      s = this.solve(kind.map((v) => (v ? 0 : 1))),
      ratio = s.Q / this.q0;
    this.route(s, 1);
    const g = this.layer(),
      top = 0.42 * this.q0,
      { thru } = this.path;
    g.fillStyle = '#0b4f86';
    g.fillRect(0, 0, this.w, this.h);
    this.discs(g, '#063763', (i) => (kind[i] === 1 ? 1 : 0), 0.45);
    this.discs(
      g,
      '#ffffff',
      (i) => {
        if (kind[i]) return 0;
        const v = Math.min(1, thru[i] / top);
        return v > 0.05 ? 0.78 * Math.pow(v, 0.75) : 0;
      },
      0.45,
    );
    this.discs(g, '#ffa35c', (i) => (kind[i] === 2 ? 1 : 0), 0.45);
    this.scatter(s.Q > 0 ? Math.min(300, Math.round((42 * ratio * this.nx) / 200)) : 0);
    this.say({ ratio, flakes: this.count0, max: this.max });
    this.run();
    if (fresh && this.set.chart) this.sweep();
  }
  // the same polymer with 0 to max flakes, with and without the gap, a few settings at a time
  sweep() {
    clearTimeout(this.later);
    const counts = Array.from({ length: 10 }, (_, k) => Math.round((k * this.max) / 9)),
      open = [[0, 1]],
      shut = [[0, 1]];
    let k = 1;
    const go = () => {
      if (!this.poly) return;
      const c = counts[k++];
      open.push([c, this.flow(c, 1)]);
      shut.push([c, this.flow(c, 0)]);
      this.say({ open: open.slice(), shut: shut.slice() });
      if (k < counts.length) this.later = setTimeout(go, 30);
    };
    this.say({ open: open.slice(), shut: shut.slice() });
    this.later = setTimeout(go, 120);
  }
}
