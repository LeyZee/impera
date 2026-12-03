# SEC-19 Le manager borné aux créatrices de sa liste, le malus aux chatteurs
Statut : review
Phase : exploitation
Dépend de : ADR 0081 § 5 (liste du manager), EQ-03, EQ-04
Branche : claude/project-thread-bfbfaz (branche imposée par la session)

## Objectif
Un manager actif n'est « l'agence » que pour les créatrices de sa liste dans les rapports de fin de shift, comme il l'est déjà pour les retours de shift, les ventes à attribuer et le coffre. Son malus ne vise qu'un chatteur.

## Contexte à lire
`packages/db/src/client.ts` (`onCreatorList`) ; `apps/api/src/modules/scheduling/infra/report-store.ts` ; `apps/api/src/modules/scheduling/infra/feedback-store.ts` (la même règle, déjà en place) ; `apps/api/src/modules/payroll/domain/entries.ts`.

## À faire
- [x] Rapports de fin de shift : hors de sa liste, un manager lit et écrit comme n'importe quel membre (les rapports de ses propres shifts), ne voit pas ceux d'un collègue et ne valide ni ne renvoie rien.
- [x] Malus : un manager n'en pose ni n'en annule sur un autre manager ; le propriétaire le peut toujours.
- [x] Tests d'intégration des deux règles.

## Critères d'acceptation
- Un manager hors de la liste d'une créatrice : panneau d'un shift d'un collègue introuvable, liste sans ce shift ni son rapport, validation et renvoi refusés ; son propre shift chez elle garde son rapport.
- Un manager de sa liste et le propriétaire : rien ne change.
- Malus d'un manager sur un manager : refusé, rien n'est écrit ni audité.

## Hors périmètre
Les relevés de paie : un relevé appartient à un membre, pas à une créatrice ; la règle qui borne un manager là-dessus est un choix de droits à faire par Charles. L'écran des malus (la liste « Pour » d'un manager propose encore les managers ; le serveur refuse avec « Réservé au propriétaire »).

## Notes de session
- Hors de sa liste, le lecteur est ramené au périmètre d'un membre dans le code ; les politiques de la base restent celles d'un manager actif, comme pour les retours de shift.

## Résultat
Code et tests faits. Restent : la décision sur les relevés de paie ; la liste « Pour » de l'écran des malus.
