# PUB-04 Écran Publications : tous les réseaux au même endroit
Statut : in_progress (lot 1 en PR)
Phase : publication (ADR 0057, ADR 0181)
Dépend de : PUB-01 (canal Telegram, ADR 0162) ; CR-08, PUB-02 et l'ADR 0177 pour brancher Reveal, Instagram et X
Branche : celle du fil (avenant du 27/11/2026)

## Objectif (1 phrase)

L'agence voit et valide au même endroit ce qui part en public sous le nom de chaque créatrice, quel que soit le réseau.

## Contexte à lire

- Maquette validée par Charles le 03/12/2026 (fil Publications) ; ADR 0181 ; ADR 0162 § 3 (la relecture du canal).

## À faire (liste vérifiable)

### Lot 1 : l'écran de l'agence

- [x] Contrat `packages/contracts/src/publications.ts` (forme commune, verdict, semaine) et entrée « Publications » du menu du propriétaire.
- [x] Module `publications` (feuille) : verdict et vues pures, lecture des créatrices, routes `/v1/publications` et `/v1/publications/week`.
- [x] Source Telegram dans `wiring/publications.ts`.
- [x] Écran « À faire » (verdict, à valider par heure de départ, « Valider » en un geste, parti aujourd'hui, réseaux pas encore reliés) et « Semaine » (grille par réseau, un jour à la fois sur téléphone).
- [x] Tests : domaine, application, routes, source Telegram, écran.

### Lot 2 : la créatrice

- [ ] « Mon tableau » (Idées → À tourner → Programmé → En ligne), sur le Tournage existant.
- [ ] Carte « Ses réseaux » (comptes par réseau, plusieurs par réseau).

### Lot 3 : les autres réseaux

- [ ] Sources Reveal (feed et stories, CR-08), Instagram (PUB-02), X (ADR 0177), chacune quand son connecteur existe.
- [ ] Bilan de la semaine dans la proposition du dimanche, format en pause après trois ratés.

## Sécurité

Plafond du rôle de service relevé de 1 pour `modules/publications` : la liste des créatrices non archivées (identifiant, nom, fuseau) que l'écran du propriétaire lit pour toutes à la fois, en lecture seule, derrière `requireRole('owner')`. À relire par le fil Sécurité.

## Résultat

Lot 1 écrit, en PR. Reste : lots 2 et 3.
