# OPS-25 La sauvegarde de la nuit ne vide que nos schémas
Statut : review
Phase : exploitation
Dépend de : ADR 0028, ADR 0152 § 2 et § 10, OPS-02
Branche : claude/project-thread-nnqahk (branche imposée par la session)

## Objectif
L'export de la nuit réussit sur la base de production. Depuis la mise en ligne, chaque export s'arrêtait à l'étape « dump » : `pg_dump` de toute la base, lancé avec le rôle propriétaire, doit verrouiller chaque table, et les schémas de l'hébergeur (`auth`, `storage`, `realtime`, `vault`) ne lui sont pas lisibles.

## Contexte à lire
`ops/db-export/export.sh`, `ops/db-export/restore-check.sh`, `docs/runbooks/restore.md` § B et § C, job CI « Backup export and restore ».

## Fait
- `export.sh` nomme nos schémas (`public`, `graphile_worker`, `drizzle`) : ni schéma, ni extension, ni publication, ni déclencheur d'événement de l'hébergeur dans l'export.
- `restore-check.sh` crée `btree_gist` avant la restauration et laisse de côté l'entrée « CREATE SCHEMA public » de l'export (toute base l'a déjà). Une restauration d'un ancien export complet passe toujours.
- La CI crée un schéma `host_only` avant l'export et vérifie qu'il n'est pas dans la base restaurée.
- `docker-compose.prod.yml` passe `WORKER_HEARTBEAT_URL` au service `worker` (et à lui seul) : sans cette ligne, l'adresse saisie dans Coolify n'arrivait jamais au worker (OPS-22). La CI le vérifie.
- Essai local sur Postgres 17 : l'export complet avec un rôle non superutilisateur échoue comme en production ; l'export par schémas passe, et sa restauration aussi.

- Migration 0297 : la base de production avait enregistré une migration plus récente que 0290, venue d'une construction hors de `main` ; Drizzle n'applique que les migrations plus récentes que la dernière enregistrée, et 0290 (heure du rappel de session) a été sautée. 0297 la rejoue sans rien changer là où elle avait passé, et remet la vérification du fournisseur des copies de factures que cette migration étrangère avait élargie (table vide). Comparaison en lecture seule de la base de production avec `main` : colonnes, index, fonctions, politiques, déclencheurs et sécurité par ligne identiques, seule cette vérification différait. Essai sur Postgres 17 : état de production simulé, puis deux passages.

## Reste
- Après déploiement : relancer une sauvegarde depuis Réglages › Sauvegardes et voir une ligne réussie.
- La restauration d'essai (`restore.md` § C).
