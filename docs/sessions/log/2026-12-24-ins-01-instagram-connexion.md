# 2026-12-24 — INS-01 Instagram en lecture seule, lots c et d (serveur) — en cours
Fait : application Meta et comptes branchés (secret et jetons scellés), consentement officiel en lecture seule, adaptateur de l'API Instagram, lecture chaque heure des médias et des stories, routes, migration 0350.
Pas fait : écran de branchement et page de retour (maquette d'abord) ; essai réel.
Décisions : précisions ajoutées à l'ADR 0120 (lecture horaire, qui peut brancher, stories gardées, plafond d'appels).
Découvertes : les alertes ambre d'Instagram (jeton qui expire, deux nuits sans lecture) se lisent dans l'état du compte mais n'entrent pas encore dans les alertes du tableau de bord.
Candidats à suppression : aucun.
Vérifié : pnpm check ✓, pnpm test ✓, intégration Instagram (9) et droits en base (75) ✓. Plafond du rôle de service relevé de 12 (tables closes au rôle applicatif), à relire par Sécurité.
