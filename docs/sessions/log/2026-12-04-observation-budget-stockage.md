# 2026-12-04 — Observation du budget du stockage — review
Fait : projection mensuelle TTC pour les deux buckets liés aux sauvegardes et à la copie. Le relevé est fourni localement et les volumes des tentatives sont journalisés sur demande. Le seuil de 1,50 € n'agit pas sur le chemin d'envoi.
Pas fait : branchement de l'observation en production, automatisation du relevé de facturation et blocage.
Décisions : scénario conservateur avec les volumes déjà retenus, arrondi des unités entamées, sans anticiper les expirations.
Découvertes : le bucket de copie reçoit aussi les justificatifs validés.
Candidats à suppression : aucun.
Vérifié : tests ciblés du store S3 et du calcul, exemple local avec franchissement du seuil.
