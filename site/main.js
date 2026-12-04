// rango website. No dependency, no build: this file runs as it is.
// Parts: language (EN/FR), the two rings drawn in characters, the masking line,
// the demo terminal, the wordmark, the status line. The app demo is in demo.js.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const html = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  const TAU = Math.PI * 2;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const whenFont = (document.fonts && document.fonts.load ? Promise.all([document.fonts.load(`400 12px ${FONT}`), document.fonts.load(`500 12px ${FONT}`)]) : Promise.resolve()).catch(() => {});

  // ───────────────────────────────────────────── language
  // English lives in the page; French is here. JS-driven parts read S().
  const FR = {
    'skip': 'Aller au contenu',
    'nav.how': 'comment ça marche', 'nav.team': 'équipe', 'nav.privacy': 'confidentialité', 'nav.cli': 'commandes',
    'hero.h1': 'Chaque agent sait<br>ce que fait<br>l’équipe.',
    'hero.lede': 'rango est un espace de travail partagé pour les équipes qui codent avec Claude Code et Codex. Quand quelqu’un modifie un fichier dont tu dépends, ton agent le sait à son prochain prompt.',
    'fact.0': '100 % open source et gratuit',
    'fact.1': 'Tourne sur vos ordinateurs',
    'fact.2': 'Sans clé API',
    'fact.3': 'Ton propre compte, Claude ou Codex',
    'copy': 'copier',

    's1.label': 'le moment',
    's1.h2': 'Un contrat change. <br>Tous les agents le savent.',
    's1.p': 'rango appelle <em>contrats</em> les fichiers dont toute l’équipe dépend : un schéma d’API, un format de données. Quand l’un d’eux change chez un coéquipier, le hub relaie l’info et ton agent la lit avec son prochain prompt. Essaie : c’est l’app, avec une équipe inventée. Tu es malik.',
    'demo.tag': 'démo live · équipe inventée',
    'beat.1': 'L’agent d’ines modifie un fichier contrat.',
    'beat.2': 'Le hub relaie le changement. Rien n’est poussé.',
    'beat.3': 'Ton agent l’apprend avec ton prochain prompt.',
    'replay': 'recommencer',

    's2.label': 'ce que tu obtiens',
    's2.h2': 'Une seule fenêtre pour tes agents <br>et ton équipe.',
    'f1.t': 'Une app pour travailler avec tes agents',
    'f1.p': 'Colle un lien GitHub pour ouvrir un repo. Lance des sessions Claude Code ou Codex et valide les commandes risquées en un clic. Worktrees, terminal et panneau Git sont intégrés.',
    'f1.pic': [
      '┌─────────┬──────────────────┐',
      '│ <b>▸ shop</b>  │ <b>&gt; corrige la 401</b> │',
      '│   api   │ ● Edit auth.ts   │',
      '│   docs  │ <u>? npm test</u>       │',
      '│         │   <b>[oui]</b>  [non]   │',
      '└─────────┴──────────────────┘'].join('\n'),
    'f2.t': 'Une vue d’équipe',
    'f2.p': 'Qui travaille sur quoi, quels fichiers partagés ont changé, diff à l’appui, et un brief que toute l’équipe peut modifier.',
    'f2.pic': [
      '<b>ines</b>   ● en cours    orders',
      '<b>malik</b>  ● en cours    checkout',
      '<b>lou</b>    ○ en attente  docs',
      '──────────────────────────────',
      '<u>api/schema.ts          +1 −1</u>',
      'brief v3 · modifié par ines'].join('\n'),
    'f3.t': 'Le contexte d’équipe pour tes agents',
    'f3.p': 'Claude Code le reçoit par des hooks. Les deux agents peuvent l’interroger via un serveur MCP.',
    'f3.pic': [
      '<b>contexte d’équipe</b>',
      '     │',
      '     ├── hooks ──▶ claude code',
      '     │',
      '     └── mcp ────▶ claude code',
      '                   codex'].join('\n'),
    'f4.t': 'Tout tourne sur vos ordinateurs',
    'f4.p': 'L’app tourne sur ton ordinateur. Un petit hub, sur l’ordinateur d’un coéquipier, relaie le contexte de l’équipe. rango n’a aucun serveur à lui.',
    'f4.pic': [
      'ines ─────┐',
      'malik ────┼──▶ <b>hub</b>',
      'lou ──────┘    sur le PC d’ines',
      '',
      'serveur rango  ✗ aucun'].join('\n'),
    'f5.t': 'Pas de clé API, le fournisseur de ton choix',
    'f5.p': 'rango pilote les commandes <code>claude</code> et <code>codex</code> auxquelles tu es déjà connecté : il utilise donc le compte que tu as déjà. Un coéquipier peut travailler avec Claude Code, un autre avec Codex.',
    'f5.pic': [
      '<b>malik</b>  claude code  compte Anthropic',
      '<b>ines</b>   codex        compte OpenAI',
      '<b>lou</b>    claude code  compte Anthropic',
      '',
      'clé api  ✗ aucune'].join('\n'),

    's3.label': 'travailler en équipe',
    's3.h2': 'Une équipe en trois étapes.',
    'st1.t': 'Crée l’équipe',
    'st1.p': 'Ouvre le repo de l’équipe dans l’app, va dans l’onglet <b>Équipe</b> et clique sur <b>Créer l’équipe</b>. Ton ordinateur héberge maintenant l’équipe : garde l’app ouverte.',
    'st2.t': 'Invite tes coéquipiers',
    'st2.p': 'Tape le pseudo GitHub d’un coéquipier et clique sur <b>Inviter</b>. Envoie-lui la ligne obtenue.',
    'st3.t': 'Il colle une ligne',
    'st3.p': 'Dans un terminal. Elle installe ce qui manque, même Node.js, connecte GitHub, clone le repo, montre ce qui sera partagé et demande son accord.',
    'inv.tag': 'la ligne',
    'inv.note': 'Usage unique, avec le certificat du hub à l’intérieur. Un coéquipier sur un autre réseau ? Coche <b>À distance</b> avant d’inviter : l’invitation passe alors par <a class="ul" href="https://tailscale.com/kb/1223/funnel" rel="noopener">Tailscale Funnel</a>. Seul l’hôte a besoin de Tailscale.',
    'inv.pic': [
      '<b>malik</b> ───────────────┐',
      'même wi-fi           │     ┌──────────────────┐',
      '                     ├────▶│ <b>hub</b>              │',
      '<b>lou</b> ─ ─ ─ ─ ─ ─ ─ ─ ─┘     │ sur le PC d’ines │',
      'à distance, via funnel     └──────────────────┘'].join('\n'),

    's4.label': 'ce qui est partagé',
    's4.h2': 'Tu vois exactement ce qui quitte <br>ton ordinateur.',
    'd.h1': '@@ partagé avec ton équipe @@',
    'd.a1': 'ton pseudo GitHub',
    'd.a2': 'le titre de chaque session <small>1re ligne de son 1er message, secrets masqués</small>',
    'd.a3': 'la branche, les fichiers modifiés, les commits',
    'd.a4': 'les diffs des fichiers contrat',
    'd.h2': '@@ jamais partagé @@',
    'd.r1': 'le reste de tes messages',
    'd.r2': 'les transcripts',
    'd.r3': 'les fichiers .env et les clés',
    'n1.t': 'Les secrets sont retirés sur ton ordinateur',
    'n1.p': 'Clés d’API, tokens et clés privées sont masqués avant tout envoi.',
    'n2.t': 'Seules les sessions rango sont partagées',
    'n2.p': 'Claude Code ou Codex utilisés ailleurs restent privés.',
    'n3.t': 'Mets en pause quand tu veux',
    'n3.p': '<code>rango pause</code> coupe le partage, <code>rango resume</code> le relance.',

    's5.label': 'commandes',
    's5.h2': 'À l’aise dans le terminal.',
    's5.p': 'Une équipe peut aussi tourner sans l’app, en ligne de commande. <code>hm</code> est un alias court de <code>rango</code>. Ce terminal est une démo avec une équipe inventée : clique sur une commande, ou tapes-en une.',
    'c.status': 'Montre ce que fait l’équipe',
    'c.doctor': 'Vérifie ce qui est cassé sur cet ordinateur',
    'c.preview': 'Montre exactement ce qui quitterait cet ordinateur',
    'c.pause': 'Coupe le partage',
    'c.resume': 'Relance le partage',
    'c.members': 'Liste les coéquipiers',
    'c.help': 'Tout le reste',
    'cli.tag': 'démo · équipe inventée',

    's6.label': 'démarrer',
    's6.h2': 'Démarre en une ligne.',
    'q1.t': 'Ouvre un repo.',
    'q1.p': 'Colle un lien GitHub, qui est cloné dans <code>~/rango</code>, ou choisis un dossier de ton ordinateur.',
    'q2.t': 'Lance une session.',
    'q2.p': 'Choisis Claude Code ou Codex et écris ce que tu veux faire.',
    's6.shortcut': 'Ajoute rango à ton bureau ou à ton lanceur d’apps :',
    'req.tag': 'il te faut',
    'req.1': 'macOS, Linux ou Windows avec WSL',
    'req.2': 'Node.js 22.18 ou plus, git et python3',
    'req.3': 'Claude Code ou Codex, installé et connecté',
    'req.4': 'Chrome ou Edge pour la fenêtre de l’app',
    'req.gh': 'Lire le code sur GitHub',
    'foot.mit': 'licence MIT',
    'foot.top': 'haut de page',
  };
  const EN = {};
  const DYN = {
    en: {
      title: 'rango · shared context for coding agents',
      copied: 'copied',
      notDemo: 'not part of this demo. The real one: npx rango-app app',
      tryHelp: 'not in this demo · try: rango help',
      helpFoot: 'hm is a short alias for rango · clear empties this terminal',
      help: [
        ['rango app', 'Open the app in its own window'],
        ['rango open', 'Open the app in a browser tab'],
        ['rango status', 'Show what the team is doing'],
        ['rango doctor', 'Check what is broken on this computer'],
        ['rango card preview', 'Show exactly what would leave this computer'],
        ['rango pause | resume', 'Stop or restart sharing'],
        ['rango member list', 'List teammates'],
        ['rango member revoke <name>', 'Remove a teammate'],
        ['rango init', 'Pick the contract files'],
        ['rango invite <name>', 'Print a single-use line for a teammate'],
        ['rango uninstall', 'Remove rango from this repo'],
      ],
      preview: ['Card as it would be sent now:', 'branch', 'files', 'contracts changed', 'redacted'],
    },
    fr: {
      title: 'rango · contexte partagé pour agents de code',
      copied: 'copié',
      notDemo: 'hors démo. La vraie : npx rango-app app',
      tryHelp: 'hors démo · essaie : rango help',
      helpFoot: 'hm est un alias court de rango · clear vide ce terminal',
      help: [
        ['rango app', 'Ouvre l’app dans sa propre fenêtre'],
        ['rango open', 'Ouvre l’app dans un onglet du navigateur'],
        ['rango status', 'Montre ce que fait l’équipe'],
        ['rango doctor', 'Vérifie ce qui est cassé sur cet ordinateur'],
        ['rango card preview', 'Montre exactement ce qui quitterait cet ordinateur'],
        ['rango pause | resume', 'Coupe ou relance le partage'],
        ['rango member list', 'Liste les coéquipiers'],
        ['rango member revoke <nom>', 'Retire un coéquipier'],
        ['rango init', 'Choisit les fichiers contrat'],
        ['rango invite <nom>', 'Affiche une ligne à usage unique pour un coéquipier'],
        ['rango uninstall', 'Retire rango de ce repo'],
      ],
      preview: ['Fiche telle qu’elle partirait maintenant :', 'branche', 'fichiers', 'contrats modifiés', 'masqué'],
    },
  };
  let lang = html.lang === 'fr' ? 'fr' : 'en';
  const S = (k) => DYN[lang][k] ?? DYN.en[k];
  const onLang = [];

  function applyLang() {
    for (const el of $$('[data-i18n]')) {
      const k = el.dataset.i18n;
      if (!(k in EN)) EN[k] = el.innerHTML;
      const v = lang === 'fr' ? FR[k] : EN[k];
      if (v != null && el.innerHTML !== v) el.innerHTML = v;
    }
    html.lang = lang;
    document.title = S('title');
    for (const fn of onLang) fn();
  }
  $('#lang').addEventListener('click', () => {
    lang = lang === 'fr' ? 'en' : 'fr';
    try { localStorage.setItem('rango-lang', lang); } catch { /* private window: the choice lasts for this visit */ }
    applyLang();
  });

  // ───────────────────────────────────────────── copy buttons
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* older browser, or no permission */ }
    try {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.append(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch { return false; }
  }
  for (const box of $$('[data-copy]')) {
    const btn = $('[data-copy-btn]', box), label = $('span', btn);
    let timer = 0;
    btn.addEventListener('click', async () => {
      if (!(await copyText(box.dataset.copy))) return;
      btn.classList.add('done'); label.textContent = S('copied');
      clearTimeout(timer);
      timer = setTimeout(() => { btn.classList.remove('done'); label.innerHTML = lang === 'fr' ? FR.copy : EN.copy; }, 1600);
    });
  }

  window.rango = { onLang: (fn) => onLang.push(fn), toggleLang: () => $('#lang').click(), reduced, copyText };

  // ───────────────────────────────────────────── a canvas that draws characters on a grid
  function grid(canvas, fontSize, onResize) {
    const ctx = canvas.getContext('2d');
    const g = { ctx, W: 0, H: 0, cw: 0, ch: 0, cols: 0, rows: 0, fs: 0, visible: false };
    g.fit = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      g.W = r.width; g.H = r.height;
      canvas.width = Math.round(g.W * dpr); canvas.height = Math.round(g.H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fs = fontSize(g.W);
      ctx.font = `400 ${g.fs}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      g.cw = ctx.measureText('M').width; g.ch = Math.round(g.fs * 1.12);
      g.cols = Math.ceil(g.W / g.cw); g.rows = Math.ceil(g.H / g.ch);
      onResize?.(g);
    };
    new ResizeObserver(() => g.fit()).observe(canvas);
    new IntersectionObserver(([e]) => { g.visible = e.isIntersecting; }, { rootMargin: '80px' }).observe(canvas);
    whenFont.then(() => g.fit());
    g.fit();
    return g;
  }
  // Runs draw(time) at most `fps` times a second, only while the canvas is on screen.
  function loop(g, fps, draw) {
    if (reduced) { const once = () => g.W && draw(0); whenFont.then(once); addEventListener('resize', once); once(); return; }
    let last = 0;
    const tick = (now) => {
      requestAnimationFrame(tick);
      if (!g.visible || document.hidden || !g.W || now - last < 1000 / fps - 2) return;
      last = now; draw(now);
    };
    requestAnimationFrame(tick);
  }
  const pointer = { x: -9999, y: -9999, nx: 0, ny: 0 };
  addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.nx = e.clientX / innerWidth - 0.5; pointer.ny = e.clientY / innerHeight - 0.5; }, { passive: true });

  // ───────────────────────────────────────────── hero: the two rings
  // The logo, taken literally: two linked rings, ray-marched for each character cell
  // and shaded with a ramp of characters. A signal runs around one ring, then the other.
  function initRings() {
    const canvas = $('#rings');
    if (!canvas) return;
    const RAMP = ' .,:;~+=*x%#@', NR = RAMP.length;
    const R = 1, r = 0.18, DX = 0.55, AL = 0.4, CAM = 6.5;
    const B = DX + R + r + 0.03, B2 = B * B;
    const ca = Math.cos(AL), sa = Math.sin(AL);
    const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
    const [lx, ly, lz] = norm([-0.52, 0.62, -0.58]);          // toward the lamp
    const [hx, hy, hz] = norm([lx, ly, lz - 1]);              // halfway between lamp and viewer
    const TA0 = Math.acos(DX / R), TB0 = Math.PI - TA0;       // where the rings cross, at the top
    const PERIOD = 9, TAIL = 1.35;
    const INK = '235,234,230';
    const AMBER = ['246,173,85', '246,173,85', '248,186,108', '252,211,160'];
    let unit = 200, cx = 0, cy = 0, yawP = 0, pitchP = 0, t0 = -1;

    const g = grid(canvas, (W) => (W < 860 ? 9.5 : 11.5), (g) => {
      const wide = innerWidth > 860;
      unit = wide ? Math.min(g.W * 0.126, g.H * 0.31, 236) : Math.min(g.W / 3.75, g.H / 2.55);
      cx = wide ? g.W * 0.755 : g.W * 0.5;
      cy = wide ? g.H * 0.51 : g.H * 0.52;
    });

    loop(g, 30, (now) => {
      const { ctx, cw, ch, cols, rows } = g;
      if (t0 < 0) t0 = now;
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, g.W, g.H);
      yawP += (pointer.nx - yawP) * 0.05; pitchP += (pointer.ny - pitchP) * 0.05;
      const yaw = reduced ? -0.3 : -0.55 + t * 0.19 + yawP * 0.5;
      const pitch = reduced ? 0.22 : 0.14 + 0.2 * Math.sin(t * 0.31) + pitchP * 0.35;
      const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      // object to world: turn around the vertical axis, then tip toward the viewer
      const m00 = cyw, m02 = syw, m10 = sp * syw, m11 = cp, m12 = -sp * cyw, m20 = -cp * syw, m21 = sp, m22 = cp * cyw;
      const ox = -CAM * m20, oy = -CAM * m21, oz = -CAM * m22;   // the eye, seen from the rings
      const s = reduced ? 2.2 : ((t / PERIOD) % 1) * 2 * TAU;
      const intro = reduced ? 1 : Math.min(1, t / 1.5);
      let lastStyle = '';

      for (let j = 0; j < rows; j++) {
        const wy = -((j + 0.5) * ch - cy) / unit;
        for (let i = 0; i < cols; i++) {
          const wx = ((i + 0.5) * cw - cx) / unit;
          const il = 1 / Math.sqrt(wx * wx + wy * wy + CAM * CAM);
          const dx = wx * il, dy = wy * il, dz = CAM * il;
          const b = -CAM * dz, disc = b * b - (CAM * CAM - B2);
          if (disc < 0) continue;                               // misses the sphere around both rings
          const sq = Math.sqrt(disc), tEnd = -b + sq;
          let tt = -b - sq;
          const ex = m00 * dx + m10 * dy + m20 * dz, ey = m11 * dy + m21 * dz, ez = m02 * dx + m12 * dy + m22 * dz;
          let hit = 0, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
          for (let k = 0; k < 46; k++) {
            const x = ox + tt * ex, y = oy + tt * ey, z = oz + tt * ez;
            ax = x + DX; ay = ca * y + sa * z; az = -sa * y + ca * z;
            const qa = Math.sqrt(ax * ax + ay * ay) - R, da = Math.sqrt(qa * qa + az * az) - r;
            bx = x - DX; by = ca * y - sa * z; bz = sa * y + ca * z;
            const qb = Math.sqrt(bx * bx + by * by) - R, db = Math.sqrt(qb * qb + bz * bz) - r;
            const d = da < db ? da : db;
            if (d < 0.005) { hit = da < db ? 1 : 2; break; }
            tt += d;
            if (tt > tEnd) break;
          }
          if (!hit) continue;
          if (intro < 1) { const h = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; if (h - Math.floor(h) > intro) continue; }

          // normal of the ring that was hit, back in world space
          const px = hit === 1 ? ax : bx, py = hit === 1 ? ay : by, pz = hit === 1 ? az : bz;
          const len = Math.sqrt(px * px + py * py) || 1e-6, k1 = (1 - R / len) / r;
          const nlx = px * k1, nly = py * k1, nlz = pz / r;
          const ny = hit === 1 ? ca * nly - sa * nlz : ca * nly + sa * nlz;
          const nz = hit === 1 ? sa * nly + ca * nlz : -sa * nly + ca * nlz;
          const wnx = m00 * nlx + m02 * nz, wny = m10 * nlx + m11 * ny + m12 * nz, wnz = m20 * nlx + m21 * ny + m22 * nz;
          const diff = Math.max(0, wnx * lx + wny * ly + wnz * lz);
          const spec = Math.pow(Math.max(0, wnx * hx + wny * hy + wnz * hz), 26);
          let lum = 0.05 + 0.6 * diff + 0.42 * spec;
          const near = 1 - (-CAM + tt * dz + B) / (2 * B);        // 1 close to the eye, 0 far
          let alpha = 0.26 + 0.74 * near;

          // the signal: once around ring 1 from the crossing, then once around ring 2
          const th = Math.atan2(py, px);
          let sig = 0;
          if (hit === 1) {
            let a = th - TA0; a -= Math.floor(a / TAU) * TAU;
            const d = s - a; if (d >= 0 && d < TAIL) sig = 1 - d / TAIL;
          } else {
            let a = TB0 - th; a -= Math.floor(a / TAU) * TAU;
            let d = s - TAU - a; if (d < 0) d += 2 * TAU;
            if (d < TAIL) sig = 1 - d / TAIL;
          }
          let style;
          if (sig > 0.04) {
            sig *= sig;
            lum = Math.min(1, lum + sig * 0.45);
            alpha = Math.max(alpha, 0.5 + 0.5 * sig);
            style = `rgba(${AMBER[Math.min(3, Math.floor(sig * 4))]},${alpha.toFixed(2)})`;
          } else style = `rgba(${INK},${(Math.round(alpha * 12) / 12).toFixed(2)})`;
          if (style !== lastStyle) { ctx.fillStyle = style; lastStyle = style; }
          ctx.fillText(RAMP[Math.min(NR - 1, 1 + Math.floor(Math.min(1, lum) * (NR - 1.001)))], (i + 0.5) * cw, (j + 0.5) * ch);
        }
      }
    });
  }

  // ───────────────────────────────────────────── footer: the name, in characters
  function initWordmark() {
    const canvas = $('#wordmark');
    if (!canvas) return;
    const RAMP = ' .:;+=x%#@', NR = RAMP.length, SS = 3;
    const off = document.createElement('canvas');
    const octx = off.getContext('2d', { willReadFrequently: true });
    let cov = new Float32Array(0);

    const g = grid(canvas, (W) => (W < 700 ? 8 : 11), (g) => {
      const { W, H, cw, ch } = g;
      g.cols = Math.floor(W / cw); g.rows = Math.floor(H / ch);
      off.width = g.cols * SS; off.height = g.rows * SS;
      octx.setTransform(SS / cw, 0, 0, SS / ch, 0, 0);          // real pixels to supersampled cells
      let size = 200;
      const measure = () => { octx.font = `500 ${size}px ${FONT}`; return octx.measureText('rango'); };
      let m = measure();
      const box = () => ({ w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent });
      size *= Math.min((g.cols * cw * 0.985) / box().w, (g.rows * ch * 0.93) / box().h);
      m = measure();
      const x = (g.cols * cw - box().w) / 2 + m.actualBoundingBoxLeft, y = (g.rows * ch - box().h) / 2 + m.actualBoundingBoxAscent;
      octx.fillStyle = octx.strokeStyle = '#fff'; octx.textAlign = 'left'; octx.textBaseline = 'alphabetic';
      octx.lineWidth = size * (W < 700 ? 0.035 : 0.012); octx.lineJoin = 'round';
      octx.fillText('rango', x, y); octx.strokeText('rango', x, y);
      const data = octx.getImageData(0, 0, off.width, off.height).data;
      cov = new Float32Array(g.cols * g.rows);
      for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) {
        let sum = 0;
        for (let v = 0; v < SS; v++) for (let u = 0; u < SS; u++) sum += data[((j * SS + v) * off.width + i * SS + u) * 4 + 3];
        cov[j * g.cols + i] = sum / (SS * SS * 255);
      }
    });

    loop(g, 24, (now) => {
      const { ctx, cw, ch, cols, rows } = g;
      if (cov.length !== cols * rows) return;
      const t = now / 1000, rect = canvas.getBoundingClientRect();
      const mx = pointer.x - rect.left, my = pointer.y - rect.top;
      ctx.clearRect(0, 0, g.W, g.H);
      let lastStyle = '';
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const c = cov[j * cols + i];
        const x = (i + 0.5) * cw, y = (j + 0.5) * ch;
        const dx = x - mx, dy = y - my, glow = reduced ? 0 : Math.exp(-(dx * dx + dy * dy) / 9000);
        if (c < 0.04 && glow < 0.12) continue;
        const wave = reduced ? 0.7 : 0.5 + 0.5 * Math.sin(i * 0.19 + j * 0.37 - t * 1.25);
        let v, alpha;
        if (c >= 0.04) { v = Math.min(1, c * (0.62 + 0.38 * wave) + glow * 0.35); alpha = 0.3 + 0.34 * c + 0.36 * glow; }
        else { const h = Math.sin(i * 12.9898 + j * 78.233 + Math.floor(t * 6)) * 43758.5453; if (h - Math.floor(h) > 0.4) continue; v = glow * 0.3; alpha = glow * 0.55; }
        const style = `rgba(235,234,230,${(Math.round(alpha * 14) / 14).toFixed(2)})`;
        if (style !== lastStyle) { ctx.fillStyle = style; lastStyle = style; }
        ctx.fillText(RAMP[Math.min(NR - 1, 1 + Math.floor(v * (NR - 1.001)))], x, y);
      }
    });
  }

  // ───────────────────────────────────────────── a secret, masked before it leaves
  function initMask() {
    const el = $('#mask-line');
    if (!el) return;
    // Made-up values, shaped so that no secret scanner takes them for real keys.
    const samples = [
      ['STRIPE_KEY=', 'sk_live_4eC3-demo-9HqL-yjWD', ''],
      ['Authorization: Bearer ', 'ghp_demo-x7Kq-2mPf-9LwZ', ''],
      ['postgres://', 'admin:hunter2', '@db.internal/shop'],
      ['"api_key": "', 'demo-7f2a9c4e1b-not-real', '"'],
    ];
    const show = (pre, mid, post, done = 0) => { el.innerHTML = `${esc(pre)}<s>${'█'.repeat(done)}</s><b>${esc(mid.slice(done))}</b>${esc(post)}`; };
    if (reduced) { const [p, m, q] = samples[0]; show(p, m, q, m.length); return; }
    let visible = false;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(el);
    (async () => {
      for (let n = 0; ; n = (n + 1) % samples.length) {
        const [pre, secret, post] = samples[n];
        while (!visible || document.hidden) await sleep(400);
        for (let i = 1; i <= secret.length; i++) { show(pre, secret.slice(0, i), ''); await sleep(16); }
        show(pre, secret, post);
        await sleep(1000);
        for (let i = 1; i <= secret.length; i++) { show(pre, secret, post, i); await sleep(26); }
        await sleep(2400);
      }
    })();
  }

  // ───────────────────────────────────────────── the demo terminal
  function initShell() {
    const out = $('#shell-out'), form = $('#shell-form'), input = $('#shell-input'), list = $('#cmds');
    if (!out) return;
    const HUB = 'https://192.168.1.24:7480';
    const state = { paused: false, busy: false, queue: [] };
    const iso = (minsAgo) => new Date(Date.now() - minsAgo * 60000).toISOString();
    const hhmm = (minsAgo) => new Date(Date.now() - minsAgo * 60000).toTimeString().slice(0, 5);
    const ok = '<span class="ok">✓</span>', ko = '<span class="er">✗</span>';

    const outputs = {
      status: () => [
        `<span class="hi">malik</span> · team demo · hub ${HUB}${state.paused ? ' · <span class="am">SHARING PAUSED (rango resume)</span>' : ''}`,
        `last card: published, observation 12 at ${iso(2)}`,
        '',
        'Contract lines:',
        `  <span class="am">[c4f2] ines/orders: api/schema.ts modified (+1 −1) · since ${hhmm(4)}</span>`,
        '',
        'Sessions:',
        '  ines/codex#1 · ines · working · rename price to amount in the order schema',
        '  malik/claude#1 · malik · working · add the POST /checkout endpoint',
        '  lou/claude#2 · lou · waiting · write the onboarding guide',
        '',
        'Brief v3 by ines',
      ],
      doctor: () => [
        `${ok} node                 /usr/local/bin/node v24.11.0`,
        `${ok} membership           malik in "demo"`,
        `${ok} clone enrolled       /home/malik/rango/shop`,
        `${ok} default branch       main`,
        `${ok} hub                  ${HUB} · certificate pinned`,
        `${ok} token                malik`,
        `${ok} circuit breaker      closed`,
        `${ok} claude hooks         SessionStart, UserPromptSubmit, Stop registered`,
        `${ok} last card            observation 12 at ${iso(2)}`,
        state.paused ? `${ko} sharing              paused (rango resume)` : `${ok} sharing              on`,
      ],
      preview: () => {
        const [head, branch, files, contracts, redacted] = S('preview');
        return [
          `<span class="hi">${head}</span>`,
          `  ${branch} checkout · add the POST /checkout endpoint`,
          `  ${files} (3): src/checkout.ts, src/routes.ts, api/openapi.yaml`,
          `  ${contracts}: api/openapi.yaml (+5 −0)`,
          `  <span class="am">${redacted}: api/openapi.yaml (stripe-key ×1)</span>`,
          '',
          '<span class="fa">--- api/openapi.yaml (modified, +5 −0)</span>',
          '<span class="add">+  /checkout:</span>',
          '<span class="add">+    post:</span>',
          '<span class="add">+      summary: Pay for an order</span>',
          '<span class="add">+      x-test-key: </span><span class="am">[masqué]</span>',
          '<span class="add">+      responses: { 201: { description: Paid } }</span>',
        ];
      },
      members: () => [
        `ines (host) · since ${iso(2 * 1440 + 312)}`,
        `<span class="hi">malik</span> · since ${iso(2 * 1440 + 305)}`,
        `lou · since ${iso(1440 + 95)}`,
        `alex · invitation pending until ${iso(-1410)}`,
      ],
      whoami: () => [`malik · team demo · hub ${HUB}`],
      pause: () => { state.paused = true; return ['<span class="am">sharing paused: no card leaves this laptop until rango resume</span>']; },
      resume: () => { state.paused = false; return ['<span class="ok">sharing resumed</span>']; },
      help: () => [...S('help').map(([c, d]) => `<span class="hi">${esc(c.padEnd(28))}</span>${esc(d)}`), '', `<span class="fa">${esc(S('helpFoot'))}</span>`],
    };

    function resolve(raw) {
      const words = raw.trim().replace(/\s+/g, ' ').split(' ');
      if (words[0] === 'npx') words.shift();
      const head = (words[0] || '').toLowerCase().replace(/@latest$/, '');
      if (head === 'clear' || head === 'cls') return 'clear';
      if (head === 'help') return outputs.help;
      if (!['rango', 'hm', 'rango-app'].includes(head)) return () => [`<span class="er">${esc(words[0])}: ${esc(S('tryHelp'))}</span>`];
      const sub = (words[1] || '').toLowerCase(), arg = (words[2] || '').toLowerCase();
      if (!sub || sub === 'help' || sub === '--help' || sub === '-h') return outputs.help;
      if (sub === 'status' || sub === 'doctor' || sub === 'whoami' || sub === 'pause' || sub === 'resume') return outputs[sub];
      if (sub === 'preview' || (sub === 'card' && arg === 'preview')) return outputs.preview;
      if (sub === 'member' && (!arg || arg === 'list')) return outputs.members;
      if (['app', 'open', 'init', 'invite', 'uninstall', 'hub', 'join', 'member', 'brief', 'card', 'session', 'mcp'].includes(sub)) return () => [`<span class="am">${esc(S('notDemo'))}</span>`];
      return () => [`<span class="er">rango: HM_BAD_USAGE unknown command ${esc(sub)} · rango --help</span>`];
    }
    const add = (cls, htmlText) => { const d = document.createElement('div'); d.className = `o ${cls}`; d.innerHTML = htmlText; out.append(d); out.scrollTop = out.scrollHeight; return d; };

    async function exec(raw, typed) {
      const cmd = raw.trim();
      if (!cmd) return;
      if (state.busy) { state.queue = [[raw, typed]]; return; }
      state.busy = true;
      for (const b of $$('button', list)) b.classList.toggle('on', b.dataset.run === cmd);
      const l = add('cmdline', '');
      if (typed || reduced) l.textContent = cmd;
      else for (const c of cmd) { l.textContent += c; await sleep(22); }
      if (!reduced) await sleep(typed ? 60 : 180);
      const res = resolve(cmd);
      if (res === 'clear') out.replaceChildren();
      else for (const row of res()) { add('', row); if (!reduced) await sleep(16); }
      state.busy = false;
      const next = state.queue.shift();
      if (next) exec(...next);
    }

    list.addEventListener('click', (e) => { const b = e.target.closest('button[data-run]'); if (b) exec(b.dataset.run, false); });
    form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; exec(v, true); });
    out.addEventListener('click', () => { if (!String(getSelection())) input.focus({ preventScroll: true }); });
    new IntersectionObserver((entries, io) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect(); exec('rango status', false);
    }, { threshold: 0.4 }).observe($('#shell'));
  }

  // ───────────────────────────────────────────── status line, top bar, reveals
  function initChrome() {
    const top = $('#topbar'), secEl = $('#sl-sec'), bar = $('#sl-bar'), pct = $('#sl-pct');
    const sections = $$('[data-sec]');
    const CELLS = 22;
    let queued = false;
    const update = () => {
      queued = false;
      const y = scrollY, max = Math.max(1, html.scrollHeight - innerHeight), p = Math.min(1, Math.max(0, y / max));
      top.classList.toggle('scrolled', y > 8);
      let cur = sections[0];
      for (const s of sections) if (s.getBoundingClientRect().top <= innerHeight * 0.45) cur = s;
      secEl.textContent = `${cur.dataset.sec} ${(lang === 'fr' && cur.dataset.nameFr) || cur.dataset.name}`;
      const n = Math.round(p * CELLS);
      bar.innerHTML = `<b>${'█'.repeat(n)}</b>${'░'.repeat(CELLS - n)}`;
      pct.textContent = `${Math.round(p * 100)}%`;
    };
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    onLang.push(update);
    update();

    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); }
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    for (const el of $$('.reveal')) io.observe(el);
  }

  applyLang();
  initChrome();
  initRings();
  initMask();
  initShell();
  initWordmark();
})();
