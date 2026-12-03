# 2026-12-03 — Cadeaux : un seul compte pour la semaine et le coffre — review
Fait : la semaine demandait un nombre fixe de photos « cadeaux » par séance (`giftsPerSession`), alors que le coffre visait une réserve (`giftsInStock`). Les deux pouvaient se contredire. Désormais, la semaine demande ce qui manque au coffre, compté comme le coffre le compte (`giftsInStockOf`, même règle des cadeaux prouvés), réparti entre ses séances ; coffre plein, la fiche de la séance ne parle plus de cadeaux. `giftsPerSession` sort du rythme.
Pas fait : rien.
Décisions : une seule source de vérité, la réserve du coffre (choix du coordinateur, que Charles lui a délégué). Avenant de l'ADR 0140 du 03/12 complété.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests unitaires de creator-week et content-drops ✓ ; typecheck api ✓ ; tests d'intégration laissés à la CI (pas de Docker ici).
