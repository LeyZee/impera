# 2026-12-05 — Montants de paie bornés à la portée d'un manager — sécurité
Fait : migration 0313 (numéro provisoire, Bilan le fixe à son tour de fusion). Les politiques `member_read` des relevés de commission (et leurs lignes), primes, malus, ajustements, reports et taux de commission suivent la règle de l'avenant du 04/12 à l'ADR 0023 : le propriétaire lit tout, un manager actif les lignes d'un membre à sa portée qui n'est pas manager, un membre les siennes (`readsMemberPay`). Les rapports et ventes de période restent lisibles par l'agence : c'est de l'activité, pas de la paie. Un malus posé par un manager vérifie qui il peut pénaliser avant de lire le taux. Tests en SQL direct : primes et relevés (payroll-rls), documents de dossier (invoices-rls) ; le test des factures compare désormais des ensembles de membres, plus des comptes.
Pas fait : rien de ce qui était demandé.
Décisions : un manager qui vise le malus d'un collègue manager reçoit « introuvable » et non plus « réservé au propriétaire » : il ne lit plus la ligne.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : voir la PR.
