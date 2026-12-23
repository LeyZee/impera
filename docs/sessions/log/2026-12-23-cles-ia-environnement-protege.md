# 2026-12-23 — Clés d'IA de la CI dans un environnement GitHub réservé à main — in progress
Fait : `evals.yml` et `evals-pr.yml` lisent les clés d'IA par l'environnement GitHub `ai-keys`, ouvert à `main` seulement. La passe avant fusion passe en `pull_request_target` (fichier de `main`, commit étiqueté, sans cache pnpm ni jeton git sur le disque). `pnpm check` refuse un job qui lit `secrets.LLM_*` hors de cet environnement (règle 12 de `scripts/check-repo.mjs`).
Reste : l'environnement est créé sur GitHub (branche `main` seule autorisée, relu à l'écran) ; Charles saisit des clés neuves dans l'environnement ; une passe verte de bout en bout ; puis retrait des trois secrets du dépôt et révocation des anciennes clés. Tant que les secrets du dépôt existent, la protection n'est pas effective.
Décisions : une mesure payante passe par un workflow déjà fusionné sur `main`, plus par un workflow poussé sur une branche.
Découvertes : si le dépôt devient privé, l'environnement et sa règle de branche demandent GitHub Pro.
Candidats à suppression : aucun.
Vérifié : `pnpm check` ; la règle 12 rend rouge un job qui lit une clé sans l'environnement.
Suite du 23/12 au soir : la première passe a échoué au démarrage, GitHub refusant par défaut `pull_request_target` sur un dépôt public. Plutôt que d'assouplir ce réglage, `evals-pr.yml` se lance à la main sur `main` avec le numéro de la PR et son dernier commit ; l'étiquette `evals-avant-fusion` ne sert plus.
