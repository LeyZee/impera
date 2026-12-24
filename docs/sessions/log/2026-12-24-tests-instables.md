# 2026-12-24 — Deux tests d'intégration rouges par hasard — ci
Fait : le test du planning lit la minute d'avant un shift depuis le shift lui-même, plus depuis l'horloge, qui bouge si la minute tourne pendant le test ; le test du lien de calendrier ne cherche plus un prénom dans les lignes UID, dont l'identifiant tiré au hasard peut l'épeler.
Pas fait : rien d'autre.
Décisions : aucune ADR.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : `pnpm check` et `pnpm test` verts (hook avant envoi) ; les deux tests tournent en CI (pas de Docker dans la session).
