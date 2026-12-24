# 0092. Piloter l'agence : la valeur de chaque chatteur, ce qui a changé chez une créatrice, les fans qui comptent

Statut : accepted (« ok 0092 » de Charles le 12/11/2026, 23 h 17 ; demande de Charles du 11/11/2026, 18 h 35, et « applique tout » du 12/11/2026, 23 h 11 ; rédigée par le fil « Trouver les trous de pilotage d'agence » ; numéro attribué par le coordinateur)
Date : 2026-11-12
Précise : 0078 (insights du registre), 0081 (statistiques du jour), 0024 (rôles), 0043 § 7 (un chatteur ne voit jamais les chiffres d'un autre). Amende 0078 § « jamais nommé ici » et 0024 (Entraîner).

## Contexte

L'audit fonctionnel du 11/11 (rapport hors dépôt) a joué la journée d'un directeur d'agence dans le bac à sable. Le registre des ventes et la paie sont fiables, mais le Dashboard dit combien, jamais pourquoi :

- « Qui a vendu » donne le chiffre et le panier moyen d'un chatteur, sans heures de shift ni PPV achetés : un chatteur qui travaille deux fois plus paraît deux fois meilleur. CRM-05 (acceptée le 02/11) est « todo ». Reveal donne déjà les PPV envoyés, achetés et les messages par chatteur et par jour (`/v1/stats/chatters/daily`), lus aujourd'hui pour la seule vérification de fiabilité.
- Quand une créatrice baisse, rien ne décompose la baisse, alors que les abonnés, les PPV envoyés (ADR 0081), le registre et le planning existent.
- La vue agence compte les fans sans les nommer : impossible de sortir les gros payeurs qui ont décroché pour les confier à un chatteur.
- Les remboursements ne sont qu'un compteur ; le coût de l'IA n'existe que pour aujourd'hui ; aucun objectif mensuel par créatrice ; les insights concluent sur neuf ventes ; le manager ne peut pas utiliser le playground pour former.

## Décision

1. **La valeur d'un chatteur** (complète CRM-05). Pour chaque chatteur et chaque créatrice, par jour puis sur la période du Dashboard : ventes comptées (registre), heures en poste (shifts finis du planning), **chiffre par heure en poste**, PPV envoyés et achetés et leur **taux d'achat**, messages envoyés (Reveal). Le même calcul pour l'agent sur ses heures « IA seule ». Une valeur que Reveal n'a pas encore calculée s'écrit « pas encore compté », jamais zéro (ADR 0081).
   - Ces chiffres ne changent jamais la paie (test). Le chiffre par heure sert au pilotage seulement (Charles, Q1).
   - Qui les voit : le propriétaire, un manager actif pour les créatrices de sa liste (règles de 0078 § 1). Un chatteur ne voit que les siens, jamais ceux d'un autre ni un classement (0043 § 7).
   - Où : chaque ligne de « Qui a vendu » ouvre la vue du membre ; la fiche du membre en donne le résumé (chiffre, chiffre par heure, taux d'achat, rapports en retard sur la quinzaine).
2. **Ce qui a changé chez une créatrice.** Sur sa vue du Dashboard, un bloc compare la période à la précédente : abonnés gagnés et perdus, **taux de renouvellement** (renouvellements ÷ abonnements arrivés à échéance, quand Reveal donne les deux), payeurs, panier moyen, PPV envoyés et taux d'achat, heures couvertes par chatteur, par l'agent seul et par personne. Pas de phrase d'explication inventée : les écarts sont triés du plus fort au plus faible.
3. **Les fans qui comptent, nommés pour l'agence.** Amende 0078 : sur la vue agence et la vue d'une créatrice, le propriétaire et un manager actif voient le pseudo des payeurs (jamais un contenu de message) dans trois listes : les plus gros payeurs de la période, ceux qui ont payé avant et plus depuis N jours (« ont décroché », N réglable, 21 par défaut), les payeurs communs à plusieurs créatrices de l'agence (même identifiant de fan chez la plateforme). Chaque ligne mène à la conversation dans Suivi quand elle existe. La créatrice ne voit jamais ces listes (ADR 0063). Aucune action automatique.
4. **Les remboursements en liste.** Date, créatrice, type, montant, chatteur de la vente, délai depuis la vente. Lecture seule, filtres par créatrice et par chatteur.
5. **Pas de conclusion sur trop peu.** Une phrase d'insight (créneau qui rapporte, concentration, part de nouveaux payeurs) ne s'écrit que si la période compte au moins 30 ventes et 7 jours de registre ; sinon « Pas encore assez de ventes pour conclure ». Les chiffres restent affichés.
6. **Objectifs mensuels.** Le propriétaire pose un objectif de chiffre d'affaires par créatrice et par mois (le total de l'agence en découle). Le Dashboard montre l'avancement et la projection linéaire à la fin du mois. Interne à l'agence : la créatrice ne le voit pas (Charles, Q4). Sans lien avec Paie › Objectifs, qui reste l'objectif de l'équipe.
7. **Ce que coûte l'IA, créatrice par créatrice.** Complète l'ADR 0091 (consommation et crédits, au global) : sur le même écran Réglages › Consommation IA, une ligne par créatrice et par mois avec le coût de ses appels (`llm_calls.creator_id`), les ventes de l'agent sur la même période (registre) et le rapport des deux. Les appels sans créatrice (veille, tests) restent sur une ligne « Agence ». Lecture seule.
8. **Le playground pour les managers.** Amende 0024 : un manager actif ouvre Entraîner › Playground pour les créatrices de sa liste. Il ne modifie ni la persona ni ses réglages, ne passe pas en Automatique, n'ouvre ni Corrections ni Post du canal (Charles, Q5).

## Avenant du 20/11/2026 : le manager note, le propriétaire range

Le 20/11/2026, à l'ouverture du Playground aux managers (§ 8), Charles choisit « il note, toi tu ranges » :

1. **Un manager note et corrige** les réponses des créatrices de sa liste. Ses notes comptent dans le taux, comme celles du propriétaire.
2. **Seul le propriétaire range une correction en Exemple de voix ou en retire un** (ADR 0102). Une correction du manager est gardée en Règle, pour être relue ; le serveur refuse au manager l'Exemple de voix et « Retirer » (`voice_bank_owner_forbidden`), et l'écran ne les lui propose pas. Le manager lit la banque de sa créatrice.
3. **Le serveur reste la barrière** : une créatrice hors de sa liste est refusée (`creator_forbidden`) ; un manager retiré de sa liste retrouve la persona inventée ; un manager en congé ou un chatteur n'ouvre pas le Playground. Les clés des modèles, le test des alertes et le Post du canal restent au propriétaire.

## Conséquences

- Positives : le directeur sait qui est bon, pourquoi une créatrice baisse, quels fans relancer, et ce que coûte l'agent.
- Négatives : un objectif mensuel et un réglage N demandent une table de réglages par créatrice (migration) ; un pseudo de fan s'affiche à plus d'endroits (mêmes droits que Suivi).
- À surveiller : le taux de renouvellement n'est juste que si Reveal donne les échéances ; sinon le bloc l'omet et le dit.
- À surveiller : le mode de l'agent n'a pas d'historique. Ses heures « IA seule » d'une période passée se comptent donc avec son mode et ses créneaux d'aujourd'hui, comme la couverture du Planning (ADR 0048 § 1) : un passage d'Automatique à Copilote en cours de période fausse ce chiffre, et l'écran le dit.
- Les PPV et les messages par chatteur se gardent dans une photo quotidienne par chatteur (migration 0170), lue par le job horaire de l'ADR 0081 avec un appel de plus, compté dans le même quota et sous la même réserve ; comme la photo par compte, elle ne garde ni montant ni fan, et un chatteur ne la lit pas lui-même : ce qu'il voit de ses propres chiffres lui est servi par une route.

## Alternatives rejetées

- Classer les chatteurs entre eux sur un écran qu'ils voient : contraire à 0043 § 7.
- Mettre le chiffre par heure dans les paliers de paie : refusé (Q1).
- Garder les fans anonymes sur la vue agence : on ne peut pas agir sur un fan qu'on ne peut pas nommer.

## Avenant du 21/11/2026 : piloter avec peu de chiffres, chacun relié à une décision

Le 21/11/2026, Charles choisit « les 4 cartes + corrections » après un audit du Dashboard. Son cadre : 300 € de ventes par jour au moins, faits par 2 à 5 fans ; 30 à 80 nouveaux abonnés par jour ; une IA qui peut coûter jusqu'à 2 500 € par mois si les ventes suivent.

1. **Le pilotage passe avant les chiffres de la période**, sur des fenêtres fixes : aujourd'hui, et les 30 derniers jours comparés aux 30 d'avant. Une seule route, `GET /v1/dashboard/agency/steering`, mêmes lecteurs que les chiffres de l'agence (0078 § 1 ; propriétaire et manager actif, sa liste seulement).
2. **Objectif du jour** : les objectifs du mois (§ 6) divisés par ses jours ; le chiffre d'affaires du jour, la fin de journée estimée selon le profil horaire des 28 jours d'avant (rien sous 7 jours de registre, 30 ventes, ou avant qu'un dixième de journée habituelle soit fait), la moyenne des 7 jours d'avant, et les 30 jours en barres. Décision : en retard, on relance.
3. **Du trafic à l'argent** : nouveaux abonnés (statistiques Reveal), fans dont le premier message est arrivé (conversations lues par Impera ; l'étape disparaît sans conversation lue), premiers achats, payeurs réguliers (deux achats ou plus sur la fenêtre). « Ça casse ici » seulement quand les deux fenêtres comptent au moins 30 fans en tête. Décision : l'étape qui casse dit où agir. C'est un flux sur la fenêtre, pas une cohorte : le registre ne garde pas les abonnements gratuits, la date d'arrivée d'un fan n'est donc pas connue.
4. **Dépendance aux gros fans** : la part du plus gros fan, des quatre suivants et du reste, le nombre de fans qui font 80 % du chiffre, la dépense du fan médian (une baleine ne la bouge pas), et la liste du § 3 « ont décroché » (21 jours, les plus gros d'abord, huit au plus, nommés, menant à la conversation). Elle remplace « Les fans qui paient », dont la part des dix plus gros valait presque toujours 100 % à ce volume. Phrase de concentration seulement au-delà de 30 ventes (§ 5).
5. **Un changement sans couleur sur trop peu de ventes** : en dessous du seuil du § 5, la pastille d'écart d'une période garde son chiffre et perd le vert ou l'ambre.
6. **L'IA rapporte-t-elle ?** : coût de l'IA en pourcentage des ventes, par créatrice, repère d'une commission de chatteur à 15 %, lu dans le calcul de Réglages › Consommation IA (pas de second calcul). Elle arrive après celui-ci.
7. **Les fans qui attendent en tête** (grande recette du 21/11, point 2, validé par Charles) : « À traiter » de toutes les créatrices suivies, rouge pour une ligne grave, ambre sinon, trois au plus avec « Tout voir » vers Suivi.

## Avenant du 27/11/2026 : le Dashboard du propriétaire, l'argent d'abord, le reste replié

Le 27/11/2026, Charles valide la maquette du Dashboard du propriétaire (« ok maquette »). Elle amende les points 1 et 2 de l'avenant du 21/11 ; le reste tient.

1. **Ordre de lecture** : la période en haut de l'écran, puis « À toi » (ce qui attend, point 7 ; rien quand rien n'attend), puis « L'argent », puis « Pour creuser ». Le pilotage ne passe plus avant les chiffres : il est replié sous eux.
2. **L'argent** : le chiffre d'affaires de la période, l'objectif du mois (§ 6) avec sa barre, le trait de là où le mois devrait en être, la pastille « Dans les clous », « En retard », « Objectif atteint » ou « Objectif manqué » et la fin du mois à ce rythme ; rien de tout cela sans objectif fixé (un bouton pour le fixer, au mois et pour le propriétaire seulement). Une seule courbe : le cumul, le rythme de l'objectif en tirets, la période comparée en pointillé. Dessous : aujourd'hui (et hier), où va l'argent en trois parts, l'écart avec la période comparée. L'« Objectif du jour » en carte disparaît de cet écran ; son chiffre du jour reste.
3. **Pour creuser** : chaque analyse sur une ligne qui donne déjà sa réponse, ouverte à la demande. Une analyse qui n'a rien à dire n'a pas de carte vide : elle est nommée sur une ligne discrète.
4. **Plus tard** (deuxième lot, après la mise en ligne) : une phrase de verdict qui ne dit « tout va bien » que sur preuve, les cartes « En ce moment » (équipe, IA face aux chatteurs, créatrices, nouveaux abonnés, fans brûlés) et la version courte du manager.

## Avenant du 22/12/2026 : les remboursements par jour d'arrivée

Reveal retire un remboursement arrivé après un virement du virement suivant (annonce du 21/12/2026). Les totaux, eux, le retirent du jour de sa vente : un virement plus bas que prévu ne se retrouvait donc sur aucun écran. Charles choisit la ligne « remboursements arrivés sur la période » sur carte le 21/12, et valide sa maquette le 22/12/2026 (« ok maquette remboursements »). Il précise le point 4.

1. **Le jour du remboursement.** « Les remboursements » du Dashboard listent ceux qui sont arrivés dans la période, quel que soit le jour de leur vente, avec la date de la vente. Le total se coupe en deux : ventes de la période, déjà retirées de ses chiffres ; ventes plus anciennes, retirées des chiffres de leur jour. Une vente plus ancienne que le registre se dit à part : elle n'est dans aucun chiffre.
2. **Ce que le virement suivant peut perdre.** La part des créatrices et celle de l'agence, telles que la plateforme les reprend sur la ligne du remboursement. « Jusqu'à », parce qu'Impera ne connaît pas la date des virements.
3. **Rien d'autre ne change** : ni les totaux, ni la commission des chatteurs, ni la paie. La réponse de l'agence porte `refundsArrived` à la place de `refundList`, l'ancienne liste par jour de vente, retirée avec l'écran qui la lisait. Jamais par le MCP (ADR 0144), jamais un fan.

## Avenant du 24/12/2026 : « Son travail dans Reveal »

Charles valide la maquette le 24/12/2026 et choisit « OK, et le chatteur voit les siens » (carte).

1. **Ce qui est lu.** Une fois par jour, après la photo quotidienne, le job horaire demande à `/v1/chatter-stats` les 7 et 30 jours entiers finis la veille, et la même durée juste avant : quatre appels, comptés dans le même quota. Tant que la plateforme n'a pas fini son compte, il redemande à l'heure suivante. On garde des nombres (acheteurs, fans à qui il a écrit, PPV envoyés et achetés, délai de réponse, messages), jamais un montant, un message ni un fan.
2. **Qui les voit.** Le propriétaire, tout. Un manager actif, un chatteur de ses créatrices, et ces créatrices seulement : le délai de réponse et les totaux que la plateforme ne donne que toutes créatrices confondues lui restent cachés quand il ne les suit pas toutes. Jamais un autre manager. Le chatteur, les siens dans Moi › Mon bilan, sans son nombre de messages (ADR 0104 § 11).
3. **Comparé à lui-même seulement**, à sa période d'avant, jamais à un collègue ni en classement, et sans effet sur la paie. L'écart n'est montré qu'au-delà d'un minimum que le propriétaire choisit (Réglages › Protection › Qui prévenir) ; sans minimum, rien n'est comparé. Aucun nombre dans le code.
4. **Ce que ces chiffres ne disent pas.** Un message parti d'Impera ou de l'agent passe par la session de la créatrice : la plateforme ne le compte pas au chatteur, sauf si cette session est celle de son propre compte. La carte dit donc seulement ce qui est toujours vrai : ces chiffres comptent ce qui part de son compte Reveal. La page qui relie les comptes rappelle qu'il faut un compte à lui seul. Le délai de réponse n'est mesuré que depuis le 1er décembre 2026 : une période qui commence avant le dit et n'est pas comparée.
5. **Écarté de la maquette** : l'état « l'agent écrit depuis son compte ». Un compte de la plateforme se relie à un membre ou à l'agent, jamais aux deux, et Impera ne connaît pas l'identifiant du compte de la session : le cas ne peut pas être détecté, donc pas affiché.
6. **Dit au chatteur.** « Mon bilan » annonçait que rien d'autre que ses conversations n'était relu ; la phrase dit désormais quels chiffres l'agence voit et lesquels il retrouve dans Moi.

## Avenant du 24/12/2026 : la période sur celle d'avant, calculée par le serveur

Le 24/12/2026, Charles valide la maquette des graphiques du Dashboard (« ok maquette »). Elle remplace la courbe unique du point 2 de l'avenant du 27/11 et l'ordre des points 1 et 3 ; le reste tient.

1. **Un seul calcul, au serveur.** La réponse de l'agence porte `trend` : pour le chiffre d'affaires, le panier moyen, les ventes, les premiers achats et les nouveaux abonnés, le total, ses pas (jours, ou heures d'une journée), ceux de la période comparée **en entier**, la moyenne, la projection et la moyenne glissante sur sept jours. L'écran les dessine et n'en calcule aucun.
2. **L'objectif** se lit sur le graphique : le jour où il a été passé, celui où le rythme le croise, ce qui manquera, ou ce qu'il faut par jour. Il n'est pas dessiné quand une créatrice qui a vendu n'a pas le sien : la ligne serait comparée à des ventes qu'elle ne vise pas.
3. **Une période d'un seul jour déjà passé n'est pas une journée** : le 1er du mois se dessine sur son mois. Seule la vue Jour lit les heures, et pour le chiffre d'affaires seulement.
4. **Pas de donnée inventée** : un jour de statistiques non lu est vide, et la comparaison disparaît s'il manque un jour en face.
5. **Mêmes lecteurs** : le propriétaire et un manager actif, sur sa liste (0078 § 1). Des nombres par jour, jamais un fan ; `trend` ne sort pas par le MCP.
