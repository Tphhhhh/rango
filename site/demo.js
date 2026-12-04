// The rango app, playable. A made-up team, no server: everything here is
// scripted. Labels and icons come from src/ui/app.js so the demo reads like the app.
// The visitor is malik (Claude Code). ines (Codex) changes a contract; malik's agent
// learns it with the next prompt.
(() => {
  'use strict';
  const root = document.getElementById('rg-app'), frame = document.getElementById('demo');
  if (!root || !frame || !window.rango) return;
  const { onLang, toggleLang, reduced, copyText } = window.rango;

  // ───────────────────────────────────────────── words, in both languages
  const STR = {
    en: {
      newSession: 'New session', openRepo: 'Open a repo', connected: 'team connected', you: 'you', noOpen: 'No session open',
      s1: 'add the POST /checkout endpoint', s2: 'fix the flaky cart test', sInes: 'rename price to amount in the order schema',
      reply: 'Reply…', ready: 'ready', busy: 'working',
      tabs: { session: 'Session', changes: 'Changes', git: 'Git', team: 'Team' },
      hideSide: 'Hide sidebar', showSide: 'Show sidebar', panel: 'Side panel', terminal: 'Terminal', toLight: 'Switch to light mode', toDark: 'Switch to dark mode',
      langOther: 'FR', langSwitch: 'Passer en français', close: 'Close', send: 'Send', stop: 'Stop',
      tryLabel: 'try', tryPrompt: 'add the tests for /checkout',
      thinking: 'Thinking…', wants: 'Claude wants to use Bash', allow: 'Allow', deny: 'Deny', allowed: 'Allowed', denied: 'Denied',
      acts: { read: (n) => `read ${n} file${n > 1 ? 's' : ''}`, edit: (n) => `edited ${n} file${n > 1 ? 's' : ''}`, cmd: (n) => `ran ${n} command${n > 1 ? 's' : ''}` },
      steps: (n) => `${n} steps`,
      note: 'rango · contract changed: api/schema.ts (ines/orders)',
      a1: '<p><code>POST /checkout</code> is in place. It checks the cart, then creates the order with <code>price</code>, as defined in <code>api/schema.ts</code>.</p><p>Next step: the tests.</p>',
      a2: '<p>Before I go on: ines renamed <code>price</code> to <code>amount</code> in <code>api/schema.ts</code>. Nothing is pushed yet, but I have the diff. I am moving the endpoint to <code>amount</code>, then writing the tests against it.</p>',
      a3ok: '<p>4 tests pass and the branch is on GitHub. <code>POST /checkout</code> reads and writes <code>amount</code>, like the contract.</p>',
      a3no: '<p>Understood, nothing is pushed. 4 tests pass on this computer and <code>POST /checkout</code> uses <code>amount</code>, like the contract.</p>',
      b1: '<p>The test depended on the order of two async calls. They now run one after the other: 20 runs, 20 passes.</p>',
      generic: '<p>This is a demo, so I stop here. In the real app, this prompt goes to your own Claude Code or Codex, on your own account.</p>',
      contracts: 'Contracts in progress', noContracts: 'No contract changed.', people: 'Right now', brief: 'Brief', save: 'Save', saved: 'Saved',
      briefBy: (who, when) => `Edited by ${who} ${when}`, justNow: 'just now', ago2h: '2h ago', members: 'Members', host: 'host', live: 'in a session', seen: 'seen 12m ago',
      invitePh: 'GitHub username', invite: 'Invite', copy: 'Copy', copied: 'Copied', inviteNote: 'To paste in a terminal (Mac, Linux, WSL). Single use, 2 h. In this demo the line joins nothing.',
      pending: 'invitation pending', seeDiff: 'See diff', hideDiff: 'Hide diff', modified: 'changed', now: 'now',
      states: { working: 'working', idle: 'ready', permission: 'needs you' },
      briefText: 'Checkout v1 ships this week.\nines: orders API · malik: checkout · lou: docs.\nAmounts are in cents.',
      env: 'Environment', context: 'Context', used: '4% used', repoFolder: 'repo folder', noSession: 'Open one of your sessions to see it here.',
      perm: { manual: 'asks before every edit and command', acceptEdits: 'edits accepted, commands need approval', auto: 'auto: approves what is safe by itself', plan: 'plan: proposes, changes nothing' },
      cats: ['Messages', 'Skills', 'System tools', 'System prompt', 'Free space'], beforeCompact: '930.4 k tokens before compaction',
      uncommitted: 'Not committed yet', committed: 'Committed, not in main yet', toPush: '1 commit to push', nFiles: (n) => `${n} file${n > 1 ? 's' : ''}`,
      noUpstream: 'Branch not on GitHub yet', upToDate: 'Up to date with origin/checkout', upToDateMain: 'Up to date with origin/fix-cart', pull: 'Pull', push: 'Push', prMerge: 'PR + merge',
      branches: 'Branches', here: 'here', notPushed: 'not on GitHub', lastOn: 'Latest on main', ago: (m) => (m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`), pushed: 'Pushed to GitHub.', nothingToPull: 'Nothing to pull.',
      modeTitle: 'Mode', modeHint: 'Shift+Tab: next mode', model: 'Model',
      modes: { manual: ['Ask', 'Asks before every edit and command.'], acceptEdits: ['Auto-accept edits', 'Edits without asking, asks before commands.'], auto: ['Auto', 'Does what is safe, asks for what is risky.'], plan: ['Plan', 'Explores and proposes a plan, changes nothing.'] },
      models: { opus: ['Opus 5.5', 'Most capable'], sonnet: ['Sonnet 5.5', 'Balanced'], haiku: ['Haiku 5.5', 'Fastest'] },
      mateInfo: 'A teammate’s session. You see what rango shares: its title, its branch, the changed files, the commits and the contract diffs. Never the conversation.',
      files: 'Files', commits: 'Commits', noCommit: 'No commit yet.', contract: 'contract',
      notDemo: 'That one is not in the demo. It works in the real app.',
    },
    fr: {
      newSession: 'Nouvelle session', openRepo: 'Ouvrir un repo', connected: 'équipe connectée', you: 'toi', noOpen: 'Aucune session ouverte',
      s1: 'ajoute l’endpoint POST /checkout', s2: 'corrige le test instable du panier', sInes: 'renomme price en amount dans le schéma des commandes',
      reply: 'Répondre…', ready: 'prête', busy: 'travaille',
      tabs: { session: 'Session', changes: 'Changements', git: 'Git', team: 'Équipe' },
      hideSide: 'Masquer la barre latérale', showSide: 'Afficher la barre latérale', panel: 'Panneau latéral', terminal: 'Terminal', toLight: 'Passer en mode clair', toDark: 'Passer en mode sombre',
      langOther: 'EN', langSwitch: 'Switch to English', close: 'Fermer', send: 'Envoyer', stop: 'Arrêter',
      tryLabel: 'essaie', tryPrompt: 'ajoute les tests de /checkout',
      thinking: 'Réfléchit…', wants: 'Claude veut utiliser Bash', allow: 'Autoriser', deny: 'Refuser', allowed: 'Autorisé', denied: 'Refusé',
      acts: { read: (n) => `lu ${n} fichier${n > 1 ? 's' : ''}`, edit: (n) => `a modifié ${n} fichier${n > 1 ? 's' : ''}`, cmd: (n) => `lancé ${n} commande${n > 1 ? 's' : ''}` },
      steps: (n) => `${n} étapes`,
      note: 'rango · contrat modifié : api/schema.ts (ines/orders)',
      a1: '<p><code>POST /checkout</code> est en place. Il vérifie le panier, puis crée la commande avec <code>price</code>, comme défini dans <code>api/schema.ts</code>.</p><p>Prochaine étape : les tests.</p>',
      a2: '<p>Avant de continuer : ines a renommé <code>price</code> en <code>amount</code> dans <code>api/schema.ts</code>. Rien n’est encore poussé, mais j’ai son diff. Je passe l’endpoint sur <code>amount</code>, puis j’écris les tests avec.</p>',
      a3ok: '<p>4 tests passent et la branche est sur GitHub. <code>POST /checkout</code> lit et écrit <code>amount</code>, comme le contrat.</p>',
      a3no: '<p>Compris, rien n’est poussé. 4 tests passent sur cet ordinateur et <code>POST /checkout</code> utilise <code>amount</code>, comme le contrat.</p>',
      b1: '<p>Le test dépendait de l’ordre de deux appels asynchrones. Ils s’exécutent maintenant l’un après l’autre : 20 lancements, 20 réussites.</p>',
      generic: '<p>C’est une démo, je m’arrête ici. Dans la vraie app, ce prompt part vers ton propre Claude Code ou Codex, sur ton propre compte.</p>',
      contracts: 'Contrats en cours', noContracts: 'Aucun contrat modifié.', people: 'En ce moment', brief: 'Brief', save: 'Enregistrer', saved: 'Enregistré',
      briefBy: (who, when) => `Modifié par ${who} ${when}`, justNow: 'à l’instant', ago2h: 'il y a 2h', members: 'Membres', host: 'hôte', live: 'en session', seen: 'vu il y a 12m',
      invitePh: 'Pseudo GitHub', invite: 'Inviter', copy: 'Copier', copied: 'Copié', inviteNote: 'À coller dans un terminal (Mac, Linux, WSL). Usage unique, 2 h. Dans cette démo, la ligne ne rejoint rien.',
      pending: 'invitation en attente', seeDiff: 'Voir le diff', hideDiff: 'Masquer le diff', modified: 'modifié', now: 'maintenant',
      states: { working: 'travaille', idle: 'prête', permission: 'attend ton accord' },
      briefText: 'Le checkout v1 sort cette semaine.\nines : API des commandes · malik : checkout · lou : docs.\nLes montants sont en centimes.',
      env: 'Environnement', context: 'Contexte', used: '4 % utilisé', repoFolder: 'dossier du repo', noSession: 'Ouvre une de tes sessions pour la voir ici.',
      perm: { manual: 'demande avant chaque modification et commande', acceptEdits: 'modifications acceptées, commandes sur accord', auto: 'auto : valide seul ce qui est sûr', plan: 'plan : propose sans rien modifier' },
      cats: ['Messages', 'Skills', 'Outils système', 'Prompt système', 'Espace libre'], beforeCompact: '930,4 k tokens avant compaction',
      uncommitted: 'Pas encore commité', committed: 'Commité, pas encore dans main', toPush: '1 commit à pousser', nFiles: (n) => `${n} fichier${n > 1 ? 's' : ''}`,
      noUpstream: 'Branche pas encore sur GitHub', upToDate: 'À jour avec origin/checkout', upToDateMain: 'À jour avec origin/fix-cart', pull: 'Pull', push: 'Push', prMerge: 'PR + merge',
      branches: 'Branches', here: 'ici', notPushed: 'pas sur GitHub', lastOn: 'Derniers commits sur main', ago: (m) => (m < 1 ? 'maintenant' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} j`), pushed: 'Poussé sur GitHub.', nothingToPull: 'Rien à récupérer.',
      modeTitle: 'Mode', modeHint: 'Maj+Tab : mode suivant', model: 'Modèle',
      modes: { manual: ['Demander', 'Demande avant chaque modification et commande.'], acceptEdits: ['Modifications auto', 'Modifie seul, demande avant les commandes.'], auto: ['Auto', 'Fait seul ce qui est sûr, demande pour le risqué.'], plan: ['Plan', 'Explore et propose un plan, sans rien modifier.'] },
      models: { opus: ['Opus 5.5', 'Le plus capable'], sonnet: ['Sonnet 5.5', 'Équilibré'], haiku: ['Haiku 5.5', 'Le plus rapide'] },
      mateInfo: 'La session d’un coéquipier. Tu vois ce que rango partage : son titre, sa branche, les fichiers modifiés, les commits et les diffs de contrat. Jamais la conversation.',
      files: 'Fichiers', commits: 'Commits', noCommit: 'Pas encore de commit.', contract: 'contrat',
      notDemo: 'Pas dans cette démo. Dans la vraie app, ça marche.',
    },
  };
  const T = () => STR[document.documentElement.lang === 'fr' ? 'fr' : 'en'];

  // ───────────────────────────────────────────── icons (paths from the app)
  const I = {
    sun: ['M10 6.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5z', 'M10 2.5V4', 'M10 16v1.5', 'M2.5 10H4', 'M16 10h1.5', 'M4.7 4.7l1.06 1.06', 'M14.24 14.24l1.06 1.06', 'M4.7 15.3l1.06-1.06', 'M14.24 5.76l1.06-1.06'],
    moon: ['M15.5 12.4A6 6 0 0 1 7.6 4.5a6 6 0 1 0 7.9 7.9z'],
    sidebar: ['M3.5 6a2.5 2.5 0 0 1 2.5-2.5h8A2.5 2.5 0 0 1 16.5 6v8a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 14z', 'M8 3.5v13'],
    panelR: ['M3.5 6a2.5 2.5 0 0 1 2.5-2.5h8A2.5 2.5 0 0 1 16.5 6v8a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 14z', 'M12 3.5v13'],
    sparkle: ['M9 3.5l1.4 3.8 3.8 1.4-3.8 1.4L9 13.9l-1.4-3.8L3.8 8.7l3.8-1.4z', 'M15 12.5l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z'],
    plan: ['M8 6h8', 'M8 10h8', 'M8 14h5', 'M4.5 6h.01', 'M4.5 10h.01', 'M4.5 14h.01'],
    plus: 'M10 4v12M4 10h12', chev: 'M6 8l4 4 4-4', up: ['M10 15V5', 'M5.5 9.5L10 5l4.5 4.5'], stop: 'M6 6h8v8H6z', check: 'M5 10.5l3 3 7-7', x: 'M6 6l8 8M14 6l-8 8',
    clip: 'M15 9.5l-5.3 5.3a3.2 3.2 0 0 1-4.5-4.5l5.9-5.9a2.1 2.1 0 0 1 3 3l-5.8 5.8a1.05 1.05 0 0 1-1.5-1.5l5.2-5.2',
    pencil: ['M13.5 4.5l2 2L8 14l-2.8.8L6 12z', 'M12 6l2 2'],
    monitor: ['M3 4.5h14v9H3z', 'M7.5 16.5h5', 'M10 13.5v3'], folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H8l1.5 1.5h6A1.5 1.5 0 0 1 17 8v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5z',
    cpu: ['M6 6h8v8H6z', 'M8 3v3M12 3v3M8 14v3M12 14v3M3 8h3M3 12h3M14 8h3M14 12h3'], shield: 'M10 3l6 2.5V10c0 3.5-2.6 6-6 7-3.4-1-6-3.5-6-7V5.5z',
    branch: ['M6 4v8', 'M6 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M14 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M14 8c0 3-4 3-8 4'],
    term: ['M3.5 4.5h13v11h-13z', 'M6.5 8.5l2 1.5-2 1.5', 'M10.5 12h3'], info: ['M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M10 9v4', 'M10 6.5v.5'],
    rings: ['M7.2 14.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4z', 'M12.8 14.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4z'],
  };
  const NS = 'http://www.w3.org/2000/svg';
  function icon(d) {
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true');
    for (const p of [].concat(d)) { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', p); s.append(e); }
    return s;
  }
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ───────────────────────────────────────────── the made-up world
  const PEOPLE = { malik: ['M', 'c0'], ines: ['I', 'c1'], lou: ['L', 'c2'] };
  const av = (who, cls = '') => h('span', { class: `rg-av ${PEOPLE[who][1]} ${cls}`, 'aria-hidden': 'true' }, PEOPLE[who][0]);
  const SESSIONS = { me1: { title: 's1', branch: 'checkout' }, me2: { title: 's2', branch: 'fix-cart' }, ines: { title: 'sInes', branch: 'orders' } };
  // The last commits on main, oldest first: [sha, subject, author, minutes ago].
  const TRUNK = [['4c5d6e7', 'Project setup', 'malik', 5760], ['e3a81f0', 'Product catalog', 'lou', 4320], ['9f8e7d6', 'Order schema v1', 'ines', 2880], ['b7c4d21', 'Cart: add and remove items', 'malik', 1500], ['a1b2c3d', 'Cart totals in cents', 'lou', 185]];
  const CONTRACT_DIFF = [['hunk', '@@ api/schema.ts'], ['', ' export interface Order {'], ['', '   items: Item[];'], ['del', '-  price: number;'], ['add', '+  amount: number;'], ['', ' }']];
  const fresh = () => ({
    theme: 'dark', side: true, panel: true, tab: 'team', view: 'me1', term: false,
    phase: 0,            // 0 quiet, 1 ines changed the contract, 2 my agent was told, 3 turn over
    adapted: false, committed: false, pushed: false, busy: false, mode: 'auto', model: 'opus', menu: null,
    teamDot: false, diffOpen: false, cardFresh: false, brief: null, briefSaved: false, invited: null, perm: null,
    threads: {
      me1: [{ k: 'user', key: 's1' }, { k: 'group', tools: [['Read', 'api/schema.ts'], ['Read', 'src/routes.ts'], ['Read', 'src/cart.ts'], ['Edit', 'src/checkout.ts'], ['Edit', 'src/routes.ts']] }, { k: 'ai', key: 'a1' }],
      me2: [{ k: 'user', key: 's2' }, { k: 'group', tools: [['Read', 'test/cart.test.ts'], ['Read', 'src/cart.ts'], ['Edit', 'test/cart.test.ts'], ['Bash', 'npm test -- cart --repeat 20']] }, { k: 'ai', key: 'b1' }],
    },
  });
  let st = fresh(), run = 0, started = false, toastTimer = 0;
  const narrow = () => frame.clientWidth <= 980;   // same limit as in demo.css
  class Stop extends Error {}
  const guard = (id) => { if (id !== run) throw new Stop(); };
  const wait = async (id, ms) => { if (!reduced) await sleep(ms); guard(id); };

  // ───────────────────────────────────────────── skeleton
  const side = h('aside', { class: 'rg-side' }), main = h('main', { class: 'rg-main' }), panel = h('aside', { class: 'rg-panel' });
  const scrim = h('button', { class: 'rg-scrim', type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: () => { st.side = false; st.panel = false; st.menu = null; layout(); } });
  const bar = h('div', { class: 'rg-bar' }), scroll = h('div', { class: 'rg-scroll' }), compWrap = h('div', { class: 'rg-composer-wrap' }), termBox = h('div');
  main.append(bar, scroll, compWrap, termBox);
  root.replaceChildren(side, main, panel, scrim);
  const input = h('textarea', { rows: '1', spellcheck: 'false', onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } }, oninput: () => syncSend() });

  function toast(msg) {
    root.querySelector('.rg-toast')?.remove();
    const t = h('div', { class: 'rg-toast', role: 'status' }, msg);
    root.append(t); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 3200);
  }
  const notDemo = () => toast(T().notDemo);

  function layout() {
    root.dataset.theme = frame.dataset.theme = st.theme;   // the frame's title bar follows the app's theme
    root.classList.toggle('no-side', !st.side);
    root.classList.toggle('no-panel', !st.panel);
    if (st.panel && st.tab === 'team') st.teamDot = false;
    renderBar(); renderPanel(); renderComposer();
  }

  // ───────────────────────────────────────────── sidebar
  function stateOf(view) {
    if (view === 'ines') return 'working';
    if (view === 'me1' && st.perm) return 'permission';
    if (view === 'me1' && st.busy) return 'spin';
    return 'idle';
  }
  const ind = (s) => h('span', { class: `rg-ind ${s}` }, s === 'spin' ? h('span', { class: 'rg-spin' }) : h('i'));
  function renderSide() {
    const t = T();
    const row = (view, when) => h('button', { class: 'rg-srow', type: 'button', 'aria-current': st.view === view ? 'true' : null, onclick: () => { st.view = view; if (narrow()) st.side = false; renderSide(); renderThread(); layout(); } },
      ind(stateOf(view)), h('span', { class: 'rg-t' }, t[SESSIONS[view].title]), h('span', { class: 'rg-when' }, when));
    const person = (who, meta, count, ...rows) => h('div', { class: 'rg-person' },
      h('div', { class: 'rg-person-head' }, av(who), h('span', {}, who), meta && h('span', { class: 'rg-pmeta' }, meta), count != null && h('span', { class: 'rg-pcount' }, String(count))), ...rows);
    side.replaceChildren(
      h('div', { class: 'rg-side-top' }, h('button', { class: 'rg-new', type: 'button', onclick: notDemo }, icon(I.plus), h('span', {}, t.newSession), h('kbd', {}, 'Alt N'))),
      h('nav', { class: 'rg-list' },
        h('div', { class: 'rg-proj-head' }, icon(I.chev), h('span', {}, 'shop')),
        person('malik', t.you, 2, row('me1', st.phase >= 2 ? t.now : '3m'), row('me2', '1h')),
        person('ines', null, 1, row('ines', t.now)),
        person('lou', null, null, h('div', { class: 'rg-person-empty' }, t.noOpen))),
      h('div', { class: 'rg-side-foot' },
        h('button', { class: 'rg-foot-btn', type: 'button', onclick: notDemo }, icon(I.folder), h('span', {}, t.openRepo)),
        h('span', { class: 'rg-conn', title: t.connected }, h('i'))));
  }

  // ───────────────────────────────────────────── top bar
  function renderBar() {
    const t = T(), s = SESSIONS[st.view];
    const ib = (ic, label, on, fn, cls = '') => h('button', { class: `rg-icon ${cls}`, type: 'button', title: label, 'aria-label': label, 'aria-pressed': on == null ? null : String(on), onclick: fn }, ic);
    bar.replaceChildren(
      ib(icon(I.sidebar), st.side ? t.hideSide : t.showSide, st.side, () => { st.side = !st.side; if (narrow() && st.side) st.panel = false; layout(); }),
      h('div', { class: 'rg-heading' }, h('span', { class: 'rg-crumb' }, 'shop'), h('span', { class: 'rg-title' }, t[s.title])),
      h('button', { class: 'rg-where', type: 'button', onclick: () => { st.tab = 'git'; st.panel = true; if (narrow()) st.side = false; layout(); } }, icon(I.branch), h('span', {}, s.branch), st.view === 'me1' && st.committed && !st.pushed && h('span', { class: 'up' }, '↑1')),
      h('div', { class: 'rg-tools' },
        ib(h('span', { class: 'rg-lang' }, t.langOther), t.langSwitch, null, toggleLang),
        ib(icon(st.theme === 'dark' ? I.sun : I.moon), st.theme === 'dark' ? t.toLight : t.toDark, null, (e) => { st.theme = st.theme === 'dark' ? 'light' : 'dark'; layout(); bar.querySelector('.theme')?.classList.add('flip'); }, 'theme'),
        ib(icon(I.term), t.terminal, st.term, () => { st.term = !st.term; renderTerm(); renderBar(); }),
        ib(icon(I.panelR), t.panel, st.panel, () => { st.panel = !st.panel; if (narrow() && st.panel) st.side = false; layout(); }, st.teamDot && !st.panel ? 'has-dot' : '')));
  }
  function renderTerm() {
    termBox.replaceChildren(st.term ? h('div', { class: 'rg-term rg-in' },
      h('div', { class: 'rg-term-head' }, h('span', { class: 'rg-ttab' }, icon(I.term), 'Terminal'), h('span', { class: 'rg-grow' }), h('button', { class: 'rg-icon sm', type: 'button', 'aria-label': T().close, onclick: () => { st.term = false; renderTerm(); renderBar(); } }, icon(I.x))),
      h('pre', { html: `<b>malik@laptop</b>:~/rango/shop$ git status -sb\n## ${SESSIONS[st.view === 'ines' ? 'me1' : st.view].branch}\n M src/routes.ts\n?? src/checkout.ts\n<b>malik@laptop</b>:~/rango/shop$ <i></i>` })) : '');
  }

  // ───────────────────────────────────────────── conversation
  const toolRow = ([name, sum]) => h('div', { class: 'rg-tool' }, h('span', { class: 'rg-st' }, icon(I.check)), h('span', { class: 'rg-tname' }, name), h('span', { class: 'rg-tsum' }, sum));
  function groupSummary(tools) {
    const t = T(), n = { read: 0, edit: 0, cmd: 0 };
    for (const [name] of tools) n[name === 'Read' ? 'read' : name === 'Bash' ? 'cmd' : 'edit']++;
    const parts = ['edit', 'read', 'cmd'].filter((k) => n[k]).map((k) => t.acts[k](n[k])).join(', ');
    return parts.charAt(0).toUpperCase() + parts.slice(1);
  }
  function itemNode(it) {
    const t = T();
    if (it.k === 'user') return h('div', { class: 'rg-user' }, h('div', {}, it.text ?? t[it.key]));
    if (it.k === 'ai') return h('div', { class: 'rg-ai', html: t[it.key] });
    if (it.k === 'tool') return toolRow([it.name, it.sum]);
    if (it.k === 'note') return h('div', { class: 'rg-note' }, icon(I.rings), h('span', {}, t.note));
    if (it.k === 'group') {
      const g = h('div', { class: `rg-tgroup ${it.open ? 'open' : ''}` });
      g.append(h('button', { class: 'rg-ghead', type: 'button', 'aria-expanded': String(!!it.open), onclick: () => { it.open = !it.open; g.classList.toggle('open', it.open); g.firstChild.setAttribute('aria-expanded', String(it.open)); } },
        h('span', { class: 'rg-st rg-chev' }, icon(I.chev)), h('span', { class: 'rg-tsum', style: 'font-family:inherit;font-size:13px' }, groupSummary(it.tools)), h('span', { class: 'rg-gcount' }, t.steps(it.tools.length))),
      h('div', { class: 'rg-glist' }, it.tools.map(toolRow)));
      return g;
    }
    if (it.k === 'perm') {
      const done = it.state !== 'ask';
      return h('div', { class: `rg-perm ${done ? 'done' : ''}` },
        h('div', { class: 'rg-ph' }, done ? `${t.wants} · ${it.state === 'allowed' ? t.allowed : t.denied}` : t.wants),
        h('div', { class: 'rg-pc' }, it.cmd),
        !done && h('div', { class: 'rg-pa' },
          h('button', { class: 'rg-btn', type: 'button', onclick: () => st.perm?.('denied') }, t.deny),
          h('button', { class: 'rg-btn primary', type: 'button', onclick: () => st.perm?.('allowed') }, t.allow)));
    }
    return h('div');
  }
  const toBottom = () => { scroll.scrollTop = scroll.scrollHeight; };
  function renderThread() {
    const t = T();
    if (st.view === 'ines') {
      const files = [['src/orders.ts', 12, 4, false]].concat(st.phase >= 1 ? [['api/schema.ts', 1, 1, true]] : []);
      scroll.replaceChildren(h('div', { class: 'rg-card' },
        h('h4', {}, t.sInes),
        h('div', { class: 'rg-card-meta' }, av('ines', 'sm'), h('span', {}, 'ines'), h('span', { class: 'rg-chip' }, 'Codex', h('span', { class: 'rg-sep' }, '·'), t.states.working), h('span', { class: 'rg-chip rg-mono' }, 'orders')),
        h('div', { class: 'rg-info' }, icon(I.info), h('span', {}, t.mateInfo)),
        h('div', { class: 'rg-sec' }, h('div', { class: 'rg-sec-title' }, `${t.files} · ${t.uncommitted.toLowerCase()}`),
          h('ul', { class: 'rg-files' }, files.map(([p, a, d, c]) => h('li', {}, h('span', { class: `fp ${c ? 'ct' : ''}` }, p, c ? ` · ${t.contract}` : ''), h('span', {}, h('span', { class: 'rg-plus' }, `+${a}`), ' ', h('span', { class: 'rg-minus' }, `−${d}`))))),
          st.phase >= 1 && diffNode(CONTRACT_DIFF)),
        h('div', { class: 'rg-sec' }, h('div', { class: 'rg-sec-title' }, t.commits), h('div', { class: 'rg-empty' }, t.noCommit))));
      scroll.scrollTop = 0;
      return;
    }
    const thread = h('div', { class: 'rg-thread' }, st.threads[st.view].map(itemNode));
    if (st.busy && st.view === 'me1' && st.thinking) thread.append(thinkingNode());
    scroll.replaceChildren(thread);
    toBottom();
  }
  const thinkingNode = () => h('div', { class: 'rg-thinking' }, h('span', { class: 'rg-spin' }), T().thinking);
  // Adds one item to my main session; draws it if that session is on screen.
  function push(it) {
    st.threads.me1.push(it);
    if (st.view !== 'me1') return null;
    const node = itemNode(it); node.classList.add('rg-in');
    scroll.firstChild.querySelector('.rg-thinking')?.remove();
    scroll.firstChild.append(node); toBottom();
    return node;
  }
  async function think(id, ms) {
    st.thinking = true;
    if (st.view === 'me1') { scroll.firstChild.append(thinkingNode()); toBottom(); }
    await wait(id, ms);
    st.thinking = false;
    scroll.querySelector('.rg-thinking')?.remove();
  }
  async function say(id, key) {
    const node = push({ k: 'ai', key });
    if (!node || reduced) return;
    const tokens = T()[key].match(/<[^>]+>|[^<\s]+\s*|\s+/g) || [];
    node.classList.add('streaming');
    for (let i = 1; i <= tokens.length; i++) {
      if (!node.isConnected) break;                      // re-drawn meanwhile (language, session): the full text is already there
      node.innerHTML = tokens.slice(0, i).join('');
      if (!tokens[i - 1].startsWith('<')) { toBottom(); await wait(id, 26 + Math.random() * 30); }
    }
    node.classList.remove('streaming');
  }

  // ───────────────────────────────────────────── composer
  function syncSend() {
    const b = compWrap.querySelector('.rg-send');
    if (b) b.disabled = !st.busy && !input.value.trim();
  }
  function closeMenu() { if (st.menu) { st.menu = null; renderComposer(); } }
  // The open menu lines up with the right edge of its button, but stays inside the composer.
  function placeMenu() {
    const composer = compWrap.querySelector('.rg-composer'), menu = composer?.querySelector('.rg-menu'), btn = composer?.querySelector('.rg-pick-btn[aria-expanded="true"]');
    if (!menu || !btn) return;
    const c = composer.getBoundingClientRect(), b = btn.getBoundingClientRect();
    menu.style.right = `${Math.max(8, Math.min(c.right - b.right, c.width - menu.offsetWidth - 8))}px`;
  }
  function renderComposer() {
    const t = T();
    if (st.view === 'ines') { compWrap.hidden = true; return; }
    compWrap.hidden = false;
    input.placeholder = t.reply;
    const opt = (sel, onclick, ic, label, desc, mode) => h('button', { class: 'rg-opt', type: 'button', role: 'option', 'aria-selected': String(sel), 'data-mode': mode, onclick },
      ic && h('span', { class: 'rg-mode-ico' }, ic), h('span', { class: 'rg-ot' }, h('span', { class: 'rg-ol' }, label), h('span', { class: 'rg-od' }, desc)), h('span', { class: 'rg-oc' }, sel && icon(I.check)));
    const modeIcon = (m) => icon({ manual: I.shield, acceptEdits: I.pencil, auto: I.sparkle, plan: I.plan }[m]);
    const pick = (key, cls, btnKids, dataMode) => h('div', { class: 'rg-pick' },
      h('button', { class: `rg-pick-btn ${cls}`, type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': String(st.menu === key), 'data-mode': dataMode, onclick: (e) => { e.stopPropagation(); st.menu = st.menu === key ? null : key; renderComposer(); } }, btnKids));
    const modeMenu = h('div', { class: 'rg-menu', role: 'listbox', style: 'width:372px' }, h('div', { class: 'rg-menu-head' }, t.modeTitle, h('span', {}, t.modeHint)),
      Object.keys(t.modes).map((m) => opt(st.mode === m, () => { st.mode = m; st.menu = null; layout(); }, modeIcon(m), t.modes[m][0], t.modes[m][1], m)));
    const modelMenu = h('div', { class: 'rg-menu', role: 'listbox', style: 'width:240px' }, h('div', { class: 'rg-menu-head' }, t.model),
      Object.keys(t.models).map((m) => opt(st.model === m, () => { st.model = m; st.menu = null; layout(); }, null, t.models[m][0], t.models[m][1])));
    const ring = h('span', { class: 'rg-uring', 'aria-hidden': 'true', html: '<svg viewBox="0 0 20 20"><circle class="bg" cx="10" cy="10" r="7.2"/><circle class="fg" cx="10" cy="10" r="7.2" stroke-dasharray="12 45.2" transform="rotate(-90 10 10)"/></svg>' });
    const tryRow = h('div', { class: 'rg-try', hidden: st.view !== 'me1' || st.phase >= 2 || st.busy }, h('span', {}, `${t.tryLabel} →`), h('button', { type: 'button', onclick: () => { input.value = t.tryPrompt; submit(); } }, t.tryPrompt));
    compWrap.replaceChildren(tryRow, h('div', { class: 'rg-composer' }, input,
      h('div', { class: 'rg-comp-foot' },
        h('button', { class: 'rg-icon', type: 'button', 'aria-label': 'Attach', onclick: notDemo }, icon(I.clip)),
        h('span', { class: 'rg-chip agent' }, 'Claude', h('span', { class: 'rg-sep' }, '·'), st.busy && st.view === 'me1' ? t.busy : t.ready),
        h('span', { class: 'rg-grow' }),
        pick('mode', '', [modeIcon(st.mode), h('span', { class: 'rg-ml' }, t.modes[st.mode][0]), icon(I.chev)], st.mode),
        pick('model', 'model', [icon(I.cpu), h('span', { class: 'rg-ml' }, t.models[st.model][0]), icon(I.chev)]),
        ring,
        h('button', { class: `rg-send ${st.busy && st.view === 'me1' ? 'stop' : ''}`, type: 'button', 'aria-label': st.busy ? t.stop : t.send, onclick: submit }, icon(st.busy && st.view === 'me1' ? I.stop : I.up))),
      st.menu === 'mode' ? modeMenu : st.menu === 'model' ? modelMenu : null));
    placeMenu();
    syncSend();
  }
  document.addEventListener('click', (e) => { if (st.menu && !e.target.closest('.rg-pick, .rg-menu')) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  // ───────────────────────────────────────────── right panel
  const sec = (title, ...kids) => h('div', { class: 'rg-sec' }, title && h('div', { class: 'rg-sec-title' }, title), ...kids);
  const diffNode = (rows) => h('pre', { class: 'rg-diff' }, rows.map(([c, l]) => h('span', { class: c }, l)));
  const fileRows = (files) => h('ul', { class: 'rg-files' }, files.map(([p, a, d]) => h('li', {}, h('span', { class: 'fp' }, p), h('span', {}, h('span', { class: 'rg-plus' }, `+${a}`), ' ', h('span', { class: 'rg-minus' }, `−${d}`)))));
  function tabSession(t) {
    if (st.view === 'ines') return [h('div', { class: 'rg-empty' }, t.noSession)];
    const env = (ic, main, sub) => h('div', { class: 'rg-env' }, icon(ic), h('span', {}, main, sub && h('small', {}, ` · ${sub}`)));
    const rows = [['rg-k-msg', '21.4 k', '2.1 %'], ['rg-k-skill', '9.9 k', '1 %'], ['rg-k-sys', '2.7 k', '0.3 %'], ['rg-k-prompt', '2.7 k', '0.3 %'], ['rg-k-free', '930.4 k', '93 %']];
    return [
      sec(t.env, env(I.monitor, 'Ubuntu 24.04 LTS'), env(I.folder, 'shop', '~/rango/shop'), env(I.branch, SESSIONS[st.view].branch, t.repoFolder),
        env(I.cpu, 'Claude', `claude-${st.model}-5-5`), env(I.shield, t.perm[st.mode])),
      sec(t.context, h('div', { class: 'rg-ctx-head' }, h('b', {}, t.used), h('span', { class: 'rg-muted' }, '36.7 k / 1 M')),
        h('div', { class: 'rg-ctx-bar' }, h('span', { class: 'rg-k-msg', style: 'width:2.1%' }), h('span', { class: 'rg-k-skill', style: 'width:1%' }), h('span', { class: 'rg-k-sys', style: 'width:.5%' }), h('span', { class: 'rg-k-prompt', style: 'width:.5%' })),
        rows.map(([k, v, p], i) => h('div', { class: 'rg-ctx-row' }, h('i', { class: k }), h('span', {}, t.cats[i]), h('span', { class: 'v' }, v), h('span', { class: 'v' }, p))),
        h('div', { class: 'rg-row' }, t.beforeCompact)),
    ];
  }
  function tabChanges(t) {
    if (st.view === 'ines') return [h('div', { class: 'rg-empty' }, t.noSession)];
    if (st.view === 'me2') return [sec(`${t.uncommitted} · ${t.nFiles(1)}`, fileRows([['test/cart.test.ts', 4, 2]]),
      diffNode([['hunk', '@@ test/cart.test.ts'], ['del', '-  const [a, b] = await Promise.all([add(1), add(2)]);'], ['add', '+  const a = await add(1);'], ['add', '+  const b = await add(2);'], ['', '   expect(total()).toBe(a + b);']]))];
    const files = st.adapted ? [['src/checkout.ts', 42, 0], ['src/routes.ts', 3, 0], ['test/checkout.test.ts', 31, 0]] : [['src/checkout.ts', 42, 0], ['src/routes.ts', 3, 0]];
    const diff = st.adapted
      ? [['hunk', '@@ src/checkout.ts'], ['', '   const order = await createOrder({'], ['', '     items: cart.items,'], ['del', '-    price: cart.total,'], ['add', '+    amount: cart.total,'], ['', '   });']]
      : [['hunk', '@@ src/checkout.ts'], ['add', '+export async function checkout(cart: Cart) {'], ['add', '+  const order = await createOrder({'], ['add', '+    items: cart.items,'], ['add', '+    price: cart.total,'], ['add', '+  });'], ['add', '+  return { status: 201, order };'], ['add', '+}']];
    return [sec(`${st.committed ? t.committed : t.uncommitted} · ${t.nFiles(files.length)}`, fileRows(files), diffNode(diff))];
  }
  function tabGit(t) {
    const mine = st.view === 'me2' ? 'fix-cart' : 'checkout';
    const state = st.view === 'me2' ? t.upToDateMain : st.pushed ? t.upToDate : st.committed ? `${t.toPush} · ${t.noUpstream.toLowerCase()}` : t.noUpstream;
    const commit = ([sha, subj, who, mins]) => h('div', { class: 'rg-commit', title: sha }, h('span', { class: 'subj' }, subj), h('span', { class: 'by' }, `${who} · ${t.ago(mins)}`));
    return [
      sec(null, h('div', { class: 'rg-git-state' }, h('span', { class: 'br' }, mine), ' ', state),
        h('div', { class: 'rg-git-actions' },
          h('button', { class: 'rg-btn small', type: 'button', onclick: () => toast(t.nothingToPull) }, t.pull),
          h('button', { class: 'rg-btn small', type: 'button', disabled: st.view !== 'me1' || !st.committed || st.pushed || st.busy, onclick: () => { st.pushed = true; st.gitMsg = true; layout(); } }, t.push),
          h('button', { class: 'rg-btn small', type: 'button', onclick: notDemo }, t.prMerge)),
        st.gitMsg && st.pushed && h('div', { class: 'rg-git-msg' }, t.pushed)),
      sec(t.branches, branchGraph(t, mine)),
      sec(t.lastOn, ...[...TRUNK].reverse().map(commit)),
    ];
  }
  // The branch graph of the app's Git panel (branchGraph in src/ui/app.js): main is the
  // trunk, oldest commit on the left; each branch leaves it at the commit it started
  // from and ends on its owner's badge. Latest fork point on top, so lines never cross.
  function sv(tag, attrs, ...kids) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, String(v));
    for (const k of kids) if (k != null && k !== false) e.append(k);
    return e;
  }
  function branchGraph(t, mine) {
    const n = TRUNK.length, W = 312, L = 10, TR = 140, TOP = 18, ROW = 44, X = TR + 30;
    const xOf = (i) => L + (i * (TR - L)) / (n - 1);
    const branches = [
      { name: 'checkout', who: 'malik', fork: n - 1, ahead: st.committed ? 1 : 0, pushed: st.pushed },
      { name: 'orders', who: 'ines', fork: n - 2, ahead: 1, pushed: false },
      { name: 'fix-cart', who: 'malik', fork: n - 3, ahead: 2, pushed: true },
    ];
    const svg = sv('svg', { viewBox: `0 0 ${W} ${TOP + branches.length * ROW + 12}`, class: 'rg-ggraph', role: 'img', 'aria-label': `main · ${branches.map((b) => b.name).join(', ')}` });
    svg.append(sv('line', { x1: L - 6, y1: TOP, x2: TR, y2: TOP, class: 'rg-trunk' }));
    TRUNK.forEach(([sha, subj, who, mins], i) => svg.append(sv('circle', { cx: xOf(i), cy: TOP, r: i === n - 1 ? 5 : 3.5, class: 'rg-tdot' }, sv('title', {}, `${sha} · ${subj}\n${who} · ${t.ago(mins)}`))));
    svg.append(sv('text', { x: TR + 14, y: TOP + 4 }, sv('tspan', { class: 'rg-gname' }, 'main'), sv('tspan', { class: 'rg-gsub', dx: 6 }, t.ago(TRUNK[n - 1][3]))));
    branches.forEach((b, k) => {
      const y = TOP + ROW * (k + 1), cur = b.name === mine, behind = n - 1 - b.fork;
      const color = `var(--${PEOPLE[b.who][1].replace('c', 'p')})`;
      const xf = xOf(b.fork), bend = Math.min(xf + 20, TR);
      const sub = [cur && t.here, b.ahead && `↑${b.ahead}`, behind && `↓${behind}`, !b.pushed && t.notPushed].filter(Boolean).join(' · ');
      svg.append(sv('g', { class: `rg-gline${cur ? ' cur' : ''}` },
        sv('title', {}, `${b.name} · ${b.who}`),
        sv('rect', { x: 0, y: y - ROW / 2, width: W, height: ROW, class: 'rg-ghit' }),
        sv('path', { d: `M ${xf} ${TOP} C ${xf} ${y - 12}, ${xf} ${y}, ${bend} ${y} L ${TR} ${y}`, class: 'rg-gbr', style: `stroke:${color}` }),
        sv('circle', { cx: TR, cy: y, r: 4.5, style: `fill:${color}` }),
        cur && sv('circle', { cx: TR, cy: y, r: 8, class: 'rg-gring', style: `stroke:${color}` }),
        sv('circle', { cx: TR + 15, cy: y, r: 9.5, style: `fill:${color}` }),
        sv('text', { x: TR + 15, y: y + 3, class: 'rg-gini', 'text-anchor': 'middle' }, PEOPLE[b.who][0]),
        sv('text', { x: X, y: y - 2, class: 'rg-gname' }, b.name),
        sv('text', { x: X, y: y + 12, class: 'rg-gsub' }, sub)));
    });
    return svg;
  }
  function tabTeam(t) {
    const contracts = st.phase === 0 ? h('div', { class: 'rg-empty' }, t.noContracts)
      : h('div', { class: `rg-cl ${st.cardFresh ? 'fresh' : ''}` }, h('div', { class: 'rg-cp' }, 'api/schema.ts'),
        h('div', { class: 'rg-cw' }, av('ines', 'sm'), h('span', {}, 'ines/orders'), h('span', { class: 'lbl' }, `${t.modified} (+1 −1)`), h('span', {}, `· ${t.justNow}`)),
        h('div', { class: 'rg-cact' }, h('button', { class: 'rg-btn small', type: 'button', onclick: () => { st.diffOpen = !st.diffOpen; renderPanel(); } }, st.diffOpen ? t.hideDiff : t.seeDiff)),
        st.diffOpen && diffNode(CONTRACT_DIFF));
    st.cardFresh = false;
    const mate = (who, state, title) => h('div', { class: 'rg-mate' }, av(who, 'sm'), h('span', {}, who), ind(state), h('span', { class: 'rg-mt rg-muted' }, title));
    const briefText = st.brief ?? t.briefText;
    const area = h('textarea', { class: 'rg-brief', spellcheck: 'false', 'aria-label': t.brief, oninput: (e) => { st.brief = e.target.value; st.briefSaved = false; saveBtn.disabled = false; saveBtn.textContent = t.save; } });
    area.value = briefText;
    const saveBtn = h('button', { class: 'rg-btn small', type: 'button', disabled: st.brief == null || st.briefSaved, onclick: () => { st.briefSaved = true; renderPanel(); } }, st.briefSaved ? t.saved : t.save);
    const member = (who, role, status) => h('div', { class: 'rg-mate' }, av(who, 'sm'), h('span', { class: 'rg-mt' }, who, role && h('span', { class: 'rg-muted' }, ` · ${role}`)), h('span', { class: 'rg-ms' }, status));
    const nameInput = h('input', { type: 'text', placeholder: t.invitePh, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': t.invitePh, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); invite(); } } });
    const invite = () => { const n = nameInput.value.trim().replace(/[^A-Za-z0-9-]/g, '').slice(0, 39); if (!n) return nameInput.focus(); st.invited = n; renderPanel(); };
    const line = st.invited && `npx rango-app@latest join hm1.demo${btoa(st.invited).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}`;
    return [
      sec(t.contracts, contracts),
      sec(t.people, mate('ines', 'working', t.sInes)),
      sec(t.brief, area, h('div', { class: 'rg-row' }, h('span', {}, st.briefSaved ? t.briefBy(t.you, t.justNow) : t.briefBy('ines', t.ago2h)), h('span', { class: 'rg-grow' }), saveBtn)),
      sec(t.members, member('ines', t.host, t.live), member('malik', t.you, t.live), member('lou', null, t.seen),
        st.invited && h('div', { class: 'rg-mate' }, h('span', { class: 'rg-av sm pending' }, st.invited[0].toUpperCase()), h('span', { class: 'rg-mt' }, st.invited), h('span', { class: 'rg-ms' }, t.pending)),
        h('div', { class: 'rg-field' }, nameInput, h('button', { class: 'rg-btn small', type: 'button', onclick: invite }, t.invite)),
        line && h('div', { class: 'rg-copyline' }, h('code', {}, line), h('button', { class: 'rg-btn small', type: 'button', onclick: async (e) => { if (await copyText(line)) e.currentTarget.textContent = t.copied; } }, t.copy)),
        line && h('p', { class: 'rg-hint' }, t.inviteNote)),
    ];
  }
  function renderPanel() {
    const t = T(), keep = panel.querySelector('.rg-body')?.scrollTop ?? 0, focusBrief = document.activeElement?.classList?.contains('rg-brief');
    const tabs = ['session', 'changes', 'git', 'team'].map((k) => h('button', { class: `rg-ptab ${k === 'team' && st.teamDot ? 'has-dot' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(st.tab === k), onclick: () => { st.tab = k; layout(); } }, t.tabs[k]));
    const body = h('div', { class: 'rg-body', role: 'tabpanel' }, ({ session: tabSession, changes: tabChanges, git: tabGit, team: tabTeam })[st.tab](t));
    panel.replaceChildren(h('div', { class: 'rg-tabs', role: 'tablist' }, tabs, h('button', { class: 'rg-icon sm', type: 'button', 'aria-label': t.close, onclick: () => { st.panel = false; layout(); } }, icon(I.x))), body);
    body.scrollTop = keep;
    if (focusBrief) panel.querySelector('.rg-brief')?.focus();
  }

  // ───────────────────────────────────────────── the story
  const beats = [...document.querySelectorAll('#beats .beat')];
  function showBeats() {
    const cur = st.phase === 0 ? 0 : st.phase === 1 ? 2 : 3;      // the step the visitor is on
    beats.forEach((b, i) => { b.classList.toggle('done', i < cur); b.classList.toggle('on', i === cur); });
  }
  function contractArrives() {
    if (st.phase !== 0) return;
    st.phase = 1; st.cardFresh = true; st.teamDot = !(st.panel && st.tab === 'team');
    renderSide(); if (st.view === 'ines') renderThread();
    layout(); showBeats();
  }
  async function submit() {
    if (st.view !== 'me1' && st.view !== 'me2') return;
    if (st.busy) { if (st.view === 'me1') stopTurn(); return; }
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    if (st.view === 'me2') {                              // the quiet session: one canned answer
      st.threads.me2.push({ k: 'user', text }, { k: 'ai', key: 'generic' });
      renderThread(); syncSend();
      return;
    }
    const id = ++run;
    st.busy = true; st.menu = null;
    push({ k: 'user', text });
    renderSide(); layout();
    try {
      if (st.phase === 0) { await wait(id, 500); contractArrives(); }
      if (st.phase === 1) {
        await wait(id, 650);
        st.phase = 2; showBeats(); renderComposer();
        push({ k: 'note' });
        await think(id, 1100);
        push({ k: 'tool', name: 'rango', sum: 'contract_diff api/schema.ts' });
        await wait(id, 500);
        await say(id, 'a2');
        await wait(id, 350);
        push({ k: 'tool', name: 'Edit', sum: 'src/checkout.ts' }); await wait(id, 450);
        push({ k: 'tool', name: 'Write', sum: 'test/checkout.test.ts' }); await wait(id, 550);
        st.adapted = true; layout();
        push({ k: 'tool', name: 'Bash', sum: 'npm test -- checkout' }); await wait(id, 900);
        push({ k: 'tool', name: 'Bash', sum: 'git commit -am "Add POST /checkout"' }); st.committed = true; layout(); await wait(id, 600);
        const card = { k: 'perm', cmd: 'git push -u origin checkout', state: 'ask' };
        push(card);
        const answer = await new Promise((res) => { st.perm = res; renderSide(); });
        st.perm = null; guard(id);
        card.state = answer; renderThread(); renderSide();
        if (answer === 'allowed') { await wait(id, 500); push({ k: 'tool', name: 'Bash', sum: 'git push -u origin checkout' }); st.pushed = true; layout(); }
        await think(id, 700);
        await say(id, answer === 'allowed' ? 'a3ok' : 'a3no');
        st.phase = 3;
      } else {
        await think(id, 800);
        await say(id, 'generic');
      }
    } catch (e) { if (!(e instanceof Stop)) throw e; return; }
    st.busy = false;
    renderSide(); layout(); showBeats();
  }
  function stopTurn() {
    run++;
    st.perm?.(null); st.perm = null; st.busy = false; st.thinking = false;
    for (const it of st.threads.me1) if (it.k === 'perm' && it.state === 'ask') it.state = 'denied';
    if (st.phase === 2) st.phase = 3;
    renderSide(); renderThread(); layout(); showBeats();
  }
  function reset() {
    run++; st.perm?.(null);
    const keep = { theme: st.theme };
    st = Object.assign(fresh(), keep);
    if (narrow()) { st.side = false; st.panel = false; }
    input.value = '';
    renderSide(); renderThread(); renderTerm(); layout(); showBeats();
    arm();
  }
  // ines's change arrives a moment after the demo comes into view.
  function arm() {
    if (!started) return;
    const id = run;
    setTimeout(() => { if (id === run) contractArrives(); }, reduced ? 0 : 3200);
  }

  document.getElementById('replay')?.addEventListener('click', reset);
  onLang(() => { renderSide(); renderThread(); renderTerm(); layout(); });
  let wasNarrow = narrow();
  new ResizeObserver(() => {
    const n = narrow();
    if (n === wasNarrow) return;
    wasNarrow = n; st.side = !n; st.panel = !n; layout();
  }).observe(frame);
  if (wasNarrow) { st.side = false; st.panel = false; }
  renderSide(); renderThread(); renderTerm(); layout(); showBeats();
  new IntersectionObserver((entries, io) => {
    if (!entries[0].isIntersecting) return;
    io.disconnect(); started = true; arm();
  }, { threshold: 0.3 }).observe(frame);
})();
