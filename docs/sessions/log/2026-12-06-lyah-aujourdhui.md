# 2026-12-06 — « Lyah aujourd'hui » : contrat et route du Dashboard — supervision
Fait : contrat `LyahTodaySchema` (`packages/contracts/src/lyah-today.ts`) et route `GET /v1/dashboard/lyah` au propriétaire seul. Domaine pur (`supervision/domain/lyah-today.ts`) : fenêtre de la nuit depuis 18 h heure de l'agence, sommes de toutes les créatrices, coût IA au taux du budget, cinq voyants, état et phrase d'en-tête. Lecteur en une requête par créatrice dans son tenant. Tests unitaires du domaine (fenêtre, heure d'été, sommes, dollars, plafond, cas vide) et test d'intégration de la route (nuit comptée, nuit plus ancienne ignorée, fan qui attend, manager refusé).
Pas fait : la carte elle-même, qui revient au fil de la refonte (lot 2 Dashboard) ; l'écran Lyah, qui attend l'accord de Charles sur la maquette.
Décisions : Plaît et Sûre sont rendus « pas encore mesurés » (`available: false`) plutôt qu'inventés. Rentable suit l'état du plafond IA du jour tant qu'aucun repère de rentabilité n'est saisi dans le CRM. Aucune migration : la route lit des tables existantes.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : voir la PR.
