# 2026-12-06 — Fiche du fan : la lecture complète laisse de côté les fans à risque — sécurité
Fait : suite demandée par Sécurité et Bilan à la fusion de la lecture complète de la fiche du fan, avant de l'allumer. Une condition `cardReadBarred` (doute sur son âge, « Bloquer et signaler », plus rien à lui écrire, main passée pour son âge qui tient encore) sert à la fois au balayage du lundi (`fans.reread_cards` ne met pas la conversation en file) et à la vérification sous verrou avant chaque lecture : `fans.reread_card` s'arrête sans rien lire ni rien remettre, `fans.read_card` ne lit rien, lecture complète allumée ou non, sans rien marquer lu. ADR 0085, amendement du 21/11, point 6.
Pas fait : rien d'autre. Éteint (`FAN_CARD_FULL_READ` à `off`), la seule différence avec avant est que ces conversations ne sont plus lues du tout (remarque Sécurité).
Décisions : `doNotContact` compte comme un blocage (rien à lui écrire, rien à dépenser pour sa fiche).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : typecheck, lint, prettier ; tests unitaires du module ; test d'intégration `fan-card-read.integration.test.ts` (nouveau cas) dans la CI, Docker absent ici.
