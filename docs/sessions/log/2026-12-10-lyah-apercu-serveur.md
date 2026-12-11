# 2026-12-10 — Lyah › Aperçu : données serveur — supervision
Fait : contrat `LyahOverviewSchema` et route `GET /v1/lyah/overview?period=night|week|month`, au propriétaire seul. Domaine pur (`supervision/domain/lyah-overview.ts`) : nuits du graphique (14, ou 30 sur le mois) au changement d'heure près, fenêtre de la période, 24 heures, sommes des créatrices, verdict de « Lyah aujourd'hui » sur la période. Lecteur par créatrice dans son tenant, la requête de la carte partagée. Tests unitaires (nuits, sommes, phrase de la période) et d'intégration (coupure des nuits en SQL égale au domaine, causes, Lyah face aux personnes, heures, refus au manager, période inconnue).
Pas fait : l'écran web, Coût › Prévoir, À relire (fiches suivantes du fil).
Décisions : « Lyah face aux chatteurs » compare les conversations et les ventes par auteur ; l'entonnoir par étape attend une mesure par auteur. Pas de latence dans les 24 h : appels, échecs, repli.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : voir la PR.
