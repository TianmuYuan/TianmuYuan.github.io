// The base of every demonstration: a canvas that sizes itself, rests when it is off screen,
// and stands still for people who have asked their computer for less motion.
class Stage {
  // Where a picture fills the space that the text leaves, it waits for the text to be in its own font.
  static fonts() {
    const loads = [400, 500, 600].map((weight) => document.fonts.load(weight + ' 19px Barlow', 'abc'));
    return Promise.race([Promise.all(loads), new Promise((done) => setTimeout(done, 1000))]).catch(() => {});
  }
  constructor(el, say) {
    this.el = el;
    this.say = say || (() => {}); // tells the page about news, such as a number to show
    this.near = true;
    this.mq = matchMedia('(prefers-reduced-motion: reduce)');
    this.paused = this.mq.matches;
    this.mq.addEventListener('change', () => {
      this.pause(this.mq.matches);
      this.say({ paused: this.paused });
    });
    new ResizeObserver(() => this.measure()).observe(el);
    new IntersectionObserver((seen) => {
      this.near = seen[seen.length - 1].isIntersecting;
      if (this.near) this.run();
    }).observe(el);
  }
  pause(on) {
    this.paused = on;
    this.run();
  }
  measure() {
    const w = this.el.clientWidth,
      h = this.el.clientHeight;
    if (!w || !h || (w === this.w && h === this.h)) return;
    this.w = w;
    this.h = h;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.el.width = Math.round(w * this.dpr);
    this.el.height = Math.round(h * this.dpr);
    this.fit();
  }
  // a second canvas of the same size, for what does not move
  layer() {
    const c = this.back || (this.back = document.createElement('canvas'));
    c.width = this.el.width;
    c.height = this.el.height;
    const g = c.getContext('2d');
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return g;
  }
  run() {
    cancelAnimationFrame(this.raf);
    this.last = 0;
    const id = (this.loop = (this.loop || 0) + 1);
    const step = (t) => {
      if (id !== this.loop) return;
      if (!this.last || t - this.last >= (this.beat || 24)) {
        const dt = this.last && !this.paused ? Math.min(0.05, (t - this.last) / 1000) : 0;
        this.last = t || 1;
        this.frame(dt);
      }
      if (id === this.loop && !this.paused && this.near && this.busy())
        this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  // random numbers that come out the same for the same seed
  rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
}
