# 2026-12-11 — EVAL-01 Quota quotidien persistant des fans simulés

Le serveur réserve une place avant de démarrer un passage. PostgreSQL compte par jour civil à Paris, dans une seule ligne par jour pour toutes les instances de l’API. Le propriétaire est le seul à pouvoir réserver. Les résultats restent en mémoire.

L’avenant du 11/12/2026 à l’ADR 0172 détaille la réserve atomique et le refus quand le compteur est indisponible. Le numéro de migration 0328 est provisoire jusqu’à la revue de Bilan.

Les tests ciblés couvrent le redémarrage avec une nouvelle connexion PostgreSQL, deux réservations concurrentes, minuit à Paris, l’indisponibilité du compteur et l’isolation des droits. Le contrôle de cohérence du schéma et le typage de l’API passent.

La vérification en production reste à faire après le déploiement.
