# 2026-12-22 · Écrans vides : une phrase, une action

- **Fil** : « Appliquer l'avis d'agence sur Impera » (point 4).
- **Une seule brique** : `Empty` de `apps/web/src/shell/states.tsx`. `shell/Empty.tsx` et la classe `nv-empty-state` ont disparu.
- **La règle tient dans le type** : une action, ou une ligne quand la personne n'a rien à faire elle-même ; jamais les deux.
- **Repris** : une trentaine d'écrans. Des actions neuves là où il n'y en avait pas : écrire le premier script, choisir l'heure du lundi, aller à Créatrices depuis le planning d'équipe, voir tous les médias quand un filtre ne garde rien.
- **Visuel** : l'icône à l'encre douce quand la carte est seule à l'écran, aucune dans une carte qui a déjà un titre. La rive du Canal, essayée sous l'icône, est retirée (Design : elle reste au héros).
- **Factures** : « Remplis ton dossier » seulement quand il retient vraiment la facture, sinon elle arrive avec le premier relevé validé.
- **Laissé** : À relire (`CorrectionsPage`), porté par un autre fil.

## Textes divisés par deux (point 6)

- **Règle** : un texte reste s'il dit une conséquence, une limite ou un geste ; il part s'il répète le titre ou ce que l'écran montre.
- **Repris** : 75 textes d'aide de la fiche créatrice, de l'équipe, du Dashboard, de l'agenda, du coffre et du Playground, 1 950 mots ramenés à 1 100. Un en-tête à onglets garde une ligne courte (règle COH-01, `page-lead.test.ts`).
- **Pas touché** : les messages d'erreur, les textes sur l'âge, les libellés lus par un lecteur d'écran, et les écrans de Paie et de Réglages, repris par le fil de la refonte.
