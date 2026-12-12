/**
 * The four search-intent pages (12/12, DECISIONS « 4 pages dédiées FR et EN », docs/notes/SEO_SITE.md § 5.2), FR and EN.
 * Same keys and list lengths in both languages (build.mjs checks it).
 *
 * Rules: every feature named here is in the published app (the Drafter and Draft Sim › Réponses since beta.3, light
 * scouting since beta.4, confirmed by the Chief on 12/12); nothing that is still being developed (trial comparison,
 * player evaluation). No rank, no win rate promise, no user count, no review. Tu in French; LoL jargon in English.
 *
 * Each page: `id` (shared by both languages), `path`, `title` (about 60 characters), `description` (160 at most), `kicker`,
 * `h1`, `lead`, `sections` ([h2, text, image name or null, image alt]), `link` (the words other pages use to link here).
 * Images: site/public/media/pages (node .harness/_seomedia1212.cjs, from the demo build of the current code) or,
 * prefixed `v3:`, the home page's media/v3.
 */
export const PAGES = {
  fr: [
    {
      id: 'progression',
      path: '/review-progression-lol',
      title: 'Review de parties LoL et suivi de progression | Ascend',
      description: "Ascend enregistre tes parties de LoL, te montre les 3 moments qui t'ont coûté le plus d'or et suit tes erreurs et tes objectifs. Windows, bêta gratuite.",
      kicker: 'Joueurs · progression',
      h1: 'Review tes parties de LoL et suis ta progression',
      lead: "Ascend enregistre chaque partie, t'aide à en tirer une leçon en quelques minutes et garde la trace de tes erreurs et de tes objectifs au même endroit.",
      sections: [
        ['Chaque partie enregistrée, sans y penser', "Lance League of Legends : ta session s'ouvre toute seule et chaque partie est enregistrée, sans bouton à cliquer. Ascend filme la fenêtre du jeu comme OBS ou Discord et ne modifie rien dans le client.", 'session', "Une session active dans Ascend : l'objectif de la session, les parties jouées et le bilan des deux dernières"],
        ['Une review en quelques minutes', "Juste après la partie, la micro-review te montre les trois moments qui t'ont coûté le plus d'or. Pour chacun, tu choisis la cause, ou « pas une erreur ». Si tu as un coach, il voit la même review et y laisse son verdict.", 'queue', 'La micro-review dans Ascend : trois moments à qualifier, le verdict du coach et les causes proposées'],
        ['Tes erreurs qui reviennent, chiffrées', "Chaque review nourrit ton Labo d'erreurs : les erreurs qui reviennent, leur coût moyen en or et leur évolution. Tes statistiques montrent aussi quand tu joues le mieux et à partir de quelle partie d'une séance ton niveau baisse.", 'mistakes', "Le Labo d'erreurs : les erreurs classées par fréquence, leur coût moyen en or et leur évolution"],
        ['Un plan de progression avec une échéance', "Ton bilan se fait en six étapes guidées : les LP gagnés ou perdus, ce qui les a fait bouger, ce qui ne dépendait pas de toi, puis tes points à travailler. Ascend en tire un objectif pour tes sessions, affiché avant chaque partie.", 'bilan', 'Mon bilan dans Ascend : la rétrospection, avec les LP depuis le dernier bilan et trois colonnes de notes'],
      ],
      link: 'Review de parties et suivi de progression',
      // A champion in a content section (12/12, the user): [name, section index]. Lee Sin, God Fist: the monk's discipline.
      champion: ['leesin', 1],
    },
    {
      id: 'coaching',
      path: '/outil-coach-lol',
      title: 'Outil de coaching LoL pour coachs et staffs | Ascend',
      description: 'Ascend donne au coach LoL les reviews de ses joueurs, leur Champion Pool, un suivi d’équipe avec KPI et échéances et un rapport hebdo. Bêta gratuite.',
      kicker: 'Coachs · staff',
      h1: "L'outil du coach LoL : reviews, pools et suivi d'équipe",
      lead: "Tu suis tes joueurs depuis l'app Windows ou la web app : leurs reviews, leurs champions, les points à travailler de l'équipe et le bilan de la semaine.",
      sections: [
        ['Les reviews de tes joueurs, avec ton verdict', "Quand un joueur fait sa micro-review, tu vois les mêmes moments et tu laisses ton verdict. Tu peux aussi ajouter tes objectifs à son plan de progression.", 'queue', 'La micro-review dans Ascend : trois moments à qualifier, le verdict du coach et les causes proposées'],
        ['Le Champion Pool de chaque joueur', 'Pour chaque titulaire, le pool est rangé en main, comfort, flex, new et learning, avec le nombre de parties, le winrate et le KDA de chaque champion, mis à jour depuis les parties Riot.', 'pool', 'Coaching, onglet Champion Pool : les cinq titulaires, puis le pool du top rangé en main, comfort, flex, new et learning'],
        ["Un suivi d'équipe semaine après semaine", "Dans Coaching › Suivi équipe : les points à travailler et leur échéance, les KPI suivis en courbes, l'avis des joueurs et l'ordre du jour de la prochaine séance.", 'teamfollow', "Coaching, onglet Suivi équipe : points à travailler avec statut et échéance, suivi hebdo avec l'avis des joueurs, KPI suivis en courbes et ordre du jour"],
        ['Le bilan de tes joueurs, chaque semaine', "Le rapport hebdo résume, joueur par joueur, les parties, le winrate, les reviews faites, l'erreur principale et les objectifs. Il existe aussi par période et après un tournoi, et se copie en texte ou s'envoie par lien.", 'report', 'Coaching, onglet Rapport hebdo : parties, winrate, reviews, erreur principale et objectifs de chaque joueur sur la semaine'],
      ],
      link: 'Outil de coaching pour les coachs LoL',
    },
    {
      id: 'team',
      path: '/gestion-equipe-lol',
      title: "Gestion d'équipe LoL : planning, scrims et stats | Ascend",
      description: "Planning avec les dispos des joueurs, scrims, sessions d'équipe, stats collectives et suivi du roster : Ascend pour gérer ton équipe LoL. Bêta gratuite.",
      kicker: 'Équipes · management',
      h1: 'Gère ton équipe LoL : planning, scrims et stats collectives',
      lead: 'Le staff organise la semaine, les joueurs donnent leurs dispos, et chaque scrim laisse une trace : le score, les parties, les objectifs et les moments à revoir.',
      sections: [
        ['Un planning qui part des dispos', "Chaque joueur coche ses dispos. Le planning montre les créneaux où tout le roster est là, et tu y poses un scrim depuis le créneau. Les événements s'exportent en .ics, et l'onglet Tournois suit vos tournois. Chaque scrim ou tournoi a aussi son lien de draft.", 'planning', 'Planning : la semaine en calendrier, les dispos de chaque joueur et les créneaux où les cinq titulaires sont disponibles'],
        ["Des sessions d'équipe qui se remplissent seules", "Quand vous jouez ensemble, Ascend range les parties dans une session d'équipe : le score de la série, les objectifs de la session, les notes et les moments à revoir, partie par partie.", 'teamsessions', "Sessions d'équipe : l'historique des sessions et la fiche d'un scrim gagné 2-1, avec ses objectifs, ses notes et ses moments à revoir"],
        ["Les stats de toute l'équipe", "Stats collectives : le winrate par side, les objectifs pris, l'or de l'équipe à 10, 15, 20 et 25 minutes, des heatmaps et une fiche par joueur. Tu filtres par flex, scrim ou tournoi.", 'teamstats', "Stats collectives, onglet Récap : winrate par side, objectifs pris, or moyen de l'équipe par minute et activité en early game"],
        ["Le roster d'un coup d'œil", "Le tableau du staff montre, pour chaque joueur, sa forme, son humeur, ses parties de la semaine, ses reviews, son erreur dominante, son objectif et les alertes. Le bien-être, avec le consentement du joueur, et les tâches sont dans le même espace.", 'management', "Management, vue d'ensemble : le tableau du staff avec la forme, l'humeur, les parties, les reviews, l'erreur dominante et l'objectif de chaque joueur"],
      ],
      link: "Gestion d'équipe : planning, scrims et stats",
      champion: ['leona', 1], // Leona, Solar Eclipse (12/12): the one who engages for the team
    },
    {
      id: 'draft',
      path: '/draft-scouting-lol',
      // 12/12 (validated): the online Drafter first, the preparation told by what only our draft lead sees in the room.
      title: 'Drafter LoL en ligne, fearless, lié à tes scrims | Ascend',
      description: "Drafter en ligne en fearless, Draft Sim avec les réponses aux menaces, journal et stats de draft, scouting des adversaires : la draft de ton équipe LoL.",
      kicker: 'Équipes · draft',
      h1: 'Prépare tes drafts, joue-les en ligne et scoute tes adversaires',
      lead: "Chaque scrim a sa salle de draft en ligne, en fearless. Tu y arrives avec ta préparation de Draft Sim, et tu retrouves la draft dans le Journal. Le scouting lit l'équipe que tu vas affronter.",
      sections: [
        ['La salle de draft en ligne', "Chaque scrim ou tournoi du Planning a son lien de draft : « Lancer la draft » ouvre la salle sur la web app, et l'équipe adverse drafte depuis son propre lien. Le format est fearless par défaut : les picks des games précédentes ne sont plus jouables, et un clic suffit pour rebannir les mêmes champions. À la fin, le responsable de draft de ton équipe attribue les lanes.", null, ''],
        ['Ta préparation, dans la salle de draft', "Dans Draft Sim › Réponses, le coach note les menaces de l'adversaire et les champions de son équipe qui y répondent ; Compositions garde les compos que l'équipe sait jouer. Pendant la draft en ligne, seul le responsable de draft de ton équipe voit cette préparation, en bulles d'aide, sans pop-up. L'équipe adverse ne la voit jamais.", 'draftanswers', 'Draft Sim, onglet Réponses : les menaces connues, les réponses à Azir et les synergies avec Orianna'],
        ['Draft Sim, avec les pools sous les yeux', "Tu prépares tes plans de draft en simulation, dans les 20 étapes d'une draft de tournoi, ou en draft libre. À côté, les pools de tes cinq titulaires et les menaces de l'équipe adverse.", 'draftsim', 'Coaching, onglet Draft Sim, Préparation : les plans de draft, la draft en 20 étapes et les menaces de l’équipe adverse'],
        ["Le scouting de l'équipe adverse", "Le scouting léger donne en quelques secondes le rang et le pool de chaque joueur adverse, tiré de ses maîtrises. Le scouting complet, en option, lit ses parties, avec le temps estimé affiché avant. Tu ajoutes les joueurs un par un ou depuis un multi-link, et les données de scouting sont supprimées au bout d'un mois.", 'scouting', "Coaching, onglet Scouting : les cinq joueurs d'une équipe adverse, leurs champions, leurs stats et leur synergie"],
        ['Le Journal et les stats de draft', "Le Journal range les drafts de vos parties, série par série, et s'exporte en PDF, en CSV ou en fichier .ascdraft. Les stats de draft montrent ce que les adversaires bannissent contre vous, vos champions les plus bannis et les bans par side.", 'draftstats', 'Draft Sim, onglet Stats : les champions bannis contre l’équipe, ses champions les plus bannis et les bans par side'],
      ],
      link: 'Drafter, Draft Sim et scouting des adversaires',
      champion: ['swain', 1], // Swain, Chosen of the Wolf (12/12): the strategist, beside the preparation the room shows
    },
  ],
  en: [
    {
      id: 'progression',
      path: '/en/lol-review-progress-tracker',
      title: 'LoL game review and progress tracking | Ascend',
      description: 'Ascend records your LoL games, shows you the 3 moments that cost you the most gold and tracks your mistakes and goals over time. Windows, free beta.',
      kicker: 'Players · progress',
      h1: 'Review your LoL games and track your progress',
      lead: 'Ascend records every game, helps you take a lesson from it in a few minutes and keeps track of your mistakes and goals in one place.',
      sections: [
        ['Every game recorded, without thinking about it', 'Launch League of Legends: your session opens on its own and every game is recorded, with no button to click. Ascend records the game window the way OBS or Discord do and changes nothing in the client.', 'session', 'An active session in Ascend: the session goal, the games played and the summary of the last two'],
        ['A review in a few minutes', 'Right after the game, the micro-review shows you the three moments that cost you the most gold. For each one, you pick the cause, or “not a mistake”. If you have a coach, they see the same review and leave their verdict.', 'queue', "The micro-review in Ascend: three moments to label, the coach's verdict and the suggested causes"],
        ['Your recurring mistakes, in numbers', 'Every review feeds your Mistake Lab: the mistakes that come back, their average gold cost and how they change. Your stats also show when you play best and from which game of a session your level drops.', 'mistakes', 'The Mistake Lab: mistakes ranked by frequency, their average gold cost and their trend'],
        ['A progression plan with a deadline', 'Your review of the period takes six guided steps: the LP won or lost, what moved them, what was out of your hands, then what to work on. Ascend turns it into a goal for your sessions, shown before every game.', 'bilan', 'My review in Ascend: the retrospective, with the LP since the last one and three columns of notes'],
      ],
      link: 'Game review and progress tracking',
      // A champion in a content section (12/12, the user): [name, section index]. Lee Sin, God Fist: the monk's discipline.
      champion: ['leesin', 1],
    },
    {
      id: 'coaching',
      path: '/en/lol-coaching-tool',
      title: 'LoL coaching tool for coaches and staff | Ascend',
      description: "Ascend gives a LoL coach their players' reviews, their champion pools, a team follow-up with KPIs and deadlines, and a weekly report to share. Free beta.",
      kicker: 'Coaches · staff',
      h1: 'The LoL coaching tool: reviews, pools and team follow-up',
      lead: "Follow your players from the Windows app or the web app: their reviews, their champions, the team's points to work on and the week's report.",
      sections: [
        ["Your players' reviews, with your verdict", 'When a player does their micro-review, you see the same moments and leave your verdict. You can also add your own goals to their progression plan.', 'queue', "The micro-review in Ascend: three moments to label, the coach's verdict and the suggested causes"],
        ["Every player's champion pool", "For every starter, the pool is sorted into main, comfort, flex, new and learning, with each champion's games, win rate and KDA, updated from their Riot games.", 'pool', 'Coaching, Champion Pool tab: the five starters, then the top laner’s pool sorted into main, comfort, flex, new and learning'],
        ['A team follow-up, week after week', "In Coaching › Team follow-up: the points to work on and their deadline, the KPIs tracked as curves, the players' feedback and the agenda of the next meeting.", 'teamfollow', "Coaching, Team follow-up tab: points to work on with status and deadline, weekly follow-up with the players' feedback, KPIs as curves and the agenda"],
        ["Your players' week, in one report", 'The weekly report sums up, player by player, the games, win rate, reviews done, main mistake and goals. It also comes per period and after a tournament, and you copy it as text or send it as a link.', 'report', "Coaching, Weekly report tab: each player's games, win rate, reviews, main mistake and goals for the week"],
      ],
      link: 'Coaching tool for LoL coaches',
    },
    {
      id: 'team',
      path: '/en/lol-team-management',
      title: 'LoL team management: schedule, scrims and stats | Ascend',
      description: "A schedule built on players' availability, scrims, team sessions, team stats and roster follow-up: Ascend to manage your LoL team. Free beta.",
      kicker: 'Teams · management',
      h1: 'Manage your LoL team: schedule, scrims and team stats',
      lead: 'The staff plans the week, the players give their availability, and every scrim leaves a record: the score, the games, the goals and the moments to review.',
      sections: [
        ['A schedule built on availability', 'Every player ticks their availability. The schedule shows the slots where the whole roster is there, and you add a scrim from the slot. Events export as .ics, and the Tournaments tab follows your tournaments. Every scrim or tournament also has its draft link.', 'planning', "Schedule: the week as a calendar, each player's availability and the slots where all five starters are free"],
        ['Team sessions that fill themselves', 'When you play together, Ascend groups the games into a team session: the series score, the session goals, the notes and the moments to review, game by game.', 'teamsessions', 'Team sessions: the session history and the sheet of a scrim won 2-1, with its goals, notes and moments to review'],
        ["The whole team's stats", 'Team stats: win rate per side, objectives taken, team gold at 10, 15, 20 and 25 minutes, heatmaps and a sheet per player. Filter by flex, scrim or tournament.', 'teamstats', "Team stats, Recap tab: win rate per side, objectives taken, the team's average gold per minute and early game activity"],
        ['The roster at a glance', "The staff board shows each player's form, mood, games this week, reviews, main mistake, goal and alerts. Well-being, with the player's consent, and tasks sit in the same space.", 'management', "Management, overview: the staff board with each player's form, mood, games, reviews, main mistake and goal"],
      ],
      link: 'Team management: schedule, scrims and stats',
      champion: ['leona', 1], // Leona, Solar Eclipse (12/12): the one who engages for the team
    },
    {
      id: 'draft',
      path: '/en/lol-draft-scouting-tool',
      title: 'Online LoL drafter, fearless, tied to your scrims | Ascend',
      description: "Online fearless drafter, Draft Sim with answers to every threat, draft log and stats, opponent scouting: your LoL team's draft, start to finish.",
      kicker: 'Teams · draft',
      h1: 'Prepare your drafts, play them online and scout your opponents',
      lead: 'Every scrim has its online draft room, fearless. You come in with your Draft Sim preparation and find the draft again in the Log. Scouting reads the team you are about to face.',
      sections: [
        ['The online draft room', "Every scrim or tournament in the Schedule has its draft link: “Start the draft” opens the room in the web app, and the opposing team drafts from its own link. The format is fearless by default: picks from earlier games can't be played again, and one click bans the same champions again. At the end, your team's draft lead assigns the lanes.", null, ''],
        ['Your preparation, in the draft room', "In Draft Sim › Answers, the coach notes the opponent's threats and the champions of their team that answer them; Compositions keeps the comps the team knows how to play. During the online draft, only your team's draft lead sees this preparation, as help bubbles, with no pop-up. The opposing team never sees it.", 'draftanswers', 'Draft Sim, Answers tab: the known threats, the answers to Azir and the synergies with Orianna'],
        ['Draft Sim, with the pools in front of you', "You prepare your draft plans as a simulation, through the 20 steps of a tournament draft, or as a free draft. Next to it, your five starters' pools and the opposing team's threats.", 'draftsim', 'Coaching, Draft Sim tab, Preparation: the draft plans, the 20-step draft and the opposing team’s threats'],
        ['Scouting the opposing team', 'Light scouting gives each opposing player’s rank and pool, from their masteries, in a few seconds. Full scouting, as an option, reads their games, with the estimated time shown first. You add the players one by one or from a multi-link, and scouting data is deleted after one month.', 'scouting', "Coaching, Scouting tab: the five players of an opposing team, their champions, their stats and their synergy"],
        ['The draft log and draft stats', 'The Log keeps your games’ drafts, series by series, and exports them as PDF, CSV or an .ascdraft file. Draft stats show what opponents ban against you, your most banned champions and the bans per side.', 'draftstats', 'Draft Sim, Stats tab: the champions banned against the team, its most banned champions and the bans per side'],
      ],
      link: 'Drafter, Draft Sim and opponent scouting',
      champion: ['swain', 1], // Swain, Chosen of the Wolf (12/12): the strategist, beside the preparation the room shows
    },
  ],
}

/** The words around the links between pages, and the page's own labels. */
export const PAGE_UI = {
  fr: { more: 'Aussi dans Ascend', faq: 'Questions fréquentes', faqText: "Ascend est-il un cheat ? Est-ce gratuit ? Ça marche sur Mac ? Les réponses sont sur la page d'accueil.", demo: 'Essayer la démo', forWho: 'Pour qui', home: 'Accueil', homeLink: "Toutes les fonctions d'Ascend" },
  en: { more: 'Also in Ascend', faq: 'Questions', faqText: 'Is Ascend a cheat? Is it free? Does it work on Mac? The answers are on the home page.', demo: 'Try the demo', forWho: 'Use cases', home: 'Home', homeLink: 'Everything Ascend does' },
}
