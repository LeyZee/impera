# 2026-12-12 — L'axe de Lyah › Aperçu n'écrit plus « 0 € » cinq fois — web
Fait : (1) sur des nuits vides, l'axe « Ventes et coût, nuit par nuit » écrivait « 0 € » cinq fois (échelle d'un centime coupée en quarts, découverte de Design en relisant #1294). L'axe ne descend plus sous un euro par graduation ; celui des appels à l'IA, plus sous un appel. Test ajouté. (2) « Session Reveal expirée » de l’en-tête de la fiche passe d’ambre à rouge (agent/state.ts), comme « À traiter », la carte et le menu (tonalité dans state.ts, point et mot dans switch.css), et l’étape « La session Reveal de Lyah » de la Mise en route en rouge quand elle est expirée (SetupLine.urgent, les autres avertissements restent ambre). (3) Lyah › Aperçu : le mot « Session Reveal expirée » de « Par créatrice » en rouge ; le verdict (aussi celui du Dashboard, même fonction) ne colle plus « Lyah » devant ce qui n’est pas son état : « Session Reveal expirée pour A. Lyah en attente de sa persona pour B. »
Pas fait : rien.
Décisions : aucune.
Découvertes : aucune (la session expirée de l’en-tête, ambre alors que tout le reste la dit en rouge, est passée en rouge dans cette PR, Design 12/12).
Candidats à suppression : aucun.
Vérifié : vitest src/lyah/overview (11 verts), `pnpm check` et `pnpm test` au pre-push.
