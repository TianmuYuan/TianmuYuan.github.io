// The two battery demonstrations, both drawn from the simulation in assets/data/layer.json.
// Layer shows the atoms before the reaction, after it and in motion. Net shows the network of Li2S.

// The file holds the starting structure and a picosecond of the reacted layer, for the same atoms.
// Colours: cool blues for lithium metal and the electrolyte, orange for sulfur that is now in Li2S.
const GROUND = '#353a75',
  TINT = {
    metal: '#aeb9da',
    ion: '#f1f4fd',
    bound: '#8c9eea',
    free: '#ff9d4d',
    p: '#1d2156',
    cl: '#c39fe8',
    stick: '#c0caf6',
  };
class Layer extends Stage {
  constructor(el, set, say) {
    super(el, say);
    this.set = Object.assign(
      {
        from: 31.5,
        to: 132.5,
        least: 8.4,
        heart: 62,
        mid: 12,
        deep: 9.5,
        front: 0,
        lean: [0.1, 0.07],
        speed: 0.1,
        wipe: 1,
        quiet: 0,
        trails: false,
        handle: false,
        ball: 1,
      },
      set,
    );
    this.t = 0.5;
    this.way = 1;
    this.wipe = this.set.wipe;
    this.quiet = this.set.quiet;
    this.calm = this.set.trails ? 1 : 0;
    this.show = this.calm;
    this.beat = 30;
    Layer.load()
      .then((d) => {
        this.d = d;
        this.fit();
        this.say({ ready: true, d });
        this.tell();
        this.run();
      })
      .catch(() => this.say({ failed: true }));
    this.measure();
  }
  static load() {
    return fetch('/assets/data/layer.json')
      .then((file) => file.json())
      .then(Layer.open);
  }
  static raw(s) {
    const b = atob(s),
      a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a;
  }
  static open(d) {
    const raw = Layer.raw,
      n3 = 3 * d.n,
      f = (a) => Float32Array.from(a, (v) => v / 100),
      first = new Int16Array(raw(d.first).buffer),
      move = new Int8Array(raw(d.move).buffer),
      now = Int32Array.from(first);
    d.before = f(new Int16Array(raw(d.start).buffer));
    d.x = [f(first)];
    for (let k = 1; k < d.frames; k++) {
      for (let i = 0; i < n3; i++) now[i] += move[(k - 1) * n3 + i];
      d.x.push(f(now));
    }
    // running mean over 0.13 ps, which takes the vibrations out and leaves the journeys
    const sum = [new Float64Array(n3)];
    d.x.forEach((x, k) => {
      const s = Float64Array.from(sum[k]);
      for (let i = 0; i < n3; i++) s[i] += x[i];
      sum.push(s);
    });
    d.slow = d.x.map((_, k) => {
      const h = Math.min(6, k, d.frames - 1 - k),
        a = sum[k - h],
        b = sum[k + h + 1],
        o = new Float32Array(n3);
      for (let i = 0; i < n3; i++) o[i] = (b[i] - a[i]) / (2 * h + 1);
      return o;
    });
    d.mean = Float32Array.from(sum[d.frames], (v) => v / d.frames);
    d.q0 = Float32Array.from(raw(d.ion0), (v) => v / 15);
    d.q1 = Float32Array.from(raw(d.ion1), (v) => v / 15);
    d.links = new Uint16Array(raw(d.links).buffer);
    d.last = (d.frames - 1) * d.dt;
    d.start = d.first = d.move = null;
    return d;
  }
  static mix(a, b, t) {
    const h = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)),
      A = h(a),
      B = h(b);
    return (
      '#' +
      A.map((v, i) =>
        Math.round(v + (B[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      ).join('')
    );
  }
  // another window on the layer, faded in over the last picture
  look(o) {
    if (this.d && this.w && !this.paused) {
      const c = (this.ghost = document.createElement('canvas'));
      c.width = this.el.width;
      c.height = this.el.height;
      c.getContext('2d').drawImage(this.el, 0, 0);
      this.veil = 1;
    }
    Object.assign(this.set, o);
    this.fit();
  }
  kind(i) {
    const { li, p, s } = this.d;
    return i < li ? 0 : i < li + p ? 1 : i < li + p + s ? 2 : 3;
  }
  fit() {
    if (!this.d || !this.w) return;
    const { set, w } = this,
      span = Math.min(set.to - set.from, w / set.least);
    this.scale = w / span;
    this.left = Math.max(set.from, Math.min(set.to - span, set.heart - 0.55 * span));
    this.right = this.left + span;
    this.ink = {};
    this.old = null;
    this.now = this.list(this.d.mean, this.d.q1, 1);
    this.then = this.list(this.d.before, this.d.q0, 0);
    this.say({ w: this.w, left: this.left, right: this.right });
    this.paint();
  }
  // the atoms in view, from back to front. Nothing moves far in a picosecond, so the order can stay
  list(p, q, after) {
    const { d, set, h, scale: s } = this,
      [LX, LY] = d.box,
      M = Math.ceil(h / s / LX / 2) + 1,
      out = [],
      place = (i) => {
        const my = -Math.floor((p[3 * i + 1] - set.front) / LY);
        return [my * LY - set.front, p[3 * i + 1] + my * LY - set.front];
      };
    for (let i = 0; i < d.n; i++) {
      const z = p[3 * i + 2];
      if (z < this.left - 3 || z > this.right + 3) continue;
      const [sy, y] = place(i);
      if (y > set.deep) continue;
      const k = this.kind(i),
        x = p[3 * i],
        m0 = -Math.floor((x - set.mid) / LX + 0.5),
        v = k === 0 ? Math.round(q[i] * 5) / 5 : k === 2 ? after : 0,
        lev = Math.min(11, Math.floor((y / set.deep) * 12));
      for (let m = m0 - M; m <= m0 + M; m++) {
        const Y = h / 2 - (x + m * LX - set.mid) * s;
        if (Y > -2.5 * s && Y < h + 2.5 * s) out.push({ i, k, v, lev, y, sx: m * LX, sy });
      }
    }
    if (!after)
      for (let a = 0; a < d.p; a++)
        for (const j of d.own[a]) {
          const i = d.li + a,
            b = d.li + d.p + j,
            g = [0, 1, 2].map((c) => p[3 * b + c] - p[3 * i + c]);
          g[0] -= LX * Math.round(g[0] / LX);
          g[1] -= LY * Math.round(g[1] / LY);
          if (Math.hypot(...g) > 2.62) continue;
          const z = p[3 * i + 2];
          if (z < this.left - 3 || z > this.right + 3) continue;
          const [sy, y] = place(i);
          if (y > set.deep || y + g[1] > set.deep || y + g[1] < 0) continue;
          const x = p[3 * i],
            m0 = -Math.floor((x - set.mid) / LX + 0.5);
          for (let m = m0 - M; m <= m0 + M; m++) {
            const Y = h / 2 - (x + m * LX - set.mid) * s;
            if (Y > -4 * s && Y < h + 4 * s)
              out.push({
                i,
                k: 8,
                g,
                lev: Math.min(11, Math.floor(((y + g[1] / 2) / set.deep) * 12)),
                y: y + g[1] / 2 + 0.3,
                sx: m * LX,
                sy,
              });
          }
        }
    return out.sort((m, n) => n.y - m.y);
  }
  base(lev) {
    return Math.min(0.88, 0.95 * Math.pow((lev + 0.5) / 12, 1.1));
  }
  // one small picture for each kind of atom and strength of colour
  sprite(k, v, fade) {
    fade = Math.round(fade * 40) / 40;
    const key = k + ' ' + v + ' ' + fade,
      have = this.ink[key];
    if (have) return have;
    const s = this.scale,
      mix = Layer.mix,
      [tint, edge, r] =
        k === 0
          ? [mix(TINT.metal, TINT.ion, v), mix('#d4dcf4', '#8792c4', v), 1.32 - 0.62 * v]
          : k === 1
            ? [TINT.p, TINT.stick, 0.6]
            : k === 2
              ? [v ? TINT.free : TINT.bound, v ? '#ffd3ab' : '#c8d2fb', 1 + 0.06 * v]
              : [TINT.cl, '#e4d2f7', 1];
    const c = document.createElement('canvas'),
      R = r * s * this.dpr * this.set.ball,
      m = Math.ceil(R) + 2,
      g = c.getContext('2d');
    c.width = c.height = 2 * m;
    c.half = m / this.dpr;
    c.side = (2 * m) / this.dpr;
    g.beginPath();
    g.arc(m, m, R, 0, 6.2832);
    g.fillStyle = mix(tint, GROUND, fade);
    g.fill();
    g.lineWidth = Math.max(1, 0.055 * R);
    g.strokeStyle = mix(edge, GROUND, fade);
    g.stroke();
    return (this.ink[key] = c);
  }
  // positions at the present moment, between the frames
  place() {
    const { d } = this,
      u = this.t / d.dt,
      k = Math.max(0, Math.min(d.frames - 2, Math.floor(u))),
      f = u - k,
      c = this.calm,
      p = this.p || (this.p = new Float32Array(3 * d.n)),
      a = d.x[k],
      b = d.x[k + 1],
      A = d.slow[k],
      B = d.slow[k + 1];
    for (let i = 0; i < p.length; i++)
      p[i] =
        c < 1
          ? (a[i] + (b[i] - a[i]) * f) * (1 - c) + (A[i] + (B[i] - A[i]) * f) * c
          : A[i] + (B[i] - A[i]) * f;
    this.k = k;
    return p;
  }
  draw(g, list, p, dim) {
    const { scale: s, h, left, set } = this,
      e = set.deep / 2,
      l0 = set.lean[0] * s,
      l1 = set.lean[1] * s;
    g.lineCap = 'round';
    for (const o of list) {
      const a = 3 * o.i,
        y = p[a + 1] + o.sy - e,
        X = (p[a + 2] - left) * s + y * l0,
        Y = h / 2 - (p[a] + o.sx - set.mid) * s + y * l1,
        B = this.base(o.lev),
        q = dim ? dim(o) : 0,
        fade = B + (1 - B) * q;
      if (o.k === 8) {
        g.strokeStyle = Layer.mix(TINT.stick, GROUND, fade);
        g.lineWidth = 0.36 * s;
        g.beginPath();
        g.moveTo(X, Y);
        g.lineTo(X + o.g[2] * s + o.g[1] * l0, Y - o.g[0] * s + o.g[1] * l1);
        g.stroke();
        continue;
      }
      const c = this.sprite(o.k, o.v, fade);
      g.drawImage(c, X - c.half, Y - c.half, c.side, c.side);
    }
  }
  paint() {
    const { d, w, h, dpr, scale: s } = this;
    if (!d || !w || !s) return;
    const g = this.el.getContext('2d'),
      cut = Math.round(this.wipe * w * dpr) / dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = GROUND;
    g.fillRect(0, 0, w, h);
    if (cut < w) {
      if (!this.old) {
        const c = (this.old = document.createElement('canvas'));
        c.width = this.el.width;
        c.height = this.el.height;
        const o = c.getContext('2d');
        o.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.draw(o, this.then, d.before);
      }
      g.drawImage(this.old, 0, 0, w, h);
    }
    if (cut > 0) {
      const p = this.place(),
        Q = this.quiet;
      g.save();
      g.beginPath();
      g.rect(0, 0, cut, h);
      g.clip();
      g.fillStyle = GROUND;
      g.fillRect(0, 0, cut, h);
      this.draw(
        g,
        this.now,
        p,
        Q ? (o) => Math.round(Q * (o.k === 2 ? 0.55 : o.k === 0 && o.v > 0.5 ? 0.8 : 1) * 20) / 20 : null,
      );
      if (this.show > 0.02) this.paths(g);
      g.restore();
    }
    if (cut > 0 && cut < w) this.edge(g, cut);
    if (this.veil > 0) {
      g.globalAlpha = this.veil;
      g.drawImage(this.ghost, 0, 0, w, h);
      g.globalAlpha = 1;
    }
  }
  edge(g, x) {
    const { h } = this;
    g.fillStyle = '#ffffff';
    g.fillRect(x - 1.5, 0, 3, h);
    if (!this.set.handle) return;
    if (this.focused) {
      g.strokeStyle = '#ff9d4d';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, h / 2, 27, 0, 6.2832);
      g.stroke();
    }
    g.beginPath();
    g.arc(x, h / 2, 22, 0, 6.2832);
    g.fill();
    g.strokeStyle = '#1d2156';
    g.lineWidth = 2.5;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x - 7, h / 2 - 6);
    g.lineTo(x - 13, h / 2);
    g.lineTo(x - 7, h / 2 + 6);
    g.moveTo(x + 7, h / 2 - 6);
    g.lineTo(x + 13, h / 2);
    g.lineTo(x + 7, h / 2 + 6);
    g.stroke();
  }
  // lithium ions that get more than half way to their next site, with the way they have come
  paths(g) {
    const { d, scale: s, h, left, set, k } = this,
      [LX, LY] = d.box,
      M = Math.ceil(h / s / LX / 2) + 1,
      e = set.deep / 2,
      a = this.show,
      u = this.t / d.dt,
      f = Math.max(0, Math.min(1, u - k));
    g.lineCap = g.lineJoin = 'round';
    for (const i of d.jump) {
      const my = -Math.floor((d.mean[3 * i + 1] - set.front) / LY) * LY - set.front,
        m0 = -Math.floor((d.mean[3 * i] - set.mid) / LX + 0.5),
        deep = d.mean[3 * i + 1] + my,
        fade = 0.3 * Math.min(1, deep / LY);
      const at = (F, q) => {
        const y = F[3 * i + 1] + my - e;
        return [
          (F[3 * i + 2] - left) * s + y * set.lean[0] * s,
          h / 2 - (F[3 * i] + q - set.mid) * s + y * set.lean[1] * s,
        ];
      };
      for (let m = m0 - M; m <= m0 + M; m++) {
        const q = m * LX,
          A = at(d.slow[Math.min(d.frames - 1, k)], q),
          B = at(d.slow[Math.min(d.frames - 1, k + 1)], q),
          X = A[0] + (B[0] - A[0]) * f,
          Y = A[1] + (B[1] - A[1]) * f;
        if (Y < -3 * s || Y > h + 3 * s || X < -3 * s) continue;
        g.globalAlpha = a;
        const O = at(d.slow[6], q);
        g.strokeStyle = Layer.mix('#ffffff', GROUND, 0.25 + fade);
        g.lineWidth = Math.max(1.2, 0.09 * s);
        g.beginPath();
        g.arc(O[0], O[1], 0.62 * s, 0, 6.2832);
        g.stroke();
        g.strokeStyle = GROUND;
        for (const wide of [0.5, 0.26]) {
          g.lineWidth = Math.max(2, wide * s);
          g.beginPath();
          g.moveTo(O[0], O[1]);
          for (let j = 8; j <= k; j += 2) {
            const P = at(d.slow[j], q);
            g.lineTo(P[0], P[1]);
          }
          g.lineTo(X, Y);
          g.stroke();
          g.strokeStyle = Layer.mix('#ffffff', GROUND, fade);
        }
        g.fillStyle = Layer.mix('#ffffff', GROUND, fade);
        g.strokeStyle = GROUND;
        g.lineWidth = Math.max(1, 0.14 * s);
        g.beginPath();
        g.arc(X, Y, 0.74 * s, 0, 6.2832);
        g.fill();
        g.stroke();
        g.globalAlpha = 1;
      }
    }
  }
  // how far each atom has moved, in angstrom, with the slow breathing of the whole layer taken out
  far(k) {
    const { d } = this,
      q = Math.max(0, Math.min(d.sway.length - 1, k - 6)),
      a = d.slow[6],
      b = d.slow[q + 6],
      c = d.sway[q],
      o = this.gap || (this.gap = new Float32Array(d.n));
    for (let i = 0; i < d.n; i++) {
      const u = (a[3 * i + 2] - 88) / 45;
      let v = 0;
      for (let e = 0; e < 3; e++) {
        const g =
          b[3 * i + e] -
          a[3 * i + e] -
          (c[e] + u * (c[3 + e] + u * (c[6 + e] + u * (c[9 + e] + u * c[12 + e]))));
        v += g * g;
      }
      o[i] = Math.sqrt(v);
    }
    return o;
  }
  past(k) {
    const f = this.far(k),
      metal = this.away || (this.away = new Set(this.d.metalNow));
    let c = 0;
    for (let i = 0; i < this.d.li; i++) if (f[i] > this.d.half && !metal.has(i)) c++;
    return c;
  }
  tell() {
    if (this.d)
      this.say({
        t: this.t,
        wiped: this.wipe,
        jumps: this.set.trails ? this.past(Math.round(this.t / this.d.dt)) : 0,
      });
  }
  busy() {
    return !!this.d;
  }
  toward(name, goal, dt, secs) {
    const v = this[name],
      step = dt / secs;
    this[name] = v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step);
  }
  frame(dt) {
    const { d, set } = this;
    if (!d) return;
    if (dt) {
      if (this.veil > 0) this.veil = Math.max(0, this.veil - dt / 0.7);
      this.toward('quiet', set.quiet, dt, 1.2);
      this.toward('calm', set.trails ? 1 : 0, dt, 0.8);
      this.toward('show', set.trails && this.t < d.last - 0.02 ? 1 : 0, dt, 0.5);
      if (set.sweep) {
        this.wait = (this.wait || 0) + dt;
        const g = set.sweep(this.wait);
        if (g !== null) this.wipe = g;
      }
      if (set.trails) {
        // forward, a moment to look, then a quick rewind
        if (this.rest > 0) this.rest -= dt;
        else if (this.way > 0) {
          this.t += dt * set.speed;
          if (this.t >= 0.94) {
            this.t = 0.94;
            this.way = -1;
            this.rest = 2.2;
          }
        } else {
          this.t -= dt * 0.9;
          if (this.t <= 0.06) {
            this.t = 0.06;
            this.way = 1;
            this.rest = 0.7;
          }
        }
      } else {
        this.t += dt * set.speed * this.way;
        if (this.t > d.last - 0.01) {
          this.t = d.last - 0.01;
          this.way = -1;
        }
        if (this.t < 0.01) {
          this.t = 0.01;
          this.way = 1;
        }
      }
    } else if (this.paused && this.mq.matches) {
      this.quiet = set.quiet;
      this.calm = this.show = set.trails ? 1 : 0;
      this.veil = 0;
    }
    this.paint();
    if (dt && (this.ticks = (this.ticks || 0) + 1) % 3 === 0) this.tell();
  }
}

// The reacted layer as a block that turns about its long side. Neighbours of the same kind closer than 4.7 A are joined.
class Net extends Stage {
  constructor(el, set, say) {
    super(el, say);
    this.set = Object.assign({ show: 'S', roll: 0.42, yaw: -0.16 }, set);
    this.roll = this.set.roll;
    this.yaw = this.set.yaw;
    this.run1 = 0;
    this.beat = 30;
    Layer.load()
      .then((d) => {
        this.d = d;
        this.build();
        this.fit();
        this.say({ ready: true, d });
        this.run();
      })
      .catch(() => this.say({ failed: true }));
    this.down = (e) => {
      this.grip = [e.clientX, e.clientY, this.yaw, this.roll];
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    };
    this.move = (e) => {
      if (!this.grip) return;
      this.yaw = Math.max(-0.6, Math.min(0.6, this.grip[2] - (e.clientX - this.grip[0]) * 0.003));
      this.roll = this.grip[3] + (e.clientY - this.grip[1]) * 0.009;
      this.paint();
      this.told();
    };
    this.up = () => {
      this.grip = null;
      el.style.cursor = 'grab';
    };
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
    this.measure();
  }
  told() {
    this.say({ angle: Math.round(((((this.roll * 180) / Math.PI) % 360) + 360) % 360) });
  }
  turn(deg) {
    this.roll = (deg * Math.PI) / 180;
    this.paint();
  }
  pick(k) {
    this.set.show = k;
    this.run1 = 0;
    this.paint();
  }
  build() {
    const d = this.d,
      [LX, LY] = d.box,
      p = d.mean,
      base = { P: d.li, S: d.li + d.p, C: d.li + d.p + d.s },
      size = { P: d.p, S: d.s, C: d.cl },
      z = [];
    this.kinds = {};
    for (const q of ['S', 'P', 'C']) {
      const at = Array.from({ length: size[q] }, (_, j) => {
          const i = 3 * (base[q] + j);
          return [
            p[i] - LX * Math.floor(p[i] / LX) - LX / 2,
            p[i + 1] - LY * Math.floor(p[i + 1] / LY) - LY / 2,
            p[i + 2],
          ];
        }),
        up = at.map((_, i) => i),
        root = (i) => {
          while (up[i] !== i) i = up[i] = up[up[i]];
          return i;
        },
        link = [];
      const all =
        q === 'S'
          ? Array.from({ length: d.links.length / 2 }, (_, i) => [d.links[2 * i], d.links[2 * i + 1]])
          : q === 'P'
            ? d.linksP
            : d.linksC;
      for (const [i, j] of all) up[root(i)] = root(j);
      const span = {};
      at.forEach((a, i) => {
        const r = root(i),
          e = span[r] || (span[r] = [1e9, -1e9]);
        e[0] = Math.min(e[0], a[2]);
        e[1] = Math.max(e[1], a[2]);
      });
      const best = Object.keys(span).sort((a, b) => span[b][1] - span[b][0] - span[a][1] + span[a][0])[0];
      const long = at.map((_, i) => String(root(i)) === best);
      const home = at.map((a) => a.slice());
      if (q !== 'S') {
        // the longest piece is drawn whole, also where it crosses a side of the box
        const mine = all.filter(([i]) => long[i]),
          seen = new Set([mine[0][0]]),
          L = [LX, LY];
        for (let more = true; more;) {
          more = false;
          for (const [i, j] of mine)
            for (const [a, b] of [
              [i, j],
              [j, i],
            ])
              if (seen.has(a) && !seen.has(b)) {
                for (const c of [0, 1])
                  at[b][c] =
                    at[a][c] + (at[b][c] - at[a][c]) - L[c] * Math.round((at[b][c] - at[a][c]) / L[c]);
                seen.add(b);
                more = true;
              }
        }
        for (const c of [0, 1]) {
          const m = [...seen].reduce((v, i) => v + at[i][c], 0) / seen.size,
            k = L[c] * Math.round(m / L[c]);
          for (const i of seen) at[i][c] -= k;
        }
      }
      for (const [i, j] of all)
        if (Math.abs(at[i][0] - at[j][0]) < LX / 2 && Math.abs(at[i][1] - at[j][1]) < LY / 2)
          link.push([i, j]);
      this.kinds[q] = { at, home, link, long, ends: span[best] };
      for (const a of at) z.push(a[2]);
    }
    this.z = [Math.min(...z) - 1.5, Math.max(...z) + 1.5];
    const mid = (this.z[0] + this.z[1]) / 2;
    for (const k of Object.values(this.kinds)) for (const a of [...k.at, ...k.home]) a[2] -= mid;
    this.half = (this.z[1] - this.z[0]) / 2;
    this.way = d.path.map((j) => this.kinds.S.at[j]);
  }
  fit() {
    if (!this.half || !this.w) return;
    const [LX, LY] = this.d.box;
    this.scale = Math.min((0.93 * this.w) / (2 * this.half + 5), (0.9 * this.h) / Math.hypot(LX, LY));
    this.paint();
  }
  paint() {
    if (!this.kinds || !this.w || !this.scale) return;
    const { w, h, dpr, d, scale: s, half } = this,
      g = this.el.getContext('2d'),
      [LX, LY] = d.box,
      cr = Math.cos(this.roll),
      sr = Math.sin(this.roll),
      cy = Math.cos(this.yaw),
      sy = Math.sin(this.yaw),
      far = 190,
      mix = Layer.mix;
    const eye = (a) => {
        const b = a[0] * cr - a[1] * sr,
          c = a[0] * sr + a[1] * cr,
          X = a[2] * cy + c * sy,
          D = -a[2] * sy + c * cy,
          f = far / (far + D);
        return [w / 2 + X * s * f, h / 2 - b * s * f, D, f];
      },
      reach = 0.5 * Math.hypot(LX, LY) + half * Math.abs(sy),
      fade = (D) => Math.max(0, Math.min(0.8, 0.36 + (0.48 * D) / reach));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = GROUND;
    g.fillRect(0, 0, w, h);
    g.lineCap = g.lineJoin = 'round';
    const box = [];
    for (const k of [-1, 1])
      for (const [i, j] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        box.push(eye([(i * LX) / 2, (j * LY) / 2, k * half]));
    g.lineWidth = 1.2;
    for (const [i, j] of [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 4],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ]) {
      g.strokeStyle = mix('#c0caf6', GROUND, 0.25 + 0.6 * fade((box[i][2] + box[j][2]) / 2));
      g.beginPath();
      g.moveTo(box[i][0], box[i][1]);
      g.lineTo(box[j][0], box[j][1]);
      g.stroke();
    }
    const show = this.set.show,
      tint = { S: TINT.free, P: '#ffffff', C: TINT.cl },
      items = [];
    for (const q of ['S', 'P', 'C']) {
      const K = this.kinds[q],
        on = q === show,
        e = (on ? K.at : K.home).map(eye);
      if (on)
        for (const [i, j] of K.link)
          items.push([(e[i][2] + e[j][2]) / 2 + 0.8, 1, e[i], e[j], q, q === 'S' || K.long[i]]);
      e.forEach((a, i) => items.push([a[2], 0, a, on, q, q === 'S' || K.long[i]]));
    }
    items.sort((a, b) => b[0] - a[0]);
    for (const o of items) {
      const f = fade(o[0]);
      if (o[1]) {
        g.strokeStyle = mix(
          tint[o[4]],
          GROUND,
          o[4] !== 'S' && o[5]
            ? Math.min(0.25, Math.max(0, f - 0.1))
            : Math.min(0.9, f + (o[4] === 'S' ? 0.3 : 0.34)),
        );
        g.lineWidth = (o[4] === 'S' ? 0.24 : 0.5) * s * o[2][3];
        g.beginPath();
        g.moveTo(o[2][0], o[2][1]);
        g.lineTo(o[3][0], o[3][1]);
        g.stroke();
        continue;
      }
      const on = o[3],
        a = o[2],
        R = (on ? (o[4] === 'S' ? 0.66 : 0.95) : 0.32) * s * a[3];
      g.beginPath();
      g.arc(a[0], a[1], R, 0, 6.2832);
      g.fillStyle = on
        ? mix(
            tint[o[4]],
            GROUND,
            o[4] === 'S' ? f : o[5] ? Math.min(0.22, Math.max(0, f - 0.2)) : Math.min(0.88, f + 0.3),
          )
        : mix('#8c9eea', GROUND, Math.min(0.9, 0.5 + 0.4 * f));
      g.fill();
      if (on && o[4] !== 'S' && o[5]) {
        g.lineWidth = Math.max(1.5, 0.13 * R);
        g.strokeStyle = mix('#ffffff', GROUND, f * 0.5);
        g.stroke();
      }
    }
    // a way through, or as far as the longest piece goes
    if (show === 'S') {
      const e = this.way.map(eye);
      g.strokeStyle = GROUND;
      g.lineWidth = 0.86 * s;
      const line = (n, part) => {
          g.beginPath();
          g.moveTo(e[0][0], e[0][1]);
          for (let i = 1; i <= n && i < e.length; i++) g.lineTo(e[i][0], e[i][1]);
          if (n + 1 < e.length && part > 0)
            g.lineTo(e[n][0] + (e[n + 1][0] - e[n][0]) * part, e[n][1] + (e[n + 1][1] - e[n][1]) * part);
          g.stroke();
        },
        u = Math.min(e.length - 1, this.run1),
        n = Math.floor(u);
      line(n, u - n);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.42 * s;
      line(n, u - n);
      for (let i = 0; i <= n; i++) {
        g.beginPath();
        g.arc(e[i][0], e[i][1], 0.74 * s * e[i][3], 0, 6.2832);
        g.fillStyle = TINT.free;
        g.fill();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 0.16 * s;
        g.stroke();
      }
    }
  }
  busy() {
    return !!this.kinds;
  }
  frame(dt) {
    if (dt) {
      if (!this.grip) this.roll += dt * 0.16;
      this.run1 = this.run1 > this.way.length + 14 ? 0 : this.run1 + dt * 5.5;
      if ((this.ticks = (this.ticks || 0) + 1) % 6 === 0) this.told();
    } else if (this.paused) this.run1 = 99;
    this.paint();
  }
}
