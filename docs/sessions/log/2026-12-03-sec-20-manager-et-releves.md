# 2026-12-03 — SEC-20 : le manager et les relevés de commissions des créatrices de sa liste — review
Fait : un manager actif lit et valide un relevé de commissions seulement si toutes ses lignes sont sur des comptes de créatrices de sa liste (`managerReach`) ; la lecture d'une quinzaine, la liste des quinzaines (décomptes et sommes) et la validation suivent la même règle. Son propre relevé reste lisible, jamais validable par lui.
Pas fait : rien de la fiche.
Décisions : Charles, 03/12/2026 : « seulement ses créatrices ». Un relevé sans ligne ne porte aucun chiffre d'une créatrice : il reste atteint par tout manager actif (sinon un report seul attendrait le propriétaire sans raison).
Découvertes : les primes, malus et ajustements d'une quinzaine et les factures restent lus par tout manager actif ; à trancher par Charles si la même borne doit s'y appliquer. Un test de validation supposait un manager sans liste : sa liste porte maintenant les deux créatrices.
Candidats à suppression : aucun.
Vérifié : intégration de la paie, des parcours, de l'isolation et des rôles ✓ ; pnpm check au pre-push.
