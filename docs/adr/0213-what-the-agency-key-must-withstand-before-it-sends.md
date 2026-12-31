# 0213. La clé d'agence : ce qu'elle encaisse seule, et comment elle enverra

Statut : §§ 1 à 6 accepted (demande de Charles, 26/12/2026 : « que le système soit vraiment fluide, robuste et fiable ») ; §§ 7 à 9 proposed ; §§ 10 à 14 accepted (avenant du 26/12 au soir), éteints jusqu'au mot écrit de Charles
Date : 2026-12-26
Précise : l'ADR 0050 (§§ 1, 4, 7 et l'avenant du 24/12 au soir) et l'ADR 0008 (l'envoi).

## Contexte

Reveal propose maintenant à une clé d'agence des accès de bot : lire, envoyer, coffre, publications, Mass DM. Sa documentation n'en décrit encore aucune route. En attendant, la même clé lit déjà les ventes, l'équipe, les statistiques et, session expirée, les conversations. Elle doit tenir seule face à une panne, une clé remplacée ou une réponse perdue avant qu'on lui confie un envoi.

## Décision

1. **Un appel ne va qu'à l'adresse de Reveal.** Une redirection est un échec, jamais suivie.
2. **Un envoi dont la réponse s'est perdue est cherché par la clé quand la session est morte.** L'export dit le script, l'auteur et le texte. Le message trouvé clôt l'envoi comme parti. « Pas trouvé » ne veut pas dire « pas parti » : l'envoi reste incertain, rien n'est renvoyé. Cela ne vaut que sur un compte dont les numéros de messages ont été prouvés identiques des deux côtés (ADR 0050, avenant du 24/12 au soir).
3. **Une clé remplacée reprend la réception instantanée.** Le webhook appartient à la clé qui l'a créé : il est recréé avec la nouvelle, puis l'ancien est retiré. Si la nouvelle ne peut pas, Impera l'oublie, l'écran repropose de l'activer, et les ventes sont lues chaque minute.
4. **Une réception instantanée muette ne ralentit pas les ventes.** Une vente lue au rattrapage horaire sans avoir été annoncée remet la lecture à chaque minute, jusqu'à la prochaine annonce.
5. **Une clé refusée est réessayée seule**, une heure après, puis de moins en moins souvent, une fois par jour au moins. Reveal refuse aussi quand son accès est coupé un moment : personne n'a à recoller la même clé. L'alerte part une fois, le retour aussi.
6. **Le refus d'un appel fait avec l'ancienne clé ne dit rien de la nouvelle**, et une attente demandée par Reveal est bornée à une heure.
7. **L'envoi par la clé passera par le même port et les mêmes gardes que la session** (`outbound-sender`, `outbound_sends`) : droits, distance, cooldowns, prix, gel, une clé d'idempotence par envoi, une réponse perdue jamais renvoyée. La modèle visée est vérifiée côté serveur. Le plafond d'envois est un réglage.
8. **Deux clés, pas une** : celle qui lit chaque minute n'a pas à pouvoir envoyer. La clé d'envoi a sa propre ligne scellée et n'est ouverte qu'au moment d'envoyer.
9. **Un interrupteur par geste** (répondre, envoyer un script ou un média payant, publier, Mass DM), éteint au départ. Publication et Mass DM : propriétaire seul, mot de passe redemandé.

## Ce qui reste à brancher à la réception de la documentation

| Ce qu'elle doit dire                                        | Ce qui en dépend                                  |
| ----------------------------------------------------------- | ------------------------------------------------- |
| La route d'envoi, sa réponse, une clé d'idempotence ou non  | l'envoi par la clé, et si le § 2 reste nécessaire |
| L'auteur donné au message envoyé par le bot                 | à qui revient la vente : décision de Charles      |
| Médias payants et scripts : numéros acceptés, prix, limites | la vente par la clé                               |
| L'annonce d'un nouveau message, sa signature, son délai     | la lecture sans session                           |
| Les limites d'appels de ces routes                          | le rythme, partagé avec la lecture des ventes     |

## Conséquences

- Les attentes et la réception muette sont retenues dans le processus du worker : un redémarrage coûte au plus une heure.
- Un ancien webhook que l'ancienne clé, déjà révoquée, ne peut plus retirer reste chez Reveal : ses annonces sont refusées ici, sa signature n'est plus connue.

## Alternatives rejetées

- **Écrire l'envoi d'après une autre plateforme ou en essayant des adresses** : une route devinée peut écrire à un vrai fan.
- **Conclure « pas parti » de l'absence dans l'export** : il peut être en retard, le fan recevrait le message deux fois.

## Avenant du 26/12/2026 au soir : la documentation du bot est arrivée, la clé prend le relais pour répondre

Reveal a donné la documentation de son API de bot. Elle répond à la première question du tableau : un message porte un `Idempotency-Key`, gardé 7 jours et propre à la clé ; la même requête rend le message d'origine.

10. **La clé répond seulement quand la session est morte**, comme elle lit déjà (ADR 0050, avenant du 24/12). Session vivante, rien ne change : la session dit et fait plus (scripts, vocaux, notes).
11. **Seulement un texte, en Copilote, approuvé par une personne.** L'étape d'un script suit depuis le § 15 ; en Automatique, rien ne part. Il faut aussi que la clé lise le compte depuis moins de dix minutes, et que ses numéros de messages aient été prouvés les mêmes que ceux de la session.
12. **Les mêmes gardes qu'avant** : droit d'écriture du compte, arrêts, blocage, âge, limites, garde des textes, journal des envois, 20 envois par minute au plus, et un plafond par compte sur 24 heures (`REVEAL_KEY_SENDS_PER_DAY`) que Charles saisit. Vide, rien ne part.
13. **Un envoi sans réponse est d'abord cherché dans la conversation.** Pas trouvé, il est redemandé seulement si Reveal rendrait le message déjà fait : même clé d'agence, moins de six jours. Sinon personne ne peut le dire, et rien ne part : le Suivi dit « On ne sait pas si le message est parti » et envoie regarder dans Reveal, jamais recopier d'abord. `connector_sends.via` garde par où chaque envoi est passé.
14. **Interrupteur du serveur `REVEAL_KEY_SENDS`, éteint au départ.** Il s'allume en production sur le mot écrit de Charles, après un premier message d'essai à un compte qu'il choisit. Cet essai demande deux fois le même message sous la même clé d'idempotence, et un seul doit arriver chez le fan : avant cette preuve, la mémoire de Reveal n'est qu'une promesse de sa documentation.

La réponse de Reveal à un envoi n'est pas décrite : l'identifiant est pris dans la conversation relue, et celui de la réponse ne sert que si elle ne le montre pas encore.

**Condition avant d'allumer** (relecture Sécurité du 26/12) : deux clés chez Reveal, l'une pour lire, l'autre pour écrire aux fans, scellée à part sous sa propre étiquette (§ 8). Codée au § 24 ; créer les deux clés chez Reveal reste le geste de Charles.

15. **L'étape d'un script part aussi par la clé**, sous les mêmes conditions qu'un texte. Impera relit l'étape chez Reveal juste avant : texte, médias et prix sont ceux de Reveal, jamais inventés. Rien ne part si l'étape est déjà partie à ce fan (journal, historique de Reveal, ou mêmes médias), si son prix a changé, si elle porte un prix réduit, si ses médias manquent ou si elle a un GIF, dont la forme n'est pas décrite. Au retour de la session, une étape partie par la clé compte comme partie. Tant que la session est morte, l'historique des étapes et des achats se lit par la clé.
16. **Un refus net de Reveal ferme la tentative.** `connector_sends.state` prend la valeur `refused` : la même demande peut être refaite plus tard, et un refus ne compte pas comme un envoi incertain.

17. **Lyah s'arrête derrière une personne** (accepté par Charles le 26/12). Juste avant chaque bulle et chaque étape, sa conversation est relue sur la plateforme, par la session ou par la clé. Un message du fan ou de l'équipe écrit entre-temps arrête la suite, en Copilote comme en Automatique. Là où elle répond seule, elle se retire en plus jusqu'à « Rendre la main ». Ce retrait demande une réponse claire de l'export de la clé (`massDMId` vide) : un Mass DM ne doit jamais lui enlever tous ses fans, et la session ne sait pas les distinguer. Sans cette réponse, elle ne se retire pas et le journal du worker le dit. Si la plateforme ne répond pas à la relecture, ce qui est déjà enregistré décide.
18. **Un refus est définitif.** Une réponse 4xx de Reveal ferme l'envoi au premier essai, au lieu de cinq. Des mots refusés par la modération de Reveal ne sont plus jamais demandés dans cette conversation, quel que soit le brouillon : la conversation attend une personne, qui réécrit.

19. **« En train d'écrire »** (accepté par Charles le 26/12) : montré au fan pendant que Lyah tape ses bulles, trois secondes avant la première, puis le temps que prend chacune. Par la session, sinon par la clé. Un échec n'arrête rien. Interrupteur du serveur `REVEAL_TYPING`, éteint au départ, à allumer sur le mot écrit de Charles.
20. **La story à laquelle il répond** (accepté par Charles le 26/12) : la clé donne l'image de la story sur le message du fan. Le modèle de vision la décrit, une fois par image, et Lyah lit ce qu'on y voit au lieu de « une story que tu ne vois pas ». Au moindre doute (image absente, incertaine ou signalée, âge du fan en doute, clé en panne), elle répond comme avant. Interrupteur du serveur `REVEAL_STORY_SIGHT`, éteint au départ : un appel de vision par story, coût à accepter par Charles, et une passe d'évaluations, avant de l'allumer.
21. **Les réponses aux fans passent d'abord** (protection acceptée par Charles le 26/12) : Reveal accepte 300 appels par minute et par clé. Les lectures de fond (ventes, statistiques, notes, relève des conversations, scripts) et « En train d'écrire » en prennent 200 au plus, puis attendent, comme si Reveal le demandait ; envoyer, relire avant d'envoyer et vérifier un envoi ne sont jamais retenus chez nous. Quand Reveal répond 429, chaque lecture attend comme avant. Compté dans chaque processus.
22. **Une alerte perdue ne perd rien** (même protection) : aucune lecture ne dépend d'une alerte. Le webhook des ventes réveille seulement la lecture au curseur, faite chaque minute, remboursements compris ; les messages sont relevés par la session, ou chaque minute par la clé quand elle est morte. Reste hors de ce filet : un message supprimé et un média sorti du coffre, à coder avec leurs écrans.

23. **Ce que chaque clé peut faire est relu chaque jour** (protection acceptée par Charles le 26/12) : Reveal le dit de la clé elle-même (`GET /v1/me`). Un accès ou une modèle qui manque est dit dans Réglages, en ambre, sans rien arrêter de ce qui marche. Un accès que l'adaptateur ne connaît pas est gardé comme « inconnu », jamais deviné.
24. **Deux clés, et l'envoi se ferme au moindre doute** (§ 8, demandé par Sécurité). La clé d'envoi est refusée à la saisie si elle ne sait pas écrire aux fans, si elle peut autre chose, ou si c'est celle qui lit. Ensuite rien ne part si ses droits ont grandi, si la clé de lecture peut écrire aux fans ou porte un accès inconnu, ou si l'une des deux n'a pas pu être relue depuis deux jours. Tout ce qui se lit avant un envoi passe par la clé de lecture. `platform_accounts.key_sends_until` dit au reste d'Impera jusqu'à quand la clé écrit pour un compte. Poser, remplacer ou retirer la clé d'envoi : propriétaire seul, mot de passe et code redemandés, une ligne d'audit avec une empreinte. Elle ne revient jamais à l'écran.

25. **« Retirer » un message** (protection acceptée par Charles le 26/12, maquette validée le même jour) : une personne qui peut répondre à ce fan reprend un message d'elle chez Reveal, par la clé d'envoi, session vivante ou morte. Jamais un message du fan ni un média acheté. La demande est écrite avant l'appel ; un refus la referme (« le message est toujours là ») ; sans réponse, ou si Reveal ne trouve plus le message, personne ne peut dire et c'est la personne qui regarde (« Il est retiré », « Il est toujours là »). Retiré, son texte reste lisible chez nous, barré, avec qui et quand ; Lyah ne le lit plus, le fan attend de nouveau et elle n'écrit qu'à son prochain message ; l'étape de script retirée arrête le script.
26. **« Peut-être parti » se règle par une personne, une fois** : « Il est parti » ou « Il n'est pas parti » est gardé dans le journal (`send_settled`), donc vu de tous les appareils. Le message lu ensuite chez Reveal règle la question tout seul.
27. **Session morte, clé active : dit en ambre** (maquette validée par Charles le 26/12 à 23 h 08 UTC). `keyAnswers` est vrai quand la session est expirée et que les réponses validées partent encore par la clé (mêmes faits que l'envoi). Le Dashboard, l'interrupteur de Lyah, la fiche, la mise en route et l'onglet Alertes disent alors ce qui part encore et ce qui s'arrête ; sinon ils restent en rouge, comme avant. L'avertissement envoyé sur le téléphone ne change pas. Pas encore repris : la ligne de la liste « À traiter » (sessions IA).

La documentation n'a pas de champ pour dire de quel script vient un message. À qui Reveal attribue cette vente reste à lui demander, avant d'allumer.

Restent à faire : l'annonce d'un nouveau message (`message_received`).
