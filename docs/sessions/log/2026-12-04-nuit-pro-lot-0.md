# 2026-12-04 — Refonte Nuit pro, lot 0 (règles et garde-fou) — in progress
Fait : spec `docs/design/nuit-pro.md` (choisie par Charles le 04/12) ; ADR 0179 proposée (amende 0015 et `docs/design/README.md`, bandeaux posés) ; `pnpm design:drift` (cliquet dans `pnpm check`) avec ses tests ; constats L06 (couleurs, icônes) intégrés à la spec.
Pas fait : jetons resserrés, briques communes et dictionnaire d'icônes (suite du lot 0) ; lots 1 à 6.
Décisions : ADR 0179 (numéro donné par Bilan).
Découvertes : mesure de départ de `design:drift` sur `apps/web/src` : 2 252 valeurs en dur (265 tailles, 273 graisses, 162 rayons, 1 154 espaces hors grille, 48 couleurs, 319 ombres, 31 flous), plus 165 dessins SVG dans les écrans ; total du cliquet : 2 417.
Candidats à suppression : aucun.
Vérifié : node --test scripts/design-drift.test.mjs ✓ (4), check-repo ✓.
