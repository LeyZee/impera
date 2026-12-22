# 2026-12-21 · Une seule page par créatrice, et le Dashboard du manager

- **Fil** : « Auditer chaque dashboard et la navigation » (Charles, 21/12 : « Oui, une seule page », « Ok maquette, code les deux »).
- **Fait** (ADR 0200) :
  - **Page d'une créatrice** : son Dashboard et l'Aperçu de sa fiche n'en font plus qu'un ; `/?creatrice=` y mène.
  - **La courbe « Le canal »** : `shell/figures/quay/`, partagée avec le Dashboard du propriétaire (fil « Appliquer l'avis d'agence »).
  - **Dashboard du manager** : `screens/dashboard/manager/`. Qui répond ce soir et les trous à remplir, « À toi », les fans
    sans personne, les rapports à valider, le mois, l'équipe, ses créatrices.
  - Briques partagées : `shell/WaitLine`, `shell/LyahName`, `FigureStrip`, `figure-tiles`, `dig-items`.
  - Retouches de Design (22/12) : noms au-dessus du trait de l'heure, colonne des noms à leur largeur, montants à l'euro,
    avatar dans l'en-tête de la fiche, aujourd'hui sans fond sur les petits anneaux, repère de la courbe entier au bord.
- **Tests** : modèles purs (`tonight`, `waits`, `sheet-model`, `quay-money`, `geometry`) et écrans (`ManagerPage`, `CreatorsPage`, `Quay`).
- **Reste** : rien sur ces deux écrans.
- **Découvertes** :
  - les branches « manager » d'`AgencyPage` et `forOwner` de `DashboardPage` ne servent plus : à retirer avec la refonte du Dashboard du propriétaire ;
  - le propriétaire peut encore ouvrir `/agenda/commandes` par l'adresse, sans entrée de menu ;
  - un chatteur hors shift ne lit pas Messages (EQ-13) : à poser à Charles.
