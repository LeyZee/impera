# 2026-12-18 — Le commit de l'image dans /health — done
Fait : `/health` de l'API répond `{ status: 'ok', commit }`, où `commit` est le SHA du build (`SOURCE_COMMIT` de Coolify) ou `null` quand il manque ; rien d'autre de la configuration n'y paraît. `SOURCE_COMMIT` entre dans `config.ts` (Zod : hexadécimal minuscule de 7 à 40 caractères, toute autre valeur, vide compris, comptée comme absente sans bloquer le démarrage, puisqu'elle ne sert qu'à étiqueter le build), dans `.env.example`, et `docker-compose.prod.yml` le passe à `api` et `worker` (`${SOURCE_COMMIT:-}`), à côté de `RELEASE` qui le portait déjà. Aucun changement du Dockerfile : la variable arrive à l'exécution par le compose, pas par un argument de build. Docs : `operations.md` § Santé, `deploy.md` § 1.2 étape 3 (la case « Include Source Commit in Build ») et § 2 (lire `/health` depuis le terminal de `api`).
Pas fait : rien. La réponse de `/health` n'a pas de schéma dans `packages/contracts` (aucune réponse de `/health` ni de `/ready` n'y est typée) ; aucun écran du dashboard ne la lit.
Décisions : une variable à part plutôt que `RELEASE` relu : `RELEASE` vaut `unknown` ou `dev` sans commit et sert d'étiquette Sentry, `SOURCE_COMMIT` est validé comme un SHA.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : pnpm check ✓, tests unitaires de `apps/api` ✓ (6 565 tests, dont les 80 de `server.test.ts`).
