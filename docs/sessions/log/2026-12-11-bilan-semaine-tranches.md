# 2026-12-11 — Le bilan de la semaine : les acheteurs par tranche de panier (lot b3) — review
Fait : `supervision.reads.weekBuyers` : par créatrice et pour l'agence, les acheteurs de la semaine par tranche de panier (bornes = réglage du propriétaire), les nouveaux acheteurs et ce que pèsent les dix premiers fans, lus par le propriétaire seul, sur le lecteur du pilotage.
Pas fait : « la semaine qui vient » (planning sans chatteur, coffre en jours, scripts épuisés), PR suivante ; lots e, f.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests unitaires du domaine ; typecheck, eslint, prettier, knip ; test d'intégration ajouté à `dashboard-agency` (propriétaire lit, manager et chatteur `null`), lancé par la CI.
