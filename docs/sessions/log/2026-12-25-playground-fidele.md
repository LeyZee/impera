# 2026-12-25 — Le Playground fait parler la vraie Lyah — done

**Fait.** Audit du Playground contre `draft-composer`, puis correction des écarts :

- sa persona passe entière, telle que `composerFields` la lit (elle perdait le silence court et la reprise des questions) ;
- un mot d'alerte de sa fiche passe la main avant tout modèle ;
- `infra/kept-of-him.ts` garde du fan ce que la prod garde entre deux messages : ventes gelées (argent, détresse), soin ouvert, silence court, problème de vente déjà traité, preuves demandées, rencontre, plus gros achat ;
- une réponse régénérée repart de l'état d'avant le message, notes comprises ;
- les notes réservées au cerveau ne vont plus à la voix ;
- `GUARD_CONFIRM` est lu ici comme pour ses vrais brouillons ;
- le taux ne mélange plus la persona fictive et une créatrice ;
- l'écran dit « Elle boude » pendant le silence court et nomme le mot d'alerte.

**Pas fait.** Rejouer les refus avec la version du jour (avant et après côte à côte), et retirer le choix « Règle / Test » que rien ne lit : maquette d'abord, relue par Design.

**Décisions.** Tout champ de `ComposeTurnInput` est classé dans `FIELDS` (`parity.test.ts`) : donné, ou pas simulé avec sa raison. Un champ ajouté en prod ne compile pas sans ce choix. Un soin ouvert le reste jusqu'à « Recommencer ».

**Découvertes.** En prod, un signal faible sur l’âge ouvre le mode soin (`known.signs` garde `minor_hint`), alors que la décision du 10/12 dit « neutre ». Le Playground reste neutre ; le fil Agent corrige la prod dans sa propre PR.

**Candidats à suppression.** Aucun.

**Vérifié.** Tests du module et de l'écran, `pnpm check`. Aucun appel payant.
