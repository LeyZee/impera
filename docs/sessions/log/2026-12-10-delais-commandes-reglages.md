# 2026-12-10 — Délais des commandes en réglages (carte « Les commandes de … ») — review
Fait : préavis, marge et « tout de suite » de la cam sortent de `custom-orders/domain/cam.ts` ; avec le délai de livraison d'une vidéo, le temps pour répondre et les reports si le fan ne vient pas, ils sont des réglages de la grille sur mesure (`CustomPriceGrid.delays`, versionnés avec elle, propriétaire seul). `camSlotOf` ne propose ni ne réserve aucun créneau tant qu'un des trois délais de cam est vide. Carte « Les commandes de … » dans Créatrices › Sur mesure (maquette « Commandes de fans » v4, « ok maquette commandes » de Charles le 06/12), enregistrée avec la grille.
Pas fait : livraison, temps pour répondre et reports n'ont pas encore de lecteur côté code (écrans de la modèle, rappels et filets à venir) ; les écrans de la modèle.
Décisions : audit des workflows, point 21 (10/12) ; Sécurité, 06/12 : vide = aucun créneau. ADR 0159 § 5 amendé en place.
Découvertes : la part d’acompte d’une vidéo n’a pas été revue ici (Sécurité la veut en réglage) ; le pas d’absence reste dans le code, comme Sécurité l’a permis.
Candidats à suppression : aucun.
Vérifié : cam (domaine) ✓, commandes et réponses avec délais vides puis saisis ✓, grille sur mesure ✓, écran Sur mesure ✓ ; pnpm check.
