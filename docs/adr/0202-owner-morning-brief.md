# 0202. Le point du matin du propriétaire : hier en une carte, un seul geste, éteint au départ

Statut : proposed (numéro provisoire, à confirmer par Bilan ; « Le point du matin », puis « Ok maquette », Charles, 23/12/2026)
Date : 2026-12-23
Ne remplace aucune ADR. S'appuie sur les ADR 0042 (notifications), 0050 (registre des ventes), 0078 (Dashboard de l'agence), 0092 (objectifs) et 0194 (bilan de la semaine).

## Contexte

Le Dashboard dit où en est le mois. Pour savoir si hier était bon, il faut ouvrir Jour › Hier, comparer soi-même, puis aller voir qui n'a pas répondu. Charles veut lire ça une fois le matin, en quelques secondes, et savoir quoi faire.

## Décision

1. **Une carte en tête du Dashboard, sur « Toutes », pas de nouvel écran.** Elle répond dans cet ordre : hier était-il bon, que faire maintenant, puis le détail par créatrice et ce qui s'est passé depuis minuit. *(Avenant du 23/12/2026, « ok maquette » de Charles sur le nouveau Dashboard : elle se tient sous le chiffre du mois, là où « À toi » commence, et porte le seul bouton plein de la page jusqu'à « C'est vu ». « À toi » reste dessous : il ne redit les fans que si elle n'en couvre qu'une partie, et garde ses autres urgences en vue.)*
2. **Une notification par matin, à l'heure qu'il règle.** Texte fixe, « Ton point du matin est prêt » : ni chiffre, ni nom, ni extrait. Heures calmes et plafond du jour respectés (ADR 0042). Elle ne sonne que dans les trois heures qui suivent son heure : après une panne, un « matin » annoncé le soir ne sert à rien. La carte apparaît à la même heure.
3. **Éteint au départ.** Un seul interrupteur, dans Notifications, coupe la notification et la carte. Le réglage est celui de son compte.
4. **Une seule comparaison** : la moyenne des quatre derniers mêmes jours de la semaine (moins si le registre est plus jeune, aucune ligne sans aucun). Un dimanche ne se compare pas à un samedi. Dessous, ce que chaque jour restant du mois doit rapporter pour l'objectif, aujourd'hui compris.
5. **Un seul geste en avant**, dans cet ordre : remettre la clé si la lecture des ventes est arrêtée ; répondre aux fans d'une créatrice sans vente, ou de la seule qui en fait attendre ; répondre à tous. S'il n'y a rien à faire, « C'est vu ».
6. **« Aucune vente » est un signalement réglé par lui** : une créatrice sans vente hier, qui en avait au moins N jours sur les sept d'avant. N est vide au départ, donc personne n'est signalé, et aucune valeur n'est écrite dans le code.
7. **Jamais un zéro qui n'est pas lu.** Tant que tous les registres n'ont pas été lus depuis minuit, le total est « pour l'instant », personne n'est signalé, et ni la moyenne, ni l'objectif, ni « depuis minuit » ne s'affichent. Sans registre branché, pas de point du matin.
8. **« C'est vu » vaut pour tous ses appareils**, pour ce jour-là. Sans ce geste, la carte part à la fin de la journée. Tant qu'elle est là, le héros ne répète pas « aujourd'hui, hier ».
9. **Aucun appel d'IA et aucun calcul nouveau de vente** : les montants viennent des lectures du Dashboard, dans le fuseau de la plateforme, donc ils sont les mêmes partout.
10. **Au propriétaire seul.** Les routes le demandent, `morning_brief_settings` est en FORCE RLS (chacun ne lit que sa ligne), et la tâche de chaque heure lit le réglage dans le contexte de chaque propriétaire : le rôle de service ne reçoit aucun droit de plus.

## Écarté

- L'envoi par Telegram : la notification d'Impera suffit (ADR 0176).
- Un texte rédigé par une IA : il coûterait chaque matin et pourrait contredire les chiffres.
- Comparer à la veille, ou montrer plusieurs comparaisons : la carte ne dirait plus si hier était bon.

## Conséquences

- Une ligne de créatrice ouvre le plus ancien de ses fans qui attendent, sinon sa fiche sur la journée d'hier : `/creatrices` accepte `jour` dans son adresse.
- La brique `Stepper` sait revenir à « vide » sous sa plus petite valeur.
- Un fan qui attend est compté à l'instant, pas à la fin de la journée d'hier : c'est ce qui reste à faire.

## Avenant du 24/12/2026 : le matin de la créatrice

Demande de Charles (« elle aussi, elle doit avoir un bilan »), puis « OK, montants affichés » sur la maquette. Sa carte reprend la mécanique du sien, avec d'autres règles, parce qu'elle n'a rien à piloter :

1. **Sa part, et rien d'autre.** Jamais le prix payé, l'agence, qui a vendu, un fan ni un agent (ADR 0021, 0023, 0042).
2. **Une bonne nouvelle ou rien.** Le code ne rend un écart que s'il est en sa faveur : mois d'avant dépassé, meilleure journée du mois, au-dessus d'un même jour moyen ; sinon la somme des sept jours d'avant. Une journée sans vente est « un jour calme » : jamais un zéro, jamais « de moins ».
3. **Allumé au départ**, à une heure qu'elle change ou coupe. Éteint, la carte reste dans son Aujourd'hui : seule la notification s'arrête.
4. **La notification porte le montant du jour**, jamais un total du mois. Un interrupteur, « Notifications discrètes », remplace les montants et les mots du métier par un texte neutre, écrit par le serveur.
5. Rien à dire (aucune vente jamais lue), rien d'envoyé. Le § 7 vaut aussi pour elle : un jour lu en partie ne se compare à rien.
6. Sa carte part au premier « C'est vu », ou quand la suivante la remplace.
