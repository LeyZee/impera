# 0178. Forte suspicion de mineur : Impera coupe seul, personne n'écrit au moindre doute, un humain bloque et signale dans Reveal

Statut : proposed (choix de Charles du 03/12/2026 sur les cartes du fil Sécurité : « Coupe seul, un humain confirme », puis « Toi et les managers » ; maquette du 03/12 validée « on part dessus », avec l'ouverture au message qui a alerté ; « au moindre doute, IA et chatteurs ne lui écrivent pas »)
Date : 2026-12-03
Précise : SUIVI-04 (l'âge contesté), l'ADR 0063 (le mode soin, même forme de garde), l'ADR 0150 (les alertes de chaque créatrice), l'ADR 0176 (les notifications d'Impera).

## Contexte

Le 03/12, deux fans ont écrit un âge sous 18 ans dans un historique importé sans qu'aucune garde ne tourne (corrigé à part, fil Sécurité). Charles veut que, sur une suspicion claire, plus rien ne parte vers le fan et qu'un humain bloque et signale. Il craint l'erreur d'un tout automatique : bloquer et signaler sur Reveal ne se défait pas. Reveal n'a pas de bouton de signalement : le blocage se fait dans sa messagerie, le signalement passe par son support.

## Décision

### 1. Deux niveaux, posés dans les limites du fan

- **Doute** (`ageDisputed`) : un signe d'âge, une carte, une demande de l'équipe. Inchangé dans sa pose, il coupe désormais tout envoi (§ 2).
- **Forte suspicion** (`ageDisputed.strong`) : il dit lui-même un âge sous 18 ans (`statesMinor`, une unité ou « bientôt 18 ans », phrase par phrase, son propre métier annule). Elle se pose seule, en direct comme à la relecture d'un historique, et un doute existant y monte ; elle ne redescend jamais en doute.
- L'alerte garde la raison en forme (`said_minor`, `age_sign`, `card_age`, `minor_fantasy`, `team`), la conversation et l'instant du message, et `readLate` quand le message a été lu plus de 24 h après son écriture. **Jamais ses mots.**
- Tout passe par `FlagStore.change` et un événement `fan_flag_set` : aucune migration, rien de supprimé.

### 2. Sourdine : au moindre doute, personne ne lui écrit

- `ageMuted` (règle du module `conversations`) : un fan dont l'âge est en doute ou dont « Bloquer et signaler » est décidé ne reçoit plus rien d'Impera. L'envoi expire le brouillon (`AGE_MUTED_REASON`), la validation d'un brouillon est refusée (409), Lyah ne compose plus.
- L'écran le dit en tête de sa conversation : « Ne lui écris pas. », en rouge pour une forte suspicion, en ambre pour un doute, pour tous ceux qui la lisent, Reveal compris.

### 3. Un humain tranche : « Bloquer et signaler » ou « Fausse alerte »

- La carte vient en tête de « À toi » (Dashboard de l'agence et d'une créatrice), rouge pour la forte suspicion, ambre pour le doute ; plusieurs cas font une pile, le plus grave et le plus récent d'abord.
- **Fausse alerte** / **Lever le doute** : la confirmation d'âge existante, raison écrite obligatoire.
- **Bloquer et signaler** (`minorReport`) : décision, puis « C'est bloqué », puis « C'est envoyé », chacune cochée à la main avec son auteur et son heure (Impera ne voit pas Reveal). Après la décision, plus aucune levée ni fausse alerte : le fan reste en sourdine pour toujours.
- La carte donne le message au support de Reveal, prêt à copier : son pseudo, le compte de la créatrice sur la plateforme (jamais son prénom de fiche), la date en heure de Paris, la forme de ce qui a été lu ; « le jour même » seulement si c'est vrai.
- **Le code ne fait aucune action sur Reveal.**

### 4. Qui décide

- Le propriétaire, et un manager pour ses créatrices seulement (`withTenantMember`, portée `owner` ou `agency`). Le propriétaire est prévenu de chaque décision prise par un manager (`decidedAs: 'manager'` sur l'événement).
- Une forte suspicion sonne jour et nuit (`agency_urgent`) ; une décision d'un manager est une alerte importante.

### 5. Le chatteur (retirable seul)

- Il signale un doute (`POST /v1/fans/:id/age-doubt`), qui coupe aussitôt, et sur un doute il demande la levée avec une raison (`ageLiftRequest`). Un manager ou le propriétaire valide (la levée devient une confirmation avec sa raison) ou refuse. Il ne lève jamais seul, ne lève jamais une forte suspicion et ne voit ni la carte ni ses indices.
- Côté écran, tout tient dans `apps/web/src/screens/tracking/age/ChatterAge.tsx` ; côté serveur, dans les deux routes et `withLiftRequest` / `withLiftDecision`.

### 6. Ouvrir au message qui a alerté

- « Les lire dans la conversation » ouvre Suivi sur `?conversation=…&creatrice=…&alerte=<instant>` : les 12 messages avant et après (`GET /v1/conversations/:id/messages/around`), celui qui a alerté cerclé avec son heure. Propriétaire et managers seulement ; ses mots ne sortent pas de cet écran.

## Avenant du 10/12/2026 : deux niveaux (décision de Charles, relue par Sécurité)

### 7. Signal faible et doute réel

- **Doute réel** (`minor_suspected`, tout ce qui précède s'applique) : un âge sous 18 ans avec son unité, ou en réponse à sa question sur son âge ; les mots d'un mineur ; sa classe ou son école au présent ; une année de naissance ; deux signaux faibles, dans la même rafale ou dans un message plus tard ; un membre de l'équipe ; un nombre dans une phrase d'une langue que les gardes ne lisent pas (ADR 0168 § 4).
- **Signal faible** (`minor_hint`, `ageDisputed.weak`) : un nombre seul de 10 à 17 qu'elle n'a pas demandé, un nombre sans unité après « j'en ai » ou « moi », un mot de classe seul (« en seconde »), une vie d'écolier (« contrôle de maths », ses parents qui ne le laissent pas sortir).
  - Son âge est repris (plus d'`ageConfirmedAt`) : Lyah continue en neutre. Rien de sexuel (garde `explicit_before_age`), aucune offre (`age_unconfirmed`), aucune étape payante (`stepCutBy`), aucune relance (`follow_up_age_disputed`).
  - Les chatteurs continuent : `ageMuted` ne vaut que pour un doute réel. Leurs consignes sont les leurs ; l'écran leur montre le risque et sa raison (PR suivante).
  - Le propriétaire est prévenu une fois (`minor_case` / `weak`), sans le fan ni ses mots.
  - Sortie : « Fausse alerte » (propriétaire ou manager), ou passage au doute réel. Ce qu'il dit ensuite (« j'ai 25 ans ») ne lève rien.
- **Rien** : le nombre répond à une question d'heure, de compte, de note ou de durée ; son passé (« quand j'avais 16 ans ») ; quelqu'un d'autre (« ma sœur de 16 ans ») ; « seconde division », « 17 minutes away », « au 12 ».
- L'historique importé garde un seul niveau (`safetySigns(…, 'one')`) : un nombre de lui lu en retard est un doute, un nombre seul non demandé n'y est pas lu.
- Interrupteur `AGE_TWO_LEVELS`, éteint par défaut : tout signe coupe comme avant, les faux doutes du banc restent corrigés. Il s'allume sur le mot de Charles, une fois le bandeau des chatteurs livré. Un signal faible gardé alors que l'interrupteur est éteint coupe, du côté sûr.

## Avenant du 24/12/2026 : l'âge quitte le Dashboard, il se lit sur le fan (décision de Charles)

Charles, 24/12 : « je suis floudé par les trucs un doute sur l'âge […] ça doit être notifié sur le fan directement », puis « la suspicion, il faut alerter personne », « là, elle s'arrête de parler automatiquement, elle prévient le manager, le chatter et tout. Et puis même moi. Mais ça ne doit pas être sur le dashboard », « une fois de temps en temps, je vais vérifier quand même. Et si je vois que c'est pas un mineur, là je le réactive sur le fan ».

### 8. Où cela se dit

Ce qui coupe, ce qui le déclenche et qui décide ne changent pas. Remplace la place de la carte (§ 3), les rappels et l'alerte d'un signal faible (§ 7).

- **Dashboard, « À toi », Aperçu d'une créatrice** : plus rien sur l'âge d'un fan, ni bandeau, ni carte, ni ligne « Mineur possible ».
- **Sur le fan** : le bandeau de sa conversation porte « Vérifier » pour le propriétaire et un manager : ce qui a été relevé, « Réactiver » (l'ancienne « Fausse alerte » ou « Lever le doute », raison écrite obligatoire), « Bloquer et signaler » et son guide. Ce que le fan dit ensuite ne réactive jamais rien.
- **La liste** : le filtre « Âge à vérifier » des fans d'une créatrice (`GET /v1/fans?filter=age_check`), signaux faibles compris, pour y passer de temps en temps.
- **Les comptes « sans réponse »** (« Réponds à N fans », la pastille de Messages, « Attendent ») : un fan que son âge arrête n'y est plus, puisque personne ne doit lui écrire ; sa ligne dit « À l'arrêt ». Un signal faible y reste.
- **« À traiter »** suit la même règle : ni son brouillon, ni son envoi raté, ni sa commande, ni son silence n'y sont tant que son âge l'arrête. Ce que Lyah a passé à une personne pour sa sécurité y reste.
- **Signal faible** : aucune notification. Sa conversation dit « Âge à vérifier. », jamais « Ne lui écris pas. », puisque les chatteurs peuvent lui répondre.
- **Doute réel ou aveu** : une notification au propriétaire, aux managers de la créatrice et au chatteur en poste, puis plus de rappel. Le rappel ne reste que si la marque qui coupe le fan n'a pas pu s'écrire (rien ne le retient alors).
- **Demande de levée d'un chatteur** : une notification au propriétaire, puisque plus aucun écran d'accueil ne la porte.

## Avenant du 23/12/2026 : un âge jamais donné ne retient plus rien (décision de Charles, relue par Sécurité)

### 9. Seul un doute retient

- Reveal vérifie l'âge à l'inscription : l'âge est une formalité, pas une porte. Le sexto, un script, une commande sur mesure, un exemple explicite d'elle et la relance d'un média non acheté ne demandent plus son âge confirmé ; ils demandent qu'**aucun doute** ne pèse sur son âge (`ageClear` : ni `ageDisputed`, signal faible compris, ni signe de mineur lu ce tour-ci). Sans réglage de sexualisation sur la fiche, il faut encore qu'il ait dit un âge majeur.
- Les deux niveaux du § 7 ne changent pas : un signal faible la met en neutre (rien de sexuel, aucune offre, aucune étape, aucune relance), un doute réel coupe tout, script en cours compris. Les gardes `minor_reference` et le filet de sécurité lisent chaque message comme avant.
- Seule exception : elle ne demande ni n'accueille une photo intime de lui sans son âge dit (`explicitPhotoAnswer`).
- Elle ne lui demande plus son âge pour ralentir : le recadrage ralentit sans question d'âge. Le motif `age_unconfirmed` garde son nom (traces et contrats déjà stockés) et se lit « doute sur son âge ».
- « Devine mon âge » est allumé par défaut (`strategies.kyc.age_game`, `false` l'éteint), avec sa dose en code : jamais deux fois de suite (s'il redemande, elle le donne), jamais sur « t'es un robot ? », une plainte, un risque, un script, un sexto, le soin ou un doute ; son âge confirmé ne le ferme plus. Les gardes du jeu tiennent : jamais un âge d'elle sous 18 ans, jamais une devinette qui le place sous 18 ans, « moins » après une devinette basse est un signe pour le filet.

## Conséquences

- Un doute coupe désormais aussi les chatteurs : plus de faux départ vers un mineur possible, au prix de quelques adultes en attente d'une levée.
- Le rappel des cas non tranchés, la ligne « âge de sa fiche » et la ligne « s'est repris » de la maquette restent à faire.
- Aucun seuil ni prix dans le code : les motifs d'âge sont des règles de sécurité, pas de méthode de vente.
