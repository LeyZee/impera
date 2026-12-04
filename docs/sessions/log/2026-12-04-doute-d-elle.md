# 2026-12-04 — Doute d'elle — agent
Fait : le doute d'elle (avenant du 04/12 ; Charles a choisi la version complète sur la carte du fil Agent). Après son non, à la place de l'insistance, elle laisse voir un doute sur ce que le média montre d'elle : `herDoubtOf` (`agent/domain/her-doubt.ts`), trois doutes fermés (`HER_DOUBTS` : corps, audace, effort), consignes `DOUBT_HINTS` avec leurs bornes. Il hérite de toutes les gardes de la bouderie (`refusalMove`, `maySulk`), s'y ajoutent un risque qui arrête la vente sur son message et un signe d'argent ou de détresse dans ses messages précédents (liste fermée, lue en code). Sa réponse passe la garde bloquante `checkHerDoubt` (Sécurité) ; bloquée, elle est réécrite avec « demander ce qui ne lui a pas plu », jamais l'insistance. Un doute est gardé dans `fan_availability.doubts` (jsonb, sans migration) seulement si la voix l'a écrit et qu'il n'a pas été bloqué ; tous dits, elle insiste comme avant. Éval `doute-d-elle`, non lancée.
Pas fait : rien.
Décisions : les consignes restent génériques ; la garde réutilise le code `guilt_trip` (pas de nouveau libellé à l'écran).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests du module agent ; tsc.
