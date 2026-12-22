# 2026-12-22 · « Le canal » sur trois écrans

- **Fil** : « Appliquer l'avis d'agence sur Impera » (points 1 et 3 de l'avis). Maquettes validées par Charles le 22/12.
- **Dashboard du propriétaire** : le mois en néon sur l'eau (`shell/figures/quay`), « À toi » à droite, une ligne Lyah, les créatrices et « En ce moment » côte à côte, les analyses repliées dans « Pour creuser ». Les tuiles de chiffres et la ligne Équipe ont disparu : leur contenu est dans le héros et dans « En ce moment ».
- **Lyah › Aperçu** : avant sa première nuit, son nom en enseigne et ce qui lui manque ; ensuite, ce qu'elle a vendu, ses cinq voyants, qui répond, pourquoi elle passe la main.
- **Aujourd'hui de la modèle** : sa part du jour et son mois en néon, « Déposer », une seule liste « À faire » (demandes de l'agence, agenda, propositions), son équipe en trois lignes repliées. L'anneau du jour, « À déposer », « Propositions de l'agence » et les trois compteurs de fans sont fondus dans la liste ou restent dans Chiffres.
- **Contrat** : `CreatorEarnings.days`, sa part jour par jour. `lines` s'arrête à 300 ventes ; une courbe ne peut pas s'arrêter avec elles. Rien de neuf sur le vendeur.
- **Contrat, suite des relectures de Design** : `CreatorEarnings.since` (depuis quand le registre est lu : pas de comparaison avec un mois à moitié lu), `LyahToday.sales` (le nombre de ventes, à côté du montant) et `LyahOverview.tonight` (cette nuit heure par heure). Comptes et montants de l'agence, propriétaire seul ; `since` ne regarde que les ventes de la modèle qui lit.
- **Relectures de Design** : un mois sans vente est une ligne éteinte posée sur la rive ; la scène remplit la hauteur de sa carte ; une seule courbe n'a pas de légende ; montants du héros à l'euro ; « Nuit par nuit » absent quand il n'y a qu'une nuit.
- **`main` fusionné** (lot 5 des listes), extension en 0.1.34 parce que `components.css` change.
- **Vérifié** : tests web des dossiers touchés, `creator-earnings`, captures Nuit et Jour, ordinateur et téléphone, sur la pile de recette.
- **Découvertes** : les émojis de Contenu attendent le dictionnaire d'icônes ; ils ne sont pas touchés ici.
- **Brique `figures/quay`** : celle de `main` (#1324) est reprise telle quelle, seule l'enseigne `QuaySign` s'y ajoute ; dans une carte plus haute, l'eau descend jusqu'aux dates.
