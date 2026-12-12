# 2026-12-10 — Le bilan du chatteur juge aussi ce qui n'a pas été fait (avenant ADR 0170) — review
Fait : avenant du 10/12 à l'ADR 0170 (§§ 40 à 48) : auteur Reveal gardé à l'entrée, repères calculés par le code, fautes d'omission, manque à gagner estimé en fourchette, couverture et attente de la synchro, forme du bilan, feu vert du propriétaire sur tout le bilan pendant le rodage, coût annoncé avant. Index des ADR mis à jour.
Pas fait : aucun code. Les lots suivent dans leurs fils : auteur des messages (Bilan), repères (Équipe), fautes vues par le code et relecture (Agent), maquette du bilan (Design), alerte d'âge en direct (Extension).
Découvertes : `senderLabel` est lu par le connecteur Reveal mais jamais stocké ; `ShiftRemarkSource` et `WeeklySampleReader` sont vides en production ; aucune tâche `team.weekly_sample` n'est déclarée.
Candidats à suppression : aucun.
Vérifié : prettier et check-repo sur les fichiers touchés.
