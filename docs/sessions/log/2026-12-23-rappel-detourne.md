# 2026-12-23 — Le rappel détourné — done
Fait : le `callback` du cerveau devient un détail dit plus tôt dans la conversation ou connu de lui, par lui ou par elle, à retourner en clin d'œil, blague ou petite pique (consigne du cerveau 1.30.0). La consigne de voix (1.32.0) distingue, dans la ligne qui interdit l'écho, le rappel d'un détail plus ancien, qui est une qualité : la phrase est complétée, aucune ligne n'est ajoutée. Le code (`freshCallback`) retire un rappel qui ne fait que reprendre son dernier message, ou qu'elle a déjà fait dans ses vingt derniers messages : jamais deux fois le même.
Pas fait : un critère « rappel » dans le juge (fil Juge) ; la passe d'évals, lancée par Bilan.
Décisions : la demande de Charles du 23/12 (des rappels comme la créatrice les fait) est lue comme une amélioration de ton ; on remplace plutôt qu'on n'ajoute.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : `vitest src/modules` (6124 verts), `packages/llm` (195), typecheck, lint, prettier, check-repo.
