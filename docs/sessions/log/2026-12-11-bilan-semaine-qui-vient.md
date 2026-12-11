# 2026-12-11 — Le bilan de la semaine : la semaine qui vient (lot b3) — review
Fait : les trois lectures de « la semaine qui vient » (ADR 0194 § 2, point 9), propriétaire seul : `scheduling.reads.weekToFill` (créneaux encore à remplir, par créatrice, comptés par le calendrier), `contentDrops.reads.stockCategories` (son coffre contre son rythme, comme l'écran) et `supervision.reads.scriptsExhausted` (conversations où Lyah n'a plus de script à ouvrir). Contrats dans `owner-week-ahead.ts`.
Pas fait : les dates de la semaine (fêtes, lives prévus), rien de daté n'existe encore à lire pour les lives ; lots e, f.
Découvertes : le seuil « sous la moitié » du coffre (`statusOf`) est écrit dans le code ; le bilan reprend les statuts du coffre sans seuil à lui.
Candidats à suppression : aucun.
Vérifié : test unitaire du domaine ; typecheck, eslint, prettier, knip ; tests d'intégration ajoutés à `scheduling-calendar`, `content-stock` et `dashboard-agency` (propriétaire lit, manager et chatteur `null`), lancés par la CI.
