# SEC-20 Le manager et les relevés de commissions des créatrices de sa liste
Statut : review
Phase : exploitation
Dépend de : SEC-19, ADR 0081 § 5 (liste du manager), EQ-04
Branche : claude/project-thread-bfbfaz (branche imposée par la session)

## Objectif
Un manager actif ne lit et ne valide un relevé de commissions que si toutes les créatrices du relevé sont dans sa liste. Sinon le relevé est celui du propriétaire.

## Contexte à lire
`apps/api/src/modules/payroll/infra/statement-reach.ts` ; `apps/api/src/modules/payroll/infra/read-store.ts` (`period`, `periods`) ; `apps/api/src/modules/payroll/infra/validation-store.ts` ; la fiche SEC-19.

## À faire
- [x] Lecture d'une quinzaine : un manager reçoit les relevés qu'il atteint, et le sien.
- [x] Liste des quinzaines : ses décomptes et ses sommes portent sur ces relevés seulement.
- [x] Validation : un relevé qu'il n'atteint pas est introuvable pour lui.
- [x] Tests d'intégration.

## Critères d'acceptation
- Un relevé dont une ligne est sur un compte d'une créatrice hors de sa liste : absent de sa lecture, absent de ses décomptes, validation introuvable.
- Un relevé sans ligne (un report, une prime seule) ne porte aucun chiffre d'une créatrice : tout manager actif l'atteint, comme avant.
- Le propriétaire et un membre : rien ne change. Le relevé d'un manager reste le sien à lire, jamais à valider.

## Hors périmètre
Les primes, malus et ajustements listés par quinzaine, et les factures : ils tiennent à un membre, pas à une créatrice. Les écrans : aucun ne change, un manager voit moins de lignes.

## Notes de session
- La règle est dans le code du module ; les politiques de la base restent celles d'un manager actif, comme pour SEC-19.
- Les comptes d'une créatrice se lisent créatrice par créatrice (leur politique les tient à une seule) ; la transaction est rendue sans créatrice.

## Résultat
Code et tests faits.
