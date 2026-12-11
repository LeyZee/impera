# 2026-12-11 — Le bilan de la semaine : ses priorités et ses réglages (lot b3) — review
Fait : lot b3 (première partie) de l'ADR 0194, nouveau module `weekly-review` : réglages du bilan (tranches de panier, nombre de priorités, nombre de lignes « À toi de jouer ») et priorités de la semaine avec leur issue, propriétaire seul, migration 0323 (FORCE RLS, droits de colonnes, aucune suppression).
Pas fait : acheteurs par tranche de panier et lectures de « la semaine qui vient » (suite du lot b3) ; lots e, f.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : test unitaire du plan ; typecheck, eslint, prettier, knip, drift du schéma, ordre des migrations ; tests d'intégration (politiques et routes) lancés par la CI.
