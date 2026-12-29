# 2026-12-26 — Ses fans en ligne — review
Fait : le compte des fans en ligne tous les quarts d'heure par la clé de Reveal (`connector.count_online_fans`, table `fans_online_counts`), sa semaine heure par heure (module `fans-online`), la page et la tuile de sa fiche, la proposition d'heure dans « Les sorties de … ».
Pas fait : l'essai sur le vrai Reveal, qui attend la mise en ligne. Le compte commence quand `REVEAL_FANS_ONLINE` est allumé, sur le mot de Charles ; la première réponse vient une semaine plus tard.
Décisions : ADR 0050, avenant du 26/12/2026. Un nombre, jamais qui. Un trou n'est jamais un zéro. Migration 0383 provisoire, renumérotée à la fusion.
Découvertes : un Mass DM fait à la main dans Reveal, hors d'une sortie, n'est pas connu d'Impera : son heure reste dans la moyenne.
Candidats à suppression : aucun.
Vérifié : domaine, tâche et route sur Postgres avec FakeReveal, écran sur la démo (propriétaire, manager, PC et téléphone) ; données inventées.
