# 2026-12-10 — Copilote : le média à joindre avec l'étape proposée — copilote
Fait : `CopilotNextMove.media` (facultatif, geste `offer_step` seulement) : dossier du coffre, libellé court, durée d'une vidéo, genre (`photo`, `video`, `bundle`). Les références des médias de l'étape suivante sont gardées dans la trace (`nextStep.mediaRefs`, `copilot-trace.ts`) ; le panneau les joint à `media_platform_refs` au chargement (`copilot-reader.ts`, `stepMediaOf`), posé par `copilotAssist`. Première version lisait `platform_script_step_media` depuis le panneau : refusée par la RLS (lecture propriétaire/agence), solution A choisie par Sécurité. ADR 0141, amendement du 10/12. Demandé par le fil Extension pour la carte « À joindre dans Reveal » (PR #1198).
Pas fait : la carte elle-même (fil Extension).
Décisions : `folder` et `description` peuvent être `null` (média à la racine du coffre, média sans libellé) ; un lot garde le dossier du premier média.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : typecheck, lint, tests unitaires `copilot-assist.test.ts` et `copilot-trace.test.ts` ; test d'intégration `copilot-assist.integration.test.ts` (nouveau cas) en CI, Docker absent ici.
