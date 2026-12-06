// rango website: the rope.
// One strand per teammate, twisted together and drawn in characters. It hangs through the
// whole page and scrolls with it, like something printed on the paper. Next to the "team"
// section it opens into one lane per teammate, and a fourth strand comes in from the right
// where the invited teammate pastes the line. An amber pulse runs down ines's strand, then
// down the others: a contract changed, and everyone learns it. Moving the pointer across
// the rope plucks it, and the wave travels along it.
// On a narrow window the rope has no column of its own: it runs along the right edge, half
// out of the window, and comes to the middle wherever the page leaves it room (the empty
// blocks marked data-rope-window): at the top, and in the "team" section where it opens.
//
// How it is drawn: no ray marching. At each row of characters every strand is a disc of known
// centre, depth and radius, so a cell only has to find the strand in front of it.
(() => {
  'use strict';
  const stage = document.getElementById('stage'), canvas = document.getElementById('rope');
  const names = document.getElementById('rope-names'), page = document.getElementById('page');
  if (!stage || !canvas || !page) return;
  const ctx = canvas.getContext('2d');
  const site = window.rango || {};
  const reduced = site.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FONT = site.FONT || '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  const whenFont = site.whenFont || Promise.resolve();
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mix = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mod = (a, n) => a - Math.floor(a / n) * n;
  const ease = (t) => { t = clamp(t, 0, 1); return 0.5 * t + 0.5 * t * t * (3 - 2 * t); };   // gentler than sstep: the rope never runs flat

  // The made-up team of the demo, with the colours the app gives them. alex is the one invited.
  const PEOPLE = [
    { name: 'ines', agent: 'codex', rgb: [127, 199, 158] },
    { name: 'malik', agent: 'claude code', rgb: [127, 178, 223] },
    { name: 'lou', agent: 'claude code', rgb: [185, 155, 224] },
    { name: 'alex', agent: '', rgb: [226, 160, 143] },
  ];
  const N = PEOPLE.length;
  const INK = [235, 234, 230], AMBER = [246, 173, 85];
  const TINT = 0.78;                       // how much of a teammate's colour a strand takes
  const RAMP = ' .,:;~+=*x%#@', NR = RAMP.length;

  // Sizes in CSS pixels for a rope at scale 1; `sc` shrinks them on narrower windows.
  const PITCH = 960;                       // height of one full turn
  const R3 = 104, RS3 = 43;                 // three strands: distance from the axis, radius of a strand
  const R4 = 112, RS4 = 40;                 // four strands
  const RL = 30;                           // radius of a strand once the rope is open
  const LANE = [-225, -75, 75, 225];       // where each strand goes when the rope is open
  const FAR = 760;                         // how far to the right the fourth strand starts
  const OPEN = 340;                        // height over which the rope opens, and closes
  const TURN = 0.2;                        // radians per second
  const PULSE = { speed: 760, every: 5200, tail: 300, lag: 0.3 };
  const STRING = { step: 24, speed: 560, hold: 9, damp: 1.5, push: 8, limit: 64 };
  const BUF = 420, FPS = 30;

  let W = 0, H = 0, sc = 1, axis = 0, axisOpen = 0, edge = 0, swing = 180, narrow = false, openRamp = OPEN;
  let windows = [];                        // narrow windows: where the rope comes to the middle
  let stageLeft = 0, stageTop = 0;         // the stage in page coordinates
  let cw = 5.7, ch = 11, cT = 0, cH = 0, cRows = 0;
  let z0 = 1e9, z1 = 1e9, j0 = 1e9, j1 = 1e9;   // where the rope is open, where the fourth strand arrives
  let U = new Float32Array(2), V = new Float32Array(2);
  let now0 = -1, time = 0, last = 0;

  // ───────────────────────────────────────────── the rope as a string that can be plucked
  const bend = (y) => {
    const f = clamp(y / STRING.step, 0, U.length - 1.001), i = Math.floor(f);
    return mix(U[i], U[i + 1], f - i);
  };
  function stepString(dt) {
    const n = U.length, c2 = (STRING.speed / STRING.step) ** 2, lim = STRING.limit * sc;
    for (let i = 1; i < n - 1; i++) V[i] += dt * (c2 * (U[i - 1] - 2 * U[i] + U[i + 1]) - STRING.hold * U[i] - STRING.damp * V[i]);
    for (let i = 1; i < n - 1; i++) U[i] = clamp(U[i] + dt * V[i], -lim, lim);
  }
  const openAt = (y) => sstep(z0 - openRamp, z0, y) * (1 - sstep(z1, z1 + openRamp, y));
  // The x of the rope's axis at height y. On a wide window the rope keeps to the page's right edge and
  // only moves left to open, where it needs more width. On a narrow one it moves between the side and the middle.
  function axisAt(y) {
    if (!narrow) return mix(axis, axisOpen, openAt(y));
    let g = 0;
    for (const w of windows) {
      const v = (w.fromTop ? 1 : ease((y - w.top) / swing)) * (1 - ease((y - w.bot + swing) / swing));
      if (v > g) g = v;
    }
    return mix(edge, axis, g);
  }

  addEventListener('pointermove', (e) => {
    if (reduced || narrow || e.pointerType === 'touch' || !e.movementX) return;
    const x = e.pageX - stageLeft, y = e.pageY - stageTop;
    const reach = mix(R3 + RS3, LANE[3] + RL, openAt(y)) * sc + 28;
    if (Math.abs(x - axisAt(y) - bend(y)) > reach) return;
    const k = y / STRING.step, mv = clamp(e.movementX, -36, 36) * STRING.push;
    for (let i = Math.max(1, Math.floor(k) - 6); i <= Math.min(U.length - 2, Math.floor(k) + 6); i++) V[i] += mv * Math.exp(-(((i - k) / 2.4) ** 2));
  }, { passive: true });

  // ───────────────────────────────────────────── where each strand is at height y
  function strands(y, t, X, Z, R) {
    const s = openAt(y), a = sstep(j0, j1, y), four = y > j1;
    const n = four ? 4 : 3, rb = (four ? R4 : R3) * sc, rs = (four ? RS4 : RS3) * sc;
    const base = axisAt(y) + bend(y) + (reduced || narrow ? 0 : 5 * sc * Math.sin(y * 0.0021 + t * 0.35));
    const turn = (y * TAU) / (PITCH * sc) + t * TURN;
    for (let i = 0; i < N; i++) {
      let si = s, lane = (LANE[i] + (reduced ? 0 : 4 * Math.sin(y * 0.0058 + i * 1.7 + t * 0.45))) * sc;
      if (i === 3) { si = Math.max(s, 1 - a); lane += (1 - a) * FAR * sc; }   // not in the rope until it has arrived
      const ph = turn + (i * TAU) / n;
      X[i] = base + mix(rb * Math.cos(ph), lane, si);
      Z[i] = mix(rb * Math.sin(ph), 0, si);
      R[i] = mix(rs, RL * sc, si);
    }
  }

  // ───────────────────────────────────────────── colours, worked out once
  const AQ = 10, SQ = 4;
  const STYLE = PEOPLE.map((p) => {
    const own = p.rgb.map((c, k) => mix(INK[k], c, TINT));
    return Array.from({ length: SQ + 1 }, (_, s) => {
      const rgb = own.map((c, k) => Math.round(mix(c, AMBER[k], Math.min(1, (s / SQ) * 1.15))));
      return Array.from({ length: AQ + 1 }, (_, q) => `rgba(${rgb},${(q / AQ).toFixed(2)})`);
    });
  });

  // ───────────────────────────────────────────── drawing
  const X = new Float32Array(N), Z = new Float32Array(N), R = new Float32Array(N);
  const X2 = new Float32Array(N), Z2 = new Float32Array(N), R2 = new Float32Array(N);
  const WD = new Float32Array(N), TX = new Float32Array(N), TY = new Float32Array(N), TZ = new Float32Array(N), SIG = new Float32Array(N);
  const [LX, LY, LZ] = (() => { const v = [-0.3, -0.38, 0.87], l = Math.hypot(...v); return v.map((c) => c / l); })();   // toward the lamp
  const [HX, HY, HZ] = (() => { const v = [LX, LY, LZ + 1], l = Math.hypot(...v); return v.map((c) => c / l); })();       // halfway to the viewer

  function draw(all) {
    if (!W || !cRows) return;
    const t = reduced ? 0 : time, vTop = scrollY - stageTop;
    let ja = 0, jb = cRows - 1;
    if (!all) {
      ja = Math.max(0, Math.floor((vTop - 260 - cT) / ch));
      jb = Math.min(cRows - 1, Math.ceil((vTop + innerHeight + 260 - cT) / ch));
      if (jb < ja) return;
    }
    ctx.clearRect(0, ja * ch, W, (jb - ja + 1) * ch);
    const intro = reduced ? 1 : Math.min(1, t / 1.5);
    const depth = (R4 + RS4) * sc, soft = 16 * sc;
    let style = '';

    for (let j = ja; j <= jb; j++) {
      const y = cT + (j + 0.5) * ch;
      strands(y, t, X, Z, R);
      strands(y + 2, t, X2, Z2, R2);
      let x0 = Infinity, x1 = -Infinity;
      for (let i = 0; i < N; i++) {
        const tx = (X2[i] - X[i]) / 2, tz = (Z2[i] - Z[i]) / 2, il = 1 / Math.sqrt(tx * tx + 1 + tz * tz);
        TX[i] = tx * il; TY[i] = il; TZ[i] = tz * il;
        WD[i] = R[i] * Math.min(2.8, Math.sqrt(1 + tx * tx));          // a leaning strand is wider when cut flat
        if (X[i] - WD[i] < x0) x0 = X[i] - WD[i];
        if (X[i] + WD[i] > x1) x1 = X[i] + WD[i];
        const d = reduced ? 1e9 : mod(PULSE.speed * (t - i * PULSE.lag) - y, PULSE.every);
        SIG[i] = d < PULSE.tail ? (1 - d / PULSE.tail) ** 2 : 0;
      }
      const ia = Math.max(0, Math.floor(x0 / cw)), ib = Math.min(Math.ceil(W / cw), Math.ceil(x1 / cw));
      const jw = Math.round(y / ch);
      for (let i = ia; i <= ib; i++) {
        const x = (i + 0.5) * cw;
        let k = -1, kz = -1e9, ku = 0, kn = 0;
        for (let m = 0; m < N; m++) {
          const u = (x - X[m]) / WD[m];
          if (u <= -1 || u >= 1) continue;
          const nz = Math.sqrt(1 - u * u), z = Z[m] + R[m] * nz;
          if (z > kz) { kz = z; k = m; ku = u; kn = nz; }
        }
        if (k < 0) continue;
        if (intro < 1) { const h = Math.sin(i * 12.9898 + jw * 78.233) * 43758.5453; if (h - Math.floor(h) > intro) continue; }

        // the normal: straight out of the strand, at a right angle to the way it runs
        const dt = ku * TX[k] + kn * TZ[k];
        let nx = ku - TX[k] * dt, ny = -TY[k] * dt, nz = kn - TZ[k] * dt;
        const nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= nl; ny *= nl; nz *= nl;
        const diff = Math.max(0, nx * LX + ny * LY + nz * LZ);
        const spec = Math.pow(Math.max(0, nx * HX + ny * HY + nz * HZ), 30);
        // the shadow of the strands that pass in front
        let shade = 1;
        for (let m = 0; m < N; m++) {
          if (m === k || Z[m] <= Z[k]) continue;
          const g = (Math.abs(x - X[m]) - WD[m]) / soft;
          if (g < 1) shade *= 0.42 + 0.58 * Math.max(0, g);
        }
        const sig = SIG[k];
        const rim = (1 - nz) * (1 - nz);                                // a little light on the edges, so a strand keeps its outline
        const lum = Math.min(1, (0.04 + 0.62 * diff * diff + 0.1 * rim) * shade + 0.5 * spec + sig * 0.3);
        const near = clamp((kz + depth) / (2 * depth), 0, 1);
        const alpha = Math.max((0.34 + 0.66 * near) * (0.5 + 0.5 * shade), sig * 0.9);
        const st = STYLE[k][Math.round(sig * SQ)][Math.round(alpha * AQ)];
        if (st !== style) { ctx.fillStyle = st; style = st; }
        ctx.fillText(RAMP[Math.min(NR - 1, 1 + Math.floor(lum * (NR - 1.001)))], x, (j + 0.5) * ch);
      }
    }
  }

  // ───────────────────────────────────────────── the canvas follows the window down the page
  // It is a little taller than the window and moves by whole rows, so the characters keep
  // their place on the page and the scrolling itself is done by the browser.
  function place(force) {
    const vTop = scrollY - stageTop, vBot = vTop + innerHeight;
    const covers = cT <= Math.max(0, vTop - 120) && cT + cH >= Math.min(H, vBot + 120) - ch;
    if (!force && covers) return false;
    cT = Math.round(clamp(vTop - (cH - innerHeight) / 2, 0, Math.max(0, H - cH)) / ch) * ch;
    canvas.style.transform = `translateY(${cT}px)`;
    return true;
  }

  function label() {
    names.textContent = '';
    if (z0 > 1e8) return;
    PEOPLE.forEach((p, i) => {
      const y = i === 3 ? j1 + 26 : z0 + (narrow ? 16 : 34);
      const el = document.createElement('span'), b = document.createElement('b');
      b.textContent = p.name;
      b.style.color = `rgb(${p.rgb.map((c, k) => Math.round(mix(INK[k], c, 0.8)))})`;
      el.append(b);
      if (p.agent && sc >= 0.88) el.append(p.agent);          // only where it fits between two strands
      el.style.left = `${Math.round(axisAt(y) + (LANE[i] + RL) * sc + (narrow ? 5 : 9))}px`;
      el.style.top = `${Math.round(y)}px`;
      names.append(el);
    });
  }

  function measure() {
    const sr = stage.getBoundingClientRect(), pr = page.getBoundingClientRect();
    if (!sr.width || !sr.height) return;
    stageLeft = sr.left + scrollX; stageTop = sr.top + scrollY; W = sr.width; H = sr.height;
    narrow = matchMedia('(max-width: 1219px)').matches;
    const padR = parseFloat(getComputedStyle(page).paddingRight) || 0;
    z0 = z1 = j0 = j1 = 1e9; windows = [];
    if (narrow) {
      openRamp = 130;
      const doc = document.querySelector('main .doc'), dr = doc.getBoundingClientRect();
      const free = sr.right - padR - dr.right + (parseFloat(getComputedStyle(doc).paddingRight) || 0);   // from the end of the text to the page's edge
      const fit = (free - 56) / (2 * (R4 + RS4));                // the scale at which the whole rope fits next to the text
      const beside = fit >= 0.5;
      sc = beside ? Math.min(0.8, fit) : clamp(W / 700, 0.52, 0.8);
      const out = (R4 + RS4) * sc;
      edge = beside ? W - padR - out : W + (R3 + RS3) * sc - 40;
      axis = Math.max(W / 2, W - 250);
      swing = Math.max(60, Math.abs(edge - axis) / 1.3);         // tall enough for the rope to cross at a slant
      for (const el of document.querySelectorAll('[data-rope-window]')) {
        const kind = el.dataset.ropeWindow;
        // top: not needed when the rope already shows whole. open: in, open, the fourth strand arrives,
        // closed again, out, and the block is made as tall as that takes.
        el.style.height = kind === 'open' ? `${Math.round(2 * swing + 265)}px` : beside ? '0px' : '';
        const r = el.getBoundingClientRect();
        if (!r.height) continue;
        const top = r.top + scrollY - stageTop, bot = top + r.height;
        windows.push({ top, bot, fromTop: kind === 'top' });
        if (kind === 'open') { z0 = top + swing - 5; z1 = bot - swing - 65; j1 = z0 + 150; j0 = j1 - 290; }
      }
    } else {
      const room = Math.min(W, pr.right - padR - sr.left);       // from the stage's left side to the page's right edge
      sc = clamp(room / 600, 0.62, 1.25); openRamp = OPEN;
      axis = room - (R4 + RS4) * sc;                             // the rope's right side sits on the page's right edge
      axisOpen = Math.min(axis, room - (LANE[3] + RL) * sc - 46);   // open, it also needs room for the last name
      const open = document.getElementById('rope-open'), join = document.getElementById('rope-join');
      if (open && join) {
        const o = open.getBoundingClientRect();
        z0 = o.top + scrollY - stageTop - 20; z1 = z0 + o.height + 50;
        j1 = join.getBoundingClientRect().top + scrollY - stageTop + 36; j0 = j1 - 620 * sc;
      }
    }

    const n = Math.ceil(H / STRING.step) + 2;
    if (U.length !== n) { U = new Float32Array(n); V = new Float32Array(n); }

    const dpr = Math.min(window.devicePixelRatio || 1, 2), fs = narrow ? 8 : 10;
    cH = Math.min(H, innerHeight + 2 * BUF);
    canvas.style.width = `${W}px`; canvas.style.height = `${cH}px`;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(cH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `400 ${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    cw = ctx.measureText('M').width; ch = Math.round(fs * 1.14);
    cRows = Math.ceil(cH / ch);
    place(true);
    label();
    draw(true);
  }

  let asked = false;
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; measure(); }); } };
  new ResizeObserver(ask).observe(page);
  addEventListener('resize', ask);
  site.onLang?.(ask);
  whenFont.then(ask);
  addEventListener('scroll', () => { if (place(false)) draw(true); }, { passive: true });
  measure();

  if (!reduced) {
    const frame = (now) => {
      requestAnimationFrame(frame);
      if (document.hidden || !W || now - last < 1000 / FPS - 2) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (now0 < 0) now0 = now;
      time = (now - now0) / 1000;
      stepString(dt / 2); stepString(dt / 2);
      draw(false);
    };
    requestAnimationFrame(frame);
  }
})();
