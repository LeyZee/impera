# EQ-30 Les repères du chatteur et le nouvel écran « Mon bilan »
Statut : in_progress (« ok plan bilan », 10/12/2026 ; « ok maquette mon-bilan », 10/12/2026)
Phase : équipe (ADR 0170 §§ 40 à 48, méthode § 10.18-30 à 35)
Dépend de : l'auteur de chaque message (lot 3, fil Bilan) ; les fautes vues par le code et le registre des promesses (lot 5) et la relecture (lot 6), fil Agent
Branche : claude/project-thread-cohhca-reperes

## Objectif
Lot 4 du plan « bilan automatique des chatteurs » : pour chaque chatteur, chaque créatrice et chaque période, les repères calculés par le code sans IA, comparés à sa période précédente, avec la couverture de la synchro qui marque le bilan « partiel ». Puis lot 7 : « Mon bilan » refait selon la maquette validée (`maquettes/mon-bilan/`, hors dépôt).

## À faire
- [x] Contrat `chatter-benchmarks` : réglages du propriétaire (bornes techniques seules, aucun seuil de la méthode), repères d'une période, vue avec la période précédente.
- [x] Calcul pur `team/domain/benchmarks.ts` et ses tests sur données inventées : un bilan partiel laisse les délais et les omissions à vide, jamais à zéro.
- [ ] Réglages saisis par le propriétaire (table, route, champ dans Réglages ; maquette et OK Design avant le champ).
- [ ] Lecteur en base, une fois l'auteur gardé sur chaque message (lot 3) ; registre des promesses au lot 5.
- [x] Contrat `period-review`, service et routes `/v1/team/review/periods` (lecture, notes, phrases) : la source est vide (`NO_PERIOD_REVIEWS`) tant que les lots 3, 5 et 6 manquent.
- [x] Écran Moi › Mon bilan (lot 7) : auto-évaluation, bilan, partiel, suivi, mi-parcours, état vide ; tests sur données inventées.
- [ ] Captures, OK Design, Sécurité.
- [ ] Le stockage des bilans de période, des questions du propriétaire et des réglages de la forme (nombre de phrases), avec la file « à valider » du propriétaire (§ 46) : avec la relecture du lot 6.
- [x] Lot 5, sans IA : les remarques que le code voit (deux fautes, les ventes réussies), la file du propriétaire et le niveau de chaque faute, côté serveur (ADR 0170 §§ 49 à 52, migration `chatter_remarks`).
- [x] Les écrans du propriétaire pour ce lot : relier, changer ou écarter un nom de Reveal (Équipe › Comptes Reveal), décider une remarque et saisir une faute (Équipe › Rapports). Maquette validée le 23/12/2026 (ADR 0170 § 53).
- [ ] Les fautes de délai et d'omission, une fois leurs réglages saisis.
- [ ] Une ligne dans Aujourd'hui quand un bilan attend ses notes.
