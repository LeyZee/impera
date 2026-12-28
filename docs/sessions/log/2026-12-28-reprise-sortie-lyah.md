# 2026-12-28 — Reprise de la sortie Lyah — in_progress

Fait : les deux échecs de la CI programmée sur `59c84de0` ont été retrouvés dans les journaux. #1487 a été relue sur `78b0cc6c` et fusionnée dans `main` à `9af209f8`. #1488 a été synchronisée, relue et testée sur `e770ba92`, puis fusionnée dans `main` à `db634151`. La CI complète a réussi sur chacune des têtes relues. `db634151` a le même arbre que `e770ba92`.

Vérifié localement : sur `e770ba92`, 35 tests du simulateur, 28 tests web, 6 cas d'intégration du planning, 31 cas d'accès et d'authentification, et 6 scénarios de bout en bout après compilation du web. Sur #1489 à `70d34837`, 368 tests ciblés de composition et d'envoi ont réussi. Les tests utilisent des comptes fictifs.

Décisions : #1489 reste le brouillon de recette. #1485 et #1486 restent en pause. Aucun lancement d'évaluation payante. Aucun déploiement, accès à la production, envoi réel ou activation.

Découvertes : #1478 est toujours à `aeb80589`. Seule la branche de #1485 en descend sur GitHub. Les sauvegardes disponibles ne contiennent pas la suite recherchée. La branche de #1478 reste hors de la sortie. #1344 contient une ancienne révision de #1340, mais pas `0eb0032d`, la tête actuelle.

Reste : confirmer la CI de `main` sur `db634151`. Reporter les corrections de #1489 sur les PR concernées. L'audit local de la fusion des huit têtes a repéré le contrôle de retrait avant lecture, son test de non-régression, un doublon dans la fixture d'envoi, l'articulation des consignes de tour, les adaptations de fixtures et d'instantanés et la réconciliation de la version de l'extension. Résoudre puis vérifier les recouvrements avant de certifier l'identité de la recette reconstruite.

Candidats à suppression : aucun.
