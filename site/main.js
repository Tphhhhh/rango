// rango website. No dependency, no build: this file runs as it is.
// Parts: language (EN/FR), the copy buttons, the masking line, the demo terminal.
// The rope is in rope.js, the app demo in demo.js.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const html = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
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
    's6.nonode': 'Pas de Node.js sur ton ordinateur ? Cette ligne l’installe, puis ouvre rango.',
    'req.tag': 'il te faut',
    'req.1': 'macOS, Linux ou Windows avec WSL',
    'req.2': 'Un compte Claude ou ChatGPT',
    'req.4': 'Chrome ou Edge pour la fenêtre de l’app',
    'req.auto': 'Node.js, git, Claude Code et GitHub CLI s’installent tout seuls s’ils manquent.',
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

  window.rango = { onLang: (fn) => onLang.push(fn), toggleLang: () => $('#lang').click(), reduced, copyText, whenFont, FONT };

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

  // the top bar gets its line once the page has moved under it
  const bar = $('#topbar');
  if (bar) { const onScroll = () => bar.classList.toggle('scrolled', scrollY > 8); addEventListener('scroll', onScroll, { passive: true }); onScroll(); }

  applyLang();
  initMask();
  initShell();
})();
