# 2026-12-21 : refonte Nuit pro, lot 9 (écrans du chatteur)

Fait :

- Aujourd'hui : « Mes rapports » donne d'abord la commission estimée (route existante de l'estimation), le brut devient un détail ; « À faire » et « Ma progression » sont des listes à filets, plus des cartes dans la carte ; le trou du téléphone entre les deux colonnes est fermé (`align-content: start`, aussi sur Commissions et Trophées).
- Commissions : un nom de carte à la taille de Paie, records en tuiles neutres (vert réservé au point et au record du jour).
- Trophées : cadre plat, nom en Geist, sans halo rouge ni ombre ; les écussons, validés en maquette, ne changent pas.
- Planning de l'équipe : la grille prend la page sur ordinateur.
- Notifications : chiffre des non lues sur « Moi » et « Compte » au téléphone (`shell/unseen-notifications.ts`), état vide de la brique commune.
- `nv-note` passe au rayon de contrôle (design system, extension comprise).

- Retouches de Design : le choix du planning est un segment commun et l'en-tête ne bouge plus d'une vue à l'autre ; chaque membre a sa teinte dans la grille ; « Mon bilan » s'aligne sur ses voisins tant qu'il est vide ; records sans pastille ; refus des notifications dans un `nv-note`.
- Aujourd'hui en poste : « À qui parler » au gabarit des autres cartes, et l'écran dit « Messages », le nom du menu, plus « Suivi ».

- Exports au téléphone : « Préparer le récapitulatif » n'est plus écrasé (la largeur pleine d'un champ jouait sur la hauteur).

Pas fait : l'atelier et Lyah › Aperçu (fil « Appliquer l'avis d'agence »).

Découvertes : l'icône de téléphone de « Dans mon téléphone » est dessinée à la main, le dictionnaire n'a que l'appel.
