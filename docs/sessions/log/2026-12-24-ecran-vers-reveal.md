# 2026-12-24 — « Vers Reveal » : nos scripts créés dans Reveal d'un clic — terminé
Fait : table des créations (0348), routes et tâche de reprise ; créer, vérifier, activer, remplacer, annuler, retirer, sans jamais créer deux fois ; import branché sur le réassemblage ; écran « Vers Reveal » (maquette v3 validée par Charles), recopie à la main gardée en secours ; liste des scripts, Aperçu, « À toi » et guide accordés.
Après relecture Sécurité et Design : interrupteur `REVEAL_SCRIPT_CREATION` éteint par défaut, retrait refusé qui s'espace et se dit, ancienne version jamais à effacer ni perdue de vue.
Pas fait : premier script dans le vrai Reveal, seulement sur un mot écrit de Charles : allumer l'interrupteur, avec une clé qui a le droit « Création de scripts ». GIF et codes promo dans une étape (forme du GIF non documentée). Lecture des conversations par la clé.
Décisions : ADR 0161 §§ 9 à 13, acceptés (carte « OK maquette »).
Découvertes : Reveal refuse une étape payante sous son prix plancher ou avec trop de médias ; l'écran nomme l'étape refusée, l'éditeur ne le dit pas encore avant.
Candidats à suppression : la recopie à la main et la reconnaissance, quand la création aura fait ses preuves.
Vérifié : tests unitaires, d'intégration sur FakeReveal et `pnpm check` ✓.
