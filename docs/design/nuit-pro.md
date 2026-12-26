# Nuit pro : le système de mise en page d'Impera

Choisi par Charles le 04/12/2026 (carte « Garder le verre et les capsules, ou passer à Nuit pro plat ? » : Nuit pro), maquette du Dashboard validée le même jour (« c'est beaucoup mieux… refaire ça pour tout, pour tous les rôles »). Diagnostic et maquette : `/mnt/project-files/recette/2026-12-04/refonte-saas/` (hors dépôt).

Ce document remplace, pour la mise en page, les sections « Le verre », « Typographie, espacement, rayons » et « Hiérarchie » de `README.md` à mesure que les lots migrent les écrans. Les règles de Charles qui y sont écrites (la règle d'écran, la hiérarchie d'abord, une icône se lit sans son texte, un graphique répond et bouge) restent en vigueur ; Nuit pro dit comment les tenir.

## Ce qui reste

La nuit chaude, le néon rouge comme seule lumière, Geist pour l'interface, Playfair Display pour le nom (`--nv-font-wordmark`), Instrument Serif pour `whisper`, le logo, les couleurs d'argent validées (bleu de l'agence, rose des créatrices, cyan des types de vente), les animations à l'entrée et au survol, Nuit et Jour, PC et téléphone.

## Ce qui change

Le verre et les capsules quittent le contenu et les contrôles de page. Une carte est une surface plate avec un filet d'un pixel ; un contrôle (segment, sélecteur, bouton) est plat, rayon 6 px. Le verre reste pour ce qui flotte au-dessus de la page : menus, fenêtres, info-bulles, et au téléphone la barre d'onglets et la barre d'enregistrement. Au PC, une barre qui flotte dans la page (enregistrement d'une fiche) est une plaque opaque, surface relevée, rayon de carte.

## Une règle par problème

### Texte : 7 tailles, 3 graisses

| Rôle             | Jeton                | Taille                   | Graisse                |
| ---------------- | -------------------- | ------------------------ | ---------------------- |
| Chiffre héros    | `--nv-text-metric`   | 32 px (22 sur téléphone) | 600                    |
| Titre de page    | `--nv-text-title-1`  | 28 px (22 sur téléphone) | 600                    |
| Titre de section | `--nv-text-title-2`  | 20 px                    | 600                    |
| Titre de carte   | `--nv-text-headline` | 16 px                    | 600                    |
| Texte (défaut)   | `--nv-text-body`     | 14 px                    | 400, 500 pour l'accent |
| Secondaire       | `--nv-text-footnote` | 13 px                    | 400                    |
| Légende          | `--nv-text-caption`  | 12 px                    | 500                    |

Graisses : 400, 500, 600 seulement. `large-title`, `callout` et `hero` disparaissent des écrans au fil des lots.

### Espaces

Grille de 4 : 4, 8, 12, 16, 24, 32, 48 (`--nv-space-1` à `-12`, sans `-5` ni `-10` dans les écrans). Rythme fixe :

| Où                                     | PC  | Téléphone |
| -------------------------------------- | --- | --------- |
| Marge de page                          | 32  | 16        |
| Intérieur de carte                     | 20  | 16        |
| Entre deux cartes                      | 16  | 12        |
| Entre deux bandes de page              | 32  | 24        |
| Entre un titre de carte et son contenu | 16  | 12        |

### Rayons et surfaces

Rayons : 6 px pour un contrôle, 10 px pour une carte, rond seulement pour un avatar, une pastille ou un compteur. Surfaces : le fond, la carte (plate, filet), le survol (voile léger). Une seule ombre, pour ce qui flotte.

### Grille et trames

Une grille de 12 colonnes, contenu de 1 280 px au plus, trois points de bascule : 640, 1 024, 1 440. Chaque écran prend l'une de trois trames :

| Trame          | Nom dans le code | Forme                                                                                                          | Écrans                                                                                      |
| -------------- | ---------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Vue d'ensemble | `overview`       | en-tête ; rangée de 4 tuiles de chiffres (2 × 2 sur téléphone) ; cartes 8 + 4 puis 4 + 4 + 4                   | Dashboard, Aujourd'hui (chatteur, créatrice), Ventes de la créatrice, Commissions           |
| Liste          | `list`           | en-tête ; barre de filtres ; tableau sur toute la largeur ; le détail s'ouvre à droite (4 colonnes) ou en page | À répondre, Fans, Équipe › Membres et Rapports, Paie › Relevés, Alertes, Trafic, Créatrices |
| Fiche          | `sheet`          | fil d'Ariane ; en-tête avec statut et actions ; onglets soulignés ; contenu 8 + 4                              | fiche créatrice, fiche membre, Réglages, Moi                                                |

Un écran sans tableau ni chiffres (formulaire, réglage) est une fiche dont la colonne de 4 porte l'aide ou le résumé. Aucun écran ne laisse une colonne vide à droite : un contenu étroit se centre dans sa carte, il ne laisse pas la moitié de la page vide.

Quatre formes à part, qui gardent l'en-tête, la grille et les briques des trois trames : **calendrier** (Planning de l'équipe et du chatteur, Agenda de la créatrice : la grille de la semaine prend les 12 colonnes), **guide** (les aides pas à pas : une colonne de lecture de 8, centrée), **atelier** (Playground : la conversation en 8, les réglages en 4) et **accès** (connexion, bienvenue, introuvable : une carte centrée, sans menu).

Une section garde la même largeur d'un onglet à l'autre : changer d'onglet ne fait jamais sauter le contenu. Une colonne de lecture étroite (Moi, guides, Notifications) se centre, elle ne se colle pas à gauche.

La panne et le chargement appartiennent à la trame : l'en-tête (titre, statut, onglets) est rendu tout de suite, le squelette ou la panne prend la place du contenu seulement. Une panne d'un bloc ne cache jamais les urgences.

### En-tête de page

Un seul : surtitre facultatif (section ou date), titre = libellé du menu (ou la réponse de l'écran quand il en a une, comme le verdict du Dashboard), actions à droite (au plus une en néon), onglets soulignés dessous. « Pas à pas » devient un bouton « ? » dans les actions, et le bloc « Mise en route » une ligne repliable sous l'en-tête, à une place fixe : ni l'un ni l'autre ne décale le contenu. Les contrôles de période sont une seule rangée, repliée en un bouton sur téléphone, à la même place sur tous les onglets d'une section, et la période choisie reste la même quand on change d'onglet.

Le titre est porté par la coque : `PageHeader` reçoit le libellé du menu de la section ouverte (`SectionTitleProvider`, posé par `AppShell`) et, sur un écran à onglets qui se titrait par son onglet (« Planning » sous « Équipe »), affiche ce libellé ; l'onglet ouvert se lit souligné. Un titre propre (son nom sur sa fiche) reste. Un écran sans onglets garde le sien jusqu'à son lot.

### Sélecteur de créatrice

Il n'apparaît que là où il filtre l'écran (Dashboard, Créatrices, Suivi › Conversations, Trafic, Entraîner › Corrections), au téléphone comme sur PC ; ailleurs le menu garde sa place, vide, pour que les onglets ne bougent pas. Jamais deux filtres de créatrice sur un écran. Sur Créatrices, l'adresse est le choix : la fiche ouverte par un lien le dit.

### Coque

Menu plat sur le fond de la nuit, un filet à droite ; l'onglet ouvert est une ligne relevée d'un filet, son icône en néon (la seule place du néon dans le menu). Au téléphone, ce qui flotte est en verre liquide (choix de Charles du 06/12) : la barre d'onglets est une capsule de verre qui flotte à 12 px du bord (`.nv-glass-bar`, fond presque plein sur un flou épais : au bord d'une bande aussi basse, le flou seul s'efface et laisse lire la page pour qu'aucune ligne de la page ne se lise entre ses libellés), comme la barre d'enregistrement d'une fiche (ses boutons y prennent le rayon plein) et la feuille « Plus ». La page garde sous la barre la place de remonter sa dernière ligne entière. Le contenu reste plat. Les notifications ont leur cloche dans le menu sur PC, avec ce qui est arrivé depuis la dernière visite ; le menu du compte s'ouvre à côté du menu, jamais par-dessus ses onglets. Dans la feuille « Plus », Moi tient le compte : il n'est pas répété dessous.

### Barre d'éditeur

Un écran qui modifie un objet (atelier des structures, fiche avec enregistrement, persona) a une seule barre collante en haut : retour, titre modifiable, état (« Enregistré », « Modifié », « Enregistrement… »), actions (au plus une en néon). La brique `<EditorBar>` (`apps/web/src/shell/EditorBar.tsx`) la porte ; les trois formes d'aujourd'hui la prennent au lot de leur écran (persona et fiches au lot 4, structures au lot 3).

### Navigation

Deux niveaux au plus sous le menu : onglets soulignés, puis segment discret. Jamais trois. Une action n'est jamais un onglet.

### L'appli de la modèle au téléphone

Sous 820 px, son espace a ses propres écrans (`apps/web/src/her-phone/`, ADR 0212), sur les mêmes couleurs, textes et icônes. Ce qui lui est propre, et à elle seule (`:root[data-app='creator']`) :

- **Arrondis** : cartes 20 px, boutons en pilule, feuilles 28 px en haut, carré d'une icône 12 px.
- **Une page** : un titre, une chose allumée. Ce qu'on fait est une carte, ce qu'on lit est une ligne (`Row`), avec sa flèche seulement si elle ouvre quelque chose.
- **Une page ouverte** : retour rond à gauche, nom au centre, jamais d'onglets. `PageHeader` le fait seul.
- **Une fenêtre** : une feuille qui monte du bas, tirée vers le bas pour la fermer.
- **Le mot qui passe** (« C'est fait », « Annuler ») : en bas, au-dessus de la barre.
- **Cible** : 44 px au moins. Un geste a toujours son bouton.

### Couleur

| Sens    | Jeton                 | Quand                                                                                                                             |
| ------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Urgent  | `--nv-danger`         | argent ou sécurité en jeu, à faire maintenant                                                                                     |
| À faire | `--nv-warning`        | à traiter aujourd'hui, au-delà du délai réglé dans le CRM                                                                         |
| Ça va   | `--nv-success` (vert) | réussi, en poste, en hausse, interrupteur allumé                                                                                  |
| Info    | `--nv-ink-faint`      | tout le reste                                                                                                                     |
| Action  | `--nv-neon`           | icône de la section active, et au plus une action principale par écran ; une seule donnée, la courbe du héros (voir « Le canal ») |

L'ambre n'est jamais une note sans action ni une attente normale : sans geste à faire, c'est de l'info (gris). Le rouge n'est jamais une non-urgence. Un même fait a la même couleur sur tous les écrans. L'info n'emprunte pas la teinte d'une série de graphique ni celle de l'agence ; une série garde le même sens d'un écran à l'autre (une seule correspondance série → sens, écrite dans `tokens.css`).

Une sélection (segment, onglet de page) reste neutre. Une ligne de liste est neutre par défaut : seule la cellule anormale prend sa couleur, et une ligne porte au plus une pastille. Une série de graphique n'est jamais en vert, rouge ou ambre : le vert va à la pastille de tendance, et aux petites courbes des quatre cartes de chiffres du Dashboard, qui en disent la même chose (choix de Charles, 24/12/2026).

### Le canal : un seul endroit éclairé

Direction choisie par Charles le 21/12/2026 (« C. Le canal »), ramenée à l'essentiel le 23/12/2026 (carte « Retirer aussi les bâtiments et l'eau de ton Dashboard ? » : « Oui, juste la courbe en néon »). Tout reste plat, sauf un endroit par écran, qui porte la marque : une courbe en néon, sur le fond de sa carte. Ni bâtiments, ni eau, ni reflet, nulle part : le décor brouillait la lecture.

| Écran                                                             | Ce qui est éclairé                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Dashboard, page d'une créatrice, Aujourd'hui de la créatrice      | la courbe du mois, en néon rouge ; la période comparée en trait fin gris   |
| Aujourd'hui du chatteur | la courbe de sa commission sur la quinzaine, en néon rouge |
| Dashboard du manager | le trait de maintenant sur la ligne de temps de la nuit |
| Lyah › Aperçu                                                     | la courbe de ce qu'elle vend, en violet                                 |
| Semaine de la créatrice (téléphone)                               | l'anneau de sa semaine (« Enlacés »)                                    |
| Moi de la créatrice (téléphone)                                   | la tresse de sa série                                                   |
| Paie › Objectifs                                                  | l'anneau de l'objectif collectif                                        |
| Tout autre écran, et tout écran qui n'a pas de vraie courbe à lui | rien : il reste plat                                                    |

- **Le néon dit la courbe du héros et ce qu'on a accompli** (« Enlacés », ci-dessous). Jamais un retard, une alerte ou un statut. Un seul halo au repos par écran. Aucun autre graphique, chiffre ou jauge ne brille. Une phrase (« Tout est couvert », « Un trou cette nuit ») s'écrit en encre, jamais en néon.
- **Le chiffre est en encre**, dans sa zone à lui : la courbe ne le traverse jamais, même quand elle monte au maximum ou reste à zéro. Sans vente, sans objectif et sans période à comparer, la courbe est un trait gris fin et la carte est plus basse.
- **Sous la courbe**, une lueur de sa couleur descend et s'éteint avant les dates. Rien d'autre derrière elle.
- **La courbe s'arrête à maintenant** quand la période court encore : une lampe marque ce point, et l'objectif est accroché au bout de la période, en pointillé. Dates et légende vont dessous.
- **Sous la main ou au clavier**, la lampe se pose sur le jour lu, et l'info-bulle dit ses chiffres. La courbe a son résumé en texte pour un lecteur d'écran.
- **Le mouvement** : la lumière court une fois le long de la courbe à l'entrée et à chaque nouvelle période, puis la lampe s'allume. Rien ne bouge quand la personne demande moins d'animation.
- **De jour, la courbe est un trait plein**, sans cœur blanc : le halo se réduit, la couleur suffit.
- **Sans aucune vente, la lumière est éteinte** : la courbe est une ligne grise au bas de la carte, et une phrase dit qu'elle s'allumera à la première vente.
- **L'urgence ne brille pas** : un aplat `--nv-danger` et le mot « Urgent ». Elle ne se confond jamais avec la marque.
- **Lyah est en violet** (`--nv-agent`) ; son nom s'écrit en Instrument Serif italique, aligné à gauche, sans halo, même en grand avant sa première nuit. C'est la seule exception à « pas de serif » dans le contenu ; Playfair reste réservé à « Impera ».
- **Au PC**, le héros est une carte avec son filet tout autour. **Au téléphone**, il va d'un bord à l'autre, sans filet.
- **Jamais** : une personne, un corps ou une silhouette dans la lumière, un montant sous le portrait d'une créatrice.

### L'ouverture

Maquette « L'ouverture d'Impera », validée par Charles le 26/12/2026 (carte : « OK maquette, code-la »). Brique : `apps/web/src/opening/`, écrite dans la page elle-même, donc visible avant le code de l'appli.

- **Le buste du logo est en verre dans le noir ; le laurier s'allume, et sa lumière montre le visage.** Une seule lumière, le nom en encre. Tout est allumé en moins de 0,7 s.
- **Elle ne fait jamais attendre** : aucune durée minimale. L'appli prête, l'écran s'efface et quitte la page, même à moitié allumé. Rien ne se montre avant 0,15 s (0,25 s sur grand écran), pour qu'une ouverture rapide ne clignote pas.
- **Un seul écran pour toute l'ouverture** : la lecture de la session le garde tel quel, sans rejouer l'allumage.
- **L'onde qui parcourt les feuilles tourne en boucle, pour cette attente seulement.** C'est la seule lumière qui boucle ; partout ailleurs elle court une fois. Avec moins d'animations, tout est fixe.
- **Si ça dure** : une phrase à 6 s, « Réessayer » à 12 s, qui recharge l'adresse ouverte.

### Enlacés : ce qu'on a accompli

Maquette choisie par Charles le 25/12/2026 (« OK maquette, Enlacés »). Brique : `apps/web/src/shell/figures/neon/` (`NeonRing`, `StreakBraid`).

- **L'anneau** : deux tubes, un rouge (`--nv-neon`) et un rose (`--nv-tube-rose`), sur un même cercle. Ils partent du haut, dans le sens des aiguilles, et se croisent aux quarts : l'avancement se lit sans le chiffre. Le chiffre reste en encre, au milieu.
- **Plein, l'anneau devient le laurier du logo** : les tubes s'éteignent, les feuilles s'ouvrent à leur place. Un dessin à la fois.
- **Des anneaux côte à côte** (ce qu'elle a d'avance) sont allumés sans halo. Le halo vient au complet, et un instant sur celui qui vient d'être nourri. À côté d'une courbe de héros, jamais de halo. La teinte du type reste sur son icône.
- **La série** : une maille par jour, qui s'élargit vers la médaille. Le jour manqué que la série pardonne est en pointillé d'encre, et une phrase le dit sans reproche. Rien ne s'affiche avant le deuxième jour, et une série finie ne se dit jamais comme une perte.
- **Un anneau de parts** (`nv-donut`) : un tube net par part, dans sa teinte. Seule la part touchée grossit et brille.
- **Le halo est fait de traits superposés**, sans filtre ni flou ; seules l'opacité et la longueur d'un trait bougent, et rien ne tourne en boucle. Sans animation si le téléphone le demande. De jour, le trait est plein, sans cœur blanc.
- **Sous 80 px**, l'anneau reste en encre (`nv-ring`) : deux tubes ne s'y liraient plus.
- **Jamais** : un corps, une silhouette, un nœud ou une rose d'enseigne.

### Le grand graphique d'une période

Maquette « façon Reveal », validée par Charles le 24/12/2026. Brique : `apps/web/src/shell/figures/period/`.

- **Trois temps sur le même dessin** : la période en cours en plein, celle d'avant **en entier** en trait gris fin, ce qui n'est pas encore arrivé en pointillé. Un trait plein est arrivé, un pointillé ne l'est pas.
- **Pas de légende en cumulé** : chaque nom s'écrit au bout de sa courbe, avec son montant. L'objectif s'écrit sur sa ligne, à gauche, avec le jour où le rythme le croise, marqué d'un rond.
- **« Par jour »** montre les barres de la période devant celles d'avant, la moyenne, et ce qu'il faut par jour pour l'objectif.
- **Le chiffre d'affaires seul est en néon.** Une autre mesure choisie sur sa carte se dessine en encre, à plat.
- **Une projection est arrondie et précédée de « ≈ »**. Moyenne, projection, date de l'objectif et montant par jour viennent du serveur, jamais de l'écran.
- **Quatre cartes de chiffres** : leur courbe est la moyenne des sept derniers jours, arrêtée à hier, verte en hausse, ambre en baisse, jamais rouge, et en encre quand elle ne dit ni l'un ni l'autre (« pareil que novembre », trop tôt pour comparer) ; la période d'avant est en gris. Une carte sans courbe à montrer ne se presse pas.
- **Rien n'est comparé trop tôt** : ni le premier jour d'un mois, ni une journée qui compte trop peu de ventes.

### Hiérarchie d'un écran de chiffres

Principe validé par Charles le 23/12/2026 sur le Dashboard, à suivre sur tout écran de synthèse.

- **Un fait se dit à un seul endroit.** Un compte écrit sur une carte ne revient ni dans le titre, ni dans une autre carte, ni en chiffre dans le menu.
- **Une seule chose à faire en grand**, avec le seul bouton plein de l'écran. Les autres urgences restent visibles dessous, en ligne ; le reste se replie sous une phrase qui dit combien et si ça presse. Le matin, « Ton point du matin » porte ce bouton jusqu'à « C'est vu » : « À toi » reste dessous, sans rien en grand, ses urgences toujours visibles.
- **Rien n'est supprimé** : une analyse tient sur une tuile qui répond déjà, et s'ouvre en entier dessous.
- **Un tout et ses parts : un anneau** et sa légende chiffrée. Sous la main ou au clavier, la part sort de l'anneau et prend le milieu, les autres s'effacent.

### La réponse d'abord

Hors du Dashboard, chaque onglet d'un même menu suit le même ordre (« ok maquette » de Charles, 23/12/2026).

- **La réponse** (`Answer`) : ce que la personne vient chercher, en grand et à l'encre, avec à côté de quoi elle est faite et le seul bouton plein de l'écran. Un écran sans chiffre à lui n'en invente pas : il commence par sa liste.
- **De quoi elle est faite** (`Shares`) : une barre coupée en parts et sa légende chiffrée, chaque part dans la couleur de son sens.
- **La liste, et ce qu'elle ouvre à côté** au PC (`useBesideList`) : la première ligne est déjà ouverte, jamais un panneau vide. Au téléphone, la ligne ouvre sa page ou son panneau.
- **Le reste plié** (`Fold`) : une ligne par sujet, sa réponse à droite, son détail une fois ouverte. Une urgence n'est jamais pliée.
- **Un état est un mot** (`StateWord`) : gris s'il ne demande rien, ambre s'il y a à faire, rouge s'il y a urgence. Jamais une pastille de fond dans une liste.
- **L'équipe est à l'encre et aux gris** partout, Lyah en violet ; seul le planning donne une teinte à chaque personne.

### Survol

- **Tout ce qui s'ouvre répond à la main** : fond de ligne qui s'éclaire, chevron qui avance. Ce qui ne s'ouvre pas ne fait pas semblant.
- **Une carte sous la main** éclaire son filet, et une lueur neutre suit la souris (`shell/hand-light.ts`). Neutre, jamais rouge : le néon reste au héros.
- **Le survol n'apporte jamais une information absente ailleurs** : au doigt et au clavier, tout se lit aussi.
- Durées et courbes par les jetons `--nv-dur-*` et `--nv-ease-*` ; aucun mouvement quand la personne en demande moins.

### Contrôles et bords

Pas de barre colorée sur le bord gauche d'une carte ou d'une ligne : un état se dit par sa pastille ou sa cellule. Aucun contrôle natif nu (case, bouton radio, date, heure, curseur, sélecteur) : chacun passe par sa brique du design system. `design:drift` compte les deux.

### Icônes

Lucide seul, trait 1,6, 16 ou 20 px, par le dictionnaire `apps/web/src/shell/icons.ts` (un objet ou un geste → une icône). Une icône n'a qu'un sens, et un sens n'a qu'une icône (un seul cadenas, un seul chevron, une seule coche). Un écran n'en dessine pas.

### États

Un seul état vide (`<Empty>`, `apps/web/src/shell/states.tsx`) : une phrase, puis l'action qui le remplit. Une deuxième ligne, courte, seulement quand la personne ne peut rien faire elle-même (« Ton responsable les pose. ») ; le type refuse les deux à la fois. Un bouton déjà en tête d'écran disparaît quand l'état vide le porte. L'icône, seule et à l'encre douce, quand la carte est seule à l'écran ; aucune dans une carte qui a déjà un titre. Pas de ligne d'eau : « Le canal » reste au héros. Pas d'illustration géante, pas de serif centré.

## Comment on y va

Lots 0 à 6 (jetons et briques ; coque ; Dashboard ; listes ; fiche créatrice ; Paie et Réglages ; espaces chatteur et créatrice). À chaque lot : les 69 adresses de la recette du 04/12 recapturées avant et après, Nuit et Jour, PC et téléphone ; tests à jour ; accord du fil Design ; « ok captures » de Charles. `pnpm design:drift` compte les écarts au design system dans les écrans (valeurs écrites en dur dans le CSS, dessins SVG et sélecteurs natifs hors des briques). C'est un cliquet : `pnpm check` (et donc la CI) refuse tout compte qui monte au-dessus de `scripts/design-drift.baseline.json` ; chaque lot l'abaisse avec `pnpm design:drift --update` et donne le compte restant. À zéro, `--strict` remplace le cliquet et plus aucun écart n'entre. Au lot 1, la règle « barre colorée à gauche » s'élargit aux pseudo-éléments, aux ombres `inset` qui dessinent un bord gauche, aux variables locales et à `components.css` (relecture Design du lot 0b). Il compte aussi les classes CSS qu'au moins deux feuilles d'écran définissent (un préfixe partagé fait que la dernière feuille chargée gagne sur les deux écrans) : chaque feuille garde son propre préfixe.

## Vitrine

`/vitrine`, en développement seulement : chaque brique dans ses états (texte, couleurs, boutons, barre d'éditeur, état vide, réponse d'un écran, dictionnaire d'icônes). Une brique nouvelle y entre dans la même PR.
