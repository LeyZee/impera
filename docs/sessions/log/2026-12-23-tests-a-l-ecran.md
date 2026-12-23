# 2026-12-23 — Tests triés, écrans ouverts dans un vrai navigateur — done
Fait : tests de bout en bout du tableau de bord dans un vrai Chrome, sur la vraie API, une base réelle et le worker (`apps/api/src/__tests__/e2e/`) : chaque écran des quatre rôles sur PC et téléphone (`screens`), et six gestes du quotidien (`shift-on-screen`) : connexion à deux étapes, prise de poste puis brouillon retouché et envoyé une fois, brouillon refusé, Lyah coupée avec un fan, rapport de shift envoyé puis validé, tâche de la modèle. Six gestes rares joués par HTTP (`rare-gestures.integration.test.ts`). Fonctions que seuls leurs tests appelaient encore, retirées avec eux ; `rename-impera.mjs` et les deux tests de nom de paquet, retirés. `docs/conventions/testing.md` à jour.
Pas fait : l'extension n'est pas ouverte dans un navigateur. Restent sans passage par leur adresse, avec leurs cas d'usage testés à part : contestation d'une remarque et bilan de période du chatteur, étiquettes d'expéditeur, points d'un échantillon, robots Telegram, une partie du playground.
Décisions : `playwright-core` seul (aucun navigateur téléchargé), avec le Chrome de la machine ou de la CI ; `pnpm test:e2e` construit le web avant.
Découvertes :
- « À refaire » sur un seul média d'un dépôt (COF-02) : l'API et `redoDropFile` existent, aucun écran ne l'appelle ; seul le dépôt entier peut être refusé.
- Les remarques d'un shift (`ShiftRemarkSource`, ADR 0170) n'ont pas de source branchée : « Mon bilan » d'un shift est toujours vide.
- La jauge « complétion » de la persona (`personaCompletion`, `personaSheetCompletion`) est décrite au glossaire et n'est affichée nulle part.
Candidats à suppression : `offerableScripts` (règle déjà tenue par l'historique des scripts), à voir après les PR ouvertes sur `policy.ts` ; `multiplyPercent`, `salesHeldIn`, `nextAcceptance` (argent : avis de Sécurité d'abord) ; `StrategiesTab` (PR #1333) ; `CONTRACTS_PACKAGE` (PR #1166).
Vérifié : voir la PR.
