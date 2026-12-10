# 2026-12-10 — Les fans simulés tournent sur le serveur, par un outil MCP réservé au propriétaire — playground, mcp, fan-sim
Fait : le moteur de `pnpm fan-sim` passe dans `modules/playground/infra/fan-sim/` ; `createFanSimRunner` le joue sur le serveur contre sa fiche active, en mémoire seulement. Outils MCP `fan_sim_start` et `fan_sim_get`, capacité « Fans simulés » (`run:fan_sim`, propriétaire seul, migration 0325 provisoire), case dans Réglages › Agents connectés. Refus tant que `FAN_SIM_RESERVE_EUR` ou `FAN_SIM_PER_DAY` est vide ; une à la fois ; arrêt avant la réserve des vrais fans, au plafond du passage (15 € au plus) ; attente puis arrêt si le worker des vrais fans est en retard ; résultat pour le seul accès qui l'a lancé, oublié à 24 h. Avenant de l'ADR 0172.
Pas fait : rien de la phase 1 n'est lancé ; Charles saisit les deux réglages et crée l'accès après déploiement.
Décisions : Charles, carte du 10/12 « Oui, sur le serveur » ; conditions de Sécurité du 10/12.
Découvertes : la fiche du fan et le barème sont les consignes de leurs modèles : ils n'entrent pas en bloc non fiable (dit dans l'avenant).
Candidats à suppression : aucun.
Vérifié : tests unitaires du runner, des outils, de l'accès et du catalogue ; test d'intégration qui compte les lignes de chaque table avant et après une simulation (lancé par la CI, pas de Docker ici).
