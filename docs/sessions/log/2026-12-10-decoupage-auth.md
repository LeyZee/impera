# 2026-12-10 — Découpage du fichier d'authentification (grande recette, L09) — review
Fait : `apps/api/src/auth.ts` (1 971 lignes) découpé en trois sans changer une ligne de code : `auth-errors.ts` (les refus, `DomainError`, et la lecture des codes d'erreur de Better Auth), `auth-routes.ts` (`createAuthRoutes` : `/v1/auth/*`, `/v1/me…`, second facteur, clés d'accès, réauthentification), `auth.ts` (réglage de Better Auth, session, rôles, identité, `meOf`). `auth.ts` ré-exporte les refus qu'il exportait ; `composition-root.ts` prend `createAuthRoutes` dans `auth-routes.ts` (pas d'import circulaire).
Pas fait : rien d'autre ; les gros fichiers suivants (panneau de l'extension, paie du web…) une PR chacun.
Décisions : go de Charles du 06/12 (gros fichiers, comportement identique prouvé par les tests).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : comparaison triée des lignes avant/après (seuls imports, `export` et en-têtes diffèrent) ; tsc api ; eslint ; knip ; intégration auth, auth-limits, authentication-sweep, me-preferences, passkeys, second-factor, session-database-outage, session-lifetime (60 tests, Postgres local).
