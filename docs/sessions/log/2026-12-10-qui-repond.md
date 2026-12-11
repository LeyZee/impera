# 2026-12-10 — Qui répond à un fan — contracts, supervision
Fait : `responderOf` et `ageMutedOf` dans `packages/contracts` (un mot partagé : Lyah, Lyah propose, un chatteur, personne ; la règle « personne n'écrit à ce fan » sortie du lecteur des conversations pour être partagée). `GET /v1/lyah/overview` gagne `responders`, compté par conversation sur les fans qui ont écrit pendant la période, avec l'état de l'agent de chaque créatrice (`creatorAgentStatus`, extrait de la carte Créatrices). Glossaire : « Qui répond ».
Pas fait : la pastille dans l'en-tête de conversation et les lignes d'« À toi », la ligne « Qui répond maintenant » d'Aperçu (écran web, après OK Design).
Décisions : « Lyah propose » compté à part (en copilote une personne doit agir) ; brouillons éteints = les chatteurs ; un fan muet = personne, même tenu.
Découvertes : le fuseau de l'agence passe par `sql.raw` dans `lyah-overview-reader.ts` (apostrophes doublées) ; s'il devient saisissable à l'écran, le passer en paramètre lié (remarque Sécurité sur #1218).
Candidats à suppression : aucun.
Vérifié : voir la PR.
