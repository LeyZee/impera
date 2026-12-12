# 2026-12-12 — Plus de vert à tort sur Lyah › Aperçu et Diffusion (recette finale RF-10, RF-11) — review
Fait : Lyah › Aperçu lit ce que Lyah fait pour chaque créatrice (les cartes de Créatrices, comme le Dashboard et la pastille du menu) : tant qu'elle ne tourne pour aucune, le verdict dit pourquoi dans sa couleur (« Lyah en attente de scripts », ambre) au lieu de la phrase de la nuit, le voyant « Répond » prend cette couleur et dit « ne répond à personne », et chaque ligne de « Par créatrice » dit son état au lieu de « personne n'attend Lyah ». La carte « Lyah aujourd'hui » du Dashboard suit la même règle pour « Répond » (`stoppedOf`, `stoppedVerdict`, `lyahLinesOf`). Diffusion › À faire : « Tout est prêt jusqu'à demain soir » en vert seulement s'il y a des publications prévues ; sinon gris, « Rien de prévu d'ici demain soir » ou « Aucune publication n'est encore branchée ».
Pas fait : rien dans le périmètre.
Décisions : un arrêt choisi (pause, arrêt) reste gris, pas ambre, comme la carte du Dashboard.
Découvertes : le serveur envoie déjà `tone: 'calm'` sur ce verdict de Diffusion ; l'écran le recalculait en vert.
Candidats à suppression : aucun.
Vérifié : vitest de src/lyah, src/screens/dashboard/agency, src/screens/publications (168) ✓ ; tsc ✓.
