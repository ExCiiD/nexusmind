# Résumé local des transcriptions (LLM sur le PC du joueur) — EN ATTENTE

**Statut : en attente (02/12/2026).** Décision utilisateur relayée par le Chief : sujet mis de côté jusqu'après la
bêta. Les modèles locaux n'atteignent pas la qualité d'un LLM cloud, et l'utilisateur ne veut pas en payer un pour
l'instant. Rien n'a été installé, aucun code n'a été écrit, aucun modèle n'a été téléchargé.

## Ce qui était demandé

Une action « Résumer » sur une transcription (réunion, review vocale). Le résumé est structuré en français :
- Draft & plan de jeu ;
- Objectifs ;
- Teamfights ;
- Erreurs relevées ;
- Points à travailler ;
- Conclusion.

Chaque point cite le temps de jeu quand il est connu. Le modèle reçoit le contexte de la game : champions, objectifs
pris ou perdus avec leurs temps, morts, erreurs taguées par le moteur, noms du roster. Contraintes : sur le PC du
joueur, zéro token, jamais pendant une partie, téléchargement au premier usage avec la taille, et repli « résumé
indisponible sur ce PC » sur les PC trop faibles.

## Ce qui a été relevé avant l'arrêt

**Matériel du PC de dev :**
- Ryzen 7 5700X (16 threads), 32 Go de RAM ;
- AMD Radeon RX 6950 XT (16 Go de VRAM), driver 32.0.21045.29003.

**Déjà présent sur ce PC, aucun téléchargement fait :**
- Ollama 0.40.16, avec les modèles `qwen3.5:9b` (6,1 Go), `gpt-oss:20b` (12,8 Go), `local-fast` (6,1 Go) et
  `local-coder` (12,8 Go).
- Ollama n'est pas embarquable chez les joueurs. Il n'aurait servi qu'à mesurer la qualité et la vitesse sur GPU.

**Dans l'app :**
- `@huggingface/transformers` 4.3.2 (ONNX Runtime, CPU) est déjà une dépendance, utilisée pour Whisper. C'est la
  seule voie sans nouvelle dépendance.
- Elle limite toutefois aux petits modèles exportés en ONNX (1 à 4 milliards de paramètres), sur CPU.

**Briques réutilisables pour la reprise :**
- le suivi des tâches en cours (`electron/main/busyWork.ts`) ;
- l'attente de fin de partie (`setTranscriptionGameCheck` dans `electron/main/transcription.ts`) ;
- le téléchargement au premier usage avec progression : même schéma que Whisper (`progress_callback`, événement
  `transcription:progress`).

## Pistes pour la reprise (non mesurées)

**Moteurs d'exécution :**
- `node-llama-cpp` (GGUF, GPU via Vulkan, CUDA ou Metal) : le plus rapide sur GPU. C'est une dépendance native, qui
  exige l'accord de l'utilisateur et une revue supply-chain de Cyber. Package et version exacts à figer à la reprise.
- transformers.js/ONNX : déjà présent, mais CPU seulement, donc limité aux petits modèles.

**Licences à vérifier modèle par modèle :**
- Qwen2.5 3B est sous licence de recherche (non commerciale) ; les autres tailles de Qwen2.5 et Qwen3 sont sous
  Apache 2.0.
- Mistral 7B : Apache 2.0.
- Phi : MIT.
- Llama 3.2 : licence communautaire.
- Gemma : conditions Gemma.

**Pour éviter les faits inventés :** les temps cités dans le résumé doivent correspondre aux événements fournis au
modèle. Tout point qui cite un temps absent du contexte est retiré automatiquement après génération.

**Mesures à faire :** taille, RAM et VRAM, vitesse en CPU seul, sur un GPU moyen et sur la RX 6950 XT, et qualité en
français sur les vraies transcriptions, dont celle de la G1 du scrim une fois retranscrite.
