# 2026-12-18 — Vente active : la fiche de première vente reste une porte dure (ADR 0196, avenant) — done
Fait : décision de Charles du 18/12 (audit de cohérence). Dans `offerDecision`, une fiche de première vente incomplète (ou illisible à ce message) refuse l'offre (`first_sale`), que la vente active soit allumée ou non. Elle se lève seulement quand le fan lance le sexto ou réclame du payant, et après son premier achat. ADR 0196 § 4 et glossaire corrigés.
Reste : rien sur ce point.
Découvertes : aucune.
Vérifié : tests unitaires agent (sale-moment, policy).
