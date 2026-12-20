# 2026-12-20 — Seuils de méthode sortis du code, en réglages par créatrice — agent

Décisions : Charles garde ses valeurs. Elles passent en réglages que Bilan saisit en base, ce qui fait suivre au code la règle 8 bis (relevé de l'audit de cohérence, relancé les 03/12, 10/12 et 20/12). Un réglage absent éteint la règle concernée : on ne remet jamais une valeur dans le code.

Fait :
- Trois réglages par créatrice dans `CreatorSettings` (contracts) :
  - `timeWasterDormant` : multiple de scripts refusés, nombre de signes et fenêtre en jours. Sans lui, personne n'est « endormi ».
  - `freeSexting` : scripts achetés, chance en pourcentage, sessions et jours avant que l'avantage tombe. Sans lui, aucune session sans vente (`off`).
  - `proofRefusal` : demandes de preuve. Sans lui, ses demandes ne décident jamais de son classement.
- Ces réglages sont rangés hors de la règle de time waster, pour que l'enregistrement de son écran ne les efface pas. Ils sont lus avec les autres règles de l'agent (`agentRulesOf`) et passés au job de réponse, aux relances et au composeur.
- Constantes retirées : `DORMANT_SCRIPTS_FACTOR`, `DORMANT_MIN_SIGNS`, `TIRESOME_WINDOW_DAYS` (attention.ts), `FREE_SEXTING_MIN_SCRIPTS_BOUGHT`, `FREE_SEXTING_CHANCE`, `FREE_SEXTING_LAPSE_SESSIONS`, `FREE_SEXTING_LAPSE_MS` (free-sexting.ts), `PROOF_ASKS_BEFORE_REFUSAL` (standing.ts).
- ADR 0098 et 0135 : valeurs retirées du texte et avenant du 20/12.
- Tests sur des valeurs inventées, plus un cas « sans réglage, éteint » pour chaque règle.

Pas fait : aucun écran pour saisir ces réglages. Bilan les saisit en base ; un écran passerait par Design.

Découvertes : d'autres nombres de méthode restent en dur. Dans time-waster.ts (conversations) : `REPEATS` (2) et `PROMISE_KEPT_WITHIN_MS` (48 h). Ailleurs : les seuils de work-tease.ts, relevés le 27/11. L'audit ne les citait pas.

Candidats à suppression : aucun.

Vérifié : `vitest run src/modules/agent src/modules/conversations` (3 127), `tsc --noEmit` de l'API ; `pnpm check` et `pnpm test` au pre-push.
