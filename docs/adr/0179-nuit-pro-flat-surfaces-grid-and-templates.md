# 0179. Nuit pro : surfaces plates, une grille, trois trames, et une couleur qui veut dire quelque chose

Statut : accepted (Charles, 10/12/2026 : « Accepter les décisions écrites déjà codées mais restées proposées. Oui, en bloc » ; choix de Charles du 04/12/2026 sur la carte « Garder le verre et les capsules, ou passer à Nuit pro plat ? » : « Nuit pro (surfaces plates) » ; maquette du Dashboard validée le même jour : « c'est beaucoup mieux… le dashboard refait, j'adore… refaire ça pour tout, pour tous les rôles »)
Date : 2026-12-04
Amende : l'ADR 0015, en lui ajoutant des briques et un garde-fou (le package, les jetons CSS et le pont Tailwind ne changent pas) ; `docs/design/README.md`, sections « Refonte du 19/10 : le Liquid Glass d'Apple » (« Deux couches » : le verre quitte les contrôles de page ; « La coquille » : la barre latérale et la capsule d'onglets deviennent plates, contenu limité à 1 280 px) et « Typographie, espacement, rayons ».

## Contexte

Le 04/12, à la grande recette, Charles trouve l'application « brouillonne, désordonnée, pas un SaaS moderne », Dashboard compris. Le diagnostic (hors dépôt, avec captures) trouve sept causes racines plutôt qu'une liste de pixels : un verre et des capsules qui donnent l'allure d'une application de téléphone à un outil de travail ; pas de grille ; une échelle de texte éclatée (des dizaines de tailles et de graisses dans le CSS des écrans) ; une couleur sans règle (rouge et ambre sur des états normaux, la réussite en cyan) ; des écrans qui s'expliquent trop ; trois niveaux d'onglets qui se ressemblent ; des règles écrites en prose et un CSS par écran, bien plus gros que le design system, avec des icônes dessinées à la main sur plusieurs grilles.

## Décision

1. **Surfaces plates.** Une carte est une surface plate avec un filet d'un pixel ; un contrôle de page (segment, sélecteur, bouton, onglet) est plat, rayon 6 px ; une carte, 10 px. Le verre reste pour ce qui flotte au-dessus de la page : menus, fenêtres, info-bulles. Une seule ombre, pour ce qui flotte.
2. **Ce qui reste** : la nuit chaude, le néon rouge comme seule lumière, Geist, Playfair Display pour le nom, Instrument Serif pour `whisper`, le logo, les couleurs d'argent validées, les animations, Nuit et Jour, PC et téléphone.
3. **Texte** : sept tailles (32, 28, 20, 16, 14, 13, 12), trois graisses (400, 500, 600), 14 par défaut.
4. **Espaces** sur une grille de 4, avec un rythme fixe (page, carte, entre cartes, entre bandes) pour le PC et le téléphone.
5. **Grille** de 12 colonnes, contenu de 1 280 px au plus, bascules à 640, 1 024 et 1 440 ; chaque écran prend l'une de trois trames : vue d'ensemble, liste, fiche.
6. **Couleur** : rouge = urgent, ambre = à faire au-delà du délai réglé dans le CRM, vert = ça va (`--nv-success` passe du cyan au vert), gris = info ; le néon = l'icône de la section active et au plus une action principale par écran. Une sélection reste neutre ; une ligne de liste aussi, sauf sa cellule anormale.
7. **Navigation** : deux niveaux au plus sous le menu (onglets soulignés, puis segment discret) ; le titre de page est le libellé du menu.
8. **Icônes** : une seule bibliothèque, par un dictionnaire unique (un sens → une icône) ; un écran n'en dessine pas.
9. **Garde-fou** : `pnpm design:drift` compte les écarts au design system dans les écrans (valeurs en dur dans le CSS, dessins et sélecteurs natifs hors des briques). Un cliquet dans `pnpm check` refuse toute hausse ; chaque lot fait baisser le compte, et à zéro il refuse tout écart (demande de Charles du 04/12 : « un design system unifié dans toute l'app… minutieux »).

Le détail (tableaux, jetons, trames) est dans [`docs/design/nuit-pro.md`](../design/nuit-pro.md).

## Conséquences

- Sept lots, une PR chacun, fusionnés dans l'ordre : 0 jetons et briques, 1 coque, 2 Dashboard, 3 listes, 4 fiche créatrice, 5 Paie et Réglages, 6 espaces chatteur et créatrice. Chacun avec les captures avant et après (Nuit et Jour, PC et téléphone), l'accord du fil Design, puis l'« ok captures » de Charles ; l'accord de Sécurité en plus si un lot touche aux contrats ou au serveur.
- Pendant la migration, deux langages cohabitent ; le garde-fou mesure ce qui reste.
- Un nouvel écran n'est pas créé par cette refonte : elle remet en forme les écrans existants. La fiche créatrice en sept onglets est une proposition soumise à Charles au lot 4.

## Alternatives rejetées

- **Garder le verre et corriger écran par écran** : traite les symptômes ; les mêmes écarts reviennent au prochain écran.
- **Changer d'identité (clair, couleurs neuves)** : Charles tient à la nuit et au néon ; le problème était l'ordre, pas la palette.
- **Une bibliothèque de composants toute faite** : force un style étranger et React dans l'extension (même raison que l'ADR 0015).
