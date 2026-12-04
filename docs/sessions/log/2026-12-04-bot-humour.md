# 2026-12-04 — « T'es un bot ? » avec humour — agent
Fait : la consigne de voix sur `asks_if_bot` suit l'avenant du 04/12 de la méthode. La première fois, une petite blague qui joue le jeu, puis elle lui demande ce qui le fait penser ça (`ASKS_IF_BOT_HINT`, qui remplace le « jamais lui demander ce qui le fait douter » du 21/11). S'il y revient, elle lui demande ce qui lui a donné cette impression, explique qu'on lui écrit beaucoup et qu'elle est parfois crevée, d'où un ton qui peut paraître froid, et dit que ça la vexe et la déçoit (`ASKS_IF_BOT_AGAIN_HINT`, correction de Charles à 15 h 07 : plus de « ça changerait quoi »). Le code distingue les deux cas sur ses messages précédents (`agent/domain/bot-doubt.ts`, `askedIfBotBefore`). L'éval `asks-if-bot` gagne l'étape où il insiste (non lancée).
Pas fait : rien.
Décisions : la blague reste décrite en mots génériques, ses exemples vont dans la fiche (base), pas dans le dépôt public. La garde `ai_disclosure` ne change pas.
Découvertes : aucune. En passant : `OPENING_DODGES_MAX` remis avant le JSDoc de `FanAvailabilityRecordSchema` (relecture Bilan de #1141).
Candidats à suppression : aucun.
Vérifié : tests du module agent, du playground, de conversations, des évals (lecture) ; tsc.
