/**
 * « Essaie la démo » section (docs/contracts/site-demo.md § 6), both languages side by side so neither can drift.
 * The demo is the real app on fictional data: every sentence says so, nothing claims more.
 */
export const demoCopy = {
  fr: {
    id: 'demo',
    title: 'Essaie la démo',
    lead: "L'app complète, sur un joueur et une équipe fictifs. Ouvre une partie revue, le Labo d'erreurs, ton plan ou le Lobby d'équipe. Rien n'est envoyé, rien n'est gardé.",
    label: 'Démo · données fictives',
    tries: [
      ['Tableau de bord', 'la dernière partie, ses moments et leur coût en or'],
      ["Labo d'erreurs", 'les erreurs qui coûtent le plus, et quand elles arrivent'],
      ['Lecteur', 'la timeline annotée, les notes et les clips'],
      ["Lobby d'équipe et essais", 'le roster, les subs, les joueurs à l’essai'],
    ],
    launch: 'Lancer la démo',
    full: 'Ouvrir en plein écran',
    close: 'Fermer la démo',
    note: "La vidéo des parties n'est pas incluse. La démo est faite pour un écran d'ordinateur.",
    frameTitle: "Démo d'Ascend, données fictives",
  },
  en: {
    id: 'demo',
    title: 'Try the demo',
    lead: 'The whole app, on a made-up player and team. Open a reviewed game, the Mistake Lab, your plan or the team Lobby. Nothing is sent, nothing is kept.',
    label: 'Demo · sample data',
    tries: [
      ['Dashboard', 'the last game, its moments and what they cost in gold'],
      ['Mistake Lab', 'the costliest mistakes, and when they happen'],
      ['Player', 'the annotated timeline, the notes and the clips'],
      ['Team Lobby and tryouts', 'the roster, the subs, the players on trial'],
    ],
    launch: 'Launch the demo',
    full: 'Open full screen',
    close: 'Close the demo',
    note: 'Game videos are not included. The demo is made for a computer screen.',
    frameTitle: 'Ascend demo, sample data',
  },
}
