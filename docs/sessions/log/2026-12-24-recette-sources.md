# 2026-12-24 — Recette : Diffusion › Sources

- **Fait** : écran de #1401 rejoué dans la démo, vide puis avec des liens et des visites inventés (ordinateur et téléphone). Minimum, boost, place dans Discover, heures, tableau et page d'un réseau essayés et relus. Le manager n'y a pas accès, comme prévu. Trois défauts corrigés.
  - Les chiffres du haut montraient des décimales pendant qu'ils montaient (« 119,999 »).
  - « Deviennent fans » pouvait être plus petit que la somme de ses liens quand il manquait un jour au compte de la plateforme. Le total n'est plus jamais en dessous (`fan-sources/domain/sources.ts`).
  - Un montant de boost illisible grisait « Noter » sans le dire.
- **Tests** : domaine (`sources.test.ts`) et écran (`SourcesView.test.tsx`) ; les décimales, vues à l'écran.
- **Pas testé** : les vrais liens de suivi de la plateforme et le vrai service de liens.
- **Découvertes** : aucune.
