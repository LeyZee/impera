# 2026-12-06 — Extension : un numéro qui bouge à chaque changement — review
Fait : empreinte du build de l'extension (`src/lib/fingerprint.ts`, numéro du manifeste exclu, fins de ligne Windows lues comme Linux) comparée à `version-lock.json` par le test de build : une extension changée sans nouveau numéro fait échouer `pnpm test` ; `pnpm --filter @impera/extension version:bump` monte le numéro et écrit l'empreinte. Le test construit maintenant en mode production (sous Vitest, NODE_ENV « test » donnait une popup de développement). Version 0.1.3 : le design system a changé depuis 0.1.2 sans nouveau numéro.
Pas fait : version de chaque membre dans Équipe, et les sept moments du parcours de shift (maquette https://claude.ai/artifact/92RSkN9sSusd4rg8p9vsGS, en relecture Design) : PR suivantes.
Décisions : Charles, 06/12, « Oui aux trois » : prise de poste depuis la popup, conversation suivante ouverte dans l'onglet Reveal (navigation seule), doute d'âge signalé depuis le panneau (règle 8 de l'ADR 0109).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : typecheck et lint de l'extension ; vitest `src/build.test.ts` et `src/lib/fingerprint.test.ts` ; `version:bump` lancé deux fois de suite, la deuxième dit « n'a pas changé ».
