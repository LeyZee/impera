# 2026-12-28 — Reprise de la sortie Lyah — in_progress

Fait : les deux échecs de la CI programmée sur `59c84de0` ont été retrouvés dans les journaux. #1487 a été relue sur `78b0cc6c` et fusionnée dans `main` à `9af209f8`. #1488 a été synchronisée, relue et testée sur `e770ba92`, puis fusionnée dans `main` à `db634151`. La CI complète a réussi sur chacune des têtes relues. `db634151` a le même arbre que `e770ba92` et sa CI de `main` est verte.

Vérifié localement : sur `e770ba92`, 35 tests du simulateur, 28 tests web, 6 cas d'intégration du planning, 31 cas d'accès et d'authentification, et 6 scénarios de bout en bout après compilation du web. Sur #1489 à `70d34837`, 368 tests ciblés de composition et d'envoi et 25 tests d'intégration ont réussi. Les tests utilisent des comptes fictifs.

Décisions : #1489 reste le brouillon de recette. #1485 et #1486 restent en pause. Aucun lancement d'évaluation payante. Aucun déploiement, accès à la production, envoi réel ou activation.

Découvertes : #1478 est toujours à `aeb80589`. Seule la branche de #1485 en descend sur GitHub. Les sauvegardes disponibles ne contiennent pas la suite recherchée. La branche de #1478 reste hors de la sortie. Avant le report, #1344 n'incluait pas `0eb0032d`, alors tête de #1340. L'empilement a été rattrapé dans `d70bd8cf`.

Reste : Terminer la relecture de cohérence et les captures sur les révisions d'origine. Attendre la confirmation du retour du quota Grok avant les évaluations. La version réellement en ligne reste à relever sur autorisation de déploiement.

Synchronisation observée sur GitHub : #1430 `ae034514`, #1434 `5b13a8d2`, #1432 `7e391488`, #1379 `293f1508`. Le nouveau `main` est un parent direct des quatre têtes. Les quatre CI ont réussi sur ces têtes.

Corrections préparées : #1340 à `e5768f51`, avec un test qui reproduit le cas du compliment et 330 tests ciblés réussis. Fusion locale de #1388 et #1428 à `a9fa01f9`, avec le cas de retrait avant lecture reproduit puis 28 tests d'envoi réussis. Le report de #1344 a réussi 335 tests ciblés en copie de travail. Ces résultats locaux ne valent que pour les révisions testées. Confirmer les têtes et les contrôles GitHub avant de relancer la recette commune.

Recette locale : les 12 scénarios de bout en bout sont passés. La première suite unitaire s'est arrêtée sur une empreinte d'extension incorrecte, reproduite à l'identique sur Linux et Windows. La commande du dépôt a généré la version de recette `0.1.118`. Les 27 tests de build de l'extension ont réussi sur Linux après régénération. La suite d'intégration locale complète a rencontré une saturation de la mémoire partagée de PostgreSQL pendant des migrations de test. L'intégration découpée de GitHub est attendue. Les contrôles d'empreinte des branches locales #1340, #1388 et #1344 ont aussi réussi séparément.

Report publié : #1340 `e5768f51`, #1344 `d70bd8cf`, #1428 `d77cac38`, #1388 `a9fa01f9`, #1379 `c9e5a753`. #1344 intègre la dernière révision de #1340. Le contrôle conjoint de retrait est sur #1388, qui intègre #1428. La réserve sur l’ancienne tête de #1379 a conduit à une correction validée par 137 tests de gardes en local. Les huit CI ont réussi sur les têtes publiées.

La recette #1489 est reconstruite sur `8c9304b5`, avec les huit têtes GitHub et `db634151` en parents. Arbre local et GitHub identiques (`ab3a2c7a`). La PR cible `main` et reste en brouillon. La CI complète `52360819701` a réussi sur ce SHA. Unitaires, quatre lots d'intégration et tests de bout en bout sont verts. L'extension de la recette est en `0.1.118`. La suite d'intégration locale complète a buté sur la mémoire partagée de PostgreSQL. La validation complète d'intégration citée ici est celle de GitHub.

Candidats à suppression : aucun.

## 28/12 — Relectures techniques et preuve visuelle

Les commentaires de relecture de sécurité mentionnent les SHA complets sur les huit PR Lyah. #1430 commentaire 8161063216, #1434 8161066182, #1432 8161067593, #1379 8160731225, #1428 8161064761, #1388 8161070762, #1340 8161072127, #1344 8161069321. La relecture de #1388 après évaluation est encore prévue. Le contrôle de secrets est vert sur ces révisions.

La galerie locale contient 36 captures web de la recette intégrée et 12 du Copilote prises sur les SHA de #1430, #1340 et #1344. Les essais utilisent des comptes fictifs, avec les thèmes Nuit et Jour et des largeurs d'ordinateur et de téléphone.

#1390 reste un essai en brouillon. Son ancienne CI avait écarté les suites à cause du statut de brouillon. Elle a été synchronisée avec `db634151` sur `6c15f2ec` et la CI ordinaire `52364014841` a été lancée manuellement, sans clé de modèle.

Aucune évaluation payante. Total 0 €. La passe attend le retour du quota, prévu le 29 décembre. Le plafond courant du workflow est par lancement. Relever le total après chaque mesure avant d'engager la suivante. Aucun accès à la production, aucune activation et aucun envoi réel.

## 28/12 — Cohérence et budget avant évaluation

#1432 `e187fb1f` corrige deux consignes contradictoires. Trois tests ont reproduit le défaut. Après correction, 346 tests ciblés passent sur la PR et 364 dans la recette `f1fbb041`. Les CI complètes de #1432 (52366768374) et #1489 (52366847656) sont vertes. La recette conserve les huit têtes et son extension 0.1.118. La galerie locale rassemble 72 captures sur comptes fictifs, avec les thèmes Nuit et Jour et des vues à largeur d'ordinateur et de téléphone.

La CI complète de #1390 `6c15f2ec` est verte (52364014841). Relecture technique au commentaire 8161346543. La branche expérimentale reste en brouillon.

#1491 `4e762873` est le correctif d'exploitation pour afficher le coût estimé de chaque passe, y compris si elle est rouge, et accepter un plafond de lancement réduit. Treize tests de comptage et de planification passent. CI ordinaire 52366892586. La fusion après CI a été autorisée pour ce correctif. Les deux workflows d'évals planifiés sont désactivés temporairement sur accord explicite. Le workflow manuel par PR reste actif. Aucun run automatique en file après vérification.

Les deux dernières évals historiques de main ont échoué sur la sonde en raison du quota. Aucun cas de la suite n'a tourné dans ces deux exécutions. Elles ne constituent pas une référence de comparaison. Aucun appel payant fait pour ce lot.

La CI manuelle de #1491 (52366892586) est verte. La relecture technique est au commentaire 8161599958 sur `4e762873`. GitHub exige également la CI de PR après le passage à l’état prêt. Cette exécution est 52368985771. La fusion reste soumise à ce contrôle.

Répétition locale sur la recette `f1fbb041` : installation vide réussie. Mise à niveau de la version de Noël indiquée dans la passation (`84c66d96`, dernière migration `0366`, 279 migrations) vers `0383` (293 migrations) réussie. Deux comptes fictifs, isolation des données et réglage d’audience fermé par défaut vérifiés. Un deuxième passage des migrations ne modifie pas le nombre appliqué. Ces deux tests tournent sur un serveur PostgreSQL jetable. Ils sont à répéter sur le `main` final. La version effectivement en production n’a pas été vérifiée.

## 28/12 — Contrôle des coûts fusionné et révisions synchronisées

#1491 a été fusionnée avec autorisation après la réussite de la CI manuelle et du contrôle requis 52368985771. Nouveau `main` `241ee9df4070b95711b53d1a451fcf239ca5af37`, CI `52371277022`. Les déclenchements planifiés `evals-nightly.yml` et `evals.yml` sont en pause et `evals-pr.yml` reste actif. Aucun appel de modèle effectué pour ce lot.

| PR | Commit synchronisé | Relecture sur le commit | CI ordinaire |
| --- | --- | --- | --- |
| #1430 | `ad8e533d5a9059e50db6847ed62c8b936f8c9b40` | 8162215437 | 52371346210 |
| #1434 | `17d9ac2b2bd4f1aead6f0d39b3de86572cf4d5cc` | 8162213943 | 52371345257 |
| #1432 | `febf06accd7442ba8aa109b6163b1235f80388d8` | 8162219713 | 52371347833 |
| #1379 | `1776797ff8bf558a29648f65ee43a5239ba47237` | 8162212584 | 52371347999 |
| #1428 | `b574078235afd419ddbb10d03bb3c02281edbec9` | 8162224841 | 52371394985 |
| #1388 | `205f93703db12289305b02793cf0e3044d60c6fd` | 8162221742 | 52371465657 |
| #1340 | `376a2ec58461068939680cbe7ea73f00d1e40a86` | 8162210698 | 52371354360 |
| #1344 | `392a8109d9dc45b711347a8e83ee9d90d8e35eee` | 8162216855 | 52371462166 |
| #1390 | `bfaf7a76465063851ac8a678552dcc852157fe99` | 8162223281 | 52371448824 |

Les neuf arbres correspondent à leur ancienne tête avec les seuls quatre fichiers du contrôle des coûts intégrés. Les sources web et extension restent identiques aux captures. #1388 est empilée sur la nouvelle tête #1428 et #1344 sur la nouvelle tête #1340. L'essai #1390 reste en brouillon et hors fusion. La relecture de #1388 après évaluation est toujours prévue.

#1489 est maintenant à `5db5e262f91344bd4ffdabcd65e65fde65c77099` (arbre `f04d4ab51b848b3accdafc0d36cb9fae889edb41`). Les huit révisions et le nouveau main figurent dans son ascendance. Elle ne contient pas l'essai #1390. CI ordinaire manuelle `52371621269`. La PR reste en brouillon de recette, hors fusion. Les onze CI citées ici ont réussi sur les SHA indiqués. La CI manuelle de #1489 a fait réussir les treize contrôles, avec les suites unitaires, d’intégration et de bout en bout.

Clôture au 28/12 : les vérifications ordinaires sont terminées. La prochaine condition est le retour confirmé du quota Grok, attendu le 29/12. Aucun lancement payant pour ce lot, total 0 €. La mesure historique la plus récente sur main s’est arrêtée à la sonde de quota. Les deux déclenchements planifiés restent suspendus temporairement selon l’accord donné. Aucune PR produit Lyah n’a été fusionnée et aucune version n’a été déployée. #1478 reste au commit `aeb80589`. Sa suite est introuvable aux emplacements vérifiés. #1485 et #1486 sont encore en brouillon.

## Vérification du quota pour la passe

Le 28/12, le tableau de bord du fournisseur indique que le quota API hebdomadaire est encore épuisé. Le renouvellement est affiché pour le 29/12 en UTC. Zéro évaluation lancée et 0 € engagé pour cette passe. Les deux déclenchements planifiés restent suspendus. Aucun déploiement.
