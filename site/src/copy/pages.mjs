/**
 * The four search-intent pages (12/12, DECISIONS « 4 pages dédiées FR et EN », docs/notes/SEO_SITE.md § 5.2), FR and EN.
 * Same keys and list lengths in both languages (build.mjs checks it).
 *
 * Rules: every feature named here is in the published app and shown by the demo build (site/public/demo); nothing that
 * is still being developed (trial comparison, player evaluation) and nothing not yet confirmed online (the online draft
 * room, Draft Sim « Réponses »). No rank, no win rate promise, no user count, no review. Tu in French; LoL jargon in English.
 *
 * Each page: `id` (shared by both languages), `path`, `title` (about 60 characters), `description` (160 at most), `kicker`,
 * `h1`, `lead`, `sections` ([h2, text, image name or null, image alt]), `link` (the words other pages use to link here).
 * Images: site/public/media/pages (node .harness/_seomedia1212.cjs) or, prefixed `v3:`, the home page's media/v3.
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
        ['Chaque partie enregistrée, sans y penser', "Lance League of Legends : ta session s'ouvre toute seule et chaque partie est enregistrée, sans bouton à cliquer. Ascend filme la fenêtre du jeu comme OBS ou Discord et ne modifie rien dans le client.", 'v3:session', "Une session active dans Ascend : l'objectif de la session, les parties jouées et le bilan des deux dernières"],
        ['Une review en quelques minutes', "Juste après la partie, la micro-review te montre les trois moments qui t'ont coûté le plus d'or. Pour chacun, tu choisis la cause, ou « pas une erreur ». Si tu as un coach, il voit la même review et y laisse son verdict.", 'v3:review', 'La micro-review dans Ascend : trois moments à qualifier, le verdict du coach et les causes proposées'],
        ['Tes erreurs qui reviennent, chiffrées', "Chaque review nourrit ton Labo d'erreurs : les erreurs qui reviennent, leur coût moyen en or et leur évolution. Tes statistiques montrent aussi quand tu joues le mieux et à partir de quelle partie d'une séance ton niveau baisse.", 'v3:mistakes', "Le Labo d'erreurs : les erreurs classées par fréquence, leur coût moyen en or et leur évolution"],
        ['Un plan de progression avec une échéance', "Ton bilan se fait en six étapes guidées : les LP gagnés ou perdus, ce qui les a fait bouger, ce qui ne dépendait pas de toi, puis tes points à travailler. Ascend en tire un objectif pour tes sessions, affiché avant chaque partie.", 'v3:bilan', 'Mon bilan dans Ascend : la rétrospection, avec les LP depuis le dernier bilan et trois colonnes de notes'],
      ],
      link: 'Review de parties et suivi de progression',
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
        ['Les reviews de tes joueurs, avec ton verdict', "Quand un joueur fait sa micro-review, tu vois les mêmes moments et tu laisses ton verdict. Tu peux aussi ajouter tes objectifs à son plan de progression.", 'v3:review', 'La micro-review dans Ascend : trois moments à qualifier, le verdict du coach et les causes proposées'],
        ['Le Champion Pool de chaque joueur', 'Pour chaque titulaire, le pool est rangé en main, comfort, flex, new et learning, avec le nombre de parties, le winrate et le KDA de chaque champion, mis à jour depuis les parties Riot.', 'pool', 'Coaching, onglet Champion Pool : les cinq titulaires, puis le pool du top rangé en main, comfort, flex, new et learning'],
        ["Un suivi d'équipe semaine après semaine", "Dans Coaching › Suivi équipe : les points à travailler et leur échéance, les KPI suivis en courbes, l'avis des joueurs et l'ordre du jour de la prochaine séance.", 'v3:teamfollow', "Coaching, onglet Suivi équipe : points à travailler avec statut et échéance, suivi hebdo avec l'avis des joueurs, KPI suivis en courbes et ordre du jour"],
        ['Le rapport de la semaine, prêt à partager', "Le rapport hebdo résume, joueur par joueur, les parties, le winrate, les reviews faites, l'erreur principale et les objectifs. Il existe aussi par période et après un tournoi, et se copie en texte ou s'envoie par lien.", 'report', 'Coaching, onglet Rapport hebdo : parties, winrate, reviews, erreur principale et objectifs de chaque joueur sur la semaine'],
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
        ['Un planning qui part des dispos', "Chaque joueur coche ses dispos. Le planning montre les créneaux où tout le roster est là, et tu y poses un scrim depuis le créneau. Les événements s'exportent en .ics, et l'onglet Tournois suit vos tournois.", 'planning', 'Planning : la semaine en calendrier, les dispos de chaque joueur et les créneaux où les cinq titulaires sont disponibles'],
        ["Des sessions d'équipe qui se remplissent seules", "Quand vous jouez ensemble, Ascend range les parties dans une session d'équipe : le score de la série, les objectifs de la session, les notes et les moments à revoir, partie par partie.", 'teamsessions', "Sessions d'équipe : l'historique des sessions et la fiche d'un scrim gagné 2-1, avec ses objectifs, ses notes et ses moments à revoir"],
        ["Les stats de toute l'équipe", "Stats collectives : le winrate par side, les objectifs pris, l'or de l'équipe à 10, 15, 20 et 25 minutes, des heatmaps et une fiche par joueur. Tu filtres par flex, scrim ou tournoi.", 'teamstats', "Stats collectives, onglet Récap : winrate par side, objectifs pris, or moyen de l'équipe par minute et activité en early game"],
        ["Le roster d'un coup d'œil", "Le tableau du staff montre, pour chaque joueur, sa forme, son humeur, ses parties de la semaine, ses reviews, son erreur dominante, son objectif et les alertes. Le bien-être, avec le consentement du joueur, et les tâches sont dans le même espace.", 'management', "Management, vue d'ensemble : le tableau du staff avec la forme, l'humeur, les parties, les reviews, l'erreur dominante et l'objectif de chaque joueur"],
      ],
      link: "Gestion d'équipe : planning, scrims et stats",
    },
    {
      id: 'draft',
      path: '/draft-scouting-lol',
      title: 'Outil de draft et de scouting LoL pour équipes | Ascend',
      description: "Prépare tes drafts avec Draft Sim et les pools de tes joueurs, garde le journal des drafts de tes parties et scoute l'équipe adverse. Pour les équipes LoL.",
      kicker: 'Équipes · draft',
      h1: 'Prépare tes drafts et scoute tes adversaires sur LoL',
      lead: "Draft Sim met les pools de ton roster à côté de la draft, le Journal garde les drafts de vos parties, et le scouting lit les parties de l'équipe que tu vas affronter.",
      sections: [
        ['Draft Sim, avec les pools sous les yeux', "Tu joues la draft dans les 20 étapes d'une draft de tournoi, côté bleu ou rouge. À côté, les pools de tes cinq titulaires avec leur winrate sur chaque champion, et ceux de l'adversaire. Tu sauvegardes et dupliques tes préparations.", 'draftsim', 'Coaching, onglet Draft Sim : la draft en 20 étapes au centre, les pools des cinq titulaires à droite'],
        ["Le scouting de l'équipe adverse", "Ajoute les joueurs adverses un par un ou depuis un multi-link : Ascend lit leurs parties et montre le pool de chaque joueur, ses stats, et les joueurs qui jouent souvent ensemble. Les données de scouting sont supprimées au bout d'un mois.", 'scouting', "Coaching, onglet Scouting : les cinq joueurs d'une équipe adverse, leurs champions, leurs stats et leur synergie"],
        ['Le Journal des drafts', "Le Journal range les drafts des parties de tes sessions d'équipe : tu retrouves ce que vous avez joué, contre qui, et ce qui a marché.", null, ''],
      ],
      link: 'Draft Sim et scouting des adversaires',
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
        ['Every game recorded, without thinking about it', 'Launch League of Legends: your session opens on its own and every game is recorded, with no button to click. Ascend records the game window the way OBS or Discord do and changes nothing in the client.', 'v3:session', 'An active session in Ascend: the session goal, the games played and the summary of the last two'],
        ['A review in a few minutes', 'Right after the game, the micro-review shows you the three moments that cost you the most gold. For each one, you pick the cause, or “not a mistake”. If you have a coach, they see the same review and leave their verdict.', 'v3:review', "The micro-review in Ascend: three moments to label, the coach's verdict and the suggested causes"],
        ['Your recurring mistakes, in numbers', 'Every review feeds your Mistake Lab: the mistakes that come back, their average gold cost and how they change. Your stats also show when you play best and from which game of a session your level drops.', 'v3:mistakes', 'The Mistake Lab: mistakes ranked by frequency, their average gold cost and their trend'],
        ['A progression plan with a deadline', 'Your review of the period takes six guided steps: the LP won or lost, what moved them, what was out of your hands, then what to work on. Ascend turns it into a goal for your sessions, shown before every game.', 'v3:bilan', 'My review in Ascend: the retrospective, with the LP since the last one and three columns of notes'],
      ],
      link: 'Game review and progress tracking',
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
        ["Your players' reviews, with your verdict", 'When a player does their micro-review, you see the same moments and leave your verdict. You can also add your own goals to their progression plan.', 'v3:review', "The micro-review in Ascend: three moments to label, the coach's verdict and the suggested causes"],
        ["Every player's champion pool", "For every starter, the pool is sorted into main, comfort, flex, new and learning, with each champion's games, win rate and KDA, updated from their Riot games.", 'pool', 'Coaching, Champion Pool tab: the five starters, then the top laner’s pool sorted into main, comfort, flex, new and learning'],
        ['A team follow-up, week after week', "In Coaching › Team follow-up: the points to work on and their deadline, the KPIs tracked as curves, the players' feedback and the agenda of the next meeting.", 'v3:teamfollow', "Coaching, Team follow-up tab: points to work on with status and deadline, weekly follow-up with the players' feedback, KPIs as curves and the agenda"],
        ["The week's report, ready to share", 'The weekly report sums up, player by player, the games, win rate, reviews done, main mistake and goals. It also comes per period and after a tournament, and you copy it as text or send it as a link.', 'report', "Coaching, Weekly report tab: each player's games, win rate, reviews, main mistake and goals for the week"],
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
        ['A schedule built on availability', 'Every player ticks their availability. The schedule shows the slots where the whole roster is there, and you add a scrim from the slot. Events export as .ics, and the Tournaments tab follows your tournaments.', 'planning', "Schedule: the week as a calendar, each player's availability and the slots where all five starters are free"],
        ['Team sessions that fill themselves', 'When you play together, Ascend groups the games into a team session: the series score, the session goals, the notes and the moments to review, game by game.', 'teamsessions', 'Team sessions: the session history and the sheet of a scrim won 2-1, with its goals, notes and moments to review'],
        ["The whole team's stats", 'Team stats: win rate per side, objectives taken, team gold at 10, 15, 20 and 25 minutes, heatmaps and a sheet per player. Filter by flex, scrim or tournament.', 'teamstats', "Team stats, Recap tab: win rate per side, objectives taken, the team's average gold per minute and early game activity"],
        ['The roster at a glance', "The staff board shows each player's form, mood, games this week, reviews, main mistake, goal and alerts. Well-being, with the player's consent, and tasks sit in the same space.", 'management', "Management, overview: the staff board with each player's form, mood, games, reviews, main mistake and goal"],
      ],
      link: 'Team management: schedule, scrims and stats',
    },
    {
      id: 'draft',
      path: '/en/lol-draft-scouting-tool',
      title: 'LoL draft and scouting tool for teams | Ascend',
      description: "Prepare your drafts with Draft Sim and your players' pools, keep a log of your games' drafts and scout the opposing team. For LoL teams.",
      kicker: 'Teams · draft',
      h1: 'Prepare your drafts and scout your opponents in LoL',
      lead: "Draft Sim puts your roster's pools next to the draft, the Log keeps your games' drafts, and scouting reads the games of the team you are about to face.",
      sections: [
        ['Draft Sim, with the pools in front of you', "You play the draft through the 20 steps of a tournament draft, on blue or red side. Next to it, your five starters' pools with their win rate on each champion, and the opponent's. You save and duplicate your preparations.", 'draftsim', 'Coaching, Draft Sim tab: the 20-step draft in the middle, the five starters’ pools on the right'],
        ['Scouting the opposing team', 'Add the opposing players one by one or from a multi-link: Ascend reads their games and shows each player’s pool, their stats, and the players who often play together. Scouting data is deleted after one month.', 'scouting', "Coaching, Scouting tab: the five players of an opposing team, their champions, their stats and their synergy"],
        ['The draft log', 'The Log keeps the drafts of your team sessions’ games: you find what you played, against whom, and what worked.', null, ''],
      ],
      link: 'Draft Sim and opponent scouting',
    },
  ],
}

/** The words around the links between pages, and the page's own labels. */
export const PAGE_UI = {
  fr: { more: 'Aussi dans Ascend', faq: 'Questions fréquentes', faqText: "Ascend est-il un cheat ? Est-ce gratuit ? Ça marche sur Mac ? Les réponses sont sur la page d'accueil.", demo: 'Essayer la démo', forWho: 'Pour qui', home: 'Accueil', homeLink: "Toutes les fonctions d'Ascend" },
  en: { more: 'Also in Ascend', faq: 'Questions', faqText: 'Is Ascend a cheat? Is it free? Does it work on Mac? The answers are on the home page.', demo: 'Try the demo', forWho: 'Use cases', home: 'Home', homeLink: 'Everything Ascend does' },
}
