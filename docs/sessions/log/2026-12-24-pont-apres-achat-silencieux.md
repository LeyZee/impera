# 2026-12-24 — Le pont offert quand il paie puis se tait

**Fait** : nouveau réglage « Il paie puis se tait : pont offert après » (fiche › Stratégies, en minutes, vide = éteint). Réglage saisi, son mot après une étape achetée, script encore ouvert, demande un second passage du job `conversation.after_sale` (`bridge: true`). Ce passage relit son script sur Reveal (`silentBridgeTurn`) et, si la dernière étape est une payante achetée et la suivante un pont, écrit un brouillon avec le pont et un mot offert, son run avancé comme pour une étape en réponse. Jamais une payante, une seule fois. Avenant à l'ADR 0156, glossaire (« Pont »).
**Pas fait** : rien de mesuré en vrai ; aucun pont dans les scripts de la démo, le réglage n'est pas saisi.
**Décisions** : la durée est un réglage de Charles, rien en dur (dépôt public). Il a écrit depuis l'achat, conversation pas au repos, humain, soins, ventes gelées, fan fragile, doute d'âge : rien ne part. Le second passage est demandé par le premier, pas par la vente, pour qu'un mot remis à sa nuit ne fasse pas partir le pont avant lui.
**Découvertes** : aucune.
**Candidats à suppression** : aucun.
**Vérifié** : silent-bridge.test.ts (5), draft-composer (3 nouveaux), after-sale.integration (2 nouveaux), tsc propre.
