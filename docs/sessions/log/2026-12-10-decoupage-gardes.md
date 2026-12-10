# 2026-12-10 — Robustesse : découpage du fichier des gardes de Lyah — review
Fait : `agent/domain/guards.ts` (1 915 lignes) découpé en neuf fichiers, sans changer une ligne de logique : `guard-settings.ts` (réglages, contexte, violation), `guard-terms.ts` (lecture des entrées de la persona), `guard-minors.ts` (mineurs), `spelled-numbers.ts` (numéro en lettres), `guard-history.ts` (répétitions), `guard-prices.ts` (sommes et prix), `guard-meetings.ts` (rencontres), `bubble-checks.ts` (explicite, mots de jeunesse, gémissements, tue-l'amour). `guards.ts` garde les motifs bloquants et `checkVoiceOutput`, et réexporte tout ce que les autres modules importaient : aucun import ailleurs ne change.
Pas fait : les autres gros fichiers (auth.ts, panneau de l'extension, paie, AgencyInsights, draft-composer…), un par PR ensuite.
Décisions : go de Charles du 06/12 (via le coordinateur) : un fichier par PR, comportement identique prouvé par les tests.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tsc api ; 98 fichiers et 2 144 tests du module agent verts, avant et après ; `pnpm check` vert.
