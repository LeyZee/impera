# 2026-12-10 — EVAL-01 Fans simulés, sa vraie persona — in_progress
Fait : `pnpm fan-sim --persona-from-crm [--creator <id>]` lit sa persona active dans le CRM (lecture seule), comme `pnpm evals` ; la lecture est sortie d'`evals.ts` vers `crm-read.ts` (`crmPersona`), partagée par les deux. Interdit avec `--human` (l'entraînement reste sur la démo). `--catalogue <fichier>` prend un catalogue de scripts hors dépôt (méthode d'agence) au lieu de `evals/fans/catalogue.yaml`, interdit aussi avec `--human`.
Pas fait : aucun lancement ; les fiches de la série 2 (portraits tirés du réel) restent hors du dépôt.
Découvertes : aucune.
