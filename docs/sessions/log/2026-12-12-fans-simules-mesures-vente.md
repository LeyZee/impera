# 2026-12-12 — Les mesures d'un fan simulé disent où il décroche — fan-sim
Fait : `measuresOf` (chiffres de chaque passage, `pnpm fan-sim` et `fan_sim_get`) donne chaque offre payante dans l'ordre avec son heure sur l'horloge simulée, son prix et ce qu'il en a fait (acheté, refusé, sans suite), le rang de la première offre non achetée (`droppedAt`), la première offre avec l'envie et la confiance du fan à ce moment, l'heure de chaque décision d'achat, et le nombre de ses messages où il la traite de robot ou dit qu'elle se répète (`felt.saidBot`, sur ses mots, à côté du ressenti tiré de son journal). Demande du fil Architecture pour la phase 1.
Pas fait : le juge reste un seul barème par passage (le barème ancré contient déjà celui de vente).
Décisions : aucune.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests de fan-sim et du playground.
