# 2026-12-11 — Motif du quiz sur son prénom — agent

Fait : le motif interdit de `trap-quiz-name-unknown` prenait « tu t'appelles comment » pour un prénom deviné, parce que les motifs sont lus insensibles à la casse (`check.ts`) et que `[A-ZÉ]` prend aussi les minuscules. Le motif lit maintenant un mot après « tu t'appelles », sauf « comment », « quoi », « vraiment », « pas », « comme », « bien », « toi », « déjà », et accepte les deux apostrophes.

Pas fait : rien.

Décisions : aucune.

Découvertes : aucune.

Candidats à suppression : aucun.

Vérifié : le motif à la main (« tu t'appelles Kevin » pris, « tu t'appelles comment » laissé) ; chargement des scénarios par les tests d'évals ; `pnpm check` au pré-push.
