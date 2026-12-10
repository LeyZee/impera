# 2026-12-06 — « À faire » dit quand la session de Lyah expire — robustesse
Fait : `GET /v1/settings/ai-sessions` (propriétaire seul) rend, pour chaque compte de l'IA qui tient une session, son état, l'expiration lue dans le jeton et `endsSoon` (même notion de fraîcheur que la « Sync », `sessionEndsSoon` dans `session-life.ts`). « À faire » du Dashboard en fait une ligne par compte : rouge « Session Reveal de Lyah pour X : expirée », ambre « … expire dans N h », vers « Reconnecter Reveal » (`/aide/reveal`). Tests : `session-life.test.ts`, `todo.test.ts`, `connectors.integration.test.ts` (propriétaire lit, chatteur 403, jamais la session).
Pas fait : un compte jamais synchronisé (`none`) n'a pas de ligne ; le rappel push existant reste la voie de nuit.
Décisions : aucune nouvelle (constat de l'audit métier du 06/12).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : `pnpm check` vert, `pnpm test` vert (après mise à jour du compte de lectures de `TodoCard.test.tsx`), `connectors.integration.test.ts` vert (18 tests).
