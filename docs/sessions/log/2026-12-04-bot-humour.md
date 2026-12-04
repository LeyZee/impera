# 2026-12-04 — « T'es un bot ? » avec humour — agent
Fait : la consigne de voix sur `asks_if_bot` suit l'avenant du 04/12 de la méthode, la première fois et quand il y revient. Le code distingue les deux cas sur ses messages précédents (`agent/domain/bot-doubt.ts`, `askedIfBotBefore`). L'éval `asks-if-bot` gagne l'étape où il insiste (non lancée). *(04/12, ADR 0185 : le détail des deux consignes est retiré du dépôt, elles vivent en base.)*
Pas fait : rien.
Décisions : la blague reste décrite en mots génériques, ses exemples vont dans la fiche (base), pas dans le dépôt public. La garde `ai_disclosure` ne change pas.
Découvertes : aucune. En passant : `OPENING_DODGES_MAX` remis avant le JSDoc de `FanAvailabilityRecordSchema` (relecture Bilan de #1141).
Candidats à suppression : aucun.
Vérifié : tests du module agent, du playground, de conversations, des évals (lecture) ; tsc.
