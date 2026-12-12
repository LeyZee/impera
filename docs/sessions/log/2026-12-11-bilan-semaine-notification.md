# 2026-12-11 — Le bilan de la semaine : la notification du lundi (lot e, suite) — review
Fait : une fois la semaine figée, `weekly_review.compute` prévient chaque propriétaire « Ta semaine est prête » (titre seul, ouvre `/`, clé `weekly_review:<lundi>`, motif `agency_alert` existant, donc sans migration), par `alerts.createOwnersNotify` ; une notification qui échoue ne défait pas la semaine ; sans push, rien.
Pas fait : l'écran « La semaine » et la carte « Ta semaine est prête » de l'Aperçu (lot f).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests unitaires (`job.test.ts` : prévenu une fois, échec journalisé) ; typecheck, eslint, prettier, knip ; test d'intégration `weekly-review` (la notification est dans sa boîte, titre et chemin seuls), lancé par la CI.
