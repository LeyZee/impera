# 2026-12-23 · Dashboard : moins de bruit, anneaux, canal vivant

- **Fil** : « Appliquer l'avis d'agence sur Impera ». Demande de Charles : trop d'informations et d'alertes, des anneaux, des survols, un néon et un reflet bien plus visibles.
- **Ordre de la page** : le chiffre du mois et son canal, « À toi » à côté de Lyah, les deux anneaux, les créatrices, « Pour creuser » en tuiles, puis l'agence en une ligne. Rien n'est supprimé.
- **« À toi »** : la première chose à faire en grand avec le seul bouton plein, les autres urgences visibles dessous, le reste replié sous une phrase. « Aucun fan ne t'attend » seulement quand la file est lue.
- **Menu** : un seul chiffre, les fans qui attendent. Équipe et Paie gardent un point, leur compte en mots pour un lecteur d'écran.
- **Canal** : scène dessinée sur `canvas` (`shell/figures/quay/city.ts`), prop `city` de `Quay` ; les autres écrans qui utilisent `Quay` ne changent pas. L'animation s'arrête d'elle-même.
- **Briques à reprendre ailleurs** : `MoneyDonut`, `shell/hand-light.ts`, `DigTiles`.
- **Règles écrites** : `docs/design/nuit-pro.md` (hiérarchie, survol, ville du Dashboard), ADR 0106 avenant du 23/12.
- **Découvertes** : à la largeur d'une tablette, le titre passait sous la barre de période ; corrigé ici pour le Dashboard seul.
