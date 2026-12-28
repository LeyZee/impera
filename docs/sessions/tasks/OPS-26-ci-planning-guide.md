# OPS-26 Stabiliser les tests du planning et du guide de l’extension

Statut : review
Phase : exploitation
Dépend de : EQ-12, CREA-13
Branche : codex/ci-stabiliser-planning-guide

## Objectif

Rejouer les deux scénarios de la CI du 28 décembre 2026 indépendamment de la date et de la vitesse de navigation.

## Critères d’acceptation

- [x] Conserver la règle qui interdit de modifier un shift terminé et vérifier le rappel avant et après la prise de poste.
- [x] Vérifier séparément l’arrivée de la créatrice sur son accueil et l’accès du chatteur au guide.
- [x] Conserver les vérifications des accès du manager et du propriétaire.
- [ ] Confirmer la suite complète sur GitHub.

## Hors périmètre

Changer les autorisations, les migrations, le code livré ou les délais des tests.
