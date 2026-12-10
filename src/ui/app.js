// rango app. Everything coming from agents or teammates is rendered as
// text nodes (never innerHTML); the tiny markdown renderer builds DOM nodes.
// French or English: the browser's, unless the FR/EN button chose (kept for this viewer).
const SYS_FR = (navigator.language || 'fr').toLowerCase().startsWith('fr');
const FR = (() => { try { const v = localStorage.getItem('hm.lang'); if (v === 'fr' || v === 'en') return v === 'fr'; } catch { /* storage blocked */ } return SYS_FR; })();
const T = FR ? {
  newSession: 'Nouvelle session', openRepo: 'Ouvrir un repo', home: 'Sur quoi on travaille ?', placeholder: 'Demande quelque chose à ton agent…',
  placeholderFollow: 'Répondre…', openTitle: 'Ouvre un repo pour commencer', openPh: 'Lien GitHub, owner/repo, invitation d’équipe ou dossier',
  open: 'Ouvrir', opening: 'Ouverture…', openNote: 'Le repo est cloné pour toi dans ~/rango. Une invitation (hm1.…) te fait aussi rejoindre l’équipe.',
  isolated: 'Branche isolée', local: 'Dossier du repo', changes: 'Changements', team: 'Équipe', close: 'Fermer',
  files: 'Fichiers', filesHere: 'Tu es ici', filesHereShort: 'ici', filesHome: 'Dossier personnel', filesHidden: 'Fichiers cachés', filesEmpty: 'Dossier vide',
  filesMore: (n) => `et ${n} de plus`, filesRefresh: 'Actualiser', filesLink: 'Lien vers un autre dossier', filesGoTo: (n) => `Aller à ${n}`,
  wants: (a, t) => `${a} veut utiliser ${t}`, allow: 'Autoriser', deny: 'Refuser', allowed: 'Autorisé', denied: 'Refusé',
  thinking: 'Réfléchit…', stop: 'Arrêter', noChanges: 'Aucun changement dans ce dossier.', files: 'Fichiers', diff: 'Diff', uncommitted: 'Pas encore commité', committedNotIn: (b) => `Commité, pas encore dans ${b}`, nFiles: (n) => `${n} fichier${n > 1 ? 's' : ''}`, nCommits: (n) => `${n} commit${n > 1 ? 's' : ''}`,
  noTeam: 'Ce projet n’est relié à aucune équipe.', joinTitle: 'Rejoindre une équipe', joinPh: 'Colle l’invitation (hm1.…)', join: 'Rejoindre',
  joinNote: 'Partagé avec l’équipe : ton pseudo GitHub, le titre de chaque session (1re ligne du 1er message, secrets masqués), branche, fichiers modifiés, commits, diffs des contrats (secrets masqués). Jamais : le reste de tes messages, transcripts, .env.',
  contracts: 'Contrats en cours', noContracts: 'Aucun contrat modifié.', people: 'En ce moment', nobody: 'Personne d’autre pour l’instant.',
  brief: 'Brief', briefPh: 'Objectifs, conventions, qui fait quoi…', save: 'Enregistrer', saved: 'Enregistré', briefBy: (who, when) => `Modifié par ${who}${when ? ` ${when}` : ''}`, briefMe: 'toi', justNow: 'à l’instant', agoLong: (a) => `il y a ${a}`, briefVersion: (v, d) => `Version ${v}${d ? ` · ${d}` : ''}`, invite: 'Inviter', invitePh: 'Pseudo GitHub',
  copy: 'Copier', copied: 'Copié', inviteNote: 'À coller dans un terminal (Mac, Linux, WSL). Usage unique, 2 h.', copyNpx: 'Copier en npx', addRepo: 'Ajouter au repo', addRepoHint: 'Repo privé : son compte GitHub est ajouté au repo, et sa ligne accepte l’invitation GitHub toute seule.', repoInvited: (l) => `${l} ajouté au repo.`, repoFailed: (l) => `Impossible d’ajouter ${l} au repo.`, repoPrivate: 'Repo privé, à ajouter aussi sur GitHub.', repoAccessBtn: 'Ajouter sur GitHub', seeDiff: 'Voir le diff',
  states: { working: 'travaille', waiting: 'en attente', inactive: 'inactive', ended: 'terminée', idle: 'prête', running: 'travaille', permission: 'attend ton accord', error: 'erreur', unread: 'terminée, pas encore ouverte' },
  ago: (m) => (m < 1 ? 'maintenant' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} j`),
  connected: 'équipe connectée', offline: 'hub injoignable', noAgent: (a) => `${a} n’est pas installé`, noProjects: 'Aucun projet. Ouvre un repo.',
  conflict: 'Le brief a changé entre-temps. Recharge avant d’enregistrer.', mate: 'coéquipier', yourTeam: 'Ton équipe', hubAt: (u) => `hub ${u}`,
  current: 'révision courante', notCurrent: (r) => `une révision plus récente existe : ${r}`, error: 'Erreur',
  session: 'Session', git: 'Git', terminal: 'Terminal', toDark: 'Passer en mode sombre', toLight: 'Passer en mode clair', langOther: 'EN', langSwitch: 'Switch to English', sideLabel: 'Projets et sessions', env: 'Environnement', context: 'Contexte', used: (p) => `${p} % utilisé`, beforeCompact: (k) => `${k} tokens avant compaction`,
  compact: 'Compacter la session', estimate: 'estimation (dernier tour)', noSession: 'Ouvre une session pour voir son contexte.', perm: { manual: 'demande avant chaque modification et commande', acceptEdits: 'modifications acceptées, commandes sur accord', auto: 'auto : valide seul ce qui est sûr', plan: 'plan : propose sans rien modifier', 'workspace-write': 'bac à sable (écriture dans le repo)' },
  modeTitle: 'Mode', modeHint: 'Maj+Tab : mode suivant',
  modes: { manual: { label: 'Demander', desc: 'Demande avant chaque modification et commande.' }, acceptEdits: { label: 'Modifications auto', desc: 'Modifie seul, demande avant les commandes.' }, auto: { label: 'Auto', desc: 'Fait seul ce qui est sûr, demande pour le risqué.' }, plan: { label: 'Plan', desc: 'Explore et propose un plan, sans rien modifier.' } },
  planReady: 'Plan prêt', planApproved: 'Plan approuvé', planKept: 'Plan à affiner', approvePlan: 'Approuver le plan', keepPlanning: 'Continuer à planifier',
  usageTitle: 'Limites d’utilisation du forfait', seeAll: 'Tout voir', resetsAt: (t) => `Réinitialisation à ${t}`, resetsOn: (d) => `Réinitialisation ${d}`, usageAria: (p, l) => `Limites d’utilisation : ${p} % (${l})`,
  limits: { five_hour: 'Limite de 5 heures', seven_day: 'Hebdomadaire · tous les modèles', seven_day_opus: 'Hebdomadaire · Opus', seven_day_sonnet: 'Hebdomadaire · Sonnet', seven_day_oauth_apps: 'Hebdomadaire · apps connectées' },
  cats: { 'System prompt': 'Invite système', 'System tools': 'Outils système', 'System tools (deferred)': 'Outils système (différés)', 'MCP tools': 'Outils MCP', 'MCP tools (deferred)': 'Outils MCP (différés)', 'Skills': 'Skills', 'Messages': 'Messages', 'Free space': 'Espace libre', 'Autocompact buffer': 'Tampon de compaction auto', 'Memory files': 'Fichiers mémoire', 'Custom agents': 'Agents personnalisés' },
  upToDate: (u) => `À jour avec ${u}`, toPull: (n) => `${n} commit${n > 1 ? 's' : ''} à récupérer`, pullHint: (b) => `Clique pour ouvrir le panneau Git, puis ${b}.`, toPush: (n) => `${n} commit${n > 1 ? 's' : ''} à pousser`, noUpstream: 'Branche pas encore sur GitHub',
  dirty: (n) => `${n} fichier${n > 1 ? 's' : ''} non commité${n > 1 ? 's' : ''}`, newOn: (b, n) => `${n} nouveau${n > 1 ? 'x' : ''} commit${n > 1 ? 's' : ''} sur ${b}`,
  pull: 'Pull', updateFrom: (b) => `Mettre à jour depuis ${b}`, push: 'Push', prMerge: 'PR + merge', prState: { OPEN: 'Open', MERGED: 'Merged', CLOSED: 'Closed' },
  mergedState: (b, pr) => pr ? `Branche fusionnée dans ${b} (PR #${pr})` : `Tout le travail de cette branche est déjà dans ${b}`, mergedShort: 'fusionnée',
  restart: (b) => `Repartir de ${b}`, restartTip: (b) => `Crée une nouvelle branche depuis ${b} et y emporte les fichiers non commités. L’ancienne branche reste telle quelle.`,
  mergeTitle: (b) => `PR + merge dans ${b} ?`, mergeConfirm: (b, pr) => `Mise à jour depuis ${b}, push, ${pr ? `puis la PR #${pr} est mergée` : 'puis une PR est ouverte et mergée'} dans ${b} en un seul commit (squash). En cas de conflit, rien n’est mergé. C’est difficile à défaire.`,
  lastActivity: 'Dernière activité sur GitHub', pushedOn: (b) => `sur ${b}`, historyOf: (b) => `Historique de ${b}`, checkedAt: (t) => `vérifié à ${t}`, refresh: 'Actualiser', working: 'En cours…',
  newTerm: 'Terminal', termClaude: 'Claude', termCodex: 'Codex', noTerm: 'Ouvre un terminal, ou lance Claude ou Codex dans leur interface texte.', closeTerm: 'Fermer le terminal',
  yourRepos: 'Tes repos', filterPh: 'Filtrer tes repos, ou coller un lien GitHub…', browse: 'Parcourir…', browseSub: 'Choisir un dossier sur cet ordinateur',
  newRepo: 'Nouveau repo', newRepoSub: 'Un dossier neuf avec git, à publier sur GitHub quand tu veux', newRepoTitle: 'Créer un repo', repoNamePh: 'nom-du-projet', create: 'Créer',
  newRepoWhere: (dir, n) => `Dans ${dir}/${n}, avec git et un premier commit.`, publishNow: 'Le publier aussi sur GitHub', privateRepo: 'Privé', publicRepo: 'Public', visibility: 'Visibilité',
  repoCreated: (n) => `Repo ${n} créé.`, publishTitle: 'Publier sur GitHub', publish: 'Publier', publishing: 'Publication…', published: (u) => `Publié sur GitHub : ${u}`,
  publishNote: 'Ce repo n’existe que sur ton ordinateur. Publie-le sur GitHub (avec ton compte gh) pour créer l’équipe et y ajouter tes coéquipiers.', homeNoGithub: 'Pas encore sur GitHub',
  browsing: 'Le sélecteur de dossier est ouvert…', opened: 'ouvert', noRepoFound: 'Aucun repo git trouvé dans ton dossier personnel.', noMatch: 'Aucun repo ne correspond.',
  openLink: (l) => `Ouvrir ${l}`, cloneNote: (dir) => `Cloné pour toi dans ${dir}`, joinNote2: 'Rejoindre l’équipe de cette invitation', inviteHint: 'Une invitation d’équipe (hm1.…) te fait aussi rejoindre l’équipe.',
  cancel: 'Annuler', worktree: 'Worktree', inWorktree: 'worktree', repoFolder: 'dossier du repo', wtHint: 'Crée une branche isolée (hm/…) dans .hm/worktrees : ton dossier et tes autres sessions ne sont pas touchés.',
  wtWill: 'Nouvelle branche hm/… dans .hm/worktrees · ton dossier du repo n’est pas touché', repoWill: (b) => `Dans le dossier du repo${b ? ` · branche ${b}` : ''}`,
  toPhone: 'Téléphone', toPhoneHint: 'Passer cette conversation dans l’app Claude (téléphone, Desktop). Écris-lui ici pour la reprendre.', toPhoneEmpty: 'Écris d’abord un message : il n’y a encore rien à envoyer à l’app.',
  takeBack: 'Reprendre ici', takeBackHint: 'La reprendre dans rango : elle ne sera plus active dans l’app Claude.',
  inApp: 'Dans l’app Claude (téléphone, Desktop).', inAppIdle: 'Écris ici pour la reprendre.', inAppAuto: 'Aussi dans l’app Claude (téléphone, Desktop).', inAppAutoIdle: 'Écris ici ou dans l’app.', inAppBusy: 'Claude répond dans l’app.', inAppStarting: 'Passage dans l’app Claude…', openInApp: 'Ouvrir dans l’app',
  fromApp: 'Lancée depuis l’app Claude.', fromAppIdle: 'Écris ici pour continuer dans rango.', fromAppBusy: 'Claude répond dans l’app.', phoneMark: 'dans l’app Claude',
  continueWt: 'Continuer dans un worktree', continueWtConfirm: 'Continuer cette session dans un worktree ?\n\nLa conversation reprend sur une nouvelle branche isolée (hm/…). Ton dossier du repo garde ses modifications non commitées.',
  continuedIn: 'Cette session continue dans un worktree.', openIt: 'Ouvrir', continuedFrom: 'Suite d’une session du dossier du repo.', location: 'Emplacement',
  acts: { edit: (n) => `a modifié ${n} fichier${n > 1 ? 's' : ''}`, read: (n) => `lu ${n} fichier${n > 1 ? 's' : ''}`, cmd: (n) => `lancé ${n} commande${n > 1 ? 's' : ''}`, search: (n) => `fait ${n} recherche${n > 1 ? 's' : ''}`, web: (n) => `ouvert ${n} page${n > 1 ? 's' : ''}`, other: (n) => `utilisé ${n} outil${n > 1 ? 's' : ''}` },
  failed: (n) => `${n} échec${n > 1 ? 's' : ''}`, steps: (n) => `${n} étapes`,
  attach: 'Joindre une image (ou colle une capture, ou glisse un fichier)', removeImg: 'Retirer l’image', seeImage: 'Voir l’image', notImage: 'Image illisible.', signedOut: 'Cette fenêtre n’est plus connectée à l’appli. Relance rango app (ou rouvre le lien de rango open), puis réessaie.', tooMany: (n) => `${n} images au plus par message.`,
  repo: 'Repo', you: 'toi', untitled: 'Session sans titre', noOpen: 'Aucune session ouverte', nFolded: (n) => `${n} session${n > 1 ? 's' : ''} repliée${n > 1 ? 's' : ''}`,
  sessionMenu: 'Actions de la session', rename: 'Renommer', renameTitle: 'Renommer la session', renameNote: 'Tes coéquipiers voient aussi ce nom.', duplicate: 'Dupliquer', del: 'Supprimer',
  duplicateBusy: 'Attends la fin du tour pour dupliquer.', duplicated: 'Copie créée : la conversation continue ici, l’originale ne bouge pas.',
  deleteTitle: (t) => `Supprimer « ${t} » ?`, deleteNote: 'La conversation disparaît de l’app et l’équipe ne la voit plus. Les fichiers et les commits ne bougent pas.',
  deleteNoteWt: 'La conversation disparaît de l’app et l’équipe ne la voit plus. Les commits restent.', deleted: 'Session supprimée',
  wtAlso: 'Supprimer aussi son worktree', wtSafe: 'Tout son travail est déjà dans main : rien ne se perd.',
  wtKeepBranch: (b, n) => n ? `Seul le dossier part : la branche ${b} reste, avec ${n > 1 ? `ses ${n} commits` : 'son commit'} pas encore dans main.` : `Seul le dossier part : la branche ${b} reste.`,
  wtDirty: (n, f) => `${n} fichier${n > 1 ? 's' : ''} non commité${n > 1 ? 's' : ''} ser${n > 1 ? 'ont' : 'a'} perdu${n > 1 ? 's' : ''} : ${f}`,
  wtShared: (t) => `Son worktree reste : « ${t} » y travaille aussi.`, delAnyway: 'Supprimer quand même',
  deletedWt: 'Session et worktree supprimés', deletedWtFail: (e) => `Session supprimée, mais pas son worktree : ${e}`,
  repoMenu: 'Actions du repo', hideRepo: 'Retirer de la liste', hideRepoTitle: (n) => `Retirer « ${n} » de la liste ?`, hideRepoOk: 'Retirer',
  hideRepoNote: 'Le dossier et ses sessions restent sur ton ordinateur, rien n’est supprimé. « Ouvrir un repo » le ramène avec ses sessions.',
  repoHidden: (n) => `${n} retiré de la liste`,
  createTeam: 'Créer l’équipe', createTeamTitle: 'Créer une équipe', creating: 'Création…', teamNamePh: 'Nom de l’équipe', teamCreated: 'Équipe créée. Invite tes coéquipiers.',
  createNote: 'Ton ordinateur héberge l’équipe : garde l’app ouverte. Ensuite, invite tes coéquipiers juste ici, sur le même Wi-Fi ou à distance avec Tailscale.',
  remote: 'À distance', remoteHint: 'La ligne marche depuis n’importe où : ton hub passe par Tailscale Funnel. Tailscale sur ce PC seulement, rien à installer de son côté.', inviting: 'Préparation…',
  funnelUnverified: 'La ligne ne marche pas encore. La première fois, ça peut prendre quelques minutes.',
  funnelOk: 'La ligne marche depuis n’importe où.',
  funnelWrong: 'L’adresse Funnel répond avec un autre certificat que celui du hub : regarde tailscale serve status sur ce PC.',
  members: 'Membres', host: 'hôte', revoke: 'Révoquer', revokeTitle: (n) => `Révoquer ${n} ?`,
  revokeNote: 'Son accès au hub est coupé tout de suite : plus rien n’est partagé, dans un sens comme dans l’autre. Ce qui a déjà été partagé reste visible.',
  revokedToast: (n) => `Accès de ${n} révoqué`, memberLive: 'en session', seenNow: 'vu à l’instant', seenAgo: (a) => `vu il y a ${a}`, memberNew: 'pas encore de session',
  pendingInvite: (t) => `invitation en attente · jusqu’à ${t}`, cancelInvite: 'Annuler', cancelInviteTitle: (n) => `Annuler l’invitation de ${n} ?`, cancelInviteNote: 'Sa ligne ne marchera plus. Tu pourras l’inviter de nouveau.', inviteCancelled: (n) => `Invitation de ${n} annulée`,
  tsInstall: 'Installer Tailscale', tsOpen: 'Ouvrir Tailscale',
  funnelErr: {
    HM_TAILSCALE_MISSING: 'Pour inviter à distance, installe Tailscale sur ce PC (sous WSL : côté Windows) et connecte-toi, puis réessaie.',
    HM_TAILSCALE_DOWN: 'Tailscale n’est pas connecté sur ce PC : ouvre Tailscale, connecte-toi, puis réessaie.',
    HM_FUNNEL_DISABLED: 'Active Funnel pour ton tailnet (une seule fois), puis réessaie.',
    HM_TAILSCALE_OPERATOR: 'Tailscale refuse la modification : lance sudo tailscale set --operator=$USER dans un terminal, puis réessaie.',
    HM_FUNNEL_PORTS_BUSY: 'Les ports Funnel de ce PC (443, 8443, 10000) servent déjà à autre chose (tailscale serve status).',
    HM_HUB_NOT_LOCAL: 'Le hub de cette équipe ne tourne pas sur ce PC : seul l’ordinateur qui héberge l’équipe peut inviter à distance.',
  },
  orJoin: 'Ou rejoindre une équipe existante', homeNoTeam: 'Pas d’équipe sur ce repo', fwNeeded: 'Windows bloque encore les connexions de tes coéquipiers vers ton ordinateur.',
  fwBtn: 'Autoriser l’accès réseau', fwAsk: 'Windows te demande l’autorisation : clique sur « Oui ».', fwOk: 'Accès réseau autorisé.', fwFail: 'Pas autorisé : réessaie et clique sur « Oui ».',
  natWarn: 'WSL est en mode NAT : tes coéquipiers ne pourront pas joindre ton ordinateur. Mets networkingMode=mirrored sous [wsl2] dans %UserProfile%\\.wslconfig, puis lance wsl --shutdown.',
  branches: 'Branches', lastOn: (b) => `Derniers commits sur ${b}`, here: 'ici', notPushed: 'pas sur GitHub', noBranches: 'Aucune autre branche en cours',
  wip: (n) => `${n} modif${n > 1 ? 's' : ''} en cours`,
  noAgents: 'Ni Claude Code ni Codex n’est trouvé sur cet ordinateur. Dans un terminal, lance npx rango-app setup, il installe Claude Code et te connecte. Il apparaîtra ici tout seul.',
  update: 'Mettre à jour', updating: 'Mise à jour…', restarting: 'Redémarrage…', updLocal: 'Nouvelle version dans ton dossier',
  updBehind: (n, b) => `${n} nouveau${n > 1 ? 'x' : ''} commit${n > 1 ? 's' : ''} sur ${b}`, updNpm: (v) => `Version ${v} disponible`,
  updConfirmTitle: 'Mettre à jour rango ?', updConfirm: (what, terms) => `${what}. L’app est reconstruite puis relancée, ça prend quelques secondes.${terms ? '\nLes terminaux ouverts seront fermés.' : ''}`,
  updBusy: 'Un agent travaille encore : réessaie quand il a fini.', updNpmHow: (v) => `Version ${v} disponible : relance avec npx rango-app@latest app`,
  updFailed: (m) => `Mise à jour impossible : ${m}`, updDone: 'rango est à jour.', updTimeout: 'Le redémarrage est long. Relance rango app si la page ne revient pas.',
  hideSide: 'Masquer la barre latérale', showSide: 'Afficher la barre latérale', resizeSide: 'Redimensionner la barre latérale', resizePanel: 'Redimensionner le panneau', resizeTerm: 'Redimensionner le terminal', panel: 'Panneau latéral', install: 'Installer l’app',
  installTab: 'Installe l’app depuis l’onglet Chrome qui vient de s’ouvrir.', installMenu: 'Installe-la depuis le menu du navigateur (⋮ › Installer).', installed: 'App installée. Le raccourci rango l’ouvre maintenant dans sa propre fenêtre.',
  model: 'Modèle', defaultModel: 'Par défaut', moreModels: 'Autres modèles', loadingModels: 'Chargement des modèles…',
  commands: 'Commandes et skills', loadingCmds: 'Chargement de tes skills…', noCmd: 'Aucune commande ne correspond.',
  appCmds: { btw: 'Question en aparté : la réponse s’affiche à côté, la session n’en sait rien', model: 'Changer de modèle', effort: 'Changer l’effort', rename: 'Renommer la session', clear: 'Nouvelle session dans ce repo', context: 'Voir le contexte de la session' },
  cmdHints: { btw: '<question>', model: '[modèle]', effort: '[niveau]', rename: '[nom]' },
  unknownModel: (m) => `Modèle inconnu : ${m}`, unknownEffort: (e) => `Effort inconnu pour ce modèle : ${e}`,
  aside: 'Aparté', asideNote: 'Questions à côté de la session : elle n’en sait rien et continue de travailler.', asideEmpty: 'Pose une question sur la session sans l’interrompre.',
  askAside: 'Une autre question en aparté…', asideClose: 'Supprimer l’aparté', asideStopped: 'Arrêté.', modelNext: 'S’applique à la suite de la conversation',
  effort: 'Effort', effortAuto: 'Auto', effortAutoHint: 'Le réglage par défaut de l’agent pour ce modèle',
  efforts: { none: 'Aucun', minimal: 'Minimal', low: 'Bas', medium: 'Moyen', high: 'Élevé', xhigh: 'Très élevé', max: 'Max', ultra: 'Ultra' },
} : {
  newSession: 'New session', openRepo: 'Open a repo', home: 'What are we working on?', placeholder: 'Ask your agent something…',
  placeholderFollow: 'Reply…', openTitle: 'Open a repo to start', openPh: 'GitHub link, owner/repo, team invitation or folder',
  open: 'Open', opening: 'Opening…', openNote: 'The repo is cloned for you into ~/rango. An invitation (hm1.…) also joins the team.',
  isolated: 'Isolated branch', local: 'Repo folder', changes: 'Changes', team: 'Team', close: 'Close',
  files: 'Files', filesHere: 'You are here', filesHereShort: 'here', filesHome: 'Home folder', filesHidden: 'Hidden files', filesEmpty: 'Empty folder',
  filesMore: (n) => `and ${n} more`, filesRefresh: 'Refresh', filesLink: 'Link to another folder', filesGoTo: (n) => `Go to ${n}`,
  wants: (a, t) => `${a} wants to use ${t}`, allow: 'Allow', deny: 'Deny', allowed: 'Allowed', denied: 'Denied',
  thinking: 'Thinking…', stop: 'Stop', noChanges: 'No changes in this folder.', files: 'Files', diff: 'Diff', uncommitted: 'Not committed yet', committedNotIn: (b) => `Committed, not in ${b} yet`, nFiles: (n) => `${n} file${n > 1 ? 's' : ''}`, nCommits: (n) => `${n} commit${n > 1 ? 's' : ''}`,
  noTeam: 'This project is not linked to a team.', joinTitle: 'Join a team', joinPh: 'Paste the invitation (hm1.…)', join: 'Join',
  joinNote: 'Shared with the team: your GitHub login, each session title (first line of its first message, secrets masked), branch, changed files, commits, contract diffs (secrets masked). Never: the rest of your messages, transcripts, .env.',
  contracts: 'Contracts in progress', noContracts: 'No contract changed.', people: 'Right now', nobody: 'Nobody else yet.',
  brief: 'Brief', briefPh: 'Goals, conventions, who does what…', save: 'Save', saved: 'Saved', briefBy: (who, when) => `Edited by ${who}${when ? ` ${when}` : ''}`, briefMe: 'you', justNow: 'just now', agoLong: (a) => `${a} ago`, briefVersion: (v, d) => `Version ${v}${d ? ` · ${d}` : ''}`, invite: 'Invite', invitePh: 'GitHub username',
  copy: 'Copy', copied: 'Copied', inviteNote: 'Paste it in a terminal (Mac, Linux, WSL). Single use, 2 h.', copyNpx: 'Copy as npx', addRepo: 'Add to repo', addRepoHint: 'Private repo: their GitHub account is added to the repo, and their line accepts GitHub’s invitation by itself.', repoInvited: (l) => `${l} added to the repo.`, repoFailed: (l) => `Could not add ${l} to the repo.`, repoPrivate: 'Private repo, add them on GitHub too.', repoAccessBtn: 'Add on GitHub', seeDiff: 'See diff',
  states: { working: 'working', waiting: 'waiting', inactive: 'inactive', ended: 'ended', idle: 'ready', running: 'working', permission: 'needs you', error: 'error', unread: 'done, not opened yet' },
  ago: (m) => (m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`),
  connected: 'team connected', offline: 'hub unreachable', noAgent: (a) => `${a} is not installed`, noProjects: 'No project yet. Open a repo.',
  conflict: 'The brief changed meanwhile. Reload before saving.', mate: 'teammate', yourTeam: 'Your team', hubAt: (u) => `hub ${u}`,
  current: 'current revision', notCurrent: (r) => `a newer revision exists: ${r}`, error: 'Error',
  session: 'Session', git: 'Git', terminal: 'Terminal', toDark: 'Switch to dark mode', toLight: 'Switch to light mode', langOther: 'FR', langSwitch: 'Passer en français', sideLabel: 'Projects and sessions', env: 'Environment', context: 'Context', used: (p) => `${p}% used`, beforeCompact: (k) => `${k} tokens before compaction`,
  compact: 'Compact session', estimate: 'estimate (last turn)', noSession: 'Open a session to see its context.', perm: { manual: 'asks before every edit and command', acceptEdits: 'edits accepted, commands need approval', auto: 'auto: approves what is safe by itself', plan: 'plan: proposes, changes nothing', 'workspace-write': 'sandbox (writes inside the repo)' },
  modeTitle: 'Mode', modeHint: 'Shift+Tab: next mode',
  modes: { manual: { label: 'Ask', desc: 'Asks before every edit and command.' }, acceptEdits: { label: 'Auto-accept edits', desc: 'Edits without asking, asks before commands.' }, auto: { label: 'Auto', desc: 'Does what is safe, asks for what is risky.' }, plan: { label: 'Plan', desc: 'Explores and proposes a plan, changes nothing.' } },
  planReady: 'Plan ready', planApproved: 'Plan approved', planKept: 'Plan to refine', approvePlan: 'Approve plan', keepPlanning: 'Keep planning',
  usageTitle: 'Plan usage limits', seeAll: 'See all', resetsAt: (t) => `Resets at ${t}`, resetsOn: (d) => `Resets ${d}`, usageAria: (p, l) => `Usage limits: ${p}% (${l})`,
  limits: { five_hour: '5-hour limit', seven_day: 'Weekly · all models', seven_day_opus: 'Weekly · Opus', seven_day_sonnet: 'Weekly · Sonnet', seven_day_oauth_apps: 'Weekly · connected apps' },
  cats: {},
  upToDate: (u) => `Up to date with ${u}`, toPull: (n) => `${n} commit${n > 1 ? 's' : ''} to pull`, pullHint: (b) => `Click to open the Git panel, then ${b}.`, toPush: (n) => `${n} commit${n > 1 ? 's' : ''} to push`, noUpstream: 'Branch not on GitHub yet',
  dirty: (n) => `${n} uncommitted file${n > 1 ? 's' : ''}`, newOn: (b, n) => `${n} new commit${n > 1 ? 's' : ''} on ${b}`,
  pull: 'Pull', updateFrom: (b) => `Update from ${b}`, push: 'Push', prMerge: 'PR + merge', prState: { OPEN: 'Open', MERGED: 'Merged', CLOSED: 'Closed' },
  mergedState: (b, pr) => pr ? `Branch merged into ${b} (PR #${pr})` : `Everything on this branch is already in ${b}`, mergedShort: 'merged',
  restart: (b) => `Start again from ${b}`, restartTip: (b) => `Creates a new branch from ${b} and takes the uncommitted files along. The old branch stays as it is.`,
  mergeTitle: (b) => `PR + merge into ${b}?`, mergeConfirm: (b, pr) => `Update from ${b}, push, then ${pr ? `PR #${pr} is merged` : 'a PR is opened and merged'} into ${b} as one commit (squash). On conflicts nothing is merged. This is hard to undo.`,
  lastActivity: 'Latest activity on GitHub', pushedOn: (b) => `on ${b}`, historyOf: (b) => `${b} history`, checkedAt: (t) => `checked at ${t}`, refresh: 'Refresh', working: 'Working…',
  newTerm: 'Terminal', termClaude: 'Claude', termCodex: 'Codex', noTerm: 'Open a terminal, or run Claude or Codex in their text interface.', closeTerm: 'Close terminal',
  yourRepos: 'Your repos', filterPh: 'Filter your repos, or paste a GitHub link…', browse: 'Browse…', browseSub: 'Choose a folder on this computer',
  newRepo: 'New repo', newRepoSub: 'A fresh folder with git, to publish on GitHub whenever you want', newRepoTitle: 'Create a repo', repoNamePh: 'project-name', create: 'Create',
  newRepoWhere: (dir, n) => `In ${dir}/${n}, with git and a first commit.`, publishNow: 'Publish it on GitHub too', privateRepo: 'Private', publicRepo: 'Public', visibility: 'Visibility',
  repoCreated: (n) => `Repo ${n} created.`, publishTitle: 'Publish on GitHub', publish: 'Publish', publishing: 'Publishing…', published: (u) => `Published on GitHub: ${u}`,
  publishNote: 'This repo is only on your computer. Publish it on GitHub (with your gh account) to create the team and add your teammates to it.', homeNoGithub: 'Not on GitHub yet',
  browsing: 'The folder picker is open…', opened: 'open', noRepoFound: 'No git repo found in your home folder.', noMatch: 'No repo matches.',
  openLink: (l) => `Open ${l}`, cloneNote: (dir) => `Cloned for you into ${dir}`, joinNote2: 'Join the team of this invitation', inviteHint: 'A team invitation (hm1.…) also joins the team.',
  cancel: 'Cancel', worktree: 'Worktree', inWorktree: 'worktree', repoFolder: 'repo folder', wtHint: 'Creates an isolated branch (hm/…) in .hm/worktrees: your folder and other sessions are untouched.',
  wtWill: 'New branch hm/… in .hm/worktrees · your repo folder is untouched', repoWill: (b) => `In the repo folder${b ? ` · branch ${b}` : ''}`,
  toPhone: 'Phone', toPhoneHint: 'Hand this conversation over to the Claude app (phone, Desktop). Write to it here to take it back.', toPhoneEmpty: 'Write a message first: there is nothing to send to the app yet.',
  takeBack: 'Take back', takeBackHint: 'Take it back into rango: it will no longer be active in the Claude app.',
  inApp: 'In the Claude app (phone, Desktop).', inAppIdle: 'Write here to take it back.', inAppAuto: 'Also in the Claude app (phone, Desktop).', inAppAutoIdle: 'Write here or in the app.', inAppBusy: 'Claude is answering in the app.', inAppStarting: 'Handing over to the Claude app…', openInApp: 'Open in the app',
  fromApp: 'Started from the Claude app.', fromAppIdle: 'Write here to go on in rango.', fromAppBusy: 'Claude is answering in the app.', phoneMark: 'in the Claude app',
  continueWt: 'Continue in a worktree', continueWtConfirm: 'Continue this session in a worktree?\n\nThe conversation resumes on a new isolated branch (hm/…). Your repo folder keeps its uncommitted changes.',
  continuedIn: 'This session continues in a worktree.', openIt: 'Open', continuedFrom: 'Continued from a session in the repo folder.', location: 'Location',
  acts: { edit: (n) => `edited ${n} file${n > 1 ? 's' : ''}`, read: (n) => `read ${n} file${n > 1 ? 's' : ''}`, cmd: (n) => `ran ${n} command${n > 1 ? 's' : ''}`, search: (n) => `searched ${n} time${n > 1 ? 's' : ''}`, web: (n) => `fetched ${n} page${n > 1 ? 's' : ''}`, other: (n) => `used ${n} tool${n > 1 ? 's' : ''}` },
  failed: (n) => `${n} failed`, steps: (n) => `${n} steps`,
  attach: 'Attach an image (or paste a screenshot, or drop a file)', removeImg: 'Remove image', seeImage: 'View image', notImage: 'Unreadable image.', signedOut: 'This window is no longer signed in to the app. Run rango app again (or reopen the rango open link), then retry.', tooMany: (n) => `${n} images at most per message.`,
  repo: 'Repo', you: 'you', untitled: 'Untitled session', noOpen: 'No session open', nFolded: (n) => `${n} folded session${n > 1 ? 's' : ''}`,
  sessionMenu: 'Session actions', rename: 'Rename', renameTitle: 'Rename the session', renameNote: 'Your teammates see this name too.', duplicate: 'Duplicate', del: 'Delete',
  duplicateBusy: 'Wait for the turn to end to duplicate.', duplicated: 'Copy created: the conversation goes on here, the original stays as it was.',
  deleteTitle: (t) => `Delete “${t}”?`, deleteNote: 'The conversation leaves the app and the team no longer sees it. Files and commits stay as they are.',
  deleteNoteWt: 'The conversation leaves the app and the team no longer sees it. Commits stay.', deleted: 'Session deleted',
  wtAlso: 'Also delete its worktree', wtSafe: 'All its work is already in main: nothing is lost.',
  wtKeepBranch: (b, n) => n ? `Only the folder goes: branch ${b} stays, with its ${n} commit${n > 1 ? 's' : ''} not in main yet.` : `Only the folder goes: branch ${b} stays.`,
  wtDirty: (n, f) => `${n} uncommitted file${n > 1 ? 's' : ''} will be lost: ${f}`,
  wtShared: (t) => `Its worktree stays: “${t}” works in it too.`, delAnyway: 'Delete anyway',
  deletedWt: 'Session and worktree deleted', deletedWtFail: (e) => `Session deleted, but not its worktree: ${e}`,
  repoMenu: 'Repo actions', hideRepo: 'Remove from the list', hideRepoTitle: (n) => `Remove “${n}” from the list?`, hideRepoOk: 'Remove',
  hideRepoNote: 'The folder and its sessions stay on your computer, nothing is deleted. “Open a repo” brings it back with its sessions.',
  repoHidden: (n) => `${n} removed from the list`,
  createTeam: 'Create team', createTeamTitle: 'Create a team', creating: 'Creating…', teamNamePh: 'Team name', teamCreated: 'Team created. Invite your teammates.',
  createNote: 'Your computer hosts the team: keep the app open. Then invite your teammates right here, on the same Wi-Fi or from anywhere with Tailscale.',
  remote: 'From anywhere', remoteHint: 'The line works from anywhere: your hub goes through Tailscale Funnel. Tailscale on this computer only, nothing to install on their side.', inviting: 'Preparing…',
  funnelUnverified: 'The line is not live yet. It can take a few minutes the first time.',
  funnelOk: 'The line works from anywhere.',
  funnelWrong: 'The Funnel address answers with another certificate than the hub\'s: check tailscale serve status on this computer.',
  members: 'Members', host: 'host', revoke: 'Revoke', revokeTitle: (n) => `Revoke ${n}?`,
  revokeNote: 'Their access to the hub is cut right away: nothing is shared any more, either way. What was already shared stays visible.',
  revokedToast: (n) => `${n}'s access revoked`, memberLive: 'in a session', seenNow: 'seen just now', seenAgo: (a) => `seen ${a} ago`, memberNew: 'no session yet',
  pendingInvite: (t) => `invitation pending · until ${t}`, cancelInvite: 'Cancel', cancelInviteTitle: (n) => `Cancel ${n}'s invitation?`, cancelInviteNote: 'Their line will stop working. You can invite them again.', inviteCancelled: (n) => `${n}'s invitation cancelled`,
  tsInstall: 'Install Tailscale', tsOpen: 'Open Tailscale',
  funnelErr: {
    HM_TAILSCALE_MISSING: 'To invite from anywhere, install Tailscale on this computer (on WSL: on Windows) and sign in, then try again.',
    HM_TAILSCALE_DOWN: 'Tailscale is not connected on this computer: open Tailscale, sign in, then try again.',
    HM_FUNNEL_DISABLED: 'Turn Funnel on for your tailnet (once), then try again.',
    HM_TAILSCALE_OPERATOR: 'Tailscale refuses the change: run sudo tailscale set --operator=$USER in a terminal, then try again.',
    HM_FUNNEL_PORTS_BUSY: 'The Funnel ports of this computer (443, 8443, 10000) already serve something else (tailscale serve status).',
    HM_HUB_NOT_LOCAL: 'This team\'s hub does not run on this computer: only the computer hosting the team can invite from anywhere.',
  },
  orJoin: 'Or join an existing team', homeNoTeam: 'No team on this repo', fwNeeded: 'Windows still blocks your teammates from reaching your computer.',
  fwBtn: 'Allow network access', fwAsk: 'Windows asks for your approval: click "Yes".', fwOk: 'Network access allowed.', fwFail: 'Not allowed: try again and click "Yes".',
  natWarn: 'WSL is in NAT mode: your teammates cannot reach your computer. Set networkingMode=mirrored under [wsl2] in %UserProfile%\\.wslconfig, then run wsl --shutdown.',
  branches: 'Branches', lastOn: (b) => `Latest on ${b}`, here: 'here', notPushed: 'not on GitHub', noBranches: 'No other branch in progress',
  wip: (n) => `${n} change${n > 1 ? 's' : ''} in progress`,
  noAgents: 'Neither Claude Code nor Codex was found on this computer. In a terminal, run npx rango-app setup, it installs Claude Code and signs you in. It shows up here by itself.',
  update: 'Update', updating: 'Updating…', restarting: 'Restarting…', updLocal: 'New version in your folder',
  updBehind: (n, b) => `${n} new commit${n > 1 ? 's' : ''} on ${b}`, updNpm: (v) => `Version ${v} is out`,
  updConfirmTitle: 'Update rango?', updConfirm: (what, terms) => `${what}. The app is rebuilt and restarted, it takes a few seconds.${terms ? '\nOpen terminals will be closed.' : ''}`,
  updBusy: 'An agent is still working: try again once it is done.', updNpmHow: (v) => `Version ${v} is out: relaunch with npx rango-app@latest app`,
  updFailed: (m) => `Could not update: ${m}`, updDone: 'rango is up to date.', updTimeout: 'Restarting takes a while. Run rango app again if the page does not come back.',
  hideSide: 'Hide sidebar', showSide: 'Show sidebar', resizeSide: 'Resize sidebar', resizePanel: 'Resize panel', resizeTerm: 'Resize terminal', panel: 'Side panel', install: 'Install the app',
  installTab: 'Install the app from the Chrome tab that just opened.', installMenu: 'Install it from the browser menu (⋮ › Install).', installed: 'App installed. The rango shortcut now opens it in its own window.',
  model: 'Model', defaultModel: 'Default', moreModels: 'More models', loadingModels: 'Loading models…',
  commands: 'Commands and skills', loadingCmds: 'Loading your skills…', noCmd: 'No command matches.',
  appCmds: { btw: 'Side question: the answer shows on the side, the session never sees it', model: 'Change model', effort: 'Change effort', rename: 'Rename the session', clear: 'New session in this repo', context: 'See the session’s context' },
  cmdHints: { btw: '<question>', model: '[model]', effort: '[level]', rename: '[name]' },
  unknownModel: (m) => `Unknown model: ${m}`, unknownEffort: (e) => `Unknown effort for this model: ${e}`,
  aside: 'Aside', asideNote: 'Questions on the side of the session: it never sees them and keeps working.', asideEmpty: 'Ask about the session without interrupting it.',
  askAside: 'Another side question…', asideClose: 'Delete the aside', asideStopped: 'Stopped.', modelNext: 'Applies to the rest of the conversation',
  effort: 'Effort', effortAuto: 'Auto', effortAutoHint: 'The agent’s default for this model',
  efforts: { none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra' },
};
document.documentElement.lang = FR ? 'fr' : 'en';
document.getElementById('side').setAttribute('aria-label', T.sideLabel);
document.getElementById('panel').setAttribute('aria-label', T.panel);

// Per-viewer conveniences only (sidebar state, last model picked); the page works without storage.
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};
// Notes about the Claude app, closed with their ×: hidden for this viewer, per conversation.
const hiddenKey = (sid) => `hm.hidden.${sid}`;
const isHidden = (sid, key) => (store.get(hiddenKey(sid)) || '').split('\n').includes(key);
function hideFor(sid, key) {
  const all = (store.get(hiddenKey(sid)) || '').split('\n').filter(Boolean);
  if (!all.includes(key)) all.push(key);
  store.set(hiddenKey(sid), all.slice(-200).join('\n'));
}
const isRemoteNote = (it) => it?.kind === 'note' && it.icon === 'remote';
// Folded sidebar groups (a repo, or one person in a team repo) stay folded across reloads.
function readFolded() {
  try { const keys = JSON.parse(store.get('hm.folded') || '[]'); return Object.fromEntries((Array.isArray(keys) ? keys : []).map((k) => [String(k), true])); } catch { return {}; }
}
// Unread, like Claude Desktop's blue dot: the last turn ended (the server stamps
// doneAt) after you last had the session open. This browser remembers what you saw.
const seenAt = (() => { try { const o = JSON.parse(store.get('hm.seen') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } })();
const viewing = (id) => S.view.kind === 'session' && S.view.id === id;
const isUnread = (s) => !!s.doneAt && !viewing(s.id) && !(seenAt[s.id] >= s.doneAt);
function markSeen(s) {
  if (!s?.doneAt || seenAt[s.id] >= s.doneAt) return;
  seenAt[s.id] = s.doneAt;
  const live = new Set((S.app?.sessions || []).map((x) => x.id));
  if (live.size) for (const id of Object.keys(seenAt)) if (!live.has(id)) delete seenAt[id]; // deleted sessions
  store.set('hm.seen', JSON.stringify(seenAt));
}
function setFolded(key, fold) {
  if (fold) S.collapsed[key] = true; else delete S.collapsed[key];
  const keys = Object.keys(S.collapsed);
  store.set('hm.folded', keys.length ? JSON.stringify(keys) : null);
  renderSide();
}
const S = {
  sideCollapsed: store.get('hm.side') === 'collapsed', panelLast: 'changes',
  app: null, view: { kind: 'home' }, session: null, es: null, collapsed: readFolded(), openTools: {}, openGroups: {},
  panel: null, team: null, teamProject: null, diff: null, git: null, gitMsg: null, ctx: null, info: null,
  termOpen: false, termFull: store.get('hm.term.full') === '1', terms: [], termActive: null, models: {}, cmds: {}, aside: {},
  draft: { projectId: null, agent: 'claude', isolated: false, model: {}, effort: {}, permissionMode: ['manual', 'acceptEdits', 'auto', 'plan'].includes(store.get('hm.mode')) ? store.get('hm.mode') : 'auto' }, busy: false, att: {},
};
const $ = (id) => document.getElementById(id);
for (const a of ['claude', 'codex']) { S.draft.model[a] = store.get(`hm.model.${a}`) || null; S.draft.effort[a] = store.get(`hm.effort.${a}`) || null; }

// ---------------------------------------------------------------- dom helpers
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
function icon(d) { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true'); for (const p of [].concat(d)) { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', p); s.append(e); } return s; }
const I = {
  phone: ['M7 2.5h6a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 16V4A1.5 1.5 0 0 1 7 2.5z', 'M9 14.5h2'],
  sun: ['M10 6.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5z', 'M10 2.5V4', 'M10 16v1.5', 'M2.5 10H4', 'M16 10h1.5', 'M4.7 4.7l1.06 1.06', 'M14.24 14.24l1.06 1.06', 'M4.7 15.3l1.06-1.06', 'M14.24 5.76l1.06-1.06'],
  moon: ['M15.5 12.4A6 6 0 0 1 7.6 4.5a6 6 0 1 0 7.9 7.9z'],
  lock: ['M6 9h8a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 14 17H6a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 6 9z', 'M7 9V6.5a3 3 0 0 1 6 0V9'],
  sidebar: ['M3.5 6a2.5 2.5 0 0 1 2.5-2.5h8A2.5 2.5 0 0 1 16.5 6v8a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 14z', 'M8 3.5v13'],
  panelR: ['M3.5 6a2.5 2.5 0 0 1 2.5-2.5h8A2.5 2.5 0 0 1 16.5 6v8a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 14z', 'M12 3.5v13'],
  compose: ['M9.5 4H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3.5', 'M14.2 3.8a1.4 1.4 0 0 1 2 2L10.5 11.5 8 12l.5-2.5z'],
  globe: ['M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M3 10h14', 'M10 3c1.9 2 2.9 4.4 2.9 7s-1 5-2.9 7c-1.9-2-2.9-4.4-2.9-7s1-5 2.9-7z'],
  sparkle: ['M9 3.5l1.4 3.8 3.8 1.4-3.8 1.4L9 13.9l-1.4-3.8L3.8 8.7l3.8-1.4z', 'M15 12.5l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z'],
  plan: ['M8 6h8', 'M8 10h8', 'M8 14h5', 'M4.5 6h.01', 'M4.5 10h.01', 'M4.5 14h.01'], arrowR: ['M4 10h11.5', 'M11.5 6l4 4-4 4'],
  plus: 'M10 4v12M4 10h12', chev: 'M6 8l4 4 4-4', up: ['M10 15V5', 'M5.5 9.5L10 5l4.5 4.5'], stop: 'M6 6h8v8H6z', check: 'M5 10.5l3 3 7-7', x: 'M6 6l8 8M14 6l-8 8',
  diff: ['M7 4v12', 'M4 7h6', 'M13 10h6', 'M16 4v12'], team: ['M7.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 'M3 16c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4', 'M13 9a2 2 0 1 0 0-4', 'M14 12c2 .3 3 1.7 3 4'],
  menu: 'M3 6h14M3 10h14M3 14h14', search: ['M9 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z', 'M13.5 13.5L17 17'], link: ['M8.5 11.5l3-3', 'M7 9.5l-1.6 1.6a2.5 2.5 0 0 0 3.5 3.5L10.5 13', 'M13 10.5l1.6-1.6a2.5 2.5 0 0 0-3.5-3.5L9.5 7'], refresh: ['M15.5 9A5.5 5.5 0 1 0 14 13', 'M15.5 4.5V9H11'], arrow: 'M8 5l5 5-5 5', wt: ['M6 3.5v13', 'M6 8h4a3 3 0 0 1 3 3v5.5', 'M10.5 14l2.5 2.5 2.5-2.5'], info: ['M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M10 9v4', 'M10 6.5v.5'], term: ['M3.5 4.5h13v11h-13z', 'M6.5 8.5l2 1.5-2 1.5', 'M10.5 12h3'],
  clip: 'M15 9.5l-5.3 5.3a3.2 3.2 0 0 1-4.5-4.5l5.9-5.9a2.1 2.1 0 0 1 3 3l-5.8 5.8a1.05 1.05 0 0 1-1.5-1.5l5.2-5.2',
  dots: 'M5 10h.01M10 10h.01M15 10h.01', pencil: ['M13.5 4.5l2 2L8 14l-2.8.8L6 12z', 'M12 6l2 2'], dup: ['M7 7h8.5v8.5H7z', 'M13 7V4.5H4.5V13H7'], trash: ['M4.5 6h11', 'M8 6V4.5h4V6', 'M6 6l.7 9.5h6.6L14 6'],
  monitor: ['M3 4.5h14v9H3z', 'M7.5 16.5h5', 'M10 13.5v3'], folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H8l1.5 1.5h6A1.5 1.5 0 0 1 17 8v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5z', cpu: ['M6 6h8v8H6z', 'M8 3v3M12 3v3M8 14v3M12 14v3M3 8h3M3 12h3M14 8h3M14 12h3'], shield: 'M10 3l6 2.5V10c0 3.5-2.6 6-6 7-3.4-1-6-3.5-6-7V5.5z', branch: ['M6 4v8', 'M6 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M14 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M14 8c0 3-4 3-8 4'],
  chevR: 'M8 6l4 4-4 4', file: ['M6 3h5.5L15 6.5V16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M11.5 3v3.5H15'],
  home: ['M3.5 9.5L10 4l6.5 5.5', 'M5.5 8.5V16h9V8.5'], eye: ['M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5z', 'M10 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z'],
};

async function api(path, opts = {}) {
  // x-hm-visible: a rango on a server hands conversations to the Claude app when nobody looks.
  const r = await fetch(path, { ...opts, credentials: 'same-origin', headers: { 'x-hm-ui': '1', 'x-hm-lang': FR ? 'fr' : 'en', 'x-hm-visible': document.visibilityState === 'visible' ? '1' : '0', ...(opts.body ? { 'content-type': 'application/json' } : {}) } });
  let j = {};
  try { j = await r.json(); } catch { /* empty */ }
  if (!r.ok) throw Object.assign(new Error(r.status === 401 ? T.signedOut : j.message || `HTTP ${r.status}`), { status: r.status, data: j });
  return j;
}
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
const minsAgo = (iso) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
function colorOf(id) { let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return `c${x % 8}`; }
const initials = (n) => (n || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase() || '?';
const agentName = (a) => (a === 'codex' ? 'Codex' : 'Claude');
const project = (id) => S.app?.projects.find((p) => p.id === id);
function keepFocus(fn) {
  const key = document.activeElement?.dataset?.key;
  fn();
  if (key) document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

// In-app notice instead of alert() (no native dialogs in a desktop window).
function toast(msg) {
  const t = h('div', { class: 'toast', role: 'alert' }, String(msg));
  document.body.append(t);
  setTimeout(() => t.remove(), 6000);
}

// In-app confirmation (no native dialogs in a desktop window).
function askConfirm(title, text, okLabel) {
  return new Promise((resolve) => {
    const dlg = $('dlg');
    const done = (v) => { dlg.removeEventListener('close', onClose); if (dlg.open) dlg.close(); resolve(v); };
    const onClose = () => done(false);
    $('dlg-title').replaceChildren(h('span', { class: 'grow' }, title));
    const ok = h('button', { class: 'btn primary', type: 'button', 'data-key': 'confirm-ok', onclick: () => done(true) }, okLabel);
    $('dlg-body').replaceChildren(h('p', { class: 'confirm-text' }, text), h('div', { class: 'row-actions' }, h('span', { class: 'grow' }), h('button', { class: 'btn', type: 'button', onclick: () => done(false) }, T.cancel || 'Annuler'), ok));
    dlg.addEventListener('close', onClose);
    dlg.showModal();
    setTimeout(() => ok.focus(), 0);
  });
}

// In-app text prompt (rename): Enter saves, Escape cancels. Resolves to the text, or null.
function askText(title, value, okLabel, note) {
  return new Promise((resolve) => {
    const dlg = $('dlg');
    const done = (v) => { dlg.removeEventListener('close', onClose); if (dlg.open) dlg.close(); resolve(v); };
    const onClose = () => done(null);
    const input = h('input', { type: 'text', class: 'ask-input', value, maxlength: '70', 'aria-label': title, 'data-key': 'ask-input' });
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); done(input.value); } },
      input, note ? h('p', { class: 'note' }, note) : null,
      h('div', { class: 'row-actions' }, h('span', { class: 'grow' }), h('button', { class: 'btn', type: 'button', onclick: () => done(null) }, T.cancel), h('button', { class: 'btn primary', type: 'submit', 'data-key': 'ask-ok' }, okLabel)));
    $('dlg-title').replaceChildren(h('span', { class: 'grow' }, title));
    $('dlg-body').replaceChildren(form);
    dlg.addEventListener('close', onClose);
    dlg.showModal();
    setTimeout(() => { input.focus(); input.select(); }, 0);
  });
}

// A click on the dimmed page around the dialog closes it, like ✕ or Escape (a
// confirmation then counts as Cancel). A drag that starts inside, selecting text, does not.
{
  const dlg = $('dlg');
  const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  let downOutside = false;
  dlg.addEventListener('pointerdown', (e) => { downOutside = e.target === dlg && outside(e); });
  dlg.addEventListener('click', (e) => { if (downOutside && e.target === dlg && outside(e) && dlg.open) dlg.close(); downOutside = false; });
}

// ---------------------------------------------------------------- action menus: a session's (rename, duplicate, delete), a repo's (remove from the list)
let actMenu = null; // { el, btn }
function closeActMenu(refocus) {
  if (!actMenu) return;
  const { el, btn } = actMenu; actMenu = null;
  el.remove(); btn?.setAttribute('aria-expanded', 'false');
  if (refocus && btn?.isConnected) btn.focus();
}
document.addEventListener('pointerdown', (e) => { if (actMenu && !e.target.closest?.('.smenu') && !actMenu.btn?.contains(e.target)) closeActMenu(); });
window.addEventListener('resize', () => closeActMenu());
const menuItem = (key, label, ic, fn, opts = {}) => h('button', { type: 'button', class: `mopt${opts.danger ? ' danger' : ''}`, role: 'menuitem', 'data-key': `sm:${key}`, disabled: !!opts.disabled, title: opts.title || null,
  onclick: () => { closeActMenu(); fn(); } }, h('span', { class: 'mo-i' }, icon(ic)), h('span', { class: 'mo-l' }, label));
function openSessionMenu(meta, at) {
  const busy = meta.status === 'running' || meta.status === 'permission';
  openActMenu(at, T.sessionMenu, [
    menuItem('rename', T.rename, I.pencil, () => renameSession(meta)),
    menuItem('duplicate', T.duplicate, I.dup, () => duplicateSession(meta), { disabled: busy, title: busy ? T.duplicateBusy : null }),
    menuItem('delete', T.del, I.trash, () => deleteSession(meta), { danger: true })]);
}
function openRepoMenu(p, at) {
  openActMenu(at, `${T.repoMenu} · ${p.name}`, [menuItem('hide-repo', T.hideRepo, I.x, () => hideRepo(p))]);
}
// at: the button that opened it, or a point (right click).
function openActMenu(at, label, items) {
  const btn = at instanceof Element ? at : null;
  if (actMenu && btn && actMenu.btn === btn) return closeActMenu();
  closeActMenu();
  const el = h('div', { class: 'mmenu smenu', role: 'menu', 'aria-label': label }, items);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeActMenu(true); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const opts = [...el.querySelectorAll('.mopt:not(:disabled)')];
    const i = opts.indexOf(document.activeElement);
    opts[e.key === 'ArrowDown' ? Math.min(i + 1, opts.length - 1) : Math.max(i - 1, 0)]?.focus();
  });
  document.body.append(el);
  // Under the button (or at the pointer), kept inside the window.
  const r = btn ? btn.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
  const w = el.offsetWidth, hh = el.offsetHeight;
  const x = Math.min(Math.max(8, btn ? r.right - w : r.left), innerWidth - w - 8);
  const y = r.bottom + 4 + hh > innerHeight - 8 ? Math.max(8, r.top - 4 - hh) : r.bottom + 4;
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  btn?.setAttribute('aria-expanded', 'true');
  actMenu = { el, btn };
  setTimeout(() => el.querySelector('.mopt:not(:disabled)')?.focus(), 0);
}
// Out of the list only: the server keeps the folder and its sessions, and a reopen brings both back.
async function hideRepo(p) {
  if (!(await askConfirm(T.hideRepoTitle(p.name), T.hideRepoNote, T.hideRepoOk))) return;
  const here = S.draft.projectId === p.id;
  try { await api(`/api/projects/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); } catch (e) { return toast(e.message); }
  await refreshApp();
  if (here) { S.session = null; goHome(); }
  toast(T.repoHidden(p.name));
}
async function renameSession(meta, title = null) {
  const v = title ?? await askText(T.renameTitle, meta.title, T.rename, S.team?.snapshot ? T.renameNote : null);
  if (v == null || !v.trim() || v.trim() === meta.title) return;
  try {
    const r = await api(`/api/sessions/${meta.id}`, { method: 'PATCH', body: JSON.stringify({ title: v }) });
    if (S.session?.meta.id === meta.id) { S.session.meta = r.meta; renderBar(); }
  } catch (e) { toast(e.message); }
  await refreshApp();
}
async function duplicateSession(meta) {
  let r;
  try { r = await post(`/api/sessions/${meta.id}/duplicate`); } catch (e) { return toast(e.message); }
  await refreshApp();
  await openSession(r.session.id);
  toast(T.duplicated);
}
async function deleteSession(meta) {
  let wt = null;
  if (meta.isolated) { try { wt = (await api(`/api/sessions/${meta.id}/worktree`)).worktree; } catch { /* asked without it */ } }
  const ans = wt ? await askDeleteSession(meta, wt) : (await askConfirm(T.deleteTitle(meta.title), T.deleteNote, T.del)) && { worktree: false };
  if (!ans) return;
  let r;
  try { r = await api(`/api/sessions/${meta.id}${ans.worktree ? '?worktree=1' : ''}`, { method: 'DELETE' }); } catch (e) { return toast(e.message); }
  if (S.view.kind === 'session' && S.view.id === meta.id) { S.session = null; goHome(meta.projectId); }
  await refreshApp();
  toast(!r.worktree ? T.deleted : r.worktree.removed ? T.deletedWt : T.deletedWtFail(r.worktree.error));
}
// Delete an isolated session: its worktree can go too. Ticked when nothing would be
// lost; with uncommitted files it starts unticked and names them. A worktree another
// session works in stays.
function askDeleteSession(meta, wt) {
  return new Promise((resolve) => {
    const dlg = $('dlg');
    const done = (v) => { dlg.removeEventListener('close', onClose); if (dlg.open) dlg.close(); resolve(v); };
    const onClose = () => done(null);
    const shared = wt.sharedWith.length > 0;
    let take = !shared && wt.dirty === 0;
    const ok = h('button', { class: 'btn primary', type: 'button', 'data-key': 'confirm-ok', onclick: () => done({ worktree: take }) }, T.del);
    const relabel = () => { ok.textContent = take && wt.dirty ? T.delAnyway : T.del; };
    const files = `${wt.files.join(', ')}${wt.dirty > wt.files.length ? '…' : ''}`;
    const notes = shared ? [T.wtShared(wt.sharedWith[0])]
      : [wt.dirty ? h('span', { class: 'wt-warn' }, T.wtDirty(wt.dirty, files)) : null, wt.inMain ? (wt.dirty ? null : T.wtSafe) : T.wtKeepBranch(wt.branch, wt.commits)];
    const choice = shared ? h('p', { class: 'note' }, notes[0])
      : h('label', { class: 'wt-del' },
        h('input', { type: 'checkbox', checked: take, 'data-key': 'del-wt', onchange: (e) => { take = e.target.checked; relabel(); } }),
        h('span', {}, T.wtAlso, notes.filter(Boolean).map((n) => h('span', { class: 'note' }, n))));
    $('dlg-title').replaceChildren(h('span', { class: 'grow' }, T.deleteTitle(meta.title)));
    $('dlg-body').replaceChildren(h('p', { class: 'confirm-text' }, T.deleteNoteWt), choice,
      h('div', { class: 'row-actions' }, h('span', { class: 'grow' }), h('button', { class: 'btn', type: 'button', onclick: () => done(null) }, T.cancel), ok));
    dlg.addEventListener('close', onClose);
    dlg.showModal();
    setTimeout(() => ok.focus(), 0);
  });
}
const moreBtn = (meta, cls) => h('button', { type: 'button', class: `icon-btn ${cls}`, title: T.sessionMenu, 'aria-label': `${T.sessionMenu} · ${meta.title}`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'data-key': `more:${meta.id}`,
  onclick: (e) => { e.stopPropagation(); openSessionMenu(meta, e.currentTarget); } }, icon(I.dots));

// ---------------------------------------------------------------- markdown (safe: DOM nodes only)
function inline(text) {
  const out = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(h('code', {}, m[1].slice(1, -1)));
    else if (m[2]) out.push(h('strong', {}, m[2].slice(2, -2)));
    else { const [, t, u] = m[3].match(/\[([^\]]+)\]\(([^)]+)\)/); out.push(t, h('span', { class: 'muted' }, ` (${u})`)); }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
// Tables (GitHub style): a header row, a |---|:--:| row under it, then rows while
// lines have a |. A \| is a | inside a cell.
const tableSep = (l) => l.includes('|') && l.includes('-') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l);
const tableStart = (lines, i) => !!lines[i]?.includes('|') && tableSep(lines[i + 1] ?? '');
const tableCells = (l) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
function mdTable(head, sep, rows) {
  const align = tableCells(sep).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'al-c' : c.endsWith(':') ? 'al-r' : null));
  const cell = (tag, text, k) => h(tag, { class: align[k] }, inline(text ?? ''));
  return h('div', { class: 'md-table' }, h('table', {},
    h('thead', {}, h('tr', {}, head.map((c, k) => cell('th', c, k)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, head.map((_, k) => cell('td', r[k], k)))))));
}
function markdown(src) {
  const frag = [];
  const lines = String(src).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('```')) {
      const body = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) body.push(lines[i]);
      frag.push(h('pre', {}, h('code', {}, body.join('\n'))));
    } else if (/^#{1,4} /.test(l)) frag.push(h('h4', {}, inline(l.replace(/^#+ /, ''))));
    else if (tableStart(lines, i)) {
      const head = tableCells(l), sep = lines[i + 1], rows = [];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) rows.push(tableCells(lines[i]));
      i--; frag.push(mdTable(head, sep, rows));
    } else if (/^\s*[-*] /.test(l)) {
      const items = [];
      for (; i < lines.length && /^\s*[-*] /.test(lines[i]); i++) items.push(h('li', {}, inline(lines[i].replace(/^\s*[-*] /, ''))));
      i--; frag.push(h('ul', {}, items));
    } else if (/^\s*\d+[.)] /.test(l)) {
      const items = [];
      for (; i < lines.length && /^\s*\d+[.)] /.test(lines[i]); i++) items.push(h('li', {}, inline(lines[i].replace(/^\s*\d+[.)] /, ''))));
      i--; frag.push(h('ol', {}, items));
    } else if (l.trim()) {
      const para = [l];
      for (; i + 1 < lines.length && lines[i + 1].trim() && !/^(```|#{1,4} |\s*[-*] |\s*\d+[.)] )/.test(lines[i + 1]) && !tableStart(lines, i + 1); i++) para.push(lines[i + 1]);
      frag.push(h('p', {}, inline(para.join('\n'))));
    }
  }
  return frag;
}
function diffPre(text) {
  return h('pre', { class: 'diff' }, String(text || '').replace(/\n$/, '').split('\n').map((l) => {
    const c = l.startsWith('+++') || l.startsWith('---') || l.startsWith('diff ') || l.startsWith('index ') || l === 'new file' ? 'head' : l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : '';
    return h('span', { class: `ln ${c}` }, l || ' ');
  }));
}

// ---------------------------------------------------------------- sidebar
function renderSide() {
  const app = S.app;
  $('new-label').textContent = T.newSession;
  $('open-label').textContent = T.openRepo;
  const list = $('side-list');
  if (!app) return;
  if (!app.projects.length) return list.replaceChildren(h('div', { class: 'side-empty' }, T.noProjects));
  keepFocus(() => renderSideList(app, list));
}
// A team repo lists everyone's sessions by person (you first, then teammates by
// latest activity), each under a badge with the first two letters of their GitHub.
// Sidebar time: nothing under a minute (the dot already says it is live), so titles keep the room.
const agoShort = (iso) => { const m = minsAgo(iso); return m < 1 ? '' : T.ago(m); };
const twoLetters = (n) => {
  const words = String(n || '').trim().split(/\s+/).filter(Boolean);
  const pick = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2);
  return pick.toUpperCase() || '?';
};
function renderSideList(app, list) {
  const snap = S.team?.snapshot;
  const cur = S.view.kind === 'session' && app.sessions.find((s) => s.id === S.view.id);
  if (cur) markSeen(cur);
  list.replaceChildren(...app.projects.map((p) => {
    const mine = app.sessions.filter((s) => s.projectId === p.id);
    const open = !S.collapsed[p.id];
    const team = S.teamProject === p.id && snap ? snap : null;
    return h('div', { class: 'proj' },
      h('div', { class: 'proj-line', oncontextmenu: (e) => { e.preventDefault(); openRepoMenu(p, { x: e.clientX, y: e.clientY }); } },
        h('button', { class: 'proj-head', 'aria-expanded': String(open), 'data-key': `p:${p.id}`, onclick: () => setFolded(p.id, open) },
          icon(I.chev), h('span', { class: 'pname' }, p.name)),
        h('button', { class: 'proj-more', title: T.repoMenu, 'aria-label': `${T.repoMenu} · ${p.name}`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'data-key': `pm:${p.id}`,
          onclick: (e) => { e.stopPropagation(); openRepoMenu(p, e.currentTarget); } }, icon(I.dots)),
        h('button', { class: 'proj-add', title: `${T.newSession} · ${p.name}`, 'aria-label': `${T.newSession} · ${p.name}`, onclick: () => goHome(p.id) }, icon(I.plus))),
      open ? (team ? teamGroups(team, mine, p.id) : mine.map(myRow)) : null);
  }));
}
function myRow(s) {
  // The "…" button sits beside the row (a button cannot hold another); right click opens the same menu.
  return h('div', { class: 'srow-wrap', oncontextmenu: (e) => { e.preventDefault(); openSessionMenu(s, { x: e.clientX, y: e.clientY }); } },
    h('button', { class: `srow${s.isolated ? ' is-wt' : ''}`, 'data-key': `s:${s.id}`, 'aria-current': String(S.view.kind === 'session' && S.view.id === s.id), onclick: () => openSession(s.id), onpointerenter: () => prefetchSession(s.id), onfocus: () => prefetchSession(s.id), title: s.isolated ? `${s.title} · ${T.inWorktree} ${s.branch}` : s.title },
      indicator(s.status === 'idle' && isUnread(s) ? 'unread' : s.status), h('span', { class: 't' }, s.title), inAppNow(s) ? h('span', { class: 'phone-mark', title: T.phoneMark, 'aria-label': T.phoneMark }, icon(I.phone)) : null, s.isolated ? h('span', { class: 'wt-mark', title: `${T.inWorktree} · ${s.branch}`, 'aria-label': `${T.inWorktree} ${s.branch}` }, icon(I.wt)) : null, h('span', { class: 'when' }, agoShort(s.updatedAt))),
    moreBtn(s, 'srow-more'));
}
function mateRow(s) {
  const title = s.task || T.untitled;
  const wt = /^hm\//.test(s.branch);
  return h('button', { class: `srow mate${s.state === 'inactive' ? ' faint' : ''}`, 'data-key': `m:${s.id}`, title: `${title} · ${s.branch}`, onclick: () => openMate(s) },
    indicator(s.state), h('span', { class: 't' }, title), wt ? h('span', { class: 'wt-mark', 'aria-label': `${T.inWorktree} ${s.branch}` }, icon(I.wt)) : null, h('span', { class: 'when' }, agoShort(s.lastSeen)));
}
function teamGroups(team, mine, projectId) {
  const meId = team.me.memberId;
  // Sessions run by this app are already in `mine`; the hub knows Claude ones by Claude's own id.
  const local = new Set(mine.flatMap((s) => [s.id, s.agentSessionId].filter(Boolean)));
  const byMember = new Map();
  for (const s of team.sessions) {
    if (s.state === 'ended' || local.has(s.id)) continue;
    if (s.state === 'inactive' && minsAgo(s.lastSeen) > 60) continue; // closed long ago: not someone's work any more
    if (!byMember.has(s.memberId)) byMember.set(s.memberId, []);
    byMember.get(s.memberId).push(s);
  }
  // Everyone in the team, even with nothing open right now (older hubs: those with sessions).
  for (const x of team.members || []) if (!byMember.has(x.memberId)) byMember.set(x.memberId, []);
  const who = new Map((team.members || []).map((x) => [x.memberId, x]));
  const latest = (list) => (list.length ? Math.max(...list.map((s) => Date.parse(s.lastSeen) || 0)) : 0);
  const others = [...byMember.entries()].filter(([id]) => id !== meId).sort((a, b) => latest(b[1]) - latest(a[1]));
  const labelOf = (id, list) => { const x = who.get(id); const github = x?.github || list[0]?.github; const name = x?.name || list[0]?.member || '?'; return { label: github || name, sub: github && github !== name ? name : null }; };
  // Your group lists what you can open here; your other sessions (Claude Code in a
  // terminal or Desktop) stay visible to teammates, not repeated to you.
  return [
    person(projectId, { id: meId, label: team.me.github || team.me.name, you: true }, mine, myRow, (s) => s.status === 'running' || s.status === 'permission' || isUnread(s) || viewing(s.id)),
    ...others.map(([id, list]) => person(projectId, { id, ...labelOf(id, list) }, list, mateRow, (s) => s.state === 'working', T.noOpen)),
  ];
}
// Each person folds on their own, like a repo, so a long list (yours or a teammate's)
// does not push everyone else off screen. Folded, what is live stays in view, like
// Claude Desktop: working, waiting for you, finished and not opened yet (yours), and
// the one open; the head counts the rest.
function person(projectId, who, list, row, live, emptyNote) {
  const key = `u:${projectId}:${who.id}`;
  const open = !S.collapsed[key];
  const shown = open ? list : list.filter(live);
  const folded = list.length - shown.length;
  return h('div', { class: 'person' },
    h('button', { class: 'person-head', 'aria-expanded': String(open), 'data-key': key, title: [who.label, who.sub, folded ? T.nFolded(folded) : null].filter(Boolean).join(' · '), onclick: () => setFolded(key, open) },
      h('span', { class: `av ${colorOf(who.id)}`, 'aria-hidden': 'true' }, twoLetters(who.label)),
      h('span', { class: 'pn' }, who.label),
      who.you ? h('span', { class: 'pmeta' }, T.you) : who.sub ? h('span', { class: 'pmeta' }, who.sub) : null,
      h('span', { class: 'pend' },
        folded ? h('span', { class: 'pcount' }, String(folded)) : null,
        icon(I.chev))),
    shown.length ? shown.map(row) : open && emptyNote ? h('div', { class: 'person-empty' }, emptyNote) : null);
}
function indicator(state) {
  if (state === 'running') return h('span', { class: 'ind', 'aria-label': T.states.running }, h('span', { class: 'spin' }));
  return h('span', { class: `ind ${state}`, 'aria-label': T.states[state] || state }, h('span', { class: 'dot' }));
}
function renderConn() {
  const el = $('conn');
  const t = S.team;
  if (!t) { el.replaceChildren(); el.className = 'conn'; el.removeAttribute('title'); return; }
  const label = t.connected ? T.connected : T.offline;
  el.className = `conn ${t.connected ? 'ok' : 'off'}`;
  el.title = label; // a narrow sidebar shows only the dot
  el.replaceChildren(h('span', { class: 'dot' }), h('span', { class: 'label' }, label));
}

// ---------------------------------------------------------------- home (new session)
function goHome(projectId) {
  closeStream();
  openPicker = null; // a menu left open does not follow to another view
  S.view = { kind: 'home' };
  if (projectId) S.draft.projectId = projectId;
  if (!S.draft.projectId || !project(S.draft.projectId)) S.draft.projectId = S.app?.projects[0]?.id ?? null;
  renderSide(); renderMain(); loadTeam(); loadGit(false);
  if (S.panel === 'changes') loadDiff();
  if (S.panel === 'files') loadFiles();
  setTimeout(() => document.querySelector('.home textarea, .home input')?.focus(), 0);
}

// Open a repo: one field that filters your repos or takes a link / invitation,
// your repos below (newest first), and a native folder picker at the bottom.
const isLink = (v) => /^hm1\./.test(v) || /^(https?:\/\/|git@|ssh:\/\/)/.test(v) || /^[\w.-]+\/[\w.-]+$/.test(v) || /^(\/|~\/)/.test(v);
let reposCache = null;
function repoPicker({ autofocus } = {}) {
  const root = h('div', { class: 'picker' });
  const input = h('input', { type: 'text', placeholder: T.filterPh, 'aria-label': T.filterPh, autocomplete: 'off', spellcheck: 'false', 'data-key': 'picker-input' });
  const list = h('div', { class: 'pick-list', role: 'listbox', 'aria-label': T.yourRepos });
  const err = h('div', { class: 'pick-err', role: 'alert' });
  const browse = h('button', { class: 'browse', type: 'button', 'data-key': 'browse' }, h('span', { class: 'tile' }, icon(I.folder)), h('span', { class: 'bt' }, h('span', { class: 'b1' }, T.browse), h('span', { class: 'b2' }, T.browseSub)), icon(I.arrow));
  const refresh = h('button', { class: 'icon-btn sm', type: 'button', title: T.refresh, 'aria-label': T.refresh }, icon(I.refresh));
  const create = h('button', { class: 'browse', type: 'button', 'data-key': 'new-repo', onclick: () => newRepoDialog() }, h('span', { class: 'tile' }, icon(I.plus)), h('span', { class: 'bt' }, h('span', { class: 'b1' }, T.newRepo), h('span', { class: 'b2' }, T.newRepoSub)), icon(I.arrow));
  let active = 0, rows = [];
  const busy = (on, label) => { root.classList.toggle('busy', on); if (label) err.textContent = ''; };
  const finish = async (p) => { await refreshApp(); if ($('dlg').open) $('dlg').close(); goHome(p.id); };
  const openSource = async (src, row) => {
    err.textContent = ''; row?.classList.add('loading'); busy(true);
    try {
      let p;
      if (/^hm1\./.test(src)) {
        if (!(await askConfirm(T.joinTitle, T.joinNote, T.join))) throw new Error('');
        p = (await post('/api/team/join', { invite: src, projectId: S.draft.projectId })).project;
      } else p = (await post('/api/projects', { source: src })).project;
      await finish(p);
    } catch (e) { err.textContent = e.message; row?.classList.remove('loading'); busy(false); }
  };
  const render = () => {
    const typed = input.value.trim();
    const q = typed.match(/hm1\.[A-Za-z0-9_-]+/)?.[0] ?? typed; // the whole "npx … join hm1.…" line works too
    const items = [];
    if (q && isLink(q)) {
      const join = /^hm1\./.test(q);
      items.push({ kind: 'link', label: join ? T.joinNote2 : T.openLink(q.replace(/^https?:\/\/(www\.)?/, '').replace(/\.git$/, '')), sub: join ? T.joinNote : /^(\/|~\/)/.test(q) ? q : T.cloneNote(S.app?.workspace ?? '~/rango'), src: q });
    }
    const ql = q.toLowerCase();
    const repos = (reposCache || []).filter((r) => !q || isLink(q) ? !q || false : (r.name + ' ' + r.path + ' ' + (r.remote || '')).toLowerCase().includes(ql));
    for (const r of repos) items.push({ kind: 'repo', r });
    active = Math.min(active, Math.max(0, items.length - 1));
    rows = items.map((it, i) => {
      if (it.kind === 'link') return h('button', { class: 'pick-row link', role: 'option', type: 'button', 'aria-selected': String(i === active), onclick: (e) => openSource(it.src, e.currentTarget) },
        h('span', { class: 'tile accent' }, icon(/^hm1\./.test(it.src) ? I.team : I.link)), h('span', { class: 'pt' }, h('span', { class: 'p1' }, it.label), h('span', { class: 'p2' }, it.sub)), h('kbd', {}, '↵'));
      const r = it.r;
      return h('button', { class: 'pick-row', role: 'option', type: 'button', 'aria-selected': String(i === active), title: r.path, onclick: (e) => openSource(r.path, e.currentTarget) },
        h('span', { class: 'tile' }, icon(I.folder)),
        h('span', { class: 'pt' }, h('span', { class: 'p1' }, r.name, r.opened ? h('span', { class: 'badge-open' }, icon(I.check), T.opened) : null), h('span', { class: 'p2' }, r.path.replace(/^\/home\/[^/]+/, '~'))),
        h('span', { class: 'pm' }, r.branch ? h('span', { class: 'br-chip' }, r.branch) : null, r.activeAt ? h('span', { class: 'when' }, T.ago(minsAgo(r.activeAt))) : null));
    });
    if (!rows.length) rows = [h('div', { class: 'pick-empty' }, reposCache === null ? h('span', { class: 'spin' }) : q ? T.noMatch : T.noRepoFound)];
    list.replaceChildren(...rows);
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', () => { active = 0; err.textContent = ''; render(); });
  input.addEventListener('keydown', (e) => {
    const opts = list.querySelectorAll('.pick-row');
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, opts.length - 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); opts[active]?.click(); }
  });
  browse.addEventListener('click', async () => {
    err.textContent = ''; browse.classList.add('loading'); browse.querySelector('.b2').textContent = T.browsing;
    try {
      const r = await post('/api/repos/pick');
      if (r.path) await openSource(r.path);
    } catch (e) { err.textContent = e.message; }
    browse.classList.remove('loading'); browse.querySelector('.b2').textContent = T.browseSub;
  });
  const load = async (force) => {
    if (force) { reposCache = null; render(); }
    try { reposCache = (await api(`/api/repos${force ? '?refresh=1' : ''}`)).repos; } catch { reposCache = []; }
    render();
  };
  refresh.addEventListener('click', () => load(true));
  root.append(
    h('div', { class: 'pick-search' }, icon(I.search), input),
    h('div', { class: 'pick-head' }, h('span', {}, T.yourRepos), refresh),
    list, err, h('div', { class: 'pick-sep' }), browse, create, h('div', { class: 'pick-hint' }, T.inviteHint));
  render(); load(false);
  if (autofocus) setTimeout(() => input.focus(), 30);
  return root;
}

// ---------------------------------------------------------------- images in messages
// Pasted screenshots, dropped or picked files. Kept per composer in S.att so they
// survive the composer being rebuilt; sent as base64 with the message.
const IMG_OK = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_IMGS = 8, MAX_SIDE = 2000, MAX_BYTES = 3.7 * 1024 * 1024; // base64 stays under 5 MB
const readUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(T.notImage)); i.src = src; });
async function prepImage(file) {
  let url = await readUrl(file);
  let type = file.type;
  const img = await loadImg(url);
  const side = Math.max(img.naturalWidth, img.naturalHeight);
  if (!IMG_OK.includes(type) || side > MAX_SIDE || file.size > MAX_BYTES) {
    const k = Math.min(1, MAX_SIDE / side);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    url = c.toDataURL('image/png'); type = 'image/png';
    if (url.length * 0.75 > MAX_BYTES) { url = c.toDataURL('image/jpeg', 0.85); type = 'image/jpeg'; }
  }
  return { mediaType: type, data: url.slice(url.indexOf(',') + 1), url };
}
function attStore(key) { S.att[key] ||= []; return S.att[key]; }
const imgUrl = (sid, name) => `/api/sessions/${encodeURIComponent(sid)}/images/${encodeURIComponent(name)}`;
function showImage(src) {
  const dlg = $('dlg');
  $('dlg-title').replaceChildren(h('span', { class: 'grow' }), h('button', { class: 'icon-btn', value: 'close', 'aria-label': T.close }, icon(I.x)));
  $('dlg-body').replaceChildren(h('img', { class: 'img-full', src, alt: '' }));
  dlg.classList.add('wide');
  dlg.addEventListener('close', () => dlg.classList.remove('wide'), { once: true });
  dlg.showModal();
}

function composer({ onSend, follow, running, onStop, footLeft, footRight, slash, onShiftTab }) {
  const key = follow ? 'reply' : 'prompt';
  const att = attStore(key);
  const ta = h('textarea', { rows: 1, placeholder: follow ? T.placeholderFollow : T.placeholder, 'aria-label': T.placeholder, 'data-key': key });
  const send = h('button', { class: `send${running ? ' stop' : ''}`, 'aria-label': running ? T.stop : 'Envoyer', title: running ? T.stop : '' }, icon(running ? I.stop : I.up));
  const thumbs = h('div', { class: 'att-row' });
  const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const clip = h('button', { class: 'icon-btn attach', type: 'button', title: T.attach, 'aria-label': T.attach, 'data-key': `att:${key}`, onclick: () => picker.click() }, icon(I.clip));
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 280) + 'px'; send.disabled = !running && !ta.value.trim() && !att.length; };
  const drawThumbs = () => {
    thumbs.hidden = !att.length;
    thumbs.replaceChildren(...att.map((a, i) => h('div', { class: 'att' },
      h('img', { src: a.url, alt: '', onclick: () => showImage(a.url) }),
      h('button', { class: 'att-x', type: 'button', title: T.removeImg, 'aria-label': T.removeImg, onclick: () => { att.splice(i, 1); drawThumbs(); grow(); ta.focus(); } }, icon(I.x)))));
  };
  const addFiles = async (files) => {
    const imgs = [...files].filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return false;
    for (const f of imgs) {
      if (att.length >= MAX_IMGS) { toast(T.tooMany(MAX_IMGS)); break; }
      try { att.push(await prepImage(f)); } catch (e) { toast(e.message || T.notImage); }
    }
    drawThumbs(); grow();
    return true;
  };
  picker.addEventListener('change', () => { void addFiles(picker.files); picker.value = ''; });
  // "/" at the start opens the commands and skills, filtered as you type (Claude
  // Desktop's menu); picking one writes "/name " so its arguments follow.
  let sel = 0, shown = [], dismissed = null;
  const menuId = `slash-${key}`;
  const menu = h('div', { class: 'mmenu slash-menu', id: menuId, role: 'listbox', 'aria-label': T.commands, hidden: true });
  menu.addEventListener('pointerdown', (e) => e.preventDefault()); // the field keeps focus
  if (slash) { ta.setAttribute('aria-autocomplete', 'list'); ta.setAttribute('aria-controls', menuId); ta.setAttribute('aria-expanded', 'false'); }
  const slashQuery = () => { const m = /^\/(\S*)$/.exec(ta.value); return m ? m[1].toLowerCase() : null; };
  const closeSlash = () => { menu.hidden = true; shown = []; if (slash) ta.setAttribute('aria-expanded', 'false'); ta.removeAttribute('aria-activedescendant'); };
  const markSel = () => {
    [...menu.querySelectorAll('.mopt')].forEach((el, i) => el.setAttribute('aria-selected', String(i === sel)));
    if (shown.length) { ta.setAttribute('aria-activedescendant', `${menuId}-${sel}`); $(`${menuId}-${sel}`)?.scrollIntoView({ block: 'nearest' }); } else ta.removeAttribute('aria-activedescendant');
  };
  const pickSlash = (c) => {
    if (c.app && RUN_NOW.has(c.name) && slash.onCommand(c.name, '')) { ta.value = ''; grow(); closeSlash(); return; }
    ta.value = `/${c.name} `; grow(); closeSlash(); ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  };
  const drawSlash = () => {
    const q = slash && ta.value !== dismissed && document.activeElement === ta ? slashQuery() : null;
    if (q === null) return closeSlash();
    void loadCommands(slash.src);
    const { items, loading } = slashList(slash);
    shown = rankCommands(items, q).slice(0, 120);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    menu.replaceChildren(
      ...shown.map((c, i) => h('div', { class: 'mopt', role: 'option', id: `${menuId}-${i}`, 'aria-selected': String(i === sel), onclick: () => pickSlash(c) },
        h('span', { class: 'mo-t' }, h('span', { class: 'mo-l' }, `/${c.name}`, c.hint ? h('span', { class: 'sl-hint' }, ` ${c.hint}`) : null), c.description ? h('span', { class: 'mo-d', title: c.description }, c.description) : null))),
      ...(loading ? [h('div', { class: 'mmenu-empty' }, h('span', { class: 'spin' }), T.loadingCmds)] : shown.length ? [] : [h('div', { class: 'mmenu-empty' }, T.noCmd)]));
    menu.hidden = false;
    ta.setAttribute('aria-expanded', 'true');
    // Above the field, or below it when there is more room (the home screen's centered composer).
    const r = root.getBoundingClientRect(), b = root.closest('.home')?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
    const above = r.top - b.top - 12, below = b.bottom - r.bottom - 12;
    menu.classList.toggle('down', below > above);
    menu.style.maxHeight = `${Math.max(140, Math.min(380, Math.max(above, below)))}px`;
    markSel();
  };
  ta.addEventListener('input', () => { grow(); sel = 0; drawSlash(); });
  ta.addEventListener('focus', drawSlash);
  ta.addEventListener('blur', closeSlash);
  ta.addEventListener('keydown', (e) => {
    if (!menu.hidden && !e.isComposing) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length; markSel(); } return; }
      if (((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') && shown[sel]) { e.preventDefault(); pickSlash(shown[sel]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismissed = ta.value; closeSlash(); return; }
    }
    if (e.key === 'Tab' && e.shiftKey && onShiftTab) { e.preventDefault(); onShiftTab(); return; } // next mode, as in Claude Code
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); fire(); }
  });
  ta.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (!files.some((f) => f.type.startsWith('image/'))) return;
    if (!e.clipboardData.getData('text/plain')) e.preventDefault();
    void addFiles(files);
  });
  const fire = () => {
    // The page's own commands (/btw, /model…) run here, even while the agent works.
    const cm = slash && !att.length && /^\/([\w:.-]+)(?:\s+([\s\S]*))?$/.exec(ta.value.trim());
    if (cm && slash.app.includes(cm[1]) && slash.onCommand(cm[1], (cm[2] || '').trim())) { ta.value = ''; grow(); closeSlash(); return; }
    if (running) return onStop?.();
    const v = ta.value.trim();
    if (!v && !att.length) return;
    const images = att.map(({ mediaType, data }) => ({ mediaType, data }));
    const shown = att.splice(0); drawThumbs();
    // Put the images back if sending fails.
    onSend(v, ta, images, () => { if (!att.length) { att.push(...shown); drawThumbs(); grow(); } });
  };
  send.addEventListener('click', fire);
  setTimeout(() => { drawThumbs(); grow(); }, 0);
  // Right side in one block: when the footer runs out of room it wraps whole, send never alone.
  const root = h('div', { class: 'composer' }, menu, thumbs, ta, picker, h('div', { class: 'comp-foot' }, clip, footLeft, h('div', { class: 'comp-right' }, footRight, send)));
  root._slash = () => { if (!menu.hidden) drawSlash(); }; // the list arrived
  let depth = 0;
  root.addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { depth++; root.classList.add('dropping'); e.preventDefault(); } });
  root.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  root.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; root.classList.remove('dropping'); } });
  root.addEventListener('drop', (e) => { depth = 0; root.classList.remove('dropping'); if (e.dataTransfer?.files?.length) { e.preventDefault(); void addFiles(e.dataTransfer.files); ta.focus(); } });
  return root;
}

// ---------------------------------------------------------------- "/" commands
// The page's own commands first (/btw, and what its pickers and buttons already
// do), then the user's skills and Claude Code's commands for that folder, asked
// of their own CLI (/api/commands): each teammate sees their own.
const APP_CMDS = ['btw', 'model', 'effort', 'rename', 'clear', 'context'];
const RUN_NOW = new Set(['model', 'effort', 'rename', 'clear', 'context']); // picked in the menu: done at once
async function loadCommands(src) {
  const c = S.cmds[src.key];
  if (c && (c.loading || Date.now() - c.at < 60_000)) return;
  S.cmds[src.key] = { loading: true, list: c?.list ?? null, at: 0 };
  let list = c?.list ?? [];
  try { list = (await api(src.url)).commands || []; } catch { /* keep what we had */ }
  S.cmds[src.key] = { list, at: Date.now() };
  document.querySelectorAll('.composer').forEach((el) => el._slash?.());
}
function slashList(slash) {
  const c = S.cmds[slash.src.key];
  const app = slash.app.map((name) => ({ name, description: T.appCmds[name], hint: T.cmdHints[name], app: true }));
  const own = new Set([...APP_CMDS, ...(slash.drop || [])]);
  return { items: [...app, ...(c?.list || []).filter((x) => !own.has(x.name))], loading: !c?.list };
}
// Name first (also after a plugin's "plugin:" prefix), then anywhere in the name, then the description.
function rankCommands(items, q) {
  if (!q) return items;
  const out = [];
  for (const c of items) {
    const n = c.name.toLowerCase(), base = n.slice(n.lastIndexOf(':') + 1);
    const r = n.startsWith(q) || base.startsWith(q) ? 0 : n.includes(q) ? 1 : (c.description || '').toLowerCase().includes(q) ? 2 : -1;
    if (r >= 0) out.push([r, c]);
  }
  return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
// /model and /effort: with a value, set it as the picker would; without, open the picker.
function pickerCommand({ key, agent, field, args, model, set }) {
  if (!args) {
    openPicker = key; pickerMore = false; renderPickers();
    setTimeout(() => { const r = document.querySelector(`[data-key="mp:${CSS.escape(key)}"]`)?.closest('.mpick'); (r?.querySelector('.mopt[aria-selected="true"]') || r?.querySelector('.mopt'))?.focus(); }, 0);
    return true;
  }
  const a = args.toLowerCase();
  const reset = ['default', 'défaut', 'par défaut', 'auto'].includes(a);
  if (field === 'model') {
    const list = modelsOf(agent);
    const m = reset ? null : list?.models.find((x) => x.value.toLowerCase() === a || x.label.toLowerCase() === a) || list?.models.find((x) => x.value.toLowerCase().startsWith(a) || x.label.toLowerCase().startsWith(a));
    if (reset || m) set('model', m ? m.value : null);
    else if (!list && /^[\w.[\]-]+$/.test(args)) set('model', args); // the server checks it
    else toast(T.unknownModel(args));
    return true;
  }
  const lv = reset ? null : effortsFor(agent, model).find((e) => e === a || effortName(e).toLowerCase() === a);
  if (reset || lv) set('effort', lv || null); else toast(T.unknownEffort(args));
  return true;
}

// ---------------------------------------------------------------- permission mode
// How much Claude may do without asking, as in Claude Desktop. Same menu as the
// model's; the last choice is the default for new sessions. Shift+Tab cycles.
const MODES = ['manual', 'acceptEdits', 'auto', 'plan'];
const modeIcon = (m) => ({ manual: I.shield, acceptEdits: I.pencil, auto: I.sparkle, plan: I.plan }[m] || I.pencil);
const nextMode = (m) => MODES[(MODES.indexOf(m) + 1) % MODES.length];
const rememberMode = (m) => { S.draft.permissionMode = m; store.set('hm.mode', m === 'auto' ? null : m); }; // auto: the default
function modePicker({ key, value, onPick }) {
  const root = h('div', { class: 'mpick mode-pick' });
  const pick = async (m) => { openPicker = null; await onPick(m); root._render(); root.querySelector('.mpick-btn')?.focus(); };
  const menu = () => h('div', { class: 'mmenu mode-menu', role: 'dialog', 'aria-label': T.modeTitle },
    h('div', { class: 'mmenu-head' }, T.modeTitle, h('span', {}, T.modeHint)),
    h('div', { role: 'listbox', 'aria-label': T.modeTitle }, MODES.map((m) => {
      const cur = m === value();
      return h('button', { type: 'button', class: 'mopt mode-opt', role: 'option', 'aria-selected': String(cur), 'data-mode': m, 'data-key': `md:${key}:${m}`, onclick: () => pick(m) },
        h('span', { class: 'mode-ico', 'aria-hidden': 'true' }, icon(modeIcon(m))),
        h('span', { class: 'mo-t' }, h('span', { class: 'mo-l' }, T.modes[m].label), h('span', { class: 'mo-d' }, T.modes[m].desc)),
        h('span', { class: 'mo-c' }, cur ? icon(I.check) : null));
    })));
  root._render = () => {
    const open = openPicker === key, m = value();
    const btn = h('button', { type: 'button', class: 'mpick-btn', 'data-mode': m, 'aria-haspopup': 'listbox', 'aria-expanded': String(open), 'aria-label': `${T.modeTitle} : ${T.modes[m].label}`, title: T.modeHint, 'data-key': `mp:${key}`,
      onclick: () => { openPicker = open ? null : key; renderPickers(); if (!open) setTimeout(() => (root.querySelector('.mopt[aria-selected="true"]') || root.querySelector('.mopt'))?.focus(), 0); } },
      icon(modeIcon(m)), h('span', { class: 'ml' }, T.modes[m].label), icon(I.chev));
    keepFocus(() => (open ? root.replaceChildren(btn, menu()) : root.replaceChildren(btn)));
    placeMenu(root);
  };
  menuKeys(root, key, '.mopt');
  root._render();
  return root;
}

// ---------------------------------------------------------------- plan usage (Claude Desktop's ring)
// The 5-hour limit as a ring next to the send button; open, every limit with its
// reset time. From the user's own Claude Code (/api/usage), refreshed each minute.
let usageAt = 0, usageLoading = false;
async function loadUsage(fresh = false) {
  if (usageLoading || (!fresh && Date.now() - usageAt < 60_000)) return;
  usageLoading = true;
  try { S.usage = (await api(`/api/usage${fresh ? '?fresh=1' : ''}`)).usage; usageAt = Date.now(); } catch { /* keep the last one */ }
  usageLoading = false;
  document.querySelectorAll('.usage-pick').forEach((el) => el._render?.());
}
const planName = (p) => ({ max: 'Max', pro: 'Pro', team: 'Team', enterprise: 'Enterprise', free: 'Free' }[p] || (p ? p[0].toUpperCase() + p.slice(1) : ''));
function resetLabel(iso) {
  const d = new Date(iso || '');
  if (Number.isNaN(d.getTime())) return '';
  const loc = FR ? 'fr-FR' : 'en-US';
  const t = d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? T.resetsAt(t) : T.resetsOn(`${d.toLocaleDateString(loc, { weekday: 'short' })} ${t}`);
}
function ringSvg(pct) {
  const r = 7, c = 2 * Math.PI * r;
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true'); s.classList.add('uring');
  const circle = (cls, extra) => { const e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', '10'); e.setAttribute('cy', '10'); e.setAttribute('r', String(r)); e.setAttribute('class', cls); for (const [k, v] of Object.entries(extra || {})) e.setAttribute(k, v); return e; };
  s.append(circle('bg'), circle('fg', { 'stroke-dasharray': `${(c * Math.max(pct, 2)) / 100} ${c}`, transform: 'rotate(-90 10 10)' }));
  return s;
}
function usagePicker() {
  const key = 'usage';
  const root = h('div', { class: 'mpick usage-pick' });
  const level = (p) => (p >= 90 ? 'high' : p >= 75 ? 'mid' : '');
  const menu = (u) => h('div', { class: 'mmenu usage-menu', role: 'dialog', 'aria-label': T.usageTitle },
    h('div', { class: 'usage-head' }, h('span', {}, u.plan ? `${T.usageTitle} · ${planName(u.plan)}` : T.usageTitle),
      h('a', { class: 'usage-all', href: 'https://claude.ai/settings/usage', target: '_blank', rel: 'noopener', 'data-key': 'usage-all' }, T.seeAll, icon(I.arrowR))),
    u.limits.map((l) => h('div', { class: `usage-row ${level(l.pct)}` },
      h('div', { class: 'usage-line' }, h('span', { class: 'ul' }, T.limits[l.id] || l.id), h('span', { class: 'um' }, l.resetsAt ? h('span', {}, resetLabel(l.resetsAt)) : null, h('span', { class: 'up' }, `${l.pct} %`))),
      h('div', { class: 'usage-bar', role: 'progressbar', 'aria-valuenow': String(l.pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': T.limits[l.id] || l.id }, h('span', { style: `width:${l.pct}%` })))));
  root._render = () => {
    const u = S.usage;
    if (!u?.limits?.length) { root.replaceChildren(); return; }
    const open = openPicker === key, main = u.limits[0];
    const btn = h('button', { type: 'button', class: `usage-btn ${level(main.pct)}`, 'aria-haspopup': 'dialog', 'aria-expanded': String(open), 'aria-label': T.usageAria(main.pct, T.limits[main.id] || main.id), title: `${T.limits[main.id] || main.id} · ${main.pct} %`, 'data-key': 'mp:usage',
      onclick: () => { openPicker = open ? null : key; renderPickers(); if (!open) void loadUsage(true); } }, ringSvg(main.pct));
    keepFocus(() => (open ? root.replaceChildren(btn, menu(u)) : root.replaceChildren(btn)));
    placeMenu(root);
  };
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openPicker === key) { e.preventDefault(); e.stopPropagation(); openPicker = null; root._render(); root.querySelector('.usage-btn')?.focus(); } });
  root._render();
  void loadUsage();
  return root;
}

// ---------------------------------------------------------------- model + effort picker
// The list comes from the user's own CLI (/api/models), with the effort levels
// each model takes. Unset model or effort = the CLI's default.
async function loadModels(agent) {
  if (!S.app?.agents[agent] || S.models[agent]) return;
  S.models[agent] = 'loading';
  try { S.models[agent] = await api(`/api/models?agent=${agent}`); } catch { delete S.models[agent]; return; }
  const d = S.draft.model[agent];
  if (d && !S.models[agent].models.some((m) => m.value === d)) { S.draft.model[agent] = null; store.set(`hm.model.${agent}`, null); }
  document.querySelectorAll('.mpick').forEach((el) => el._render?.());
}
const modelsOf = (agent) => (typeof S.models[agent] === 'object' ? S.models[agent] : null);
// Name shown on the button: the chosen model, or what "default" ran last (the
// session's real model), or the CLI's default.
function modelName(agent, value, usedModel) {
  const list = modelsOf(agent);
  if (value) return list?.models.find((m) => m.value === value)?.label || value;
  const used = usedModel && list?.models.find((m) => m.resolved === usedModel || m.value === usedModel);
  return used?.label || list?.default.label || T.defaultModel;
}
const effortName = (e) => T.efforts[e] || e;
// Levels offered for the model in use: the chosen one, else the default's.
function effortsFor(agent, value) {
  const list = modelsOf(agent);
  if (!list) return [];
  return (value ? list.models.find((m) => m.value === value)?.efforts : list.default.efforts) || [];
}
let openPicker = null; // key of the open menu: survives the composer being rebuilt
let pickerMore = false;
// One menu open at a time: opening one redraws the others closed.
const renderPickers = () => document.querySelectorAll('.mpick').forEach((el) => el._render?.());
function closePickers() { if (!openPicker) return; openPicker = null; renderPickers(); }
document.addEventListener('pointerdown', (e) => { if (openPicker && !e.target.closest?.('.mpick')) closePickers(); });

// Open toward the larger free space inside the scrolling area (home is centered).
function placeMenu(root) {
  const m = root.querySelector('.mmenu');
  if (!m || !root.isConnected) return;
  const r = root.getBoundingClientRect(), b = root.closest('.home')?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  const above = r.top - b.top - 12, below = b.bottom - r.bottom - 12;
  m.classList.toggle('down', below > above);
  m.style.maxHeight = `${Math.max(160, Math.min(440, Math.max(above, below)))}px`;
}
// Arrow keys move between a menu's options; Escape closes it and gives focus back to its button.
function menuKeys(root, key, selector) {
  root.addEventListener('keydown', (e) => {
    if (openPicker !== key) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); openPicker = null; root._render(); root.querySelector('.mpick-btn')?.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const opts = [...root.querySelectorAll(selector)];
    const i = opts.indexOf(document.activeElement);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? opts.length - 1 : e.key === 'ArrowDown' ? Math.min(i + 1, opts.length - 1) : Math.max(i - 1, 0);
    opts[j]?.focus();
  });
}

// The repo a new session starts in: same menu as the model's, the open repos then "Open a repo…".
function projectPicker() {
  const key = 'project';
  const root = h('div', { class: 'mpick proj-pick' });
  const tilde = (path) => (path || '').replace(/^\/(home|Users)\/[^/]+/, '~');
  const tail = (path) => (path.length > 38 ? `…${path.slice(-37)}` : path); // the end says which folder
  const choose = (id) => {
    openPicker = null;
    if (id === '__open') { root._render(); openRepoDialog(); return; }
    if (id === '__new') { root._render(); newRepoDialog(); return; }
    if (id === S.draft.projectId) { root._render(); root.querySelector('.mpick-btn')?.focus(); return; }
    S.draft.projectId = id; S.git = null;
    renderMain(); loadTeam(); loadGit(false); if (S.panel === 'changes') loadDiff(); if (S.panel === 'files') loadFiles();
    setTimeout(() => document.querySelector('[data-key="mp:project"]')?.focus(), 0);
  };
  const menu = () => h('div', { class: 'mmenu proj-menu', role: 'listbox', 'aria-label': T.repo },
    S.app.projects.map((p) => {
      const cur = p.id === S.draft.projectId;
      return h('button', { type: 'button', class: 'mopt', role: 'option', 'aria-selected': String(cur), 'data-key': `po:${p.id}`, title: p.path, onclick: () => choose(p.id) },
        h('span', { class: 'mo-t' }, h('span', { class: 'mo-l' }, p.name), h('span', { class: 'mo-d' }, tail(tilde(p.path)))), h('span', { class: 'mo-c' }, cur ? icon(I.check) : null));
    }),
    h('div', { class: 'msep', role: 'separator' }),
    h('button', { type: 'button', class: 'mopt', role: 'option', 'aria-selected': 'false', 'data-key': 'po:__open', onclick: () => choose('__open') },
      h('span', { class: 'mo-i' }, icon(I.folder)), h('span', { class: 'mo-t' }, h('span', { class: 'mo-l' }, `${T.openRepo}…`))),
    h('button', { type: 'button', class: 'mopt', role: 'option', 'aria-selected': 'false', 'data-key': 'po:__new', onclick: () => choose('__new') },
      h('span', { class: 'mo-i' }, icon(I.plus)), h('span', { class: 'mo-t' }, h('span', { class: 'mo-l' }, `${T.newRepo}…`))));
  root._render = () => {
    const open = openPicker === key;
    const p = project(S.draft.projectId);
    const btn = h('button', { type: 'button', class: 'mpick-btn proj-btn', 'aria-haspopup': 'listbox', 'aria-expanded': String(open), 'aria-label': `${T.repo} : ${p?.name ?? ''}`, title: tilde(p?.path), 'data-key': 'mp:project',
      onclick: () => { openPicker = open ? null : key; renderPickers(); if (!open) setTimeout(() => (root.querySelector('.mopt[aria-selected="true"]') || root.querySelector('.mopt'))?.focus(), 0); } },
      icon(I.folder), h('span', { class: 'ml' }, p?.name ?? '—'), icon(I.chev));
    keepFocus(() => (open ? root.replaceChildren(btn, menu()) : root.replaceChildren(btn)));
    placeMenu(root);
  };
  menuKeys(root, key, '.mopt');
  root._render();
  return root;
}

function modelPicker({ key, agent, value, usedModel, onPick, effort, onEffort, hint }) {
  const root = h('div', { class: 'mpick' });
  const pick = async (v) => {
    openPicker = null;
    await onPick(v);
    root._render();
    root.querySelector('.mpick-btn')?.focus();
  };
  const option = (v, label, sub, current) => h('button', { type: 'button', class: 'mopt', role: 'option', 'aria-selected': String(current), 'data-key': `mo:${key}:${v ?? ''}`, onclick: () => pick(v) },
    h('span', { class: 'mo-t' }, h('span', { class: 'mo-l' }, label), sub ? h('span', { class: 'mo-d' }, sub) : null), h('span', { class: 'mo-c' }, current ? icon(I.check) : null));
  const menu = () => {
    const list = modelsOf(agent);
    const cur = value();
    if (!list) return h('div', { class: 'mmenu', role: 'dialog', 'aria-label': T.model }, h('div', { class: 'mmenu-empty' }, h('span', { class: 'spin' }), T.loadingModels));
    const main = list.models.filter((m) => m.main), more = list.models.filter((m) => !m.main);
    const showMore = pickerMore || more.some((m) => m.value === cur);
    const levels = effortsFor(agent, cur), eff = effort?.() || null;
    // Effort stays open on click (model and effort are often set together); a model closes the menu.
    const pill = (e) => h('button', { type: 'button', class: 'epill', role: 'radio', 'aria-checked': String(eff === e), title: e ? null : T.effortAutoHint, 'data-key': `ef:${key}:${e ?? ''}`,
      onclick: async () => { await onEffort(e); root._render(); } }, e ? effortName(e) : T.effortAuto);
    return h('div', { class: 'mmenu', role: 'dialog', 'aria-label': T.model },
      h('div', { class: 'mmenu-head' }, T.model, hint ? h('span', {}, hint) : null),
      h('div', { role: 'listbox', 'aria-label': T.model },
        option(null, T.defaultModel, list.default.label, !cur),
        main.map((m) => option(m.value, m.label, m.description, m.value === cur)),
        more.length ? h('button', { type: 'button', class: 'mmore', 'aria-expanded': String(showMore), 'data-key': `mm:${key}`, onclick: () => { pickerMore = !showMore; root._render(); root.querySelector('.mmore')?.focus(); } }, T.moreModels, icon(I.chev)) : null,
        showMore ? more.map((m) => option(m.value, m.label, m.description, m.value === cur)) : null),
      onEffort && levels.length ? h('div', { class: 'meff' }, h('div', { class: 'meff-head' }, T.effort),
        h('div', { class: 'meff-row', role: 'radiogroup', 'aria-label': T.effort }, pill(null), levels.map(pill))) : null);
  };
  root._render = () => {
    const open = openPicker === key;
    const btn = h('button', { type: 'button', class: 'mpick-btn', 'aria-haspopup': 'listbox', 'aria-expanded': String(open), title: T.model, 'data-key': `mp:${key}`,
      onclick: () => { openPicker = open ? null : key; pickerMore = false; renderPickers(); if (!open) setTimeout(() => (root.querySelector('.mopt[aria-selected="true"]') || root.querySelector('.mopt'))?.focus(), 0); } },
      icon(I.cpu), h('span', { class: 'ml' }, modelName(agent, value(), usedModel?.()), effort?.() ? h('span', { class: 'me' }, ` · ${effortName(effort())}`) : null), icon(I.chev));
    keepFocus(() => (open ? root.replaceChildren(btn, menu()) : root.replaceChildren(btn)));
    placeMenu(root);
  };
  menuKeys(root, key, '.mopt, .mmore, .epill');
  root._render();
  loadModels(agent);
  return root;
}

function renderHome() {
  const app = S.app;
  const main = $('main');
  const bar = h('div', { class: 'bar', id: 'bar' });
  if (!app) { main.replaceChildren(bar); return renderBar(); }
  if (!app.projects.length) {
    main.replaceChildren(bar, h('div', { class: 'home' }, h('div', { class: 'home-inner narrow' }, h('h1', {}, T.openTitle), h('div', { class: 'card' }, repoPicker({ autofocus: true })))));
    return renderBar();
  }
  const sel = projectPicker();
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Agent' }, ['claude', 'codex'].map((a) =>
    h('button', { type: 'button', 'aria-pressed': String(S.draft.agent === a), disabled: !app.agents[a], title: app.agents[a] ? '' : T.noAgent(agentName(a)), onclick: () => { S.draft.agent = a; renderMain(); } }, agentName(a))));
  const iso = h('button', { class: `check wt-check${S.draft.isolated ? ' on' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(S.draft.isolated), 'aria-label': T.worktree, title: T.wtHint, 'data-key': 'wt-check', onclick: () => { S.draft.isolated = !S.draft.isolated; renderMain(); setTimeout(() => document.querySelector('[data-key="wt-check"]')?.focus(), 0); } },
    h('span', { class: 'box', 'aria-hidden': 'true' }, S.draft.isolated ? icon(I.check) : null), h('span', { class: 'wt-ico', 'aria-hidden': 'true' }, icon(I.wt)), h('span', { class: 'wt-label' }, T.worktree));
  const agent = S.draft.agent;
  const model = modelPicker({ key: `home:${agent}`, agent, value: () => S.draft.model[agent], effort: () => S.draft.effort[agent],
    onPick: (v) => { S.draft.model[agent] = v; store.set(`hm.model.${agent}`, v); },
    onEffort: (v) => { S.draft.effort[agent] = v; store.set(`hm.effort.${agent}`, v); } });
  const modeSel = agent === 'claude' ? modePicker({ key: 'home:mode', value: () => S.draft.permissionMode, onPick: (m) => rememberMode(m) }) : null;
  const comp = composer({
    footLeft: [sel, seg, iso],
    footRight: [modeSel, model, agent === 'claude' ? usagePicker() : null],
    onShiftTab: agent === 'claude' ? () => { rememberMode(nextMode(S.draft.permissionMode)); renderPickers(); } : null,
    slash: { src: { key: `p:${S.draft.projectId}:${agent}`, url: `/api/commands?project=${encodeURIComponent(S.draft.projectId)}&agent=${agent}` }, app: ['model', 'effort'], drop: ['compact'],
      onCommand: (name, args) => (name === 'model' || name === 'effort') && pickerCommand({ key: `home:${agent}`, agent, field: name, args, model: S.draft.model[agent],
        set: (f, v) => { S.draft[f][agent] = v; store.set(`hm.${f}.${agent}`, v); renderPickers(); } }) },
    onSend: async (text, ta, images, restore) => {
      if (S.busy) return restore(); S.busy = true;
      try {
        const r = await post('/api/sessions', { projectId: S.draft.projectId, agent: S.draft.agent, isolated: S.draft.isolated, model: S.draft.model[S.draft.agent], effort: S.draft.effort[S.draft.agent], permissionMode: S.draft.agent === 'claude' ? S.draft.permissionMode : undefined, text, images });
        ta.value = '';
        await refreshApp();
        openSession(r.session.id);
      } catch (e) { restore(); toast(e.message); }
      finally { S.busy = false; }
    },
  });
  const where = !app.agents.claude && !app.agents.codex
    ? h('div', { class: 'home-hint warn-hint' }, T.noAgents)
    : S.draft.isolated
      ? h('div', { class: 'home-hint wt-hint' }, icon(I.wt), T.wtWill)
      : h('div', { class: 'home-hint', id: 'home-where' }, h('span', { id: 'home-where-t' }, T.repoWill(S.git?.branch)), h('span', { class: 'muted' }, ` · ${(project(S.draft.projectId)?.path || '').replace(/^\/(home|Users)\/[^/]+/, '~')}`));
  main.replaceChildren(bar, h('div', { class: 'home' }, h('div', { class: 'home-inner' }, h('h1', {}, T.home), comp, where, h('div', { class: 'home-hint', id: 'home-team' }))));
  renderHomeTeam();
  renderBar();
  if (S.termOpen) mountTerm();
}

function openRepoDialog() {
  const dlg = $('dlg');
  $('dlg-title').replaceChildren(h('span', { class: 'grow' }, T.openRepo), h('button', { class: 'icon-btn', value: 'close', 'aria-label': T.close }, icon(I.x)));
  $('dlg-body').replaceChildren(repoPicker({ autofocus: true }));
  dlg.classList.add('wide');
  dlg.addEventListener('close', () => dlg.classList.remove('wide'), { once: true });
  dlg.showModal();
}

// Private or public, for a repo going to GitHub.
function visibilitySeg(state) {
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': T.visibility });
  const draw = () => seg.replaceChildren(...['private', 'public'].map((v) => h('button', { type: 'button', 'aria-pressed': String(state.vis === v), 'data-key': `vis:${v}`, onclick: () => { state.vis = v; draw(); } }, v === 'private' ? T.privateRepo : T.publicRepo)));
  draw();
  return seg;
}
// A new repo on this computer (<workspace>/<name>, ~/rango unless HM_WORKSPACE says otherwise; git, first commit), and on GitHub too if asked.
function newRepoDialog() {
  const dlg = $('dlg');
  const clean = () => input.value.trim().replace(/\s+/g, '-');
  const input = h('input', { type: 'text', class: 'ask-input', placeholder: T.repoNamePh, maxlength: '100', autocomplete: 'off', spellcheck: 'false', 'aria-label': T.newRepoTitle, 'data-key': 'new-repo-name' });
  const where = h('p', { class: 'note' });
  const err = h('div', { class: 'err-line', role: 'alert' });
  const state = { pub: false, vis: 'private' };
  const seg = visibilitySeg(state);
  const box = h('button', { type: 'button', class: 'check', role: 'checkbox', 'aria-checked': 'false', 'data-key': 'new-repo-publish' }, h('span', { class: 'box', 'aria-hidden': 'true' }), T.publishNow);
  box.addEventListener('click', () => { state.pub = !state.pub; box.classList.toggle('on', state.pub); box.setAttribute('aria-checked', String(state.pub)); box.querySelector('.box').replaceChildren(...(state.pub ? [icon(I.check)] : [])); seg.hidden = !state.pub; });
  seg.hidden = true;
  const ok = h('button', { class: 'btn primary', type: 'submit', 'data-key': 'new-repo-ok' }, T.create);
  const upd = () => { where.textContent = T.newRepoWhere(S.app?.workspace ?? '~/rango', clean() || T.repoNamePh); ok.disabled = !/^[A-Za-z0-9._-]{1,100}$/.test(clean()) || clean() === '.' || clean() === '..'; };
  input.addEventListener('input', () => { err.textContent = ''; upd(); });
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); if (ok.disabled) return;
    const name = clean();
    ok.disabled = true; ok.textContent = state.pub ? T.publishing : T.creating; err.textContent = '';
    try {
      const r = await post('/api/projects/new', { name, publish: state.pub, visibility: state.vis });
      await refreshApp();
      if (dlg.open) dlg.close();
      goHome(r.project.id);
      toast(r.url ? T.published(r.url) : T.repoCreated(name));
      if (r.note) toast(r.note);
      if (r.publishError) toast(r.publishError.message);
    } catch (e2) { err.textContent = e2.message; ok.textContent = T.create; upd(); }
  } }, input, where, h('div', { class: 'new-repo-opts' }, box, seg), err,
    h('div', { class: 'row-actions' }, h('span', { class: 'grow' }), h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, T.cancel), ok));
  $('dlg-title').replaceChildren(h('span', { class: 'grow' }, T.newRepoTitle), h('button', { class: 'icon-btn', type: 'button', 'aria-label': T.close, onclick: () => dlg.close() }, icon(I.x)));
  $('dlg-body').replaceChildren(form);
  dlg.classList.remove('wide');
  upd();
  if (!dlg.open) dlg.showModal(); // also from inside "Open a repo"
  setTimeout(() => input.focus(), 0);
}

// ---------------------------------------------------------------- session view
function closeStream() { S.es?.close(); S.es = null; }

// Switching sessions without waiting on the network: a session seen before (or
// hovered in the side panel) shows at once from memory, then the server's copy
// replaces it if anything changed meanwhile.
const sessionCache = new Map(); // id -> { meta, items, at }
const prefetching = new Map(); // id -> Promise
function fetchSession(id) {
  if (prefetching.has(id)) return prefetching.get(id);
  const p = api(`/api/sessions/${id}`).then((r) => { const v = { meta: r.meta, items: r.items, at: Date.now() }; remember(id, v); return v; })
    .finally(() => prefetching.delete(id));
  prefetching.set(id, p);
  return p;
}
function prefetchSession(id) {
  if (S.view.id === id) return;
  const c = sessionCache.get(id);
  if (c && Date.now() - c.at < 15_000) return;
  fetchSession(id).catch(() => { /* opening it will say what is wrong */ });
}
function remember(id, v) {
  sessionCache.delete(id); sessionCache.set(id, v);
  while (sessionCache.size > 30) sessionCache.delete(sessionCache.keys().next().value); // oldest first
}
const sameSession = (a, b) => a.items.length === b.items.length && JSON.stringify(a) === JSON.stringify(b);

async function openSession(id) {
  closeStream();
  openPicker = null;
  document.body.classList.remove('side-open');
  if (S.view.id !== id) S.att.reply = []; // pending images belong to the session they were added in
  S.view = { kind: 'session', id };
  S.openTools = {}; S.openGroups = {};
  const show = (v) => {
    S.session = { meta: v.meta, items: v.items.slice() };
    S.draft.projectId = S.session.meta.projectId;
    renderSide(); renderMain(true);
  };
  const cached = sessionCache.get(id);
  if (cached) show(cached);
  else renderSide(); // the clicked row is the current one right away
  let fresh;
  try { fresh = await fetchSession(id); } catch (e) {
    if (S.view.id !== id) return;
    S.session = null; toast(e.message); return goHome();
  }
  if (S.view.id !== id) return; // another session was opened meanwhile
  if (!cached || !sameSession({ meta: cached.meta, items: cached.items }, { meta: fresh.meta, items: fresh.items }) || S.session?.meta.id !== id) show(fresh);
  // From here on the cache follows the live session (same arrays as the page).
  remember(id, { meta: S.session.meta, items: S.session.items, at: Date.now() });
  loadTeam(); loadGit(false);
  loadPanelData();
  const es = new EventSource(`/api/sessions/${id}/events?from=${S.session.items.length}`);
  S.es = es;
  es.addEventListener('item', (e) => {
    const { index, item } = JSON.parse(e.data);
    if (S.view.id !== id) return;
    S.session.items[index] = item;
    patchItem(index);
    if (isRemoteNote(item) && isRemoteNote(S.session.items[index - 1])) patchItem(index - 1);
  });
  es.addEventListener('meta', (e) => {
    const meta = JSON.parse(e.data);
    if (S.view.id !== id) return;
    const was = S.session.meta.status, wasModel = S.session.meta.model, wasEffort = S.session.meta.effort, wasMode = S.session.meta.permissionMode, wasBranch = S.session.meta.branch;
    const appKey = (x) => JSON.stringify([x.remote?.state, x.remote?.url, !!x.origin, x.origin?.adopted, x.agentSessionId, x.forkPending]);
    const wasApp = appKey(S.session.meta);
    S.session.meta = meta;
    const c = sessionCache.get(id); if (c) c.meta = meta;
    const m = S.app?.sessions.find((x) => x.id === id); if (m) Object.assign(m, meta);
    if (was === meta.status && (wasModel !== meta.model || wasEffort !== meta.effort || wasMode !== meta.permissionMode)) renderPickers();
    if (wasBranch !== meta.branch) renderBar();
    if (was === meta.status && wasApp !== appKey(meta)) { renderSessionChrome(); renderSide(); } // in or out of the Claude app
    if (was !== meta.status) { renderSessionChrome(); renderSide(); if (meta.status === 'idle') { usageAt = 0; void loadUsage(); if (S.panel === 'changes') loadDiff(); if (S.panel === 'session') loadCtx(); loadGit(false); } }
  });
}

function renderSessionShell() {
  const s = S.session;
  const p = project(s.meta.projectId);
  const bar = h('div', { class: 'bar', id: 'bar' });
  const thread = h('div', { class: 'thread', id: 'thread', 'aria-live': 'off' });
  const scroll = h('div', { class: 'scroll', id: 'scroll' }, thread);
  const wrap = h('div', { class: 'composer-wrap', id: 'cwrap' });
  $('main').replaceChildren(bar, scroll, wrap);
  renderSessionChrome();
  if (s.meta.continuedFrom) thread.append(h('div', { class: 'note-line' }, icon(I.wt), h('span', { class: 'nt' }, T.continuedFrom, ' ', h('button', { class: 'link', onclick: () => openSession(s.meta.continuedFrom) }, T.openIt))));
  for (let i = 0; i < s.items.length; i++) { thread.append(blockNode(i)); if (s.items[i]?.kind === 'tool') i = runEnd(i); }
  thread.append(h('div', { id: 'tail' }));
  updateTail();
  scroll.scrollTop = scroll.scrollHeight;
  void p;
}

function renderSessionChrome() {
  const s = S.session; if (!s) return;
  const running = s.meta.status === 'running' || s.meta.status === 'permission';
  renderBar();
  const wrap = $('cwrap');
  if (wrap) {
    const hadFocus = document.activeElement?.dataset?.key === 'reply';
    const keep = wrap.querySelector('textarea')?.value ?? '';
    const id = s.meta.id;
    const mine = () => (S.session?.meta.id === id ? S.session.meta : null);
    // field: "model" or "effort". Shown at once; the meta event confirms (or rolls back).
    const change = async (field, v) => {
      const meta = mine(); if (!meta) return;
      const before = meta[field];
      if ((v || null) === (before || null)) return;
      meta[field] = v || undefined;
      try { await post(`/api/sessions/${id}/model`, { [field]: v }); }
      catch (e) { if (mine()) mine()[field] = before; toast(e.message); }
    };
    const model = modelPicker({ key: `s:${id}`, agent: s.meta.agent, hint: s.items.length ? T.modelNext : null,
      value: () => mine()?.model || null, effort: () => mine()?.effort || null, usedModel: () => mine()?.context?.model,
      onPick: (v) => change('model', v), onEffort: (v) => change('effort', v) });
    const agent = s.meta.agent;
    // Mode: shown at once, the meta event confirms (or rolls back); also the default for new sessions.
    const modeNow = () => mine()?.permissionMode || 'auto';
    const setMode = async (m) => {
      const meta = mine(); if (!meta || m === modeNow()) return;
      const before = meta.permissionMode;
      meta.permissionMode = m; rememberMode(m); renderPickers();
      try { await post(`/api/sessions/${id}/mode`, { mode: m }); }
      catch (e) { if (mine()) mine().permissionMode = before; renderPickers(); toast(e.message); }
    };
    const modeSel = agent === 'claude' ? modePicker({ key: `s:${id}:mode`, value: modeNow, onPick: setMode }) : null;
    const comp = composer({
      follow: true, running,
      onShiftTab: agent === 'claude' ? () => setMode(nextMode(modeNow())) : null,
      slash: { src: { key: `s:${id}`, url: `/api/commands?session=${encodeURIComponent(id)}` }, app: agent === 'claude' ? APP_CMDS : ['model', 'effort', 'rename', 'clear'],
        onCommand: (name, args) => {
          const meta = mine(); if (!meta) return false;
          if (name === 'btw') { openAside(id, args); return true; }
          if (name === 'model' || name === 'effort') return pickerCommand({ key: `s:${id}`, agent, field: name, args, model: meta.model || null, set: (f, v) => { void change(f, v); renderPickers(); } });
          if (name === 'rename') { void renameSession(meta, args || null); return true; }
          if (name === 'clear') { goHome(meta.projectId); return true; }
          if (name === 'context') { S.panel = 'session'; S.panelLast = 'session'; renderPanel(); renderBar(); loadPanelData(); return true; }
          return false;
        } },
      footLeft: h('span', { class: 'chip' }, agentName(s.meta.agent), h('span', { class: 'sep' }, '·'), T.states[s.meta.status] || ''),
      footRight: [modeSel, model, agent === 'claude' ? usagePicker() : null],
      onStop: () => post(`/api/sessions/${s.meta.id}/interrupt`).catch((e) => toast(e.message)),
      onSend: async (text, ta, images, restore) => {
        // Clear first: the composer is rebuilt when the status flips to running.
        ta.value = ''; ta.dispatchEvent(new Event('input'));
        try { await post(`/api/sessions/${s.meta.id}/message`, { text, images }); }
        catch (e) {
          restore();
          const cur = $('cwrap')?.querySelector('textarea'); if (cur) { cur.value = text; cur.dispatchEvent(new Event('input')); }
          if (images.length) renderSessionChrome(); // show the restored images in the current composer
          toast(e.message);
        }
      },
    });
    wrap.replaceChildren(...[appBanner(s.meta), comp].filter(Boolean));
    const ta = wrap.querySelector('textarea'); ta.value = keep; ta.dispatchEvent(new Event('input'));
    if (hadFocus) ta.focus();
  }
  updateTail();
}

function updateTail() {
  const tail = $('tail'); if (!tail || !S.session) return;
  const st = S.session.meta.status;
  const last = S.session.items[S.session.items.length - 1];
  const streaming = (last?.kind === 'assistant' && last.streaming) || (last?.kind === 'tool' && last.status === 'running'); // a live step already shows a spinner
  tail.replaceChildren(st === 'running' && !streaming ?h('div', { class: 'thinking' }, h('span', { class: 'spin' }), T.thinking) : '');
}

function itemNode(i) {
  const it = S.session.items[i];
  const node = (() => {
    if (!it) return h('div');
    if (it.kind === 'user') {
      const sid = S.session.meta.id;
      return h('div', { class: 'msg-user' },
        it.images?.length ? h('div', { class: 'msg-imgs' }, it.images.map((n) => h('button', { class: 'msg-img', type: 'button', 'aria-label': T.seeImage, onclick: () => showImage(imgUrl(sid, n)) }, h('img', { src: imgUrl(sid, n), alt: '', loading: 'lazy' })))) : null,
        it.text ? h('div', { class: 'b' }, it.text) : null);
    }
    if (it.kind === 'assistant') return !it.text && !it.streaming ? h('div') : h('div', { class: `msg-ai${it.streaming ? ' cursor' : ''}` }, markdown(it.text));
    if (it.kind === 'tool') {
      const open = !!S.openTools[i];
      const st = it.status === 'running' ? h('span', { class: 'st' }, h('span', { class: 'spin' })) : it.status === 'error' ? h('span', { class: 'st err' }, icon(I.x)) : h('span', { class: 'st ok' }, icon(I.check));
      return h('div', { class: 'tool' },
        h('button', { 'aria-expanded': String(open), 'data-key': `t:${i}`, onclick: () => { S.openTools[i] = !open; patchItem(i); } }, st, h('span', { class: 'tname' }, it.name), h('span', { class: 'tsum' }, it.summary)),
        open && it.output ? h('pre', {}, it.output) : null);
    }
    if (it.kind === 'permission' && it.plan != null) {
      // Plan mode: the plan to approve, carried out in the mode the session had before.
      const pending = it.status === 'pending';
      return h('div', { class: `perm plan-card${pending ? '' : ' done'}`, role: pending ? 'alertdialog' : null, 'aria-label': T.planReady },
        h('div', { class: 'ph' }, icon(I.plan), pending ? T.planReady : it.status === 'allowed' ? T.planApproved : T.planKept),
        h('div', { class: 'plan-body msg-ai' }, markdown(it.plan)),
        h('div', { class: 'pa' },
          h('button', { class: 'btn', 'data-key': `pd:${it.id}`, onclick: () => answer(it.id, false) }, T.keepPlanning),
          h('button', { class: 'btn primary', 'data-key': `pa:${it.id}`, onclick: () => answer(it.id, true) }, T.approvePlan)));
    }
    if (it.kind === 'permission') {
      const pending = it.status === 'pending';
      return h('div', { class: `perm${pending ? '' : ' done'}`, role: pending ? 'alertdialog' : null, 'aria-label': T.wants(agentName(S.session.meta.agent), it.tool) },
        h('div', { class: 'ph' }, pending ? T.wants(agentName(S.session.meta.agent), it.tool) : `${it.tool} · ${it.status === 'allowed' ? T.allowed : T.denied}`),
        h('div', { class: 'pc' }, it.summary || it.tool),
        it.detail && pending ? h('div', { class: 'note' }, it.detail) : null,
        h('div', { class: 'pa' },
          h('button', { class: 'btn', 'data-key': `pd:${it.id}`, onclick: () => answer(it.id, false) }, T.deny),
          h('button', { class: 'btn primary', 'data-key': `pa:${it.id}`, onclick: () => answer(it.id, true) }, T.allow)));
    }
    if (it.kind === 'turn') return h('div', { class: 'turn-end' });
    if (it.kind === 'error') return h('div', { class: 'err-line', role: 'alert' }, it.text);
    if (it.kind === 'note' && it.icon === 'model') return h('div', { class: 'note-line model' }, icon(I.cpu), h('span', { class: 'nt' }, it.text));
    if (it.kind === 'note' && it.icon === 'mode') return h('div', { class: 'note-line model' }, icon(I.shield), h('span', { class: 'nt' }, it.text));
    if (isRemoteNote(it)) {
      // Back and forth with the Claude app: only the latest of notes in a row shows, and × hides it.
      const sid = S.session.meta.id, key = `n:${it.at}`;
      if (isRemoteNote(S.session.items[i + 1]) || isHidden(sid, key)) return h('div');
      return h('div', { class: 'note-line model remote' }, icon(I.phone), h('span', { class: 'nt' }, it.text),
        h('button', { class: 'note-x', type: 'button', title: T.close, 'aria-label': T.close, onclick: () => { hideFor(sid, key); patchItem(i); } }, icon(I.x)));
    }
    if (it.kind === 'note') return h('div', { class: 'note-line' }, icon(I.wt), h('span', { class: 'nt' }, it.text,
      S.session.meta.continuedIn && i === S.session.items.length - 1 ? [' ', h('button', { class: 'link', onclick: () => openSession(S.session.meta.continuedIn) }, T.openIt)] : null));
    return h('div');
  })();
  node.dataset.i = String(i);
  return node;
}
// Consecutive tool calls fold into one group: while it runs, one live line shows
// the current step; once done, a summary ("edited 3 files, ran 2 commands") that
// opens to the full list, each step still opening to its output.
const isTool = (i) => S.session.items[i]?.kind === 'tool';
function runStart(i) { while (i > 0 && isTool(i - 1)) i--; return i; }
function runEnd(i) { while (isTool(i + 1)) i++; return i; }
const toolKind = (name) => /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name) ? 'edit' : name === 'Read' ? 'read' : name === 'Bash' ? 'cmd' : /^(Grep|Glob|WebSearch)$/.test(name) ? 'search' : name === 'WebFetch' ? 'web' : 'other';
function groupSummary(tools) {
  const by = {};
  for (const t of tools) { const k = toolKind(t.name); (by[k] ||= new Set()).add(k === 'edit' || k === 'read' ? t.summary || t.id : t.id); }
  const s = ['edit', 'cmd', 'read', 'search', 'web', 'other'].filter((k) => by[k]).map((k) => T.acts[k](by[k].size)).join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function blockNode(i) {
  if (!isTool(i)) return itemNode(i);
  const s = runStart(i), e = runEnd(s);
  if (e === s) return itemNode(s);
  const node = groupNode(s, e);
  node.dataset.i = String(s);
  return node;
}
function groupNode(s, e) {
  const tools = S.session.items.slice(s, e + 1);
  const running = tools.find((t) => t.status === 'running');
  const errors = tools.filter((t) => t.status === 'error').length;
  const open = !!S.openGroups[s];
  const head = running
    ? [h('span', { class: 'st' }, h('span', { class: 'spin' })), h('span', { class: 'tname' }, running.name), h('span', { class: 'tsum' }, running.summary), h('span', { class: 'gcount' }, T.steps(tools.length))]
    : [h('span', { class: 'gchev', 'aria-hidden': 'true' }, icon(I.chev)), h('span', { class: 'gsum' }, groupSummary(tools)), errors ? h('span', { class: 'gerr' }, T.failed(errors)) : null];
  return h('div', { class: `tgroup${open ? ' open' : ''}${running ? ' live' : ''}` },
    h('button', { class: 'ghead', 'aria-expanded': String(open), 'data-key': `g:${s}`, onclick: () => { S.openGroups[s] = !open; patchItem(s); } }, head),
    open ? h('div', { class: 'glist' }, tools.map((_, k) => itemNode(s + k))) : null);
}

function patchItem(i) {
  const thread = $('thread'); if (!thread) return;
  const scroll = $('scroll');
  const nearBottom = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
  const at = isTool(i) ? runStart(i) : i;
  const old = thread.querySelector(`:scope > [data-i="${at}"]`);
  keepFocus(() => {
    const n = blockNode(at);
    if (old) old.replaceWith(n);
    else thread.insertBefore(n, $('tail'));
  });
  updateTail();
  const it = S.session.items[i];
  if (it?.kind === 'permission' && it.status === 'pending') { $('live').textContent = T.wants(agentName(S.session.meta.agent), it.tool); setTimeout(() => document.querySelector(`[data-key="pa:${it.id}"]`)?.focus({ preventScroll: true }), 50); }
  if (nearBottom) scroll.scrollTop = scroll.scrollHeight;
}
async function answer(requestId, allow) {
  try { await post(`/api/sessions/${S.session.meta.id}/permission`, { requestId, allow }); } catch (e) { toast(e.message); }
}

async function continueInWorktree() {
  if (!S.session || !(await askConfirm(T.continueWt, T.continueWtConfirm.split('\n\n')[1], T.continueWt))) return;
  try {
    const r = await post(`/api/sessions/${S.session.meta.id}/worktree`);
    await refreshApp();
    openSession(r.session.id);
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------------- teammate session (read only)
async function openMate(s) {
  const dlg = $('dlg');
  $('dlg-title').replaceChildren(h('span', { class: `av ${colorOf(s.memberId)}` }, twoLetters(s.github || s.member)), h('span', { class: 'grow' }, `${s.github || s.member} · ${s.task || T.untitled}`), h('button', { class: 'icon-btn', value: 'close', 'aria-label': T.close }, icon(I.x)));
  $('dlg-body').replaceChildren(h('div', { class: 'empty' }, '…'));
  dlg.showModal();
  try {
    const r = await api(`/api/team/session/${encodeURIComponent(s.ref)}?project=${S.teamProject}`);
    const c = r.card;
    $('dlg-body').replaceChildren(!c ? h('div', { class: 'empty' }, '—') : h('div', {},
      h('div', { class: 'note' }, `${T.states[s.state] || s.state} · ${c.branch} · ${c.title}`),
      c.contracts.map((k) => h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, k.path, h('span', { class: 'counts' }, h('span', { class: 'plus' }, `+${k.plus}`), ' ', h('span', { class: 'minus' }, `−${k.minus}`))), k.diff ? diffPre(k.diff) : null)),
      h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.files), h('ul', { class: 'files' }, c.filesChanged.map((f) => h('li', {}, h('span', { class: 'fp' }, f))))),
    ));
  } catch (e) { $('dlg-body').replaceChildren(h('div', { class: 'err-line' }, e.message)); }
}
async function openContract(ref) {
  const dlg = $('dlg');
  $('dlg-title').replaceChildren(h('span', { class: 'grow mono' }, ref), h('button', { class: 'icon-btn', value: 'close', 'aria-label': T.close }, icon(I.x)));
  $('dlg-body').replaceChildren(h('div', { class: 'empty' }, '…'));
  dlg.showModal();
  try {
    const d = await api(`/api/team/contract/${encodeURIComponent(ref)}?project=${S.teamProject}`);
    $('dlg-title').firstChild.textContent = d.path;
    $('dlg-body').replaceChildren(h('div', { class: 'note' }, `${d.member} · ${d.branch} · +${d.plus} −${d.minus} · ${d.current ? T.current : T.notCurrent(d.currentRef || '—')}`), h('div', { style: null }, d.diff ? diffPre(d.diff) : '—'));
  } catch (e) { $('dlg-body').replaceChildren(h('div', { class: 'err-line' }, e.message)); }
}

// ---------------------------------------------------------------- right panel
// One header for both views: sidebar toggle, what you are looking at, then the two drawers.
function renderBar() {
  const bar = $('bar'); if (!bar) return;
  const s = S.view.kind === 'session' ? S.session : null;
  let mid;
  if (s) {
    const p = project(s.meta.projectId);
    const running = s.meta.status === 'running' || s.meta.status === 'permission';
    mid = [
      h('div', { class: 'heading' }, p ? h('span', { class: 'crumb' }, p.name) : null, h('span', { class: 'title', title: s.meta.title, ondblclick: () => renameSession(s.meta) }, s.meta.title)),
      moreBtn(s.meta, 'bar-more'),
      wherePill(),
      !s.meta.isolated && !s.meta.continuedIn && !inAppNow(s.meta) ? h('button', { class: 'btn small ghost wt-btn', title: T.wtHint, 'aria-label': T.continueWt, disabled: running, 'data-key': 'continue-wt', onclick: continueInWorktree }, icon(I.wt), h('span', { class: 'lbl' }, T.continueWt)) : null,
      phoneBtn(s.meta),
    ];
  } else mid = [h('span', { class: 'grow' }), wherePill()];
  keepFocus(() => bar.replaceChildren(...[...sideButtons(), ...mid, h('span', { class: 'tools' }, toolButtons())].filter(Boolean)));
}
// The Claude app (a rango on a server, Remote Control): hand the conversation over,
// or take it back. A conversation started from the app comes back by writing to it.
const inAppNow = (m) => !!m.remote || (!!m.origin && !m.origin.adopted);
function phoneBtn(m) {
  if (!S.app?.remote || m.agent !== 'claude' || (m.origin && !m.origin.adopted)) return null;
  const busy = m.status === 'running' || m.status === 'permission';
  if (m.remote) return h('button', { class: 'btn small ghost phone-btn on', title: T.takeBackHint, 'aria-label': T.takeBack, disabled: m.remote.state === 'busy', 'data-key': 'phone', onclick: () => phoneAction(m, 'local') }, icon(I.phone), h('span', { class: 'lbl' }, T.takeBack));
  const empty = !m.agentSessionId || m.forkPending;
  return h('button', { class: 'btn small ghost phone-btn', title: empty ? T.toPhoneEmpty : T.toPhoneHint, 'aria-label': T.toPhone, disabled: busy || empty, 'data-key': 'phone', onclick: () => phoneAction(m, 'remote') }, icon(I.phone), h('span', { class: 'lbl' }, T.toPhone));
}
async function phoneAction(m, to) {
  try {
    const r = await post(`/api/sessions/${m.id}/${to}`);
    if (S.session?.meta.id === m.id) { S.session.meta = r.meta; renderSessionChrome(); }
  } catch (e) { toast(e.message); }
  await refreshApp();
}
// Above the composer while the conversation is in the Claude app.
function appBanner(m) {
  if (!inAppNow(m)) return null;
  const busy = m.status === 'running';
  const r = m.remote;
  // Sent there by rango after an answer: it is in both places, writing here works as usual.
  const line = r ? [r.auto ? T.inAppAuto : T.inApp, ' ', r.state === 'starting' ? T.inAppStarting : busy ? T.inAppBusy : r.auto ? T.inAppAutoIdle : T.inAppIdle] : [T.fromApp, ' ', busy ? T.fromAppBusy : T.fromAppIdle];
  // × hides it for this conversation, one kind at a time: sent by rango, sent with the Phone button, started in the app.
  const key = `b:${r ? (r.auto ? 'auto' : 'app') : 'from'}`;
  if (isHidden(m.id, key)) return null;
  return h('div', { class: 'app-banner', role: 'status' }, icon(I.phone), h('span', { class: 'ab-t' }, ...line),
    r?.url ? h('a', { class: 'link', href: r.url, target: '_blank', rel: 'noopener noreferrer' }, T.openInApp) : null,
    h('button', { class: 'note-x', type: 'button', title: T.close, 'aria-label': T.close, onclick: () => { hideFor(m.id, key); renderSessionChrome(); } }, icon(I.x)));
}
// Where the agent works: the branch, in the worktree colour when isolated, with what is left to pull or push.
function wherePill() {
  const s = S.view.kind === 'session' ? S.session : null;
  const g = S.git;
  const branch = s ? s.meta.branch : g?.branch;
  if (!branch) return null;
  const wt = !!s?.meta.isolated;
  const p = project(s ? s.meta.projectId : S.draft.projectId);
  // New commits on GitHub to pull: a blue dot and count, like the update notice.
  // A merged branch has nothing to pull: it says so instead.
  const mine = !!g && g.branch === branch;
  const pull = mine && !g.merged ? g.incoming || 0 : 0;
  const sync = !mine ? [] : g.merged ? [h('span', { class: 'merged' }, T.mergedShort)]
    : [pull ? h('span', { class: 'down' }, `↓${pull}`) : null, g.ahead ? h('span', { class: 'up' }, `↑${g.ahead}`) : null];
  const pullBtn = mine && (g.behind || g.branch === g.defaultBranch) ? T.pull : T.updateFrom(g?.defaultBranch);
  const tip = [p?.name, `${wt ? T.inWorktree : T.repoFolder} · ${branch}`, s?.meta.cwd?.replace(/^\/home\/[^/]+/, '~'), pull ? `${T.toPull(pull)} · ${T.pullHint(pullBtn)}` : null, mine && g.merged ? T.mergedState(g.defaultBranch, g.merged.pr) : null].filter(Boolean).join('\n');
  return h('button', { class: `where${wt ? ' is-wt' : ''}${pull ? ' has-pull' : ''}`, title: tip, 'aria-label': pull ? `${branch} · ${T.toPull(pull)}` : null, 'data-key': 'where', onclick: () => { S.panel = 'git'; S.panelLast = 'git'; renderPanel(); loadGit(true); renderBar(); } },
    icon(wt ? I.wt : I.branch), h('span', { class: 'wb' }, branch), ...sync);
}
function sideButtons() {
  const hidden = narrowMq.matches ? !document.body.classList.contains('side-open') : S.sideCollapsed;
  const label = hidden ? T.showSide : T.hideSide;
  return [
    h('button', { class: `icon-btn${hidden && S.app?.update?.available ? ' has-dot' : ''}`, title: `${label} (Ctrl B)`, 'aria-label': label, 'aria-controls': 'side', 'aria-expanded': String(!hidden), 'data-key': 'side-toggle', onclick: toggleSide }, icon(I.sidebar)),
    hidden && !narrowMq.matches ? h('button', { class: 'icon-btn', title: `${T.newSession} (Alt N)`, 'aria-label': T.newSession, 'data-key': 'bar-new', onclick: () => goHome() }, icon(I.compose)) : null,
  ];
}
function toolButtons() {
  const b = (key, ic, label, on, fn) => h('button', { class: 'icon-btn', 'aria-pressed': String(on), title: label, 'aria-label': label, 'data-key': `pb:${key}`, onclick: fn }, icon(ic));
  const dark = themeNow() === 'dark', flip = themeFlip; themeFlip = false;
  const theme = h('button', { class: `icon-btn theme-btn${flip ? ' flip' : ''}`, title: dark ? T.toLight : T.toDark, 'aria-label': dark ? T.toLight : T.toDark, 'data-key': 'theme', onclick: toggleTheme }, icon(dark ? I.sun : I.moon));
  // Labelled in the language it switches to, so someone who can't read this one finds it.
  const lang = h('button', { class: 'icon-btn lang-btn', title: T.langSwitch, 'aria-label': T.langSwitch, lang: FR ? 'en' : 'fr', 'data-key': 'lang', onclick: switchLang }, T.langOther);
  return [lang, theme, b('term', I.term, `${T.terminal} (Ctrl \`)`, S.termOpen, toggleTerm), b('panel', I.panelR, T.panel, !!S.panel, () => togglePanel(S.panel || S.panelLast))];
}
const rerenderBar = () => renderBar();
// The page is drawn in one language, so switching reloads it; the open session, the
// side panel and an unsent message come back as they were. Choosing the browser's
// language goes back to following it.
function switchLang(e) {
  const next = FR ? 'en' : 'fr';
  store.set('hm.lang', (next === 'fr') === SYS_FR ? null : next);
  const text = document.querySelector('#main .composer textarea')?.value || '';
  try { sessionStorage.setItem('hm.reopen', JSON.stringify({ session: S.view.kind === 'session' ? S.view.id : null, panel: S.panel, text, focus: e?.detail === 0 })); } catch { /* storage blocked */ }
  location.reload();
}
function takeReopen() {
  try { const v = JSON.parse(sessionStorage.getItem('hm.reopen') || 'null'); sessionStorage.removeItem('hm.reopen'); return v; } catch { return null; }
}
// Light or dark: the system's, unless the sun/moon button chose (kept for this viewer).
// Choosing what the system already says goes back to following it.
const darkMq = matchMedia('(prefers-color-scheme: dark)');
let themeFlip = false;
const themeNow = () => document.documentElement.dataset.theme || (darkMq.matches ? 'dark' : 'light');
function applyTheme(choice) {
  const root = document.documentElement;
  if (choice === 'light' || choice === 'dark') root.dataset.theme = choice; else delete root.dataset.theme;
  // The installed app's title bar takes the frame colour.
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) { m.dataset.auto ??= m.content; m.content = root.dataset.theme ? cssVar('--side') : m.dataset.auto; }
  for (const t of S.terms) t.xt.options.theme = termTheme();
}
function toggleTheme() {
  const next = themeNow() === 'dark' ? 'light' : 'dark';
  const pick = next === (darkMq.matches ? 'dark' : 'light') ? null : next;
  store.set('hm.theme', pick);
  applyTheme(pick);
  themeFlip = true;
  renderBar();
}
applyTheme(store.get('hm.theme'));
darkMq.addEventListener('change', () => { applyTheme(store.get('hm.theme')); renderBar(); });
function togglePanel(which) {
  S.panel = S.panel === which ? null : which;
  if (S.panel) S.panelLast = S.panel;
  renderPanel(); rerenderBar();
  loadPanelData();
}
function loadPanelData() {
  if (S.panel === 'changes') loadDiff();
  if (S.panel === 'git') loadGit(true);
  if (S.panel === 'session') loadCtx();
  if (S.panel === 'team') loadTeam();
  if (S.panel === 'files') loadFiles();
}
// A rango on a server has no team: its Files tab shows where you are on that computer instead.
const TABS = () => [['session', T.session], ...(S.view.kind === 'session' && (S.aside[S.view.id] || S.panel === 'btw') ? [['btw', T.aside]] : []), ['changes', T.changes], ['git', T.git], S.app?.server ? ['files', T.files] : ['team', T.team]];
function renderPanel() {
  // A tab this rango does not show (Team on a server, Files on a laptop) opens its counterpart.
  if (S.panel === 'team' && S.app?.server) { S.panel = S.panelLast = 'files'; loadFiles(); }
  if (S.panel === 'files' && S.app && !S.app.server) S.panel = S.panelLast = 'team';
  const panel = $('panel');
  panel.hidden = !S.panel;
  document.body.classList.toggle('panel-closed', !S.panel);
  $('panel-resizer').setAttribute('aria-valuenow', String(S.panel ? panelWidth() : 0));
  if (!S.panel) return;
  const tab = (id, label) => h('button', { role: 'tab', class: 'ptab', 'aria-selected': String(S.panel === id), 'data-key': `tab:${id}`, onclick: () => { S.panel = id; S.panelLast = id; renderPanel(); rerenderBar(); loadPanelData(); } }, label);
  $('panel-tabs').replaceChildren(...TABS().map(([id, label]) => (id === 'btw'
    ? h('span', { class: 'ptab-group' }, tab(id, label), h('button', { class: 'ptab-x', type: 'button', title: T.asideClose, 'aria-label': T.asideClose, 'data-key': 'tab-x:btw', onclick: () => clearAside(S.view.id) }, icon(I.x)))
    : tab(id, label))),
    h('button', { class: 'icon-btn panel-close', 'aria-label': T.close, onclick: () => togglePanel(S.panel) }, icon(I.x)));
  const body = $('panel-body');
  if (S.panel === 'session') return renderSessionPanel(body);
  if (S.panel === 'btw') return renderAsidePanel(body);
  if (S.panel === 'git') return renderGitPanel(body);
  if (S.panel === 'files') return renderFilesPanel(body);
  if (S.panel === 'changes') {
    // The folder of the open session, or of the project picked on the home screen.
    const d = S.diff, q = gitQuery();
    if (!q) return body.replaceChildren(h('div', { class: 'empty' }, T.noChanges));
    if (!d || S.diffKey !== q) return body.replaceChildren(h('div', { class: 'empty' }, '…'));
    if (!d.files.length && !d.branch) return body.replaceChildren(h('div', { class: 'empty' }, T.noChanges));
    const fileList = (files) => h('ul', { class: 'files' }, files.map((f) => h('li', {}, h('span', { class: 'fp' }, f.path), f.status === 'A' && !f.plus ? h('span', { class: 'counts plus' }, 'new') : h('span', { class: 'counts' }, h('span', { class: 'plus' }, `+${f.plus}`), ' ', h('span', { class: 'minus' }, `−${f.minus}`)))));
    const part = (title, sub, files, diff) => [
      h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, title, h('span', { class: 'muted' }, sub)), fileList(files)),
      h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.diff), diffPre(diff))];
    return body.replaceChildren(
      ...(d.files.length ? part(T.uncommitted, T.nFiles(d.files.length), d.files, d.diff) : []),
      ...(d.branch ? part(T.committedNotIn(d.branch.base), `${T.nCommits(d.branch.commits)} · ${T.nFiles(d.branch.files.length)}`, d.branch.files, d.branch.diff) : []));
  }
  renderTeamPanel(body);
}

// ---------------------------------------------------------------- files (a rango on a server)
// The server's folders from the home folder down, unfolded along the way to where the
// open session (or the repo picked on the home screen) works. A folder loads when opened.
const FS = { home: null, dirs: new Map(), open: new Set(), busy: new Set(), hidden: false, here: undefined, scrolled: null };
const hereDir = () => (S.view.kind === 'session' ? S.session?.meta.cwd : project(S.draft.projectId)?.path) || null;
const inHome = (p) => !!FS.home && !!p && (p === FS.home || p.startsWith(`${FS.home}/`));
const tilde = (p) => (inHome(p) ? `~${p.slice(FS.home.length)}` : p);
// The folders from home down to p, p included; none when p is outside home.
function chainTo(p) {
  if (!inHome(p)) return [];
  const out = [FS.home];
  for (const part of p.slice(FS.home.length).split('/').filter(Boolean)) out.push(`${out[out.length - 1]}/${part}`);
  return out;
}
async function loadDir(path) {
  if (FS.busy.has(path)) return;
  FS.busy.add(path);
  try {
    const r = await api(`/api/files?hidden=1&path=${encodeURIComponent(path)}`);
    FS.home = r.home; FS.dirs.set(r.path, r);
    if (path !== r.path && path !== '~') FS.dirs.set(path, r); // opened through a link
  } catch (e) { FS.dirs.set(path, { path, error: e.message, entries: [], more: 0 }); }
  finally { FS.busy.delete(path); }
}
// The tab opens, or the view moves to another session or repo: reload the open folders
// and unfold the way to where you are (folded again only if you fold it).
async function loadFiles() {
  if (!S.app?.server) return;
  if (!FS.home) await loadDir('~');
  if (!FS.home) { if (S.panel === 'files') renderPanel(); return; }
  const here = hereDir();
  if (here !== FS.here) { FS.here = here; for (const d of chainTo(here)) FS.open.add(d); }
  FS.open.add(FS.home);
  await Promise.all([...FS.open].map((d) => loadDir(d)));
  if (S.panel === 'files') renderPanel();
}
function toggleDir(path) {
  if (FS.open.has(path)) FS.open.delete(path);
  else { FS.open.add(path); if (!FS.dirs.has(path)) void loadDir(path).then(() => { if (S.panel === 'files') renderPanel(); }); }
  renderPanel();
}
// A step of the path above the tree: unfold down to that folder and show its row.
async function goToDir(p) {
  const above = chainTo(p).slice(0, -1);
  for (const d of above) FS.open.add(d);
  await Promise.all(above.filter((d) => !FS.dirs.has(d)).map((d) => loadDir(d)));
  renderPanel();
  const row = $('panel-body').querySelector(`.ft-row[data-path="${CSS.escape(p)}"]`);
  if (!row) return;
  row.scrollIntoView({ block: 'center', behavior: 'smooth' }); // the head stays on top, so not 'start'
  row.focus({ preventScroll: true });
  row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 900);
}
function ftNode(e, depth, ctx) {
  const dir = e.kind === 'dir', open = dir && FS.open.has(e.path), isHere = e.path === ctx.here;
  const row = h(dir ? 'button' : 'div', {
    ...(dir ? { type: 'button', 'aria-expanded': String(open), onclick: () => toggleDir(e.path) } : {}),
    class: `ft-row ${dir ? 'dir' : 'file'}${isHere ? ' is-here' : ''}${ctx.path.has(e.path) && !isHere ? ' on-path' : ''}`,
    role: 'treeitem', 'aria-level': String(depth + 1), tabindex: e.path === ctx.focusable ? '0' : '-1', 'data-path': e.path, title: tilde(e.path) },
  h('span', { class: `ft-chev${open ? ' open' : ''}` }, dir ? icon(I.chevR) : null),
  h('span', { class: `ft-ic${e.branch ? ' repo' : ''}` }, icon(depth === 0 ? I.home : dir ? I.folder : I.file)),
  h('span', { class: 'ft-name' }, e.name),
  e.link ? h('span', { class: 'ft-link', title: T.filesLink }, icon(I.link)) : null,
  e.branch ? h('span', { class: 'ft-br' }, icon(I.branch), h('span', {}, e.branch)) : null,
  isHere ? h('span', { class: 'ft-pill' }, T.filesHereShort) : null);
  if (!open) return row;
  const d = FS.dirs.get(e.path);
  const list = d && !d.error ? d.entries.filter((c) => FS.hidden || !c.name.startsWith('.') || ctx.path.has(c.path)) : [];
  const kids = !d ? [h('div', { class: 'ft-note' }, '…')]
    : d.error ? [h('div', { class: 'ft-note err' }, d.error)]
    : !list.length ? [h('div', { class: 'ft-note' }, T.filesEmpty)]
    : [...list.map((c) => ftNode(c, depth + 1, ctx)), d.more ? h('div', { class: 'ft-note' }, T.filesMore(d.more)) : null];
  return h('div', { class: 'ft-node' }, row, h('div', { class: `ft-kids${ctx.path.has(e.path) ? ' on-path' : ''}`, role: 'group' }, ...kids));
}
// Arrow keys move along the rows, right unfolds, left folds or goes up to the parent.
function ftKeys(ev) {
  const rows = [...ev.currentTarget.querySelectorAll('.ft-row')];
  const i = rows.indexOf(document.activeElement); if (i < 0) return;
  const row = rows[i], open = row.getAttribute('aria-expanded');
  const go = (r) => { if (r) { ev.preventDefault(); r.focus(); } };
  if (ev.key === 'ArrowDown') go(rows[i + 1]);
  else if (ev.key === 'ArrowUp') go(rows[i - 1]);
  else if (ev.key === 'Home') go(rows[0]);
  else if (ev.key === 'End') go(rows[rows.length - 1]);
  else if (ev.key === 'ArrowRight' && open === 'false') { ev.preventDefault(); toggleDir(row.dataset.path); }
  else if (ev.key === 'ArrowRight' && open === 'true') go(rows[i + 1]);
  else if (ev.key === 'ArrowLeft' && open === 'true') { ev.preventDefault(); toggleDir(row.dataset.path); }
  else if (ev.key === 'ArrowLeft') go(row.closest('.ft-kids')?.previousElementSibling);
}
function renderFilesPanel(body) {
  if (!FS.home) return body.replaceChildren(h('div', { class: 'empty' }, '…'));
  const here = inHome(FS.here) ? FS.here : null;
  const crumbs = chainTo(here || FS.home);
  const branch = S.view.kind === 'session' ? S.session?.meta.branch : S.git?.branch;
  const isolated = S.view.kind === 'session' && S.session?.meta.isolated;
  const focusedPath = document.activeElement?.closest?.('#panel-body .ft-row')?.dataset.path;
  const ctx = { here, path: new Set(chainTo(here)), focusable: focusedPath || here || FS.home };
  const card = h('div', { class: 'ft-where' },
    h('div', { class: 'ft-where-t' }, here ? T.filesHere : T.filesHome),
    h('div', { class: 'ft-crumbs' }, crumbs.map((p, i) => [
      i ? h('span', { class: 'ft-sep', 'aria-hidden': 'true' }, '/') : null,
      h('button', { type: 'button', class: `ft-crumb${i === crumbs.length - 1 ? ' last' : ''}`, title: T.filesGoTo(tilde(p)), 'aria-label': T.filesGoTo(tilde(p)), onclick: () => goToDir(p) },
        i ? p.slice(p.lastIndexOf('/') + 1) : icon(I.home))])),
    here && branch ? h('div', { class: 'ft-where-meta' }, h('span', { class: 'ft-br' }, icon(I.branch), h('span', {}, branch)), isolated ? h('span', { class: 'ft-wt' }, icon(I.wt), T.isolated) : null) : null);
  const tools = h('div', { class: 'ft-tools' },
    h('button', { type: 'button', class: 'ft-toggle', 'aria-pressed': String(FS.hidden), onclick: () => { FS.hidden = !FS.hidden; renderPanel(); } }, icon(I.eye), T.filesHidden),
    h('button', { type: 'button', class: 'icon-btn sm', title: T.filesRefresh, 'aria-label': T.filesRefresh, onclick: () => { FS.dirs.clear(); void loadFiles(); } }, icon(I.refresh)));
  const tree = h('div', { class: 'ft-tree', role: 'tree', 'aria-label': T.files, onkeydown: ftKeys }, ftNode({ name: T.filesHome, path: FS.home, kind: 'dir' }, 0, ctx));
  const top = body.scrollTop;
  body.replaceChildren(h('div', { class: 'ft-head' }, card, tools), tree);
  body.scrollTop = top;
  if (focusedPath) body.querySelector(`.ft-row[data-path="${CSS.escape(focusedPath)}"]`)?.focus({ preventScroll: true });
  // Once per arrival somewhere: bring its row into view.
  const hereRow = here && FS.scrolled !== here ? body.querySelector('.ft-row.is-here') : null;
  if (hereRow) { FS.scrolled = here; requestAnimationFrame(() => hereRow.scrollIntoView({ block: 'center' })); }
}

// ---------------------------------------------------------------- /btw aside
// Side questions about the open session (Claude Desktop's /btw), in the side
// panel: a throwaway fork of the conversation answers, nothing reaches the
// session, which can keep working. Kept in this page only, per session.
function openAside(id, q) {
  S.aside[id] ||= { turns: [], draft: '' };
  S.panel = 'btw'; S.panelLast = 'btw'; renderPanel(); renderBar();
  if (q) void askAside(id, q);
  else setTimeout(() => document.querySelector('[data-key="aside-input"]')?.focus(), 0);
}
const drawAside = (id) => { if (S.panel === 'btw' && S.view.kind === 'session' && S.view.id === id) renderPanel(); };
function patchAside(t) {
  if (!t.el?.isConnected) return;
  const list = t.el.closest('.aside-list');
  const stick = list && list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  t.el.replaceChildren(markdown(t.a));
  if (stick) list.scrollTop = list.scrollHeight;
}
async function askAside(id, q) {
  const a = (S.aside[id] ||= { turns: [], draft: '' });
  if (a.ctrl) return;
  // Earlier answers go along, so a follow-up has their context.
  const history = a.turns.filter((t) => t.state === 'done').map((t) => ({ q: t.q, a: t.a }));
  const turn = { q, a: '', state: 'asking' };
  const ctrl = new AbortController();
  a.turns.push(turn); a.ctrl = ctrl;
  drawAside(id);
  try {
    const r = await fetch(`/api/sessions/${encodeURIComponent(id)}/btw`, { method: 'POST', credentials: 'same-origin', headers: { 'x-hm-ui': '1', 'x-hm-lang': FR ? 'fr' : 'en', 'content-type': 'application/json' }, body: JSON.stringify({ text: q, history }), signal: ctrl.signal });
    if (!r.ok) { let j = {}; try { j = await r.json(); } catch { /* empty */ } throw new Error(r.status === 401 ? T.signedOut : j.message || `HTTP ${r.status}`); }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      for (let nl = buf.indexOf('\n'); nl >= 0; nl = buf.indexOf('\n')) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        const ev = JSON.parse(line);
        if (ev.t === 'text') { turn.a += ev.text; patchAside(turn); } else if (ev.t === 'error') throw new Error(ev.message);
      }
    }
    turn.state = 'done';
  } catch (e) {
    if (e.name === 'AbortError') turn.state = 'stopped'; else { turn.state = 'error'; turn.err = e.message; }
  } finally {
    if (a.ctrl === ctrl) a.ctrl = null;
    drawAside(id);
  }
}
function clearAside(id) {
  S.aside[id]?.ctrl?.abort();
  delete S.aside[id];
  S.panel = 'session'; S.panelLast = 'session'; renderPanel(); renderBar(); loadPanelData();
}
function renderAsidePanel(body) {
  if (S.view.kind !== 'session') return body.replaceChildren(h('div', { class: 'empty' }, T.noSession));
  const id = S.view.id;
  const a = S.aside[id] || { turns: [], draft: '' }; // kept once something is typed or asked
  const asking = !!a.ctrl;
  const list = h('div', { class: 'aside-list' },
    h('div', { class: 'aside-note' }, a.turns.length ? T.asideNote : T.asideEmpty),
    a.turns.map((t) => {
      t.el = h('div', { class: `msg-ai${t.state === 'asking' ? ' cursor' : ''}` }, markdown(t.a));
      return h('div', { class: 'aside-turn' }, h('div', { class: 'msg-user' }, h('div', { class: 'b' }, t.q)), t.el,
        t.state === 'error' ? h('div', { class: 'aside-err err-line' }, t.err) : t.state === 'stopped' ? h('div', { class: 'aside-err' }, T.asideStopped) : null);
    }));
  const ta = h('textarea', { rows: 1, placeholder: a.turns.length ? T.askAside : T.asideEmpty, 'aria-label': T.aside, 'data-key': 'aside-input' });
  ta.value = a.draft;
  const send = h('button', { class: `send${asking ? ' stop' : ''}`, type: 'button', 'aria-label': asking ? T.stop : (FR ? 'Envoyer' : 'Send'), title: asking ? T.stop : '' }, icon(asking ? I.stop : I.up));
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'; send.disabled = !asking && !ta.value.trim(); };
  const go = () => { const q = ta.value.trim(); if (!q || a.ctrl) return; a.draft = ''; void askAside(id, q); };
  ta.addEventListener('input', () => { a.draft = ta.value; S.aside[id] ||= a; grow(); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
  send.addEventListener('click', () => (a.ctrl ? a.ctrl.abort() : go()));
  const hadFocus = document.activeElement?.dataset?.key === 'aside-input';
  body.replaceChildren(h('div', { class: 'aside' }, list,
    h('div', { class: 'composer aside-comp' }, ta, h('div', { class: 'comp-foot' },
      h('button', { class: 'btn small', type: 'button', 'data-key': 'aside-clear', onclick: () => clearAside(id) }, T.asideClose),
      h('span', { class: 'grow' }), send))));
  setTimeout(() => { grow(); list.scrollTop = list.scrollHeight; if (hadFocus) ta.focus(); }, 0);
}

// ---------------------------------------------------------------- session panel
const fmtK = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString(FR ? 'fr-FR' : 'en-US', { maximumFractionDigits: 1 })} M` : n >= 1e3 ? `${(n / 1e3).toLocaleString(FR ? 'fr-FR' : 'en-US', { maximumFractionDigits: 1 })} k` : String(n));
const catClass = (n) => /^messages/i.test(n) ? 'k-msg' : /^system tools/i.test(n) ? 'k-sys' : /^mcp/i.test(n) ? 'k-mcp' : /^skills/i.test(n) ? 'k-skill' : /^system prompt/i.test(n) ? 'k-prompt' : /memory/i.test(n) ? 'k-mem' : /agent/i.test(n) ? 'k-agent' : /^free/i.test(n) ? 'k-free' : /buffer/i.test(n) ? 'k-buf' : 'k-other';
async function loadCtx() {
  if (S.view.kind !== 'session') { S.ctx = null; S.info = null; return renderPanel(); }
  const id = S.view.id;
  try { const [info, ctx] = await Promise.all([api(`/api/sessions/${id}/info`), api(`/api/sessions/${id}/context`)]); if (S.view.id === id) { S.info = info; S.ctx = ctx; } } catch { /* keep */ }
  if (S.panel === 'session') renderPanel();
}
const home = (p) => String(p || '').replace(/^\/(home|Users)\/[^/]+/, '~');
function renderSessionPanel(body) {
  if (S.view.kind !== 'session') return body.replaceChildren(h('div', { class: 'empty' }, T.noSession));
  const i = S.info, c = S.ctx;
  const envRow = (ic, main, sub) => h('div', { class: 'env-row' }, icon(ic), h('span', { class: 'ev' }, main, sub ? h('span', { class: 'muted' }, ` · ${sub}`) : null));
  const env = !i ? h('div', { class: 'empty' }, '…') : [
    envRow(I.monitor, i.os), envRow(I.folder, i.project || '', home(i.projectPath || i.cwd)),
    i.isolated ? h('div', { class: 'env-row wt-row' }, icon(I.wt), h('span', { class: 'ev' }, `${T.worktree} · `, h('span', { class: 'mono' }, i.branch), h('span', { class: 'muted' }, ` · ${i.cwd.slice((i.projectPath || '').length).replace(/^\//, '') || i.cwd}`)))
      : envRow(I.branch, i.branch, T.repoFolder),
    envRow(I.cpu, agentName(i.agent), [c?.model || i.model, i.effort ? `${T.effort.toLowerCase()} ${effortName(i.effort).toLowerCase()}` : null].filter(Boolean).join(' · ') || null), envRow(I.shield, T.perm[i.permissionMode] || i.permissionMode),
    // Which program runs the agent: helps when a computer has several (npm, Homebrew, installer).
    i.agentPath ? h('div', { class: 'env-row' }, icon(I.term), h('span', { class: 'ev mono', title: i.agentPath }, home(i.agentPath), i.agentVersion ? h('span', { class: 'muted' }, ` · ${i.agentVersion}`) : null)) : null,
  ];
  let ctx;
  if (!c) ctx = h('div', { class: 'empty' }, '…');
  else if (c.estimate) ctx = h('div', {}, h('div', { class: 'ctx-head' }, h('b', {}, c.used ? fmtK(c.used) : '—'), h('span', { class: 'muted' }, T.estimate)));
  else {
    const live = c.categories.filter((x) => !/deferred|^free|buffer/i.test(x.name));
    const deferred = c.categories.filter((x) => /deferred/i.test(x.name));
    const tail = c.categories.filter((x) => /^free|buffer/i.test(x.name)).sort((a) => (/buffer/i.test(a.name) ? -1 : 1));
    const row = (x, showPct = true) => h('div', { class: 'ctx-row' }, h('span', { class: `sw ${catClass(x.name)}` }), h('span', { class: 'n' }, T.cats[x.name] || x.name), h('span', { class: 'v' }, fmtK(x.tokens)), h('span', { class: 'p' }, showPct ? `${x.pct.toLocaleString(FR ? 'fr-FR' : 'en-US')} %` : '—'));
    const pct = Math.round(c.pct ?? (c.limit ? (c.used / c.limit) * 100 : 0));
    ctx = h('div', {},
      h('div', { class: 'ctx-head' }, h('b', {}, T.used(pct)), h('span', { class: 'muted' }, `${fmtK(c.used)} / ${c.limit ? fmtK(c.limit) : '?'}`)),
      h('div', { class: 'ctx-bar', role: 'img', 'aria-label': T.used(pct) }, [...live, ...tail.filter((x) => /buffer/i.test(x.name))].map((x) => { const sp = h('span', { class: catClass(x.name), title: `${T.cats[x.name] || x.name} ${fmtK(x.tokens)}` }); sp.style.width = `${x.pct}%`; return sp; })),
      live.sort((a, b) => b.tokens - a.tokens).map((x) => row(x)),
      tail.length ? [h('div', { class: 'ctx-sep' }), tail.map((x) => row(x))] : null,
      deferred.length ? [h('div', { class: 'ctx-sep' }), deferred.map((x) => row(x, false))] : null,
      h('div', { class: 'ctx-foot' }, h('span', {}, c.free != null ? T.beforeCompact(fmtK(c.free)) : ''),
        h('button', { class: 'btn small', disabled: S.session?.meta.status !== 'idle', onclick: async () => { try { await post(`/api/sessions/${S.view.id}/compact`); } catch (e) { toast(e.message); } } }, T.compact)));
  }
  keepFocus(() => body.replaceChildren(h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.env), env), h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.context), ctx)));
}

// ---------------------------------------------------------------- git panel
const gitQuery = () => (S.view.kind === 'session' ? `session=${S.view.id}` : S.draft.projectId ? `project=${S.draft.projectId}` : null);
async function loadGit(fetchRemote) {
  const q = gitQuery(); if (!q) { S.git = null; return; }
  try { const g = await api(`/api/git?${q}${fetchRemote ? '&fetch=1' : ''}`); if (gitQuery() === q) S.git = g; } catch { /* keep previous */ }
  if (S.panel === 'git' && !document.activeElement?.closest?.('#panel-body')) renderPanel();
  rerenderBarChip();
  const where = $('home-where-t'); if (where) where.textContent = T.repoWill(S.git?.branch);
}
const rerenderBarChip = () => renderBar();
async function gitDo(action, btn) {
  const q = gitQuery(); if (!q) return;
  const g = S.git, openPr = g?.pr?.state === 'OPEN' ? g.pr.number : null;
  if (action === 'merge' && !(await askConfirm(T.mergeTitle(g.defaultBranch), T.mergeConfirm(g.defaultBranch, openPr), T.prMerge))) return;
  btn.disabled = true; const label = btn.textContent; btn.textContent = T.working;
  try {
    const r = await post(`/api/git/${action}?${q}`);
    S.gitMsg = { ok: r.ok, text: r.message };
  } catch (e) { S.gitMsg = { ok: false, text: e.message }; }
  btn.textContent = label; btn.disabled = false;
  await loadGit(false);
  if (S.panel === 'changes') loadDiff();
}
function renderGitPanel(body) {
  const g = S.git;
  if (!g) return body.replaceChildren(h('div', { class: 'empty' }, '…'));
  const state = [];
  const onDefault = g.branch === g.defaultBranch;
  if (g.merged) state.push(T.mergedState(g.defaultBranch, g.merged.pr));
  else {
    if (!g.upstream) state.push(T.noUpstream);
    else if (!g.behind && !g.ahead) state.push(T.upToDate(g.upstream));
    else { if (g.behind) state.push(T.toPull(g.behind)); if (g.ahead) state.push(T.toPush(g.ahead)); }
    if (g.behindDefault && !onDefault) state.push(T.newOn(g.defaultBranch, g.behindDefault));
  }
  if (g.dirty) state.push(T.dirty(g.dirty));
  const btn = (label, action, primary, disabled) => { const b = h('button', { class: `btn small${primary ? ' primary' : ''}`, disabled }, label); b.addEventListener('click', () => gitDo(action, b)); return b; };
  // Pull is lit only when GitHub has commits of this branch you lack; when only main
  // moved it says what it does (merge main in) and stays plain. Push is lit while
  // the branch's own commits wait to go up; PR + merge stays plain (it asks first).
  // A merged branch gets one way on instead: a new branch from main.
  const toPush = g.upstream ? g.ahead : (onDefault ? 0 : g.aheadDefault);
  const canMerge = g.gh && g.branch && !onDefault;
  const pullLabel = g.behind || onDefault || !g.behindDefault ? T.pull : T.updateFrom(g.defaultBranch);
  const restart = g.merged ? btn(T.restart(g.defaultBranch), 'restart', true, false) : null;
  if (restart) restart.title = T.restartTip(g.defaultBranch);
  body.replaceChildren(
    h('div', { class: 'sec' },
      h('div', { class: 'git-state' }, h('span', { class: 'br' }, g.branch || 'HEAD'), ' ', state.join(' · ')),
      h('div', { class: 'git-actions' },
        g.merged ? restart : [
          btn(`${pullLabel}${g.incoming ? ` ↓${g.incoming}` : ''}`, 'pull', g.behind > 0, !g.branch),
          btn(`${T.push}${g.upstream && g.ahead ? ` ↑${g.ahead}` : ''}`, 'push', toPush > 0, !g.branch),
          canMerge ? btn(T.prMerge, 'merge', false, g.aheadDefault === 0) : null],
        canMerge && g.pr ? h('a', { class: 'git-pr', href: g.pr.url, target: '_blank', rel: 'noopener' }, `#${g.pr.number}`, h('span', { class: `pr-st ${g.pr.state.toLowerCase()}` }, T.prState[g.pr.state] || g.pr.state)) : null),
      S.gitMsg ? h('div', { class: `git-msg ${S.gitMsg.ok ? 'ok' : 'err'}`, role: 'status' }, S.gitMsg.text) : null,
      g.fetchError ? h('div', { class: 'git-msg err' }, g.fetchError) : null),
    h('div', { class: 'sec' },
      h('div', { class: 'sec-title' }, T.branches, h('span', { class: 'grow' }),
        g.fetchedAt ? h('span', { class: 'muted' }, T.checkedAt(new Date(g.fetchedAt).toTimeString().slice(0, 5))) : null,
        h('button', { class: 'icon-btn sm', title: T.refresh, 'aria-label': T.refresh, onclick: () => loadGit(true) }, icon(I.refresh))),
      g.graph ? branchGraph(g) : null),
    h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.lastOn(g.defaultBranch)),
      g.log.slice(0, 5).map((c) => h('div', { class: 'commit', title: c.sha }, h('span', { class: 'subj' }, c.subject), h('span', { class: 'by' }, `${c.author} · ${T.ago(minsAgo(c.at))}`)))));
}

// ---------------------------------------------------------------- branch graph
// main is the trunk (its last commits, oldest on the left); each branch that
// matters leaves it at the commit it started from and ends on its owner's badge.
function sv(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, String(v));
  for (const k of kids.flat()) if (k != null && k !== false) e.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
}
// Teammates' live sessions on branches this computer cannot see (not pushed, other
// machine): placed from what their cards say (start commit, own commits, files).
function teamBranches(g) {
  const snap = S.team?.snapshot;
  const pid = S.view.kind === 'session' ? S.session?.meta.projectId : S.draft.projectId;
  if (!snap || S.teamProject !== pid) return [];
  const known = new Set(g.graph.branches.map((b) => b.name));
  const n = g.graph.trunk.length;
  const out = [];
  for (const s of snap.sessions) {
    if (s.memberId === snap.me.memberId || (s.state !== 'working' && s.state !== 'waiting')) continue;
    if (!s.branch || s.branch === g.defaultBranch || known.has(s.branch)) continue;
    known.add(s.branch);
    const fork = s.base ? g.graph.trunk.findIndex((t) => s.base.startsWith(t.sha)) : -1;
    out.push({ name: s.branch, worktree: /^hm\//.test(s.branch), current: false, pushed: false, ahead: s.ahead ?? 0, behind: fork >= 0 ? n - 1 - fork : 0,
      dirty: !s.ahead && s.files ? s.files : 0, fork, author: s.github || s.member, at: s.lastSeen, subject: s.task || '', owner: { label: s.github || s.member, id: s.memberId } });
  }
  return out;
}
function branchOwner(b) {
  if (b.owner) return b.owner;
  const snap = S.team?.snapshot;
  const s = snap?.sessions.find((x) => x.branch === b.name && x.state !== 'ended');
  if (s) return { label: s.github || s.member, id: s.memberId };
  if ((b.worktree || b.current) && snap?.me) return { label: snap.me.github || snap.me.name, id: snap.me.memberId };
  return { label: b.author, id: b.author };
}
function branchGraph(g) {
  const { trunk } = g.graph;
  // Same rule as the server: latest fork point on top, so lines never cross.
  const branches = [...g.graph.branches, ...teamBranches(g)].sort((a, b) => b.fork - a.fork || Date.parse(b.at) - Date.parse(a.at)).slice(0, 8);
  const W = 340, L = 10, TR = 168, TOP = 18, ROW = 44, X = TR + 30;
  const n = trunk.length;
  const xOf = (i) => (n <= 1 ? TR : L + (i * (TR - L)) / (n - 1));
  const H = TOP + (branches.length ? branches.length * ROW + 12 : 30);
  const cut = (t, max) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ggraph', role: 'img', 'aria-label': `${g.defaultBranch} · ${branches.map((b) => b.name).join(', ')}` });
  svg.append(sv('line', { x1: L - 6, y1: TOP, x2: TR, y2: TOP, class: 'trunk' }));
  trunk.forEach((c, i) => svg.append(sv('circle', { cx: xOf(i), cy: TOP, r: i === n - 1 ? 5 : 3.5, class: 'tdot' }, sv('title', {}, `${c.sha} · ${c.subject}\n${c.author} · ${T.ago(minsAgo(c.at))}`))));
  const last = trunk[n - 1];
  svg.append(sv('text', { x: TR + 14, y: TOP + 4 }, sv('tspan', { class: 'gname' }, g.defaultBranch), last ? sv('tspan', { class: 'gsub', dx: 6 }, T.ago(minsAgo(last.at))) : null));
  if (!branches.length) svg.append(sv('text', { x: L - 6, y: TOP + 26, class: 'gsub' }, T.noBranches));
  branches.forEach((b, k) => {
    const y = TOP + ROW * (k + 1);
    const o = branchOwner(b);
    const color = b.worktree ? 'var(--wt)' : `var(--${colorOf(o.id).replace('c', 'p')})`;
    const xf = b.fork >= 0 ? xOf(b.fork) : L - 6;
    const bend = Math.min(xf + 20, TR);
    const sub = [b.current ? T.here : null, b.worktree ? T.worktree.toLowerCase() : null, b.ahead ? `↑${b.ahead}` : null, b.behind ? `↓${b.behind}` : null, b.dirty ? T.wip(b.dirty) : null, b.pushed || b.worktree ? null : T.notPushed].filter(Boolean).join(' · ');
    svg.append(sv('g', { class: `grow${b.current ? ' cur' : ''}` },
      sv('title', {}, `${b.name}\n${b.subject}\n${b.author} · ${T.ago(minsAgo(b.at))}`),
      sv('rect', { x: 0, y: y - ROW / 2, width: W, height: ROW, class: 'ghit' }),
      sv('path', { d: `M ${xf} ${TOP} C ${xf} ${y - 12}, ${xf} ${y}, ${bend} ${y} L ${TR} ${y}`, class: 'br', style: `stroke:${color}` }),
      sv('circle', { cx: TR, cy: y, r: 4.5, class: 'tip', style: `fill:${color}` }),
      b.current ? sv('circle', { cx: TR, cy: y, r: 8, class: 'ring', style: `stroke:${color}` }) : null,
      sv('circle', { cx: TR + 15, cy: y, r: 9.5, class: 'gav', style: `fill:var(--${colorOf(o.id).replace('c', 'p')})` }),
      sv('text', { x: TR + 15, y: y + 3, class: 'gini', 'text-anchor': 'middle' }, twoLetters(o.label)),
      sv('text', { x: X, y: y - 2, class: 'gname' }, cut(b.name, 22)),
      sv('text', { x: X, y: y + 12, class: 'gsub' }, cut(sub, 34))));
  });
  return svg;
}

async function loadDiff() {
  const q = gitQuery(); if (!q) return renderPanel();
  let d; try { d = await api(`/api/diff?${q}`); } catch { d = { files: [], diff: '', branch: null }; }
  if (gitQuery() !== q) return;
  S.diff = d; S.diffKey = q;
  if (S.panel === 'changes') renderPanel();
}

// Everyone in the team, you first. The host also sees pending invitations and can revoke.
function membersSection(t, pid) {
  const snap = t.snapshot;
  const me = snap.me.memberId;
  const roster = t.roster;
  const iAmHost = !!roster?.members?.find((x) => x.id === me)?.is_host;
  const list = roster?.members
    ? roster.members.filter((x) => !x.revoked).map((x) => ({ id: x.id, name: x.name, github: x.github || undefined, isHost: !!x.is_host }))
    : (snap.members || [{ memberId: me, name: snap.me.name, github: snap.me.github }]).map((x) => ({ id: x.memberId, name: x.name, github: x.github }));
  const sessionsOf = (id) => snap.sessions.filter((s) => s.memberId === id);
  const lastSeen = (id) => Math.max(0, ...sessionsOf(id).map((s) => Date.parse(s.lastSeen) || 0));
  list.sort((a, b) => (b.id === me) - (a.id === me) || lastSeen(b.id) - lastSeen(a.id) || a.name.localeCompare(b.name));
  const status = (x) => {
    if (sessionsOf(x.id).some((s) => s.state === 'working' || s.state === 'waiting')) return T.memberLive;
    const at = lastSeen(x.id);
    if (!at) return T.memberNew;
    const m = minsAgo(new Date(at).toISOString());
    return m < 1 ? T.seenNow : T.seenAgo(T.ago(m));
  };
  const rows = list.map((x) => {
    const label = x.github || x.name;
    // The host's member name is literally "host": the host tag already says it.
    const tags = [x.github && x.github !== x.name && !(x.isHost && x.name === 'host') ? x.name : null, x.id === me ? T.you : null, x.isHost ? T.host : null].filter(Boolean).join(' · ');
    const revoke = iAmHost && x.id !== me && !x.isHost ? h('button', { class: 'btn small', 'data-key': `revoke:${x.id}`, onclick: async () => {
      if (!(await askConfirm(T.revokeTitle(label), T.revokeNote, T.revoke))) return;
      try { const r = await post('/api/team/revoke', { projectId: pid, name: x.name }); if (r.revoked) toast(T.revokedToast(label)); }
      catch (e) { toast(e.message); }
      await loadTeam(); renderPanel();
    } }, T.revoke) : null;
    return h('div', { class: 'member' },
      h('span', { class: `av ${colorOf(x.id)}`, 'aria-hidden': 'true' }, twoLetters(label)),
      h('span', { class: 'mt' }, h('span', { class: 'mn' }, label), tags ? h('span', { class: 'muted' }, ` · ${tags}`) : null),
      h('span', { class: 'muted ms' }, status(x)), revoke);
  });
  // An invitation nobody used yet can be taken back (a typo, a second line for the same person).
  const pending = (roster?.pendingInvites || []).map((p) => h('div', { class: 'member faint' },
    h('span', { class: 'av pending', 'aria-hidden': 'true' }, twoLetters(p.name)),
    h('span', { class: 'mt' }, h('span', { class: 'mn' }, p.name)),
    h('span', { class: 'muted ms' }, T.pendingInvite(new Date(p.expires_at).toTimeString().slice(0, 5))),
    iAmHost ? h('button', { class: 'btn small', 'data-key': `cancel-inv:${p.name}`, onclick: async () => {
      if (!(await askConfirm(T.cancelInviteTitle(p.name), T.cancelInviteNote, T.cancelInvite))) return;
      try { const r = await post('/api/team/invite/cancel', { projectId: pid, name: p.name }); if (r.cancelled) toast(T.inviteCancelled(p.name)); if (S.invite?.name === p.name) S.invite = null; }
      catch (e) { toast(e.message); }
      await loadTeam(); renderPanel();
    } }, T.cancelInvite) : null));
  return h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.members), ...rows, ...pending);
}

// The first time, the Funnel address takes a few minutes to exist: check again until it answers.
function watchFunnel(inv) {
  const started = Date.now();
  const tick = async () => {
    if (S.invite !== inv || !inv.unverified) return;
    try {
      const r = await post('/api/team/funnel-check', { projectId: inv.pid, url: inv.funnelUrl });
      if (S.invite !== inv) return;
      if (r.ok || r.wrong) { inv.unverified = false; inv.funnelOk = r.ok; inv.funnelWrong = r.wrong; renderPanel(); return; }
    } catch { /* try again */ }
    if (Date.now() - started < 15 * 60_000) setTimeout(tick, 8000);
  };
  setTimeout(tick, 4000);
}

function renderTeamPanel(body) {
  const pid = S.draft.projectId;
  const t = S.team;
  if (!t || !t.snapshot) {
    const input = h('input', { type: 'text', placeholder: T.joinPh, 'aria-label': T.joinPh, 'data-key': 'join-input' });
    const err = h('div', { class: 'err-line' });
    const btn = h('button', { class: 'btn primary small', onclick: async () => {
      if (!input.value.trim()) return; btn.disabled = true; err.textContent = '';
      try { await post('/api/team/join', { invite: input.value.trim(), projectId: pid }); await refreshApp(); await loadTeam(); }
      catch (e) { err.textContent = e.message; } finally { btn.disabled = false; }
    } }, T.join);
    if (t && !t.connected) return body.replaceChildren(h('div', { class: 'sec' }, h('div', { class: 'empty' }, T.offline)));
    const joinSec = () => h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.orJoin), h('div', { class: 'field' }, input, btn), err, h('p', { class: 'note' }, T.joinNote));
    // Only on this computer: GitHub first (teammates get the code from there), then the team.
    const proj = project(pid);
    if (proj && !proj.remote && !S.app?.demo) {
      const nameIn = h('input', { type: 'text', value: proj.name, 'aria-label': T.publishTitle, 'data-key': 'publish-name', spellcheck: 'false' });
      const state = { vis: 'private' };
      const pErr = h('div', { class: 'err-line' });
      const pBtn = h('button', { class: 'btn primary small', 'data-key': 'publish-btn', onclick: async () => {
        pBtn.disabled = true; pBtn.textContent = T.publishing; pErr.textContent = '';
        try {
          const r = await post(`/api/projects/${encodeURIComponent(pid)}/publish`, { name: nameIn.value.trim(), visibility: state.vis });
          await refreshApp(); toast(T.published(r.url)); renderPanel(); renderHomeTeam(); loadTeam();
        } catch (e) { pErr.textContent = e.message; pBtn.disabled = false; pBtn.textContent = T.publish; }
      } }, T.publish);
      return body.replaceChildren(
        h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.publishTitle), h('div', { class: 'field' }, nameIn, pBtn), h('div', { class: 'pub-row' }, visibilitySeg(state)), pErr, h('p', { class: 'note' }, T.publishNote)),
        joinSec());
    }
    // Create: this computer hosts the team (the app keeps its hub running), you join as host.
    const teamName = h('input', { type: 'text', value: project(pid)?.name || '', placeholder: T.teamNamePh, 'aria-label': T.teamNamePh, 'data-key': 'team-name' });
    const cErr = h('div', { class: 'err-line' });
    const cBtn = h('button', { class: 'btn primary small', 'data-key': 'create-team', onclick: async () => {
      cBtn.disabled = true; cBtn.textContent = T.creating; cErr.textContent = '';
      try {
        const r = await post('/api/team/create', { projectId: pid, name: teamName.value.trim() });
        S.teamNotice = { firewall: r.firewall, nat: r.natWarning }; S.focusInvite = true;
        await refreshApp(); await loadTeam(); toast(T.teamCreated);
      } catch (e) { cErr.textContent = e.message; cBtn.disabled = false; cBtn.textContent = T.createTeam; }
    } }, T.createTeam);
    return body.replaceChildren(
      h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.createTeamTitle), h('div', { class: 'field' }, teamName, cBtn), cErr, h('p', { class: 'note' }, T.createNote)),
      joinSec());
  }
  const snap = t.snapshot;
  const me = snap.me.memberId;
  const live = snap.contracts.filter((c) => c.state === 'current' || c.state === 'on-default');
  const mates = snap.sessions.filter((s) => s.memberId !== me && (s.state === 'working' || s.state === 'waiting'));
  const ta = h('textarea', { class: 'brief-text', placeholder: T.briefPh, 'aria-label': T.brief, 'data-key': 'brief' });
  const existing = body.querySelector('textarea.brief-text');
  ta.value = existing && document.activeElement === existing ? existing.value : snap.brief?.text ?? '';
  // Who saved the brief last and when, the way the members list names people (GitHub
  // login first); the version and the exact date are in the tooltip.
  const b = snap.brief, bAt = b ? new Date(b.at || '') : null, bDated = bAt && !Number.isNaN(bAt.getTime());
  const bWho = !b ? '' : b.author === snap.me.name ? T.briefMe : snap.members.find((x) => x.name === b.author)?.github || b.author;
  const bMins = bDated ? minsAgo(bAt.toISOString()) : 0;
  const saveMsg = h('span', { class: 'note grow', title: b ? T.briefVersion(b.version, bDated ? bAt.toLocaleString(FR ? 'fr-FR' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '') : null },
    b ? T.briefBy(bWho, !bDated ? '' : bMins < 1 ? T.justNow : T.agoLong(T.ago(bMins))) : '');
  const save = h('button', { class: 'btn small', onclick: async () => {
    try { await api('/api/team/brief', { method: 'PUT', body: JSON.stringify({ projectId: pid, text: ta.value, baseVersion: snap.brief?.version ?? 0 }) }); saveMsg.textContent = T.saved; await loadTeam(); }
    catch (e) { saveMsg.textContent = e.status === 409 ? T.conflict : e.message; }
  } }, T.save);
  // The last invitation lives in S: the panel redraws when the team changes, and a
  // remote one takes a while (Tailscale Funnel is set up and checked first).
  const inv = S.invite?.pid === pid ? S.invite : null;
  const invName = h('input', { type: 'text', value: inv?.pending ? inv.name : '', placeholder: T.invitePh, 'aria-label': T.invitePh, 'data-key': 'invite-name' });
  // From anywhere: the invitation goes through Tailscale Funnel on this computer (the host's).
  S.inviteRemote ??= store.get('hm.inviteRemote') === '1';
  const remote = S.inviteRemote;
  const remBtn = h('button', { class: `check remote${remote ? ' on' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(remote), title: T.remoteHint, 'data-key': 'invite-remote', disabled: !!inv?.pending,
    onclick: () => { S.inviteRemote = !remote; store.set('hm.inviteRemote', S.inviteRemote ? '1' : null); renderPanel(); setTimeout(() => document.querySelector('[data-key="invite-remote"]')?.focus(), 0); } },
    h('span', { class: 'box', 'aria-hidden': 'true' }, remote ? icon(I.check) : null), icon(I.globe), T.remote);
  // Private repo: their clone needs their GitHub account on it; Invite adds it (host with admin rights).
  const repo = t.repo;
  S.inviteRepo ??= store.get('hm.inviteRepo') !== '0';
  const addRepo = !!(repo?.private && repo.admin && S.inviteRepo);
  const repoBtn = repo?.private && repo.admin ? h('button', { class: `check${addRepo ? ' on' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(addRepo), title: T.addRepoHint, 'data-key': 'invite-repo', disabled: !!inv?.pending,
    onclick: () => { S.inviteRepo = !addRepo; store.set('hm.inviteRepo', S.inviteRepo ? null : '0'); renderPanel(); setTimeout(() => document.querySelector('[data-key="invite-repo"]')?.focus(), 0); } },
    h('span', { class: 'box', 'aria-hidden': 'true' }, addRepo ? icon(I.check) : null), icon(I.lock), T.addRepo) : null;
  let invOut = h('div');
  if (inv?.line) {
    const copy = h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(inv.line); copy.textContent = T.copied; } catch { /* select manually */ } } }, T.copy);
    // GitHub access first: without it the line fails on their side.
    const toGithub = inv.repoUrl || (repo?.private && project(pid)?.remote ? `https://${project(pid).remote}/settings/access` : null);
    const repoLine = inv.repo === 'invited' ? h('div', { class: 'okbox' }, T.repoInvited(inv.name))
      : inv.repo === 'failed' || (!inv.repo && repo?.private && !repo.admin) ? h('div', { class: 'repo-access' }, h('div', { class: 'warnbox' }, inv.repo === 'failed' ? T.repoFailed(inv.name) : T.repoPrivate),
        toGithub ? h('a', { class: 'btn small', href: toGithub, target: '_blank', rel: 'noopener' }, T.repoAccessBtn) : null) : null;
    const npx = inv.npxLine ? h('button', { class: 'link', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(inv.npxLine); npx.textContent = T.copied; } catch { /* select manually */ } } }, T.copyNpx) : null;
    invOut = h('div', {}, h('div', { class: 'copyline' }, h('code', { title: inv.line }, inv.line), copy), h('p', { class: 'note' }, T.inviteNote, npx ? h('br') : null, npx), repoLine,
      inv.unverified ? h('div', { class: 'warnbox' }, T.funnelUnverified) : inv.funnelWrong ? h('div', { class: 'warnbox' }, T.funnelWrong) : inv.funnelOk ? h('div', { class: 'okbox' }, T.funnelOk) : null);
  } else if (inv?.err) {
    invOut = h('div', {}, h('div', { class: 'err-line' }, inv.err),
      inv.url ? h('a', { class: 'btn small', href: inv.url, target: '_blank', rel: 'noopener' }, inv.code === 'HM_TAILSCALE_MISSING' ? T.tsInstall : T.tsOpen) : null);
  }
  const invBtn = h('button', { class: 'btn small', disabled: !!inv?.pending, onclick: async () => {
    const name = invName.value.trim();
    if (!name) return;
    S.invite = { pid, pending: true, name }; renderPanel();
    try {
      const r = await post('/api/team/invite', { projectId: pid, name, remote, addToRepo: addRepo });
      S.invite = { pid, name, line: r.line, npxLine: r.npxLine, remote: r.remote, unverified: r.unverified && !!r.funnelUrl, funnelUrl: r.funnelUrl, repo: r.repo, repoUrl: r.repoUrl };
      if (S.invite.unverified) watchFunnel(S.invite);
      await loadTeam(); // the new invitation shows under Members
    } catch (e) {
      const code = e.data?.code; const known = T.funnelErr[code];
      const url = known ? (e.message.match(/https:\/\/\S+/) || [])[0]?.replace(/[,.)]+$/, '') : null;
      S.invite = { pid, err: known || e.message, code, url };
    }
    renderPanel();
  } }, inv?.pending ? (remote ? T.inviting : '…') : T.invite);
  const n = S.teamNotice;
  const fwBtn = n?.firewall ? h('button', { class: 'btn small', onclick: async () => {
    fwBtn.disabled = true; toast(T.fwAsk);
    try { const r = await post('/api/team/firewall'); if (r.ok) { S.teamNotice = { ...n, firewall: false }; toast(T.fwOk); renderPanel(); } else toast(T.fwFail); }
    catch (e) { toast(e.message); } finally { fwBtn.disabled = false; }
  } }, T.fwBtn) : null;
  if (S.focusInvite) { S.focusInvite = false; setTimeout(() => document.querySelector('[data-key="invite-name"]')?.focus(), 0); }
  // filter: replaceChildren(null) would insert the text "null".
  keepFocus(() => body.replaceChildren(...[
    n?.firewall ? h('div', { class: 'sec' }, h('div', { class: 'warnbox' }, T.fwNeeded), fwBtn) : null,
    n?.nat ? h('div', { class: 'sec' }, h('div', { class: 'warnbox' }, T.natWarn)) : null,
    h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.invite), h('div', { class: 'field' }, invName, invBtn), h('div', { class: 'inv-opts' }, remBtn, repoBtn), invOut),
    membersSection(t, pid),
    h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.contracts),
      live.length ? live.map((c) => h('div', { class: `cl${c.state === 'current' ? '' : ' settled'}` },
        h('div', { class: 'cp' }, c.path),
        h('div', { class: 'cw' }, h('span', { class: `av ${colorOf(c.memberId)}` }, initials(c.member)), c.member, h('span', { class: 'mono' }, c.branch), h('span', { class: 'counts' }, h('span', { class: 'plus' }, `+${c.plus}`), ' ', h('span', { class: 'minus' }, `−${c.minus}`)), h('span', { class: 'mono muted' }, c.ref)),
        h('div', { class: 'cact' }, h('button', { class: 'btn small', 'data-key': `cd:${c.ref}`, onclick: () => openContract(c.ref) }, T.seeDiff)))) : h('div', { class: 'empty' }, T.noContracts)),
    h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.people),
      mates.length ? mates.map((s) => h('div', { class: 'mate' }, h('span', { class: `av ${colorOf(s.memberId)}` }, twoLetters(s.github || s.member)), h('span', { class: 'mt' }, `${s.github || s.member} · ${s.task || T.untitled}`), h('span', { class: 'muted' }, T.states[s.state]))) : h('div', { class: 'empty' }, T.nobody)),
    h('div', { class: 'sec' }, h('div', { class: 'sec-title' }, T.brief), ta, h('div', { class: 'row-actions' }, saveMsg, save)),
  ].filter(Boolean)));
}


// ---------------------------------------------------------------- terminal drawer (xterm.js over WebSocket)
let termEl = null;
function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
const termTheme = () => ({ background: cssVar('--sunken') || '#181817', foreground: cssVar('--text') || '#ebeae6', cursor: cssVar('--text') || '#ebeae6', selectionBackground: 'rgba(127,127,127,0.35)' });
function ensureTermEl() {
  if (termEl) return termEl;
  termEl = h('div', { class: 'term-drawer', id: 'term-drawer' }, h('div', { class: 'term-head', id: 'term-head' }), h('div', { class: 'term-body', id: 'term-body' }));
  // Each fit resizes the pty and redraws the shell: while an edge is dragged, the terminal's own
  // edge refits at most every 100 ms, the others wait for the drop.
  let fitT = 0;
  new ResizeObserver(() => {
    const b = document.body.classList;
    if (!b.contains('edge-resizing')) return refitTerm();
    if (b.contains('edge-rows') && !fitT) fitT = setTimeout(() => { fitT = 0; refitTerm(); }, 100);
  }).observe(termEl.querySelector('#term-body'));
  return termEl;
}
function refitTerm() { const t = S.termOpen && S.terms.find((x) => x.meta.id === S.termActive); if (t) fitTerm(t); }
function mountTerm() {
  const main = $('main');
  document.body.classList.toggle('term-closed', !S.termOpen);
  applyTermFull();
  $('term-resizer').setAttribute('aria-valuenow', String(S.termOpen ? termShown() : 0));
  if (!S.termOpen) { termEl?.remove(); return; }
  main.append(ensureTermEl());
  renderTermDrawer();
}
function toggleTerm() {
  S.termOpen = !S.termOpen;
  mountTerm(); rerenderBarChip();
  if (S.termOpen && !S.terms.length) newTerm('shell');
  else if (S.termOpen) setTimeout(() => S.terms.find((x) => x.meta.id === S.termActive)?.xt.focus(), 0);
}
function fitTerm(t) { try { t.fit.fit(); } catch { /* not visible yet */ } }
async function newTerm(kind, { focus = true } = {}) {
  if (typeof Terminal === 'undefined') return toast('xterm.js introuvable');
  let r;
  try { r = await post('/api/terms', { ...(S.view.kind === 'session' ? { sessionId: S.view.id } : { projectId: S.draft.projectId }), kind, cols: 100, rows: 30 }); }
  catch (e) { return toast(e.message); }
  const xt = new Terminal({ cursorBlink: true, fontFamily: cssVar('--mono') || 'monospace', fontSize: 13, lineHeight: 1.25, allowProposedApi: false,
    theme: termTheme() });
  const fit = new FitAddon.FitAddon();
  xt.loadAddon(fit);
  const el = h('div', { class: 'xt' });
  const t = { meta: r.term, xt, fit, el, ws: null };
  const ws = new WebSocket(`ws://${location.host}/api/terms/${r.term.id}/ws`);
  ws.binaryType = 'arraybuffer';
  ws.onmessage = (e) => xt.write(typeof e.data === 'string' ? e.data : new Uint8Array(e.data));
  ws.onopen = () => { fitTerm(t); ws.send(JSON.stringify({ t: 'r', c: xt.cols, r: xt.rows })); };
  ws.onclose = () => { t.meta.exited = true; renderTermDrawer(); };
  xt.onData((d) => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'i', d })); });
  xt.onResize(({ cols, rows }) => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'r', c: cols, r: rows })); });
  t.ws = ws;
  S.terms.push(t); S.termActive = t.meta.id;
  if (!S.termOpen) { S.termOpen = true; mountTerm(); rerenderBarChip(); }
  renderTermDrawer();
  xt.open(el);
  setTimeout(() => { fitTerm(t); if (focus) xt.focus(); }, 30);
}
function closeTerm(id) {
  const i = S.terms.findIndex((x) => x.meta.id === id); if (i < 0) return;
  const t = S.terms[i];
  try { t.ws.close(); } catch { /* closed */ }
  t.xt.dispose(); S.terms.splice(i, 1);
  api(`/api/terms/${id}`, { method: 'DELETE' }).catch(() => {});
  if (S.termActive === id) S.termActive = S.terms[S.terms.length - 1]?.meta.id ?? null;
  renderTermDrawer();
}
function renderTermDrawer() {
  if (!termEl) return;
  const head = termEl.querySelector('#term-head'), body = termEl.querySelector('#term-body');
  const agents = S.app?.agents || {};
  head.replaceChildren(
    ...S.terms.map((t) => h('button', { class: 'ttab', role: 'tab', 'aria-selected': String(t.meta.id === S.termActive), 'data-key': `tt:${t.meta.id}`, onclick: () => { S.termActive = t.meta.id; renderTermDrawer(); setTimeout(() => { fitTerm(t); t.xt.focus(); }, 0); } },
      icon(I.term), `${t.meta.title}${t.meta.exited ? ' ·' : ''}`, h('span', { class: 'x', role: 'button', 'aria-label': T.closeTerm, onclick: (e) => { e.stopPropagation(); closeTerm(t.meta.id); } }, icon(I.x)))),
    h('button', { class: 'ttab', title: T.newTerm, onclick: () => newTerm('shell') }, icon(I.plus), T.newTerm),
    agents.claude ? h('button', { class: 'ttab', onclick: () => newTerm('claude') }, icon(I.plus), T.termClaude) : null,
    agents.codex ? h('button', { class: 'ttab', onclick: () => newTerm('codex') }, icon(I.plus), T.termCodex) : null,
    h('span', { class: 'grow' }),
    h('button', { class: 'icon-btn', 'aria-label': T.close, onclick: toggleTerm }, icon(I.x)));
  const active = S.terms.find((t) => t.meta.id === S.termActive);
  body.replaceChildren(active ? active.el : h('div', { class: 'term-empty' }, T.noTerm));
  if (active) setTimeout(() => fitTerm(active), 0);
}

// ---------------------------------------------------------------- data
let lastAppJson = '', lastTeamJson = '', lastAgents = null;
async function refreshApp() {
  let next;
  try { next = await api('/api/app'); } catch { return; }
  // Only redraw when something changed (keeps focus and pointer targets stable).
  const json = JSON.stringify({ p: next.projects, s: next.sessions.map((x) => [x.id, x.title, x.status, x.doneAt, Math.floor(minsAgo(x.updatedAt)), !!x.remote, !!x.origin && !x.origin.adopted]) });
  S.app = next;
  if (!S.draft.projectId || !project(S.draft.projectId)) S.draft.projectId = S.app.projects[0]?.id ?? null;
  if (!S.app.agents[S.draft.agent]) S.draft.agent = S.app.agents.claude ? 'claude' : 'codex';
  if (json !== lastAppJson) { lastAppJson = json; renderSide(); }
  // An agent installed (or found) while the app is open: offer it right away.
  const agents = `${next.agents.claude}${next.agents.codex}`;
  if (agents !== lastAgents) { const first = lastAgents === null; lastAgents = agents; if (!first && S.view.kind === 'home') renderMain(); }
  renderInstall(); renderUpdate();
}
// Under the composer: "No team on this repo · Create team" until the repo has one.
// A rango on a server has no team, so it never says so.
function renderHomeTeam() {
  const el = $('home-team'); if (!el) return;
  if (S.app?.server) return el.replaceChildren();
  const none = S.app && !S.app.demo && S.draft.projectId && S.teamCheckedFor === S.draft.projectId && !S.team;
  const local = none && !project(S.draft.projectId)?.remote; // not on GitHub yet: that comes first
  const go = (key) => { S.panel = 'team'; S.panelLast = 'team'; renderPanel(); renderBar(); setTimeout(() => document.querySelector(`[data-key="${key}"]`)?.focus(), 0); };
  el.replaceChildren(...(!none ? [] : local
    ? [h('span', {}, `${T.homeNoGithub} · `), h('button', { class: 'link', 'data-key': 'home-publish', onclick: () => go('publish-btn') }, T.publishTitle)]
    : [h('span', {}, `${T.homeNoTeam} · `), h('button', { class: 'link', 'data-key': 'home-create-team', onclick: () => go('team-name') }, T.createTeam)]));
}
async function loadTeam() {
  const pid = S.draft.projectId;
  if (!pid) { S.team = null; renderConn(); return; }
  try {
    const r = await api(`/api/team?project=${pid}`);
    S.team = r.team; S.teamProject = r.team ? pid : null; S.teamCheckedFor = pid;
  } catch { /* keep previous */ }
  const roster = S.team?.roster;
  const json = JSON.stringify([S.teamCheckedFor, S.teamProject, S.team?.connected, S.team?.snapshot?.rev, roster?.members?.length, roster?.pendingInvites?.map((p) => p.name), S.team?.repo?.private]);
  if (json === lastTeamJson) return;
  lastTeamJson = json;
  renderConn(); renderSide(); renderHomeTeam();
  if ((S.panel === 'team' || S.panel === 'git') && !document.activeElement?.closest?.('#panel')) renderPanel();
}

function renderMain(fresh) {
  if (S.view.kind === 'session' && S.session) { if (fresh) renderSessionShell(); else renderSessionChrome(); }
  else renderHome();
  mountTerm();
  renderPanel();
}
// Sidebar: folds away on wide windows (remembered), slides over the page on narrow ones.
const narrowMq = matchMedia('(max-width: 760px)');
function applySide() {
  document.body.classList.toggle('side-collapsed', S.sideCollapsed);
  $('side').inert = narrowMq.matches ? !document.body.classList.contains('side-open') : S.sideCollapsed;
  applySideWidth();
}
function toggleSide() {
  if (narrowMq.matches) document.body.classList.toggle('side-open');
  else { S.sideCollapsed = !S.sideCollapsed; store.set('hm.side', S.sideCollapsed ? 'collapsed' : 'open'); }
  applySide(); renderBar();
}
narrowMq.addEventListener('change', () => { document.body.classList.remove('side-open'); applySide(); renderBar(); });

// Sidebar and panel widths (wide windows): the user's pick is remembered, the window caps what is shown.
const GAP = 8; // --gap in app.css
const MAIN_MIN = 320; // the page keeps at least this when the panel grows
const SIDE_W = { def: 264, min: 200, max: 600, fold: 120 };
const PANEL_W = { def: 380, min: 320, max: 960, fold: 220 };
const TERM_H = { min: 140, fold: 70, fullPast: 80, def: null }; // null: 42% of the page's height
const overlayMq = matchMedia('(max-width: 1100px)'); // the panel floats over the page
let sideW = Number(store.get('hm.side.w')) || SIDE_W.def;
let panelW = Number(store.get('hm.panel.w')) || PANEL_W.def;
let termH = Number(store.get('hm.term.h')) || TERM_H.def;
const vw = () => document.documentElement.clientWidth;
const sideMax = () => Math.max(SIDE_W.min, Math.min(SIDE_W.max, Math.round(vw() * 0.5)));
const sideWidth = () => Math.round(Math.min(Math.max(sideW, SIDE_W.min), sideMax()));
function panelMax() {
  // Floating over the page, it never covers more than 60% of the window.
  const room = overlayMq.matches ? Math.round(vw() * 0.6) : vw() - (S.sideCollapsed ? GAP : sideWidth()) - 2 * GAP - MAIN_MIN;
  return Math.max(PANEL_W.min, Math.min(PANEL_W.max, room));
}
const panelWidth = () => Math.round(Math.min(Math.max(panelW, PANEL_W.min), panelMax()));
// The terminal leaves the page room for its header and the composer.
const mainH = () => $('main').clientHeight;
const termMax = () => Math.max(TERM_H.min, mainH() - 220);
const termHeight = () => Math.round(Math.min(Math.max(termH ?? mainH() * 0.42, TERM_H.min), termMax()));
// Dragged up to the bar, the terminal takes the whole page: the chat is hidden (for those who
// only use the terminal). It stays so from one session to the next; dragging it back down,
// a double-click on its edge or closing the terminal brings the chat back.
const BAR_H = 48; // .bar in app.css
const termFullH = () => Math.max(TERM_H.min, mainH() - BAR_H);
const termShown = () => (S.termFull ? termFullH() : termHeight());
let chatScroll = null; // where the thread was, when it was not at its end
function applyTermFull() {
  const on = S.termOpen && S.termFull, b = document.body.classList;
  if (b.contains('term-full') === on) return;
  const sc = $('scroll');
  if (on) chatScroll = sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight >= 80 ? { el: sc, top: sc.scrollTop } : null;
  b.toggle('term-full', on);
  if (!on && sc) sc.scrollTop = chatScroll?.el === sc ? chatScroll.top : sc.scrollHeight;
}
function setTermFull(full) {
  if (S.termFull === full) return;
  S.termFull = full;
  store.set('hm.term.full', full ? '1' : null);
  applyTermFull(); applyTermHeight();
}
const shown = {};
function setPx(name, px) { if (shown[name] !== px) { shown[name] = px; document.documentElement.style.setProperty(name, `${px}px`); } }
function edgeAria(rz, open, w, max) { rz.setAttribute('aria-valuemin', '0'); rz.setAttribute('aria-valuemax', String(max)); rz.setAttribute('aria-valuenow', String(open ? w : 0)); }
function applyPanelWidth() { setPx('--panel-w', panelWidth()); edgeAria($('panel-resizer'), !!S.panel, panelWidth(), panelMax()); }
// The panel's room depends on the sidebar: both are re-applied together.
function applySideWidth() { setPx('--side-w', sideWidth()); edgeAria($('side-resizer'), !S.sideCollapsed, sideWidth(), sideMax()); applyPanelWidth(); }
function applyTermHeight() { setPx('--term-h', termHeight()); edgeAria($('term-resizer'), S.termOpen, termShown(), termFullH()); }
function saveSide() { store.set('hm.side.w', String(Math.round(sideW))); store.set('hm.side', S.sideCollapsed ? 'collapsed' : 'open'); }
function savePanel() { store.set('hm.panel.w', String(Math.round(panelW))); }
function saveTerm() { store.set('hm.term.h', termH == null ? null : String(Math.round(termH))); }
let winRaf = 0;
addEventListener('resize', () => { if (!winRaf) winRaf = requestAnimationFrame(() => { winRaf = 0; applySideWidth(); applyTermHeight(); }); });

// A draggable edge between an area and the page (like Claude Desktop): drag it to resize;
// past the fold point the area closes, and opens again if dragged back. Size changes are
// applied once per frame. o.axis: 'x' (sidebar, panel) or 'y' (terminal); o.dir: +1 when the
// area grows rightwards, -1 when it grows leftwards or upwards; o.anchor(): the x or y the
// area is pinned to; o.off(): when the edge does nothing. o.setFull (terminal): dragged o.fullPast
// beyond its largest size, the area takes the whole page.
function edgeResizer(rz, o) {
  rz.setAttribute('aria-label', o.label);
  let drag = null, clickOpenedAt = 0;
  const rows = o.axis === 'y', pos = (e) => (rows ? e.clientY : e.clientX);
  const clamp = (w) => Math.min(Math.max(w, o.min), o.max());
  const setOpen = (d, open) => {
    if (o.isOpen() === open) return;
    // A fold or unfold mid-drag animates (where the area can); following the pointer does not.
    document.body.classList.add('edge-snap');
    clearTimeout(d.snapT);
    d.snapT = setTimeout(() => document.body.classList.remove('edge-snap'), 180);
    o.setOpen(open);
  };
  const step = (d) => {
    d.raf = 0;
    const w = o.dir * (d.x - d.offset - d.anchor);
    // Closed: reopening later (shortcut, button) brings back the width it had before this drag.
    if (w < o.fold) { if (o.get() !== d.startW) o.set(d.startW); setOpen(d, false); return; }
    const full = !!o.setFull && w > o.max() + o.fullPast;
    if (!full) o.set(clamp(w));
    setOpen(d, true);
    o.setFull?.(full);
  };
  const end = (e) => {
    if (!drag || (e.pointerId != null && e.pointerId !== drag.id)) return;
    const d = drag; drag = null;
    if (d.raf) { cancelAnimationFrame(d.raf); step(d); }
    clearTimeout(d.snapT);
    document.body.classList.remove('edge-resizing', 'edge-snap', 'edge-rows');
    rz.classList.remove('dragging');
    if (rz.hasPointerCapture?.(d.id)) rz.releasePointerCapture(d.id);
    if (!d.moved) {
      if (o.clickOpens && !o.isOpen() && e.type === 'pointerup') { clickOpenedAt = performance.now(); o.toggle(); }
      return;
    }
    o.save();
    o.dropped?.();
    refitTerm();
  };
  rz.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || o.off() || drag) return;
    e.preventDefault();
    rz.setPointerCapture(e.pointerId);
    const anchor = o.anchor(), edge = anchor + o.dir * (o.isOpen() ? o.width() : 0), p = pos(e);
    drag = { id: e.pointerId, x0: p, x: p, anchor, offset: p - edge, startW: o.get(), moved: false, raf: 0, snapT: 0 };
    document.body.classList.add('edge-resizing');
    if (rows) document.body.classList.add('edge-rows');
    rz.classList.add('dragging');
  });
  rz.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = pos(e);
    if (!drag.moved && Math.abs(drag.x - drag.x0) < 3) return;
    drag.moved = true;
    if (!drag.raf) { const d = drag; d.raf = requestAnimationFrame(() => step(d)); }
  });
  rz.addEventListener('pointerup', end);
  rz.addEventListener('pointercancel', end);
  rz.addEventListener('lostpointercapture', end);
  // Double-click: back to the default width (not right after a click that opened it).
  rz.addEventListener('dblclick', () => {
    if (!o.isOpen() || o.off() || performance.now() - clickOpenedAt < 600) return;
    o.setFull?.(false);
    o.set(o.def); o.save();
  });
  // Keyboard (window splitter pattern): arrows resize, Enter closes or opens, Home/End min/max.
  rz.addEventListener('keydown', (e) => {
    if (o.off()) return;
    if (e.key === 'Enter') { e.preventDefault(); o.toggle(); return; }
    const grow = rows ? 'ArrowUp' : o.dir > 0 ? 'ArrowRight' : 'ArrowLeft', shrink = rows ? 'ArrowDown' : o.dir > 0 ? 'ArrowLeft' : 'ArrowRight';
    if (![grow, shrink, 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    if (!o.isOpen()) {
      if (e.key === shrink) return;
      if (e.key === 'Home') o.set(o.min); else if (e.key === 'End') o.set(o.max());
      o.toggle(); o.save(); return;
    }
    // Full: one more step up from the largest size; any step down leaves it.
    if (o.isFull?.()) {
      if (e.key === grow || e.key === 'End') return;
      o.setFull(false); o.set(e.key === 'Home' ? o.min : o.max()); o.save(); return;
    }
    if (e.key === grow && o.setFull && o.width() >= o.max()) { o.setFull(true); return; }
    if (e.key === shrink && o.width() <= o.min) { o.toggle(); return; }
    const by = e.shiftKey ? 64 : 16;
    o.set(e.key === 'Home' ? o.min : e.key === 'End' ? o.max() : clamp(o.width() + (e.key === grow ? by : -by)));
    o.save();
  });
}
// Sidebar: from the folded edge, a click also opens it.
edgeResizer($('side-resizer'), {
  label: T.resizeSide, dir: 1, ...SIDE_W, max: sideMax, clickOpens: true, off: () => narrowMq.matches,
  anchor: () => 0, width: sideWidth, get: () => sideW, set: (w) => { sideW = w; applySideWidth(); },
  isOpen: () => !S.sideCollapsed, setOpen: (open) => { S.sideCollapsed = !open; applySide(); renderBar(); },
  toggle: toggleSide, save: saveSide,
});
// Panel: closed, only a drag opens it (a stray click at the window's edge does nothing).
edgeResizer($('panel-resizer'), {
  label: T.resizePanel, dir: -1, ...PANEL_W, max: panelMax, clickOpens: false, off: () => narrowMq.matches,
  anchor: () => vw() - GAP, width: panelWidth, get: () => panelW, set: (w) => { panelW = w; applyPanelWidth(); },
  isOpen: () => !!S.panel, setOpen: (open) => { S.panel = open ? S.panelLast : null; renderPanel(); rerenderBar(); if (open) loadPanelData(); },
  toggle: () => togglePanel(S.panel || S.panelLast), save: savePanel,
});
// Terminal: closed, only a drag opens it (from the frame under the page). Opened by a drag
// with no terminal yet, it starts a shell once the drag ends. Dragged up to the bar, it hides the chat.
edgeResizer($('term-resizer'), {
  label: T.resizeTerm, axis: 'y', dir: -1, ...TERM_H, max: termMax, clickOpens: false, off: () => false,
  anchor: () => $('main').getBoundingClientRect().bottom - 1, width: termShown, get: () => termH, set: (h) => { termH = h; applyTermHeight(); },
  isFull: () => S.termFull, setFull: setTermFull,
  isOpen: () => S.termOpen, setOpen: (open) => { S.termOpen = open; mountTerm(); rerenderBarChip(); },
  // From the keyboard, focus stays on the edge (Ctrl+` and the button move it to the terminal).
  toggle: () => { S.termOpen = !S.termOpen; mountTerm(); rerenderBarChip(); if (S.termOpen && !S.terms.length) newTerm('shell', { focus: false }); },
  save: saveTerm, dropped: () => {
    if (S.termOpen && !S.terms.length) newTerm('shell');
    else if (S.termOpen && S.termFull) S.terms.find((x) => x.meta.id === S.termActive)?.xt.focus(); // the chat is gone: type right away
  },
});
applySideWidth();
applySide();
applyTermHeight();
renderPanel();
mountTerm();

// Install as an app: its own window, title bar in the app's colours, launched by the rango shortcut.
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; renderInstall(); });
window.addEventListener('appinstalled', () => { installEvt = null; if (S.app) S.app.installed = true; renderInstall(); toast(T.installed); });
function renderInstall() {
  $('install-label').textContent = T.install;
  $('install-app').hidden = !S.app || S.app.installed || S.app.demo;
}
$('install-app').addEventListener('click', async () => {
  if (installEvt) { const e = installEvt; installEvt = null; await e.prompt().catch(() => {}); renderInstall(); return; }
  if (matchMedia('(display-mode: browser)').matches) return toast(T.installMenu);
  // A plain --app window cannot offer installation: do it from a normal Chrome tab.
  window.open(`${location.origin}/?install`, '_blank');
  toast(T.installTab);
});
// Update: pull, rebuild and restart the local server, then reload on the new one.
let lastUpd = null;
function renderUpdate() {
  const u = S.app?.update, b = $('update-app');
  const on = !!u?.available;
  b.hidden = !on && !S.updating;
  b.disabled = !!S.updating;
  b.classList.toggle('busy', !!S.updating);
  if (!S.updating) $('update-label').textContent = T.update;
  b.title = !u ? '' : u.kind === 'npm' ? T.updNpm(u.latest) : u.behind ? T.updBehind(u.behind, u.branch) : T.updLocal;
  if (on !== lastUpd) { lastUpd = on; renderBar(); }
}
$('update-app').addEventListener('click', async () => {
  const u = S.app?.update; if (!u || S.updating) return;
  if (u.kind === 'npm') return toast(T.updNpmHow(u.latest));
  const what = u.behind ? T.updBehind(u.behind, u.branch) : T.updLocal;
  if (!(await askConfirm(T.updConfirmTitle, T.updConfirm(what, S.terms.length > 0), T.update))) return;
  const bootNow = async () => (await (await fetch('/version.json', { cache: 'no-store' })).json()).boot;
  let boot = null; try { boot = await bootNow(); } catch { /* answered below */ }
  S.updating = true; $('update-label').textContent = T.updating; renderUpdate();
  try { await post('/api/app/update'); }
  catch (e) { S.updating = false; renderUpdate(); return toast(e.status === 409 ? T.updBusy : T.updFailed(e.message)); }
  $('update-label').textContent = T.restarting;
  const t0 = Date.now();
  const tick = async () => {
    try { const b = await bootNow(); if (b && b !== boot) { store.set('hm.updated', '1'); return location.reload(); } } catch { /* restarting */ }
    if (Date.now() - t0 > 90_000) { S.updating = false; renderUpdate(); return toast(T.updTimeout); }
    setTimeout(tick, 700);
  };
  setTimeout(tick, 700);
});
if (store.get('hm.updated') === '1') { store.set('hm.updated', '0'); setTimeout(() => toast(T.updDone), 500); }
if (new URLSearchParams(location.search).has('install')) { history.replaceState(null, '', '/'); $('install-app').classList.add('attn'); }

$('new-session').addEventListener('click', () => goHome());
$('open-repo').addEventListener('click', openRepoDialog);
document.addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); goHome(); }
  if (e.ctrlKey && e.key === '`') { e.preventDefault(); toggleTerm(); }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'b' || e.key === 'B') && !e.target.closest?.('.xterm')) { e.preventDefault(); toggleSide(); }
  if (e.key === 'Escape' && document.body.classList.contains('side-open')) { document.body.classList.remove('side-open'); applySide(); renderBar(); }
});

(async () => {
  await refreshApp();
  for (const a of ['claude', 'codex']) loadModels(a); // warm both lists: switching agent shows its models at once
  const back = takeReopen(); // after the FR/EN button
  if (back?.session) await openSession(back.session); else goHome();
  if (back?.panel) togglePanel(back.panel);
  const ta = back?.text ? document.querySelector('#main .composer textarea') : null;
  if (ta && !ta.value) { ta.value = back.text; ta.dispatchEvent(new Event('input')); }
  // Switched from the keyboard: stay on the button (after the home view focuses its field).
  if (back?.focus) setTimeout(() => document.querySelector('[data-key="lang"]')?.focus(), 0);
  loadTeam();
  setInterval(async () => { await refreshApp(); }, 4000);
  setInterval(loadTeam, 5000);
  setInterval(() => loadGit(true), 60000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
})();
