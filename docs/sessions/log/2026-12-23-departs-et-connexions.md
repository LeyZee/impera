# 2026-12-23 - Contrôle des départs et budget de connexions

Le contrôle horaire passe par une fonction dédiée aux départs appliqués, non annulés, sans retrait confirmé ni alerte antérieure. La table du personnel reste fermée au service. Le contrôle garde le délai métier et la règle d’une alerte par départ (ADR 0166, § 8).

Le test d’intégration utilise la connexion du worker, vérifie le refus de lecture directe et le refus d’appel par le rôle applicatif. Les tests de budget couvrent les deux processus séparés avec une limite explicite et son dépassement.

Le Compose de production garde le contrôle actif avec un plafond de précaution de 15 si la variable est absente ou vide. Le plafond réel se règle dans Coolify avec `DATABASE_POOLER_POOL_SIZE` selon le runbook de déploiement (§ 1.1). Une nouvelle exécution horaire suffit pour contrôler les départs en attente. Aucune reprise en masse des tâches historiques.

L’audit de la PR a demandé deux mises à jour complémentaires. La résolution conserve Better Auth, son plugin et le typage déjà intégrés dans la PR #1335. L’outillage de construction de l’extension utilise domutils 4.1.0. Le verrouillage est résolu avec pnpm 10.17.0 et un délai de 14 jours, sans nouvelle exception d’audit. Les deux exceptions domutils de la PR #1335 sont retirées.
