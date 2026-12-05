# 2026-12-04 — Un compte d'agence sans fiche d'équipe ne lit plus aucune créatrice — sécurité
Fait : suite de `2026-12-04-compte-sans-fiche-equipe.md` (Charles, 04/12/2026). `userOf` (`apps/api/src/auth.ts`) rend à un compte d'agence sans fiche d'équipe des listes de créatrices vides : il se connecte, mais ne lit rien tant que le propriétaire ne lui a pas donné sa place (manager ou chatteur). Bilan a compté les comptes concernés en production avant : aucun. Quinze fichiers de tests d'intégration créaient un tel compte par commodité : ils lui donnent maintenant une place (`support/team-place.ts`, `giveTeamPlace`, `putOnShift`), et trois disent le nouveau comportement (`creators-overview`, `dashboard-reveal-sales`, `persona-full-rights`). `docs/regles/equipe.md` § 1 mis à jour.
Pas fait : rien de laissé.
Décisions : dans `fan-flags`, le compte qui change les limites d'un fan est un manager actif (un chatteur les lit, ne les change pas) ; le refus `age_dispute_forbidden` reste dans le code comme seconde barrière, sans cas joignable par un compte bien formé.
Découvertes : un propriétaire retiré devient un compte d'agence sans fiche (`owners.ts`) : il ne lit donc plus rien, ce qui est voulu.
Candidats à suppression : aucun.
Vérifié : suite d'intégration complète sur Postgres local (hors trois fichiers qui demandent Docker), tests unitaires de l'API, `pnpm check`.
