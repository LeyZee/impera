# 2026-12-06 — Le juge note aussi la vente (éteint) — évals
Fait : ADR 0189 proposée. Cinq critères de vente (`sale_timing`, `sale_fit`, `sale_refusal`, `sale_truth`, `sale_relationship`) à côté des neuf de la relation ; barème d'exemple inventé `judge/sale-example.md`, barème réel lu hors du dépôt par `--sale-rubric`. Le juge lit la décision du moteur de scripts (`sale` du moment : décision, motif codé, fiche du média) au lieu de deviner des seuils ; `atStake: false` sort une note hors jeu des moyennes. `pnpm evals --sale` rapporte la vente sans seuil ; sans option, rien ne change. `pnpm judge-items` note des réponses déjà écrites (format de l'étalonnage du 07/12) sans rejouer l'agent.
Pas fait : aucun appel d'IA lancé (coût annoncé à Charles avant). Seuils de vente : après l'étalonnage, sur décision de Charles.
Décisions : ADR 0189 (numéro provisoire, Bilan numérote).
Découvertes : les réponses de l'étalonnage n'ont pas la décision du code ; pour les prochaines transcriptions du fan simulé, garder la décision de script par tour permettrait de juger `sale_timing` avec le verdict du code.
Candidats à suppression : aucun.
Vérifié : pnpm check ✓, tests de packages/llm (168), apps/api src/scripts (114) et evals (5) ✓, lecture sans erreur des 50 réponses de l'étalonnage.
