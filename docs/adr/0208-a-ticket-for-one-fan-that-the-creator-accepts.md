# 0208. « Pour lui seul » : un chatteur demande une photo, une vidéo ou une cam, la créatrice accepte

Statut : accepted (décisions de Charles, 24/12/2026, « OK maquette ticket, code-la », 19 h 40 heure de Paris ; numéro provisoire)
Date : 2026-12-24
Complète : les ADR 0159 (commandes sur mesure) et 0207 (« Demander »).

## Contexte

Un fan veut une cam ou une vidéo à lui. Le chatteur l'écrit à la créatrice en une phrase, ailleurs : elle doit redemander la durée, l'heure, ce qu'il veut. Lyah, elle, a déjà un circuit complet (ADR 0159).

## Décision

### 1. Le même circuit que Lyah

Un ticket **est** une commande sur mesure (`custom_orders.ticket`), pas un second système : même grille de prix, même oui de la créatrice, même acompte, même agenda. Une seule demande par fan attend à la fois, qu'elle vienne de Lyah ou d'un chatteur.

### 2. Un vrai ticket, rien ne part avec un trou

- Chaque sorte a ses cases, toutes obligatoires. « Peu importe pour lui » est une réponse, là où elle a un sens.
- La durée est obligatoire, et peut faire plusieurs heures. Un appel est une cam.
- Les heures proposées sont celles où la cam tient en entier dans ce que la créatrice a déclaré libre. Tant que l'agence n'a pas réglé ses délais de cam, aucune n'est proposée.
- Chaque case dit quoi demander au fan, avec les phrases que le propriétaire saisit (`askHim`, dans sa grille). Rien de saisi : rien ne s'affiche.

### 3. Ses limites, relues case par case

Un mot qui touche une de ses limites bloque l'envoi. Le chatteur l'enlève, ou dit que ce n'est pas de ça qu'il parle : l'exception vaut pour ce mot, dans cette case. La créatrice voit alors le mot en ambre et juge. Sans IA (`limitHits`), sur l'écran et de nouveau au serveur.

### 4. Elle décide

- Oui à son prix, non, ou oui à une autre heure. Son oui garde l'heure à ce fan le temps qu'il paie : elle n'est plus proposée à personne, et un deuxième oui à la même heure est refusé (`custom_order_cam_time_conflict`). La durée est un réglage de l'agence (`payMinutes`, « Temps pour payer ») ; vide, l'heure est gardée jusqu'à l'heure de la cam. Une fois payée, elle est à lui.
- Il paie trop tard, quand l'heure est passée ou reprise : son paiement est reconnu, aucune autre heure n'est posée à sa place, l'agence est prévenue (`custom_order_held`, `no_slot`), et le chatteur qui a le fan trouve une autre heure avec lui (§ 7). Rien n'est remboursé ni écrit au fan tout seul.
- « Il me manque une info » pose une question à celui qui tient le fan, sans dire ni oui ni non.
- Aucun prix n'est annoncé au fan avant son oui, et l'écran le rappelle.

### 5. On ne la dérange pas

La demande arrive à ses moments (ADR 0207). Son téléphone ne sonne tout de suite que pour une cam de ce soir dont le fan veut payer maintenant, ou si elle n'a choisi aucun moment, comme pour une commande de Lyah. Dans ces deux cas, chaque réponse à « Il me manque une info » sonne aussi, une fois, sous sa propre clé (`fan_order_info`) : elle a demandé, elle sait qu'on lui a répondu.

Une cam qu'elle ne lirait qu'à son heure ou après n'est pas envoyée (`ticket_late_conflict`) : le chatteur le voit sous le créneau et en choisit un autre. Son téléphone ne sonne pas pour autant.

### 6. Ce que chacun voit

- Elle lit la demande et ce que le fan a dépensé, jamais quel chatteur l'a écrite.
- L'équipe lit les demandes du fan qu'elle tient, sous les mêmes conditions de shift que la conversation ; celui qui a demandé peut retirer tant qu'elle n'a pas répondu.
- Du prix, l'équipe lit celui de la demande, jamais la grille.

### 7. Suivie jusqu'à l'argent

« OK maquette suivi, 4 couleurs » et « Un délai que je règle » (Charles, 25/12/2026).

- **Une icône par type, une teinte par type** : photo, vidéo, cam, appel, les mêmes chez elle et chez le chatteur (`apps/web/src/fan-orders/`). Pleine, c'est au lecteur d'agir ; teintée, il attend quelqu'un d'autre ; éteinte, c'est terminé. Un type sans icône à lui reste neutre. Cela change la règle à deux teintes du 24/12.
- **Quatre étapes, comme un colis** : Réponse, Paiement, puis La cam, L'appel ou Dépôt, et Terminée. « Paiement » manque quand rien n'est payé d'avance. Une commande fermée n'a plus d'étapes, elle dit pourquoi.
- **Un seul délai pour payer**, pour la cam, la vidéo et la photo. Passé ce délai, la commande se ferme seule (`expired`), l'heure se libère, et le chatteur le lit. Vide, seule une cam se ferme, à son heure.
- **Payée après la fermeture**, dans le délai « Paiement en retard » que l'agence saisit (`latePaymentDays`) : le paiement est encore reconnu. Vide, une personne le note à la main. Une commande à livrer reprend son cours ; une cam attend une nouvelle heure.
- **Une cam payée sans heure** (payée trop tard, fan absent, empêchement de la créatrice) revient à celui qui a le fan : il choisit, parmi les heures libres de la créatrice, celle qu'il a convenue avec lui. L'agence est prévenue aussi. La nouvelle heure sonne sur le téléphone de la créatrice, la nuit aussi si c'est pour ce soir ; l'écran verrouillé ne dit ni quoi, ni pour qui.
- **Une cam finie dont elle n'a rien dit** : l'agence est prévenue une fois, après son « Temps pour répondre ».
- **Sa part** est une estimation, lue sur ses dernières ventes et dite « environ ». Aucun pourcentage n'est dans le code ; sans vente, rien ne s'affiche.
- Toujours rien de remboursé ni d'écrit au fan par le code.

## Conséquences

- Une colonne (`custom_orders.ticket`), `null` pour une commande de Lyah.
- Une demande à moitié remplie reste dans la mémoire de l'onglet, jamais sur le disque : les mots d'un fan ne restent pas sur l'ordinateur d'un chatteur.
- Un sujet qu'elle a fermé en question (ADR 0207) n'est pas encore relu dans un ticket.
