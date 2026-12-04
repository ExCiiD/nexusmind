# Test sur ton vrai client LoL : « Lancer le replay » et « Garder en vidéo » (mis à jour le 05/12/2026)

Les deux fonctions sont activées dans le code de la beta.37 (`src/lib/featureFlags.ts`, 05/12), qui ne sort qu'après ce
test. Tu testes donc avec la version du code source. Ce test est **une seule séquence**, du début à la fin, en une séance d'environ 45 minutes (l'étape 11 vérifie aussi le peak de saison de l'annonce LFT).
Ascend ne désactive jamais Vanguard et ne copie jamais le dossier du jeu : il demande seulement au client LoL de lire un
replay, comme le bouton « Regarder » de ton historique.

## Avant de commencer

1. **Ferme Ascend complètement** (icône de la barre des tâches → Quitter).
2. **Prépare 4 fichiers .rofl :**
   - **A** : un replay **court**, du patch actuel, déjà dans `Documents\League of Legends\Replays` : une partie
     qu'Ascend n'a **pas** enregistrée (sinon elle est déjà « en vidéo » et l'étape 7 ne la propose pas). Télécharge-la
     depuis l'historique du client si besoin ;
   - **B** : un replay du patch actuel, rangé **ailleurs** (Bureau ou Téléchargements) : celui d'une partie qui n'est
     pas la tienne, pour les Replays extérieurs ;
   - **C** : un second replay court du patch actuel, dans le dossier Replays (pour la pause pendant une file) ;
   - **D** : un replay d'un **ancien patch** (n'importe lequel, s'il t'en reste un).
3. **Le client LoL est ouvert et connecté**, et tu n'es ni en partie ni en file.
4. **Lance Ascend depuis PowerShell**, avec la version du code source :

   ```powershell
   cd D:\DEV\NexusMind\NexusMind; npm run dev
   ```

5. **Les journaux** sont dans `%APPDATA%\nexusmind\logs\` : `replay.log` (chaque étape) et `recording.log` (l'enregistreur).
   Pour voir les dernières lignes :

   ```powershell
   Get-Content "$env:APPDATA\nexusmind\logs\replay.log" -Tail 40
   ```

**En cas d'échec à une étape :** note son numéro et ce que tu as vu à l'écran, puis continue la séquence si tu peux. À la
fin, envoie au Chief les numéros en échec et les lignes de `replay.log` de l'heure du test, plus celles de
`recording.log` pour les étapes 7 à 9.

## La séquence

1. **Démarrage.**
   - Attendu : `replay.log` contient `features: replay-launch on, replay-keep on`.

2. **Lancer un replay déjà dans le dossier (A), depuis Stats collectives.**
   - Fais : Stats collectives → « Parties importées » → importe A s'il n'y est pas → clique sur ▶ (« Lancer le replay dans
     LoL »).
   - Attendu : le lecteur de replay de LoL s'ouvre sur cette partie.
   - Journal : `case (a), already in the Replays folder`, `LCU watch → ok`, puis `detector: replay window answers … not a game`.
   - Aucune session ni partie n'est créée dans Ascend.
   - Ferme le replay : `detector: replay window closed`.

3. **Lancer un replay rangé ailleurs (B), depuis Replays extérieurs.**
   - Fais : Analyse → Replays extérieurs → importe B → dans la fiche de la série, clique sur « Replay ».
   - Attendu : B est copié dans le dossier Replays (`case (b) …`, `copied into the Replays folder`) et le replay s'ouvre.
   - Ferme le replay.

4. **Le mauvais fichier est refusé.**
   - Fais : déplace B ailleurs, puis clique à nouveau sur « Replay ». Une boîte de dialogue demande le fichier : choisis
     **C** (un autre match).
   - Attendu : « Ce fichier n'est pas cette partie » (`mismatch`), et C n'est pas copié une seconde fois. Annule.

5. **Un ancien patch est refusé (D).**
   - Fais : importe D dans Replays extérieurs, puis clique sur « Replay ».
   - Attendu : « Replay d'un ancien patch : le client LoL ne peut plus le lire » (`old-patch (replay …, client …)`). Le
     client ne lance rien.

6. **Refus pendant une file.**
   - Fais : lance une file normale dans le client, puis clique sur ▶ ou « Replay » dans Ascend.
   - Attendu : « Le client LoL est en partie ou en file » (`client in-game`). Annule la file dans le client.

7. **« Garder en vidéo » : un replay de bout en bout (A).**
   - Fais : Enregistrements → bannière « … replays du [patch] ne sont pas encore gardés en vidéo » → « Choisir les
     replays » → coche **seulement A** →
     « Lancer l'enregistrement (1) ». Puis ne touche plus à rien.
   - Attendu, dans l'ordre :
     - **Début.** Le replay s'ouvre (`keep …: start`, `LCU watch → ok`), puis `replay window answers after … s` et
       `recording …`. La bannière dit « Enregistrement des replays en cours : 1 sur 1 ».
     - **Fin.** Quelques secondes après la fin de la partie : `stop (stop-done)`, `video … s`, puis `kept as recording …`.
     - **Fermeture.** Note si le client ferme le replay **tout seul**. Sinon, l'écran dit « Ferme le replay pour passer au
       suivant » : ferme-le.
     - **La vidéo.** Ouvre la vidéo de A (dans ton Historique) : elle montre **le replay**, pas ton bureau. Le son du jeu y
       est, **ton micro n'y est pas**. Les marqueurs (kills, objectifs) tombent aux bons moments.

8. **Pause quand une file démarre (C).**
   - Fais : « Choisir les replays » → coche C → « Lancer l'enregistrement (1) ». Pendant l'enregistrement, lance une file
     dans le client.
   - Attendu : en 10 s au plus, l'enregistrement s'arrête (`client phase Matchmaking during the recording, stopped`) et
     C repasse « En attente du client ». Annule ta file : C reprend tout seul environ une minute après, **depuis le
     début** (ferme d'abord la fenêtre du replay si elle est restée ouverte).

9. **Pause, Reprendre, puis Annuler la file.**
   - Fais : pendant l'enregistrement de C, clique sur « Pause ». Puis « Reprendre ». Puis, quand C a recommencé,
     « Annuler la file ».
   - Attendu : `keep: paused` (« File en pause : à la reprise, ce replay repart de son début »), `keep: resumed` et C
     relancé depuis le début, puis `keep: canceled`. Aucune vidéo partielle de C n'est gardée.

10. **Mettre les .rofl déjà gardés à la Corbeille.**
    - Fais : dans l'écran « Garder en vidéo », bloc « Les .rofl du … » → « Mettre à la corbeille », puis confirme.
    - Attendu : `… replay(s) moved to the Recycle Bin`. **A** est dans la Corbeille de Windows (récupérable). **C** (pas
      gardé) reste dans le dossier Replays. **B**, fichier d'une série extérieure, ne bouge jamais.

11. **Peak de la saison (annonce LFT).**
    - Fais : client LoL connecté sur **ton** compte, ouvre l'annonce LFT (Espace d'équipe → LFT) et clique sur ton rang.
    - Attendu : l'option « Peak » montre ton peak avec « · saison » (sans LP), ou « Peak connu depuis le JJ/MM » si
      les rangs lus par Ascend sont plus hauts.
    - **Compare** avec ton profil du client LoL (onglet Classement / Ranked) : le peak d'Ascend doit être le même
      rang et la même division que le plus haut rang affiché par le client pour cette saison.
    - **Note** si le client parle de **saison** ou de **split** pour ce plus haut rang (par exemple « Plus haut rang du
      split 3 »). Si c'est le split, Ascend montrera le peak du split en cours, pas de toute la saison : dis-le au
      Chief.
    - Connecte le client sur un autre compte (s'il t'en reste un) : Ascend ne garde pas son peak.

12. **Fin.**
    - Juste après un replay, lance une vraie partie (ou une file jusqu'à la sélection des champions) avec Ascend ouvert :
      la partie est détectée et enregistrée comme d'habitude. Si un replay était encore marqué, `replay.log` dit `real
      game phase while a replay was marked, the mark is cleared`.
    - Ferme ensuite Ascend et rouvre la version installée normalement.

## Ce que ce test doit trancher

- **L'API Live Client répond-elle pendant un replay ?** Étapes 2 et 7, ligne `replay window answers`. Sans elle,
  l'enregistrement ne démarre pas (`no-start`).
- **La capture prend-elle la fenêtre du replay ?** Étape 7, la vidéo.
- **Le client ferme-t-il le replay seul à la fin ?** Étape 7. S'il ne le fait pas, chaque replay de la file attend que
  tu le fermes : c'est le comportement prévu, à confirmer comme acceptable.
