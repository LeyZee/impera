# 2026-12-26 — Ouverture plus rapide — review
Fait : écrans chargés à la demande (squelette de page pendant l'attente, sauf sur le téléphone de la modèle qui garde sa page ; « Pas de réseau » et « Réessayer » si le fichier manque, sans rechargement imposé), gzip dans nginx sur les fichiers du site (jamais `/v1`), service worker qui copie les fichiers de sa version et garde ceux de la précédente. Essai en navigateur derrière nginx : tous les écrans ouverts s'ouvrent après retrait des fichiers du serveur, sans rechargement.
Pas fait : compression déjà faite ou non par le proxy en ligne (non vérifié).
Décisions : avenant à l'ADR 0042 § 8 ; une seule feuille de style, ordre fixé par `styles.ts` (aucune paire de règles inversée par rapport à `main`).
Découvertes : le script qui compare l'ordre de la feuille de style n'est pas gardé ; `styles.test.ts` ne vérifie que la présence de chaque feuille.
Candidats à suppression : aucun.
Vérifié : `pnpm check`, tests du site ; mesures sur une API factice, pas sur la production.
