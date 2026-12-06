# 2026-12-06 — Les tâches planifiées du worker repartent — fiabilité
Fait : `createDbClient` remplaçait `pool.query` (garde lecture seule de « Voir comme », L07-19) par une propriété ni modifiable ni reconfigurable. Le worker voit ce pool à travers le Proxy de `retryingPool`, dont le `get` rend une copie liée : l'invariant des Proxy refuse alors la lecture de `query`, et le cron de Graphile relançait sans fin (« Cron hit an error »), sans jamais lire les ventes (`connector.read_sales`) ni lancer aucune tâche planifiée. La propriété est désormais `writable` et `configurable`, comme une propriété ordinaire. Test : `worker-pool.test.ts` lit `query` à travers le Proxy (échoue sans le correctif). Vu sur une pile de recette : erreurs à chaque minute avant, curseur des ventes Reveal qui avance après.
Pas fait : rien d'autre.
Décisions : aucune.
Découvertes : trouvé pendant l'audit UX par rôle (fil « Rendre Impera intuitive de bout en bout ») : sans ventes lues, le Dashboard montre 0 € sans dire pourquoi.
Candidats à suppression : aucun.
Vérifié : test ciblé, lint et prettier des fichiers touchés ; `pnpm check` vert hors l'erreur de lint corrigée ensuite.
