# 2026-12-04 — Le déclic par la vulnérabilité — agent
Fait : le déclic par la vulnérabilité (méthode § 4, avenant du 04/12 ; Charles a choisi la version complète sur la carte du fil Agent). Après son non, à la place de l'insistance, elle laisse voir un doute sur ce que le média montre d'elle : `herDoubtOf` (`agent/domain/vulnerability.ts`), trois doutes fermés (`HER_DOUBTS` : corps, audace, effort), consignes `DOUBT_HINTS` avec leurs bornes (jamais de dégoût d'elle-même, de prix ni de lien achat-compliment). Il hérite de toutes les gardes de la bouderie (`refusalMove`, `maySulk`) et s'y ajoute un risque qui arrête la vente sur son message. Un doute est gardé dans `fan_availability.doubts` (jsonb, sans migration) seulement si la voix l'a écrit, jamais redit au même fan ; tous dits, elle insiste comme avant. Éval `declic-vulnerabilite`, non lancée.
Pas fait : rien.
Décisions : les consignes restent génériques ; l'exemple commenté du manuel (§ 8.6) n'entre pas dans le dépôt public.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests du module agent, du playground, des évals (lecture) ; tsc.
