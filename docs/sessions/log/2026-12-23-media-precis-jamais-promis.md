# 2026-12-23 — Lyah ne promet plus un média précis qu’elle n’a peut-être pas — done
Fait : quand un fan demande un média et que seuls des mots partent, un repère de plus (`NAMED_MEDIA_HINT`, ajouté par `offeredBrief`) : s’il parle d’une photo ou d’une vidéo précise, elle accueille l’idée sans dire qu’elle l’a, qu’elle la fera ou qu’elle arrive. Absent quand un média part, quand le code a déjà fixé la consigne, et quand ses ventes sont gelées (`FROZEN_MEDIA_BRIEF` le couvre).
Pas fait : la passe d’évals (payante). Le dossier de photos du quotidien et la demande à la créatrice attendent l’accord de Charles sur la maquette.
Décisions : une consigne, pas une garde. Sans dossier rangé par sujet, le code ne peut pas savoir si le média existe.
Découvertes : `contentDrops.reserved.pick` et `noteSent` n’ont aucun appel dans le module agent : ni cadeau ni vocal du coffre ne part aujourd’hui.
Candidats à suppression : aucun.
Vérifié : `vitest src/modules/agent src/modules/playground`, typecheck, eslint et prettier sur les fichiers touchés.
