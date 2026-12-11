# 2026-12-11 — Le bilan de la semaine : ce que les chatteurs ont coûté (lot b2) — review
Fait : lot b2 de l'ADR 0194, `payroll.weekCommissions` : la commission et le net de chaque chatteur sur une semaine, répartis depuis ses relevés de quinzaine au prorata des ventes de la semaine (ou de ses jours pour une ligne de rapports), lus par le propriétaire seul ; une estimation, marquée.
Pas fait : la marge (net de l'agence − chatteurs − IA) et les ventes par heure de shift, assemblées par le bilan (lot e) avec les heures du planning (lot c) ; lots b3, c, e, f.
Découvertes : aucun taux horaire n'existe en base, tous les membres sont à la commission ; « les heures de shift au taux de chacun » de l'ADR 0194 § 2 point 4 n'a donc rien à compter aujourd'hui.
Candidats à suppression : aucun.
Vérifié : test unitaire du domaine ; typecheck, eslint, prettier ; test d'intégration ajouté à `payroll-sale-signals`, lancé par la CI (pas de Docker ici).
