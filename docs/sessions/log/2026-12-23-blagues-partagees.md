# 2026-12-23 — La mémoire du fan garde vos blagues et vos surnoms

**Fait** : la mémoire d'une soirée note une troisième sorte de sujet, `shared`, pour ce qui n'appartient qu'à eux deux (une blague qui a pris, un surnom, une référence entre eux). Ça repose sur le message, de lui ou d'elle, où c'est né. C'est gardé `FAN_MEMORY.sharedDays` jours sans date, et relu à part sous « Entre vous : » (`sharedInContext` au plus), sans prendre la place des sujets à reprendre. Prompt `brain/fan-memory` passé en 1.1.0. La migration 0339 élargit le CHECK de `fan_threads.kind` (aucune ligne ne change). Avenant à l'ADR 0198 § 3.7 et glossaire mis à jour.
**Pas fait** : rien à l'écran (aucune vue n'affiche les sujets aujourd'hui) ; pour les montrer, une maquette d'abord. La mémoire reste éteinte (`FAN_MEMORY=off`) jusqu'au déploiement.
**Décisions** : Charles, 23/12 (oral) : noter les blagues, surnoms et références dans la mémoire du fan pour qu'elle y revienne. Pas de nouvel appel d'IA : le souvenir de la soirée l'écrit. Une référence ne se ferme pas parce qu'elle a été ressortie, seulement si elle est tombée à plat.
**Découvertes** : « Notre histoire » (ADR 0198 lot 2) n'est pas codée ; sans elle, une blague de plus de trois soirées ne vivait que dans les mots-clés.
**Candidats à suppression** : aucun.
**Vérifié** : `vitest` fans + agent + conversations, 3344 passés ; `packages/llm` 195 ; `packages/contracts` 700 ; intégration `fan-memory` 9 passés ; `pnpm --filter @impera/db drift` aligné.
