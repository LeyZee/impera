# 2026-12-28 — Reprise de la sortie Lyah — in_progress

Fait : les deux échecs de la CI programmée sur `59c84de0` ont été retrouvés dans les journaux. #1487 a été relue sur `78b0cc6c` et fusionnée dans `main` à `9af209f8`. #1488 a été synchronisée, relue et testée sur `e770ba92`, puis fusionnée dans `main` à `db634151`. La CI complète a réussi sur chacune des têtes relues. `db634151` a le même arbre que `e770ba92` et sa CI de `main` est verte.

Vérifié localement : sur `e770ba92`, 35 tests du simulateur, 28 tests web, 6 cas d'intégration du planning, 31 cas d'accès et d'authentification, et 6 scénarios de bout en bout après compilation du web. Sur #1489 à `70d34837`, 368 tests ciblés de composition et d'envoi et 25 tests d'intégration ont réussi. Les tests utilisent des comptes fictifs.

Décisions : #1489 reste le brouillon de recette. #1485 et #1486 restent en pause. Aucun lancement d'évaluation payante. Aucun déploiement, accès à la production, envoi réel ou activation.

Découvertes : #1478 est toujours à `aeb80589`. Seule la branche de #1485 en descend sur GitHub. Les sauvegardes disponibles ne contiennent pas la suite recherchée. La branche de #1478 reste hors de la sortie. #1344 contient une ancienne révision de #1340, mais pas `0eb0032d`, la tête actuelle.

Reste : Reporter les corrections de #1489 sur les PR concernées. L'audit local de la fusion des huit têtes a repéré le contrôle de retrait avant lecture, son test de non-régression, un doublon dans la fixture d'envoi, l'articulation des consignes de tour, les adaptations de fixtures et d'instantanés et la réconciliation de la version de l'extension. Résoudre puis vérifier les recouvrements avant de certifier l'identité de la recette reconstruite.

Synchronisation observée sur GitHub : #1430 `ae034514`, #1434 `5b13a8d2`, #1432 `7e391488`, #1379 `293f1508`. Le nouveau `main` est un parent direct des quatre têtes. Les quatre CI ont réussi sur ces têtes.

Corrections préparées : #1340 à `e5768f51`, avec un test qui reproduit le cas du compliment et 330 tests ciblés réussis. Fusion locale de #1388 et #1428 à `a9fa01f9`, avec le cas de retrait avant lecture reproduit puis 28 tests d'envoi réussis. Le report de #1344 a réussi 335 tests ciblés en copie de travail. Ces résultats locaux ne valent que pour les révisions testées. Confirmer les têtes et les contrôles GitHub avant de relancer la recette commune.

Recette locale : les 12 scénarios de bout en bout sont passés. La première suite unitaire s'est arrêtée sur une empreinte d'extension incorrecte, reproduite à l'identique sur Linux et Windows. La commande du dépôt a généré la version de recette `0.1.118`. Les 27 tests de build de l'extension ont réussi sur Linux après régénération. La suite d'intégration de cette recette est en cours. Les contrôles d'empreinte des branches locales #1340, #1388 et #1344 ont aussi réussi séparément.

Candidats à suppression : aucun.
