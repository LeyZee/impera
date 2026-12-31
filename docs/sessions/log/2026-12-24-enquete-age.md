# 2026-12-24 — Sur un signal faible d'âge, elle mène son enquête — agent
Fait : tant qu'un signal faible est ouvert (`AGE_TWO_LEVELS` allumé), la voix reçoit l'indication d'enquête (`ageInquiry`) : une seule question naturelle à la fois, dans son personnage, jamais d'interrogatoire ; le mode soin passe avant.
Playground (fusion de main après #1433) : il passe aussi `ageInquiry` sur un signal faible ouvert, comme les vrais brouillons, classé « given » dans la table de parité ; test de session.
Pas fait : qui est prévenu et où sur un signal faible (fil des écrans et notifications) ; rien ne clôt un signal faible sans humain, comme l'ADR 0178 § 7 le dit.
Décisions : avenant du 24/12/2026 à l'ADR 0178 ; terme « Enquête sur l'âge » au glossaire.
Découvertes : au message qui porte le signal faible, elle répond en mode soin (les signes lus forcent le soin) ; l'enquête commence au message suivant.
Candidats à suppression : aucun.
Vérifié : tests du compositeur ; `pnpm check` et `pnpm test` par le hook avant envoi.
