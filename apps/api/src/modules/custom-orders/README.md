# Module `custom-orders` : les commandes sur mesure (ADR 0159)

Ce que le fan commande en dehors des scripts : une vidéo, une photo, une réaction, un appel, une cam. Premier lot : la **grille des prix sur mesure** de chaque créatrice. Deuxième : **comprendre la demande avant son oui** (`customOrderTurn`). Le prix annoncé, l'acompte et la livraison viennent dans les lots suivants de l'ADR 0159.

- **Peut dépendre de** : aucun module (feuille).
- **Tables possédées** : `custom_price_grids` (migration 0236).
- **Jobs émis** : aucun. **Jobs traités** : `custom_orders.deposit` (mis en file par le registre des ventes du module `connectors`), `custom_orders.unanswered` (crontab, toutes les 5 minutes).
- **Événements publiés** : `custom_order_deposit_recognized`, `custom_order_deposit_refunded` (alerte `custom_order_deposit`), `custom_order_unanswered` (alerte du même nom, migration 0330).

## La grille

Un prix par format (fixe, ou à la minute avec un minimum pour un appel ou une cam ; une vidéo a des minutes comprises et un pourcentage par minute en plus), puis des suppléments en pourcentage du prix du format, qui s'ajoutent quel que soit le format. Chaque ligne porte « Elle le fait ? » : sur non, la demande est déclinée sans lui demander. Le calcul est `quoteCustomOrder` du contrat (`@impera/contracts`), le même pour l'écran et pour le serveur : jamais un modèle de langage ne calcule un prix.

## Qui lit, qui écrit

- **Le propriétaire seul**, lecture et écriture. Un manager, un chatteur et la créatrice ne lisent rien (politique `owner_read`, restrictive `creator_closed`, `FORCE ROW LEVEL SECURITY`).
- Chaque enregistrement ajoute une version, jamais une ligne changée : la date de chaque version est gardée.

## Comprendre la demande, avant son oui (`domain/turn.ts`)

Code pur, exporté par `index.ts` et branché par le module `agent` dans son tour. Le cerveau lit le format, les suppléments (ids de la grille donnés au tour) et les détails (`CustomOrderReading` des contrats) ; ce module décide :

- ce qui prime d'abord (`stop`) : pas de vente possible ou ce qu'elle ne fait jamais, elle décline ; limites inconnues ou âge non confirmé, elle « va y réfléchir » et rien ne s'ouvre ;
- « Elle le fait » sur non dans la grille : décliné sans lui demander ;
- sinon une question légère à la fois sur la case suivante (`ESSENTIAL_DETAILS`, au plus trois par format), au plus `CUSTOM_ORDER_QUESTIONS_MAX` questions ;
- fiche complète : elle part à la créatrice avec le prix de sa grille ; incomplète après les questions : au propriétaire ; puis elle garde le fan au chaud.

Chaque réponse passe sous les gardes `no_commitment` (ni oui, ni prix, ni délai) et `no_tip_request`. Un brief nomme la case à demander, jamais ce que le fan a écrit : ses mots n'entrent dans un prompt que dans un bloc non fiable.

## L'acompte reconnu seul (`infra/db/deposit.ts`, ADR 0159 § 5 amendé le 06/12/2026)

Un pourboire payé d'un fan connu, lu dans le registre, met en file `custom_orders.deposit`. Sous sa RLS, dans une transaction : il passe sa commande à « Acompte reçu » seulement si le fan a une seule commande à `creator_yes`, sans drapeau (doute d'âge, signalement, ventes gelées, « Ne plus lui écrire »), que le pourboire est venu après son oui, en euros, et couvre l'acompte. Une cam prend alors son créneau comme pour un acompte saisi. Celle d'un ticket prend l'heure convenue, que son oui gardait (`heldCam`, `delays.payMinutes`) ; passée ou reprise, la commande est payée sans heure et `custom_order_held` (`why: 'no_slot'`) le dit à l'agence. Le résultat est journalisé par son nom (`DepositOutcome`), jamais avec un montant. Tout autre cas reste à une personne. Un remboursement de ce pourboire est signalé, rien ne bouge seul.

## Le filet de l'agence (`infra/db/unanswered.ts`, audit des workflows du 06/12, point 1)

Toutes les 5 minutes, `custom_orders.unanswered` lit, sur la connexion admin, les commandes « Attend sa réponse » des créatrices non archivées. Une commande qui attend depuis plus que son « Temps pour répondre » (grille en vigueur, `delays.answerHours`) publie `custom_order_unanswered` une seule fois (index unique sur la commande). L'alerte « Commande sans réponse » va au propriétaire et aux managers qui la suivent, jamais à un chatteur (fermée par le code, comme les alertes de pilotage). Sans « Temps pour répondre » saisi, rien ne part : le délai est un réglage de Charles, jamais une valeur du code. Rien ne bouge dans la commande : une personne répond avec elle ou pour elle.

Le même passage sort de l'agenda une cam payée dont le fan est devenu injoignable (doute d'âge réel, signalement, « Ne plus lui écrire ») : la connexion admin ne fait que lire lesquelles ; le créneau est libéré sous la RLS de sa créatrice, la commande reste à « Acompte reçu » et `custom_order_held` (`why: 'paused'`) part avec. Un créneau déjà libéré n'est pas relu, donc l'alerte part une fois ; un créneau que l'agence replace alors que le fan est toujours injoignable est de nouveau retiré, et l'alerte repart. L'alerte « Cam à reprendre » dit à l'agence de décider du remboursement, fait à la main sur la plateforme ; rien n'est remboursé ni annulé par le code (choix de Charles du 18/12/2026).

Le même passage tient deux autres promesses (ADR 0211 § 7) :

- **pas payée à temps** (`domain/payment.ts`, `payByOf`) : passé « Temps pour payer » (`delays.payMinutes`) ou l'heure convenue d'un ticket, la commande passe à `expired`, sous la RLS de sa créatrice, avec un audit (`by: 'unpaid'`). Un pourboire reçu dans le délai « Paiement en retard » (`delays.latePaymentDays`) après la fermeture est encore reconnu par `custom_orders.deposit` ;
- **cam finie, rien de dit** : `custom_order_held` (`why: 'unsaid'`) part une fois, « Temps pour répondre » après la fin du créneau.

## Le soir de la cam (`infra/db/creator-store.ts`, maquette « Commandes de fans » v4, § 3)

Une fois l'heure de début passée, elle dit dans son app comment la cam s'est passée. « C'est fait », une fois le créneau fini, passe la commande à « Livrée ». « Il n'est pas venu » ne rembourse rien : le créneau est libéré, `cam_no_shows` augmente, et l'alerte « Cam à reprendre » (`why: 'no_show'`) dit à l'agence de lui proposer un autre créneau. Au-delà des reports permis par sa grille (`camReschedules`), la cam est perdue : la commande est annulée sans remboursement (`why: 'lost'`) ; sans reports saisis, rien n'est perdu d'office. Les deux sont audités (`custom_order.cam_outcome`) ; avant l'heure, ou hors « Acompte reçu » : 409.

## Une vidéo à faire (`domain/delivery.ts`, maquette « Commandes de fans » v4, § 3)

Une commande faite (pas une cam) est à elle de faire une fois payée, ou dès son oui si rien n'est payé d'avance. Elle est due son « Délai de livraison » plus tard (`delays.deliveryDays`) : son app montre le temps qui reste, puis « En retard ». « Déposer la vidéo » ouvre la feuille de dépôt sur cette commande, et le dépôt lui reste lié (port `OrderDrops`, ADR 0159) : déposée, elle est chez l'agence et n'est plus jamais en retard ; redemandée, elle repasse « À faire » avec la phrase de l'agence ; « Je n'y arriverai pas à temps » publie `custom_order_late` (`by: 'creator'`). Le passage du filet publie le même événement pour une commande dont le délai est passé (`by: 'overdue'`). Une seule fois par commande (index unique), quelle que soit la source. L'alerte « Vidéo en retard » va au propriétaire et aux managers, jamais à un chatteur. Rien ne bouge dans la commande ; sans délai saisi, rien n'est jamais dû ni en retard.

## « Pour lui seul », le ticket d'un chatteur (`domain/ticket.ts`, `infra/db/ticket-store.ts`, ADR 0211)

Un chatteur en shift remplit un ticket pour le fan qu'il tient ; il devient une commande « Attend sa réponse » avec `ticket` non nul, et suit ensuite le circuit d'une commande de Lyah. Au moment d'écrire, le serveur relit tout sous verrou : le fan joignable, aucune autre demande en attente, « Elle le fait » dans la grille, ses limites case par case (`limitHits`, moins les mots écartés par le chatteur), et l'heure toujours libre. Les mots du fan joints sont lus en base par leur identifiant, jamais reçus du navigateur.

Le module demande à `creator-questions`, par le câblage, le prochain moment de la créatrice (`momentAfter`) : `null` veut dire qu'elle n'en a choisi aucun, et son téléphone sonne alors tout de suite. Ce qui sonne sans attendre son moment se décide dans `notifications` (`ringsAtOnce`). Une cam dont le prochain moment tombe à son heure ou après est refusée (`ticket_late_conflict`). Les tables de ses moments restent fermées au rôle de service.

- `GET /v1/creators/:creatorId/tickets?conversationId=` : les demandes de ce fan, le fuseau de la créatrice, son prochain moment, les phrases « Demande-lui ».
- `GET /v1/creators/:creatorId/tickets/mine` : celles du chatteur qui bougent encore, avec ce qu'il doit faire et avant quand (`payBy`, `deliverBy`, `needsHour`), ses refus et ses fermées du jour.
- `GET /v1/creators/:creatorId/tickets/slots?minutes=` et `GET …/tickets/quote` : où une cam de cette durée tient, et le prix de sa grille, jamais la grille.
- `POST /v1/creators/:creatorId/tickets`, `…/:orderId/info` (ce que le fan a répondu), `…/:orderId/withdraw`.
- `GET /v1/creator-space/custom-orders/slots?minutes=` et `POST /v1/creator-space/custom-orders/:orderId/info` : ses heures libres pour en proposer une autre, et « Il me manque une info ». Sa réponse passe par `…/decision`, avec `startsAt` pour une autre heure.
- `POST /v1/creators/:creatorId/tickets/:orderId/hour` : une autre heure, `{ startsAt }`, pour une cam payée qui n'en a plus (`needsHour`), parmi ses heures libres, relue sous verrou.
- Refus : `TICKET_ERROR_CODES` des contrats ; `ticket_limit_conflict` porte les mots trouvés (`details.hits`).

## Routes

- `GET /v1/creators/:creatorId/custom-prices` : la grille en vigueur, la grille vide (version 0) avant le premier enregistrement.
- `PUT /v1/creators/:creatorId/custom-prices` : la grille entière, sur la version lue (`baseVersion`). Une autre version enregistrée depuis : `custom_prices_version_conflict` (409), rien n'est écrit. Le même enregistrement rejoué rend la même version.
- `GET /v1/creators/:creatorId/custom-orders?scope=active|all` : ses commandes, la plus récente d'abord, avec le nom du fan et sa dernière conversation. Propriétaire, ou manager actif qui la suit (lecture seule).
- `POST /v1/creators/:creatorId/custom-orders/:orderId/decision` : son oui à un prix (`priceMinor`, l'acompte est calculé) ou son non. Propriétaire seul ; une commande déjà répondue : `custom_order_move_conflict` (409).
- `POST /v1/creators/:creatorId/custom-orders/:orderId/advance` : acompte reçu (seulement si son prix en demande un), livrée, annulée. Propriétaire seul. Livrée ferme aussi le dépôt de la créatrice pour cette commande, dans la même transaction.
- `POST /v1/creators/:creatorId/custom-orders/:orderId/cam-time` : « Heure convenue » (Charles, 23/12/2026), `{ startsAt, minutes? }` : l'heure calée à la main avec lui et avec elle pour une cam payée, quand aucune dispo cam n'avait de place, après une absence du fan, ou pour la déplacer. Ni ses dispos ni ses délais ne comptent, une personne a décidé ; sa fin est la durée payée. Propriétaire seul, audité sans l'heure (`custom_order.cam_time`). Heure passée, autre cam à cette heure, elle absente ce jour-là, durée inconnue : `custom_order_cam_time_conflict` (409, `details.why`), rien n'est écrit. Ses commandes, son agenda, son rappel et le panneau du chatteur lisent ce créneau comme un autre, et son téléphone sonne une fois par heure calée (`cam_hour`) ; le fan n'est pas prévenu, et Lyah ne le lit pas.
- `POST /v1/creators/:creatorId/custom-orders/:orderId/undo-deposit` : « Ce n'était pas ça », un acompte posé par le code remis à « Elle accepte », la cam libérée. Propriétaire seul ; un acompte saisi par une personne, ou une commande ailleurs : `custom_order_move_conflict` (409).
- `GET /v1/creator-space/custom-orders` : ses commandes dans son app (maquette « Commandes de fans », 06/12) : en cours, et finies depuis une semaine ; pour chacune l'étape (`decide`, `payment`, `todo`, `done`), ce qu'il demande, le prix proposé par sa grille, ce qu'il lui a payé en tout (remboursements déduits), l'heure avant laquelle répondre (son « Temps pour répondre »), le créneau de la cam, l'heure avant laquelle il paie (`payBy`) et sa part estimée (`shareBps`, lue sur ses dernières ventes en euros). Son Instagram seulement une fois la cam payée ; rien de l'agence. Sa créatrice est lue dans son compte, ses lignes sous sa RLS, la table restant fermée au compte créatrice.
- `POST /v1/creator-space/custom-orders/:orderId/decision` : sa réponse, oui à un prix ou non, par le même mouvement que celui du propriétaire, audité à son nom (`by: 'creator'`), jamais avec le prix. Déjà répondue : 409 ; commande d'une autre créatrice : 404.
- `POST /v1/creator-space/custom-orders/:orderId/cam-outcome` : `{ outcome: 'done' | 'no_show' }`, le soir de la cam (voir plus haut). Commande d'une autre créatrice : 404 ; cam pas commencée ou commande ailleurs : 409.
- `POST /v1/creator-space/custom-orders/:orderId/away` : « J'ai un empêchement », pour une cam payée à venir : son heure se libère, l'agence est prévenue (`custom_order_held`, `her_away`), rien n'est remboursé et aucun report n'est compté au fan. Cam commencée ou commande ailleurs : 409.
- `POST /v1/creator-space/custom-orders/:orderId/late` : « Je n'y arriverai pas à temps », pour une commande faite à elle de faire ; redit, rien de plus. Commande d'une autre créatrice : 404 ; cam ou commande ailleurs : 409.
- Refus : `custom_prices_creator_not_found` (404), aussi pour un compte qui n'est pas le propriétaire de l'agence.

## Règles tenues par le code

- Écriture dans la même transaction `withTenantMember` que le contrôle du propriétaire lu en base (politique `owner_insert`), sous un verrou par créatrice ; le rôle de service ne fait que lire.
- Le tour de l’agent lit la grille en vigueur par `gridOf` (rôle de service, lecture seule, une créatrice à la fois) : seul le prix calculé en sort, jamais la grille dans un prompt.
- Les commandes du fan : `orders.openFor` et `orders.record`, appelés par le tour de l’agent dans sa propre transaction (`withTenant`). Une commande ouverte par fan au plus ; un message déjà enregistré ne change rien ; un refus ferme la commande (`cancelled`). Table `custom_orders` (migration 0242), fermée au compte de la créatrice.
- L'audit (`custom_price_grid.save`) note la version, le nombre de formats proposés et de suppléments, jamais un prix : les prix sont une méthode de l'agence.
- Aucun prix réel dans le dépôt, les tests ni les fixtures (ADR 0010) : le propriétaire saisit tout dans le CRM.
