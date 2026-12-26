# 2026-12-25 — « Rejouer tes refus » au Playground — done

**Fait.** Sur « Oui, code-le » de Charles (maquette du jour) :

- « Voir tes refus » ouvre la liste de ce qui a été rejeté pour la créatrice jouée ; « Rejouer » fait répondre Lyah au même moment avec sa fiche, sa voix et ses exemples du jour ; avant et après côte à côte, trois gestes, « Annuler », « Refus suivant » ;
- les tables `playground_cases` et `playground_case_runs`, créées par l'ADR 0103 et jamais servies, portent les rejeux : aucune migration ;
- « Règle / Test » retiré (rangé, jamais relu) ; une correction devient un exemple sans étape de plus ;
- raison de rejet « Trop froide ».

**Pas fait.** Aucun vrai rejeu lancé : il est payant, il attend l'accord chiffré de Charles et le retour du quota. Un script en cours au moment du refus n'est pas repris.

**Décisions.** Avenants du 25/12 aux ADR 0102 et 0103 : pas de juge IA, le taux ne bouge pas, rien n'est rejoué tant qu'elle n'a pas changé, un « Oui » sur un rejeu entre dans la banque.

**Découvertes.** La conversation en cours garde la banque lue au choix de la version : un exemple ajouté depuis un refus n'y sert qu'après « Recommencer » ou un nouveau choix.

**Candidats à suppression.** Les valeurs `rule` et `test` de la destination, gardées pour lire les anciennes notes.

**Vérifié.** Tests du module, de l'écran et des contrats ; captures du vrai écran sur données inventées. Aucun appel payant.
