// What the buttons and sliders do, page by page. A page is called by the name of its file in the folder pages.

const $ = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// writes only what has changed, so that a screen reader does not say the same thing twice
const put = (id, text) => {
  if ($(id).textContent !== String(text)) $(id).textContent = text;
};

// the button that stops and starts a model. The answer is a function that brings its word up to date
const pauseButton = (model, stop = 'Pause', start = 'Play') => {
  const show = () => put('pause', model.paused ? start : stop);
  $('pause').addEventListener('click', () => {
    model.pause(!model.paused);
    show();
  });
  show();
  return show;
};

const PAGES = {
  home() {
    const slider = $('flakes');
    const model = new Membrane($('stage'), { seed: 27 }, (news) => {
      if ('paused' in news) showPause();
      if (!('ratio' in news)) return;
      slider.max = news.max;
      slider.value = news.flakes;
      put('flakes-now', news.flakes);
      put('ratio', news.ratio.toFixed(1) + '×');
      put(
        'meaning',
        news.flakes ? 'the gas flow of the polymer alone' : 'the polymer alone, so add some flakes',
      );
    });
    const showPause = pauseButton(model);
    slider.addEventListener('input', () => {
      put('flakes-now', slider.value);
      model.flakes(Number(slider.value));
    });
  },

  research() {
    new Membrane($('membranes'), { seed: 4 });
    // the reaction, forwards and back again every 17 seconds
    new Layer($('batteries'), {
      from: 50,
      to: 78,
      deep: 9,
      wipe: 0,
      sweep: (seconds) => {
        const t = seconds % 17;
        return t < 12 ? smooth((t - 2) / 4) : 1 - smooth((t - 12) / 3);
      },
    });
    new Ice($('ice'), { loop: true, cold: 0.12, pitch: 9, radii: [3.4, 8.6] });
  },

  membranes() {
    const slider = $('flakes');
    const state = { flakes: 29, max: 35, ratio: 3.5, open: [[0, 1]], shut: [[0, 1]] };

    const show = () => {
      const { flakes, max, ratio, open, shut } = state;
      slider.max = max;
      slider.value = flakes;
      put('flakes-now', flakes);
      put('ratio', ratio === 0 ? '0' : ratio.toFixed(1) + '×');
      put(
        'meaning',
        ratio === 0
          ? 'No open path is left, so no gas gets through'
          : flakes
            ? 'the gas flow of the polymer alone'
            : 'the polymer alone, so add some flakes',
      );

      const highest = Math.max(2, ratio, ...open.map(([, flow]) => flow));
      const top = 2 * Math.ceil(highest / 2);
      const x = (n) => (30 + (362 * n) / max).toFixed(1);
      const y = (flow) => (132 - (120 * flow) / top).toFixed(1);
      const line = (points) => 'M' + points.map(([n, flow]) => x(n) + ' ' + y(flow)).join('L');
      put('top', top);
      put('middle', top / 2);
      put('most', max);
      $('open').setAttribute('d', line(open));
      $('closed').setAttribute('d', line(shut));
      $('dot').setAttribute('cx', x(flakes));
      $('dot').setAttribute('cy', y(ratio));
    };

    const model = new Membrane($('stage'), { chart: true, seed: 25 }, (news) => {
      if ('paused' in news) showPause();
      Object.assign(state, news);
      show();
    });
    const showPause = pauseButton(model);
    slider.addEventListener('input', () => {
      put('flakes-now', slider.value);
      model.flakes(Number(slider.value));
    });
    for (const choice of all('input[name="gap"]')) {
      choice.checked = choice.defaultChecked; // some browsers keep the last choice when a page is loaded again
      choice.addEventListener('change', () => model.gap(Number(choice.value)));
    }
    $('again').addEventListener('click', () => model.again());
  },

  ice() {
    const slider = $('warm');
    const describe = (warm) =>
      warm > 0
        ? 'above the melting point'
        : warm === 0
          ? 'at the melting point'
          : warm > -6
            ? 'just below the melting point'
            : warm > -10
              ? 'below the melting point'
              : 'far below the melting point';

    const show = ({ seeds, grew, all, least, done, time }) => {
      put('grew', grew + ' of ' + all);
      put(
        'meaning',
        !done
          ? 'seeds have grown so far'
          : !grew
            ? 'seeds grew. They all melted'
            : (grew > 1 ? 'seeds grew. The smallest began with ' : 'seeds grew. It began with ') +
              least +
              ' molecules',
      );

      // the size of every seed so far
      const biggest = Math.max(0, ...seeds.map((seed) => Math.max(...seed.sizes.map(([, size]) => size))));
      const top = Math.max(100, 100 * Math.ceil(biggest / 100));
      const long = Math.max(160, time);
      const x = (t) => (38 + (354 * t) / long).toFixed(1);
      const y = (size) => (132 - (120 * size) / top).toFixed(1);
      put('top', top);
      put('middle', top / 2);
      const lines = $('seeds');
      while (lines.children.length < seeds.length) {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        line.setAttribute('class', 'line');
        lines.append(line);
      }
      [...lines.children].forEach((line, k) => {
        const seed = seeds[k];
        line.setAttribute(
          'd',
          seed ? 'M' + seed.sizes.map(([t, size]) => x(t) + ' ' + y(size)).join('L') : '',
        );
        line.setAttribute(
          'stroke',
          !seed || seed.end === 0 ? '#ffffff' : seed.end > 0 ? '#ffa35c' : '#6fb1d8',
        );
      });
    };

    const model = new Ice($('stage'), { cold: 0.08, seed: 1 }, (news) => {
      if ('paused' in news) showPause();
      if (news.seeds) show(news);
    });
    const showPause = pauseButton(model);
    let wait;
    slider.addEventListener('input', () => {
      const warm = Number(slider.value);
      put('warm-now', describe(warm));
      clearTimeout(wait);
      wait = setTimeout(() => model.cool(-warm / 100), 160);
    });
    $('again').addEventListener('click', () => model.again());
  },

  // three steps: before the reaction, after it, and a picosecond in motion
  batteries() {
    const canvas = $('stage');
    const compare = $('compare');
    const count = new Intl.NumberFormat('en-GB');

    // the whole of the simulation, and a closer view inside the new layer
    const WHOLE = {
      from: 31.5,
      to: 132.5,
      heart: 62,
      mid: 12,
      least: 8.4,
      deep: 9.5,
      trails: false,
      quiet: 0,
    };
    const INSIDE = { from: 65, to: 111, heart: 82, mid: 16, least: 13, deep: 10, trails: true, quiet: 0.55 };
    const PICTURES = [
      'Lithium metal on the left and crystalline Li6PS5Cl on the right, before they react',
      'The same atoms after the reaction. A layer with Li2S in orange has replaced the crystal and most of the metal',
      'A closer view inside the layer. White lines show the way that some lithium ions take',
    ];
    const MEANINGS = [
      'atoms of lithium metal',
      'atoms of lithium metal are left',
      'lithium ions are now more than half way to a new place',
    ];

    const state = { step: 1, d: null, w: 0, left: 31.5, right: 132.5, wiped: 0, jumps: 0 };
    let alone = true; // the steps follow each other until someone picks one

    const show = () => {
      const { step, d, w, left, right, wiped, jumps } = state;
      const inside = step === 3;
      for (const button of all('button[data-step]'))
        button.setAttribute('aria-pressed', String(Number(button.dataset.step) === step));
      for (const words of all('.words [data-step]')) words.hidden = Number(words.dataset.step) !== step;
      canvas.setAttribute('aria-label', PICTURES[step - 1]);
      put('meaning', MEANINGS[step - 1]);
      put('left-name', inside ? 'Inside the new layer' : 'Lithium metal');
      $('right-name').hidden = compare.hidden = inside;
      const name = wiped > 0.86 ? 'The new layer' : 'Li<sub>6</sub>PS<sub>5</sub>Cl';
      if ($('right-name').innerHTML !== name) $('right-name').innerHTML = name;
      $('hint').hidden = step !== 2;
      $('scale').style.width = (1000 / (right - left)).toFixed(2) + '%';
      compare.value = 100 * wiped;
      if (!d || !w) return;
      put('count', inside ? jumps : count.format(d.metal[step - 1]));

      // how much lithium there is at each depth, before and after
      const x = (z) => (((z - left) / (right - left)) * w).toFixed(1);
      const at = (profile, z) => {
        const u = Math.max(0, Math.min(profile.length - 1.001, (z - d.prof.z0) / d.prof.dz));
        const i = Math.floor(u);
        return (94 - 2.75 * (profile[i] + (profile[i + 1] - profile[i]) * (u - i))).toFixed(1);
      };
      const line = (profile, end) => {
        const points = [];
        for (let z = left; z < end; z += 1) points.push(x(z) + ' ' + at(profile, z));
        return points.length ? 'M' + [...points, x(end) + ' ' + at(profile, end)].join('L') : '';
      };
      const after = line(d.prof.after, left + (right - left) * wiped);
      $('before-line').setAttribute('d', line(d.prof.before, right));
      $('after-line').setAttribute('d', after);
      $('area').setAttribute('d', after && after + 'V96H0Z');
      $('cut').setAttribute(
        'd',
        wiped > 0.001 && wiped < 0.999 ? 'M' + (wiped * w).toFixed(1) + ' 0V96' : '',
      );
    };

    // plays one step
    const go = (step) => {
      state.step = step;
      show();
      if (!model.d) return;
      const inside = step === 3;
      const end = 1 - Math.min(0.09, 36 / model.w);
      if (inside !== Boolean(model.set.trails)) {
        const was = model.wipe;
        if (inside) model.wipe = 1;
        model.look(inside ? INSIDE : WHOLE);
        if (inside) Object.assign(model, { t: model.mq.matches ? 0.94 : 0.06, way: 1, rest: 1.2, show: 0 });
        else model.wipe = step === 1 ? 0 : was;
      }
      const from = model.wipe;
      const next = (seconds, hold) => {
        if (alone && seconds > hold) go((step % 3) + 1);
      };
      model.wait = 0;
      model.set.sweep = [
        (seconds) => {
          next(seconds, 4.5);
          return from * (1 - smooth(seconds / 0.9));
        },
        (seconds) => {
          next(seconds, 12);
          return from + (end - from) * smooth(seconds / 5.5);
        },
        (seconds) => {
          next(seconds, 25);
          return 1;
        },
      ][step - 1];
      if (model.paused) {
        model.wipe = [0, end, 1][step - 1];
        model.frame(0);
        model.tell();
      }
    };

    const model = new Layer(canvas, { wipe: 0, handle: true }, (news) => {
      if (news.failed) {
        for (const words of all('.words [data-step]')) words.hidden = true;
        $('failed').hidden = false;
        return;
      }
      Object.assign(state, news);
      if ('paused' in news) showPause();
      if (news.ready) go(1);
      else show();
    });
    const showPause = pauseButton(model);

    for (const button of all('button[data-step]'))
      button.addEventListener('click', () => {
        alone = false;
        if (model.paused && !model.mq.matches) model.pause(false);
        showPause();
        go(Number(button.dataset.step));
      });

    // the line between before and after can be dragged, or moved with the arrow keys
    compare.addEventListener('input', () => {
      alone = false;
      if (!model.d || model.set.trails) return;
      const wiped = Number(compare.value) / 100;
      model.set.sweep = null;
      model.wipe = wiped;
      model.paint();
      state.step = wiped > 0.02 ? 2 : 1;
      state.wiped = wiped;
      show();
    });
    for (const type of ['focus', 'blur'])
      compare.addEventListener(type, () => {
        model.focused = compare.matches(':focus-visible');
        model.paint();
      });
  },

  network() {
    const angle = $('angle');
    const PICTURES = {
      S: 'The Li2S in the reacted layer, one connected network of sulfur atoms from one end to the other',
      P: 'The Li3P in the reacted layer, small groups of phosphorus atoms that do not meet',
      C: 'The LiCl in the reacted layer, small groups of chlorine atoms that do not meet',
    };
    const model = new Net($('stage'), {}, (news) => {
      if (news.failed) {
        for (const words of all('.words [data-show]')) words.hidden = true;
        $('failed').hidden = false;
      }
      if ('paused' in news) showPause();
      if ('angle' in news) angle.value = news.angle;
    });
    const showPause = pauseButton(model, 'Stop', 'Start');

    for (const button of all('button[data-show]'))
      button.addEventListener('click', () => {
        const kind = button.dataset.show;
        for (const other of all('button[data-show]'))
          other.setAttribute('aria-pressed', String(other === button));
        for (const words of all('.words [data-show]')) words.hidden = words.dataset.show !== kind;
        $('stage').setAttribute('aria-label', PICTURES[kind]);
        model.pick(kind);
      });
    angle.addEventListener('input', () => {
      model.pause(true);
      model.turn(Number(angle.value));
      showPause();
    });
  },

  // the buttons that show the papers on one topic. Without JavaScript the page shows every paper and no buttons
  publications() {
    $('topics').hidden = false;
    $('topics').addEventListener('click', (event) => {
      const picked = event.target.closest('button');
      if (!picked) return;
      const topic = picked.dataset.topic;
      for (const button of all('#topics button'))
        button.setAttribute('aria-pressed', String(button === picked));
      for (const section of all('.lists section')) {
        const papers = [...section.querySelectorAll('li')];
        for (const paper of papers) paper.hidden = Boolean(topic) && paper.dataset.topic !== topic;
        section.hidden = papers.every((paper) => paper.hidden);
      }
    });
  },
};

const page = document.body.dataset.page;
if (page === 'home' || page === 'research') Stage.fonts().then(PAGES[page]);
else PAGES[page]();
