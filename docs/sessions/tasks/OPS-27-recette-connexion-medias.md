# OPS-27 Connexion et limite des médias en recette

Statut : review
Phase : exploitation
Dépend de : OPS-26
Branche : codex/recette-connexion-limite-media

## Objectif

Rejouer les tests de connexion et de limite du simulateur sur les machines de développement et en CI.

## Critères d’acceptation

- [x] Vérifier le tableau de bord après le deuxième facteur, avec ou sans proposition de clé d’accès.
- [x] Tester le corps HTTP à la limite exacte puis un octet au-dessus. Maintenir le test d’envoi d’image par le client HTTP.
- [ ] Vérifier les droits et l’isolation des comptes avec des données fictives.
- [ ] Rejouer les parcours de stockage avec MinIO dans la CI.

## Hors périmètre

Modifier le produit, ses droits, les délais ou les limites des médias.
