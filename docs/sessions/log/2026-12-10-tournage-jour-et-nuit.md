# 2026-12-10 — Demandes de tournage « jour et nuit » — agent
Fait : une demande de script peut être tournée « Jour et nuit » (`SHOT_MOMENTS` gagne `both`, migration 0328 (numéro provisoire, à confirmer par Bilan) qui élargit le contrôle de `content_requests.moment`). Une structure « les deux » est tournée « jour et nuit » au lieu d'alterner Jour et Nuit (`shotMoment`, `momentIn` sans verrou ni lecture du dernier script). Dossier `S<nnn>-jour-nuit-<thème>`, fiche « Moment : Jour et nuit », cartons « JOUR ET NUIT », résumé « tourné pour le jour et la nuit ». « Jour et nuit » est le premier choix et la valeur par défaut d'une nouvelle structure (Atelier) et d'un nouveau script en préparation. Sur la carte de la créatrice, une phrase lui demande une lumière qui ne dit ni le jour ni la nuit. ADR 0056 amendée (avenant du 10/12), ADR 0128 § 16 et glossaire mis à jour.
Pas fait : un script demandé avant SC-03 sur une structure « les deux » (moment vide) reste sans archive, comme avant.
Décisions : demande de Charles du 10/12 (scripts polyvalents) ; une structure de jour ou de nuit reste tournée comme elle.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests unitaires api, web et llm touchés, intégration `script-drops`, `pnpm check`, `pnpm test`.
