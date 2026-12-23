# 2026-12-23 — Les premiers gestes d'un agent connecté (ADR 0105, avenant) — done
Fait : cinq gestes et deux lectures sur le serveur MCP, table `mcp_gestures`, suspension sur rafale, interrupteur `MCP_GESTURES` (éteint), cases dans Réglages › Agents connectés. Migration 0337, numéro provisoire. Les deux tests qui cassaient au début de la nuit de Lyah ont leur propre heure.
Pas fait : dépôts (`write:drops`) et actions préparées (`prepare:team`), dans une prochaine PR. Rien n'est allumé.
Décisions : avenant du 23/12/2026 à la fin de l'ADR 0105.
Découvertes : une suspension ne se voit que dans Réglages, aucune alerte au propriétaire ; `mcp_gestures` n'est jamais purgée.
Candidats à suppression : aucun.
Vérifié : voir la PR.
