# 2026-12-23 — Lyah lit toute une soirée (fenêtre de 40 à 120 messages)

**Fait** : `HISTORY_WINDOW` passe de 40 à 120 messages (les siens et ceux du fan). Ça vaut pour les vraies conversations (réponse, relance, après-vente, script après média), pour le playground et pour les fans simulés, qui lisent la même constante. C'est la même portée que la mémoire d'une soirée (`FAN_MEMORY.window`), et un test vérifie que les deux restent égales.
**Pas fait** : la mémoire par fan reste éteinte (`FAN_MEMORY=off`), on l'allume après le déploiement, sur le mot de Charles. Les blagues et surnoms partagés notés dans la mémoire du fan feront l'objet d'une PR séparée.
**Décisions** : Charles, 23/12 (oral) : d'accord pour passer à environ 120 messages et allumer la mémoire après le déploiement.
**Découvertes** : les règles qui lisent tout l'historique voient désormais plus loin. Ce n'est pas une régression, elles deviennent plus complètes : elle ne redemande pas son âge s'il l'a déjà dit plus tôt dans la soirée, un « t'es un robot ? » ancien compte comme une deuxième fois, et l'anti-répétition voit plus de ses phrases. Les gardes à fenêtre propre (20 messages) et le rappel de #1357 (ses 20 derniers messages) ne changent pas.
**Candidats à suppression** : aucun.
**Vérifié** : `vitest` agent + conversations + playground, 3270 passés.
