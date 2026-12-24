# 0177. X : des posts programmés par l'API officielle, des réponses préparées qu'un humain envoie, et les liens de suivi de Reveal qui disent ce que chaque endroit rapporte

Statut : proposed (demande de Charles du 03/12/2026 : X comme nouvelle source d'acquisition ; « Go, avec les liens de suivi » sur la carte du 03/12, 20 h 03 heure de Paris ; fil « Ouvrir X comme source d'acquisition »)
Date : 2026-12-03
Précise : l'ADR 0057 (§ 1 : un connecteur de publication de plus ; § 3 : le plan de la semaine), l'ADR 0136 (§ 4 et § 6 : la légende et qui valide), l'ADR 0122 (§ 2 et § 3 : l'issue d'un commentaire et ses gardes), l'ADR 0120 (§ 5 : l'entonnoir d'acquisition), l'ADR 0050 (l'API CRM de Reveal), l'ADR 0016 (jetons scellés).
Amende : l'ADR 0055 § 1 (« un média ne part que vers la sortie de sa catégorie »), pour le seul cas du § 3 ci-dessous ; l'ADR 0122 § 5 (le passage en autonome), qui ne s'applique pas à X.

## Contexte

Charles veut ouvrir X comme source d'acquisition pour une créatrice qui a déjà un compte X. Ce qui compte le plus pour lui : des posts écrits à l'avance qui partent seuls. Répondre aux commentaires serait bien, « mais selon les règles ». Un abonnement Premium est possible s'il sert.

Vérifié le 03/12/2026 (documentation développeur de X, documentation de xAI, et des éditeurs d'outils qui citent les règles de X ; les forums de X refusent la lecture automatique) :

- L'API de X se paie à l'usage, par crédits prépayés avec un plafond de dépense fixé dans la console de X ; il n'y a plus de palier par abonnement. Publier un post est l'action la moins chère d'écriture ; un post qui contient une adresse coûte plus de dix fois plus.
- L'API n'a **pas de programmation** : un post part quand on l'envoie. Programmer, c'est garder le post chez nous et l'envoyer à l'heure.
- Publier par l'API ne demande pas Premium. Sans Premium, un post est borné à 280 caractères.
- Depuis le 23/02/2026, l'API **refuse une réponse** à un post dont l'auteur n'a ni mentionné ni cité le compte qui répond. Un commentaire sous un post de la créatrice qui ne la mentionne pas ne l'autorise donc pas à répondre par l'API. Les règles d'automatisation de X demandent en plus un **accord écrit de X** avant de faire tourner un robot qui répond par IA. Un humain qui envoie lui-même une réponse préparée n'est pas un robot.
- Les suivis, les « j'aime », les messages privés et les réponses en masse automatisés sont contraires aux règles de X et font fermer les comptes.
- X permet le contenu adulte marqué « sensible ». La règle de l'agence est plus stricte : rien d'explicite en public (ADR 0055 § 1, ADR 0136 § 5).
- L'API CRM de Reveal (ADR 0050) donne les liens de suivi d'une créatrice (`/v1/tracking-links`) avec leurs totaux (clics, nouveaux abonnés, abonnés payants, chiffre), et, par lien et par jour, les clics, les nouveaux abonnés et le chiffre (`/v1/stats/tracking-links/daily`), avec le détail par jour depuis le 11/09/2026. FakeReveal les sert déjà ; l'adaptateur ne les lit pas encore.

## Décision

### 1. X est un connecteur de publication

- X est un connecteur de publication de l'ADR 0057 § 1, avec son faux (`FakeX`) écrit d'abord. **Seule l'API officielle** : aucune automatisation de navigateur, aucune bibliothèque non officielle.
- Le compte X **de la créatrice** est branché par le propriétaire, par la connexion officielle de X (OAuth 2.0 au nom du compte), au travers d'une application X de l'agence. Le jeton est scellé (ADR 0016), jamais dans le dépôt, un `.env` ou un fil de discussion ; son expiration passe en ambre avant la date.
- **Les droits demandés à X sont une liste fermée dans le code** : lire et écrire des posts, lire le compte, envoyer un média, garder la connexion. Un test échoue si un droit de messages privés, de suivi, de « j'aime » ou de blocage y entre.
- Les hôtes de sortie sont ceux de X, publics, écrits dans l'adaptateur (ADR 0113 § 2).
- Le connecteur ne fait **jamais** : un message privé, un suivi, un « j'aime », un repost, une citation, une mention d'un autre compte, une réponse sous le post d'un autre. Son port n'a pas ces méthodes.

### 2. Les posts programmés

- Les posts X entrent dans le plan de la semaine (ADR 0057 § 3, ADR 0136) comme une sortie de plus : nombre par jour et heures réglés par créatrice, au plus un plafond par jour que le propriétaire saisit (absent : la sortie X est éteinte).
- Le serveur garde chaque post prévu et l'envoie à son heure par un job rejouable. Chaque envoi porte sa clé d'idempotence ; une reprise relit d'abord les posts récents du compte et ne republie jamais à l'aveugle. Un échec passe en ambre avec sa raison.
- **Qui valide** : comme le feed (ADR 0136 § 6). « À valider » par défaut et obligatoire pendant les deux premières semaines ; puis, par réglage du propriétaire seul, « Automatique avec droit de retrait », où le post peut être retiré ou sa légende corrigée jusqu'à une heure avant. La créatrice voit tout ce qui est prévu et garde son droit de regard.
- **Le rythme** (demande de Charles du 03/12) : un nombre minimum de posts par jour et un créneau du soir réservé à un post avec photo ou vidéo, les autres pouvant être du texte seul dans sa voix (une question, une humeur). Le minimum, le plafond et les heures sont des réglages que le propriétaire saisit ; aucun n'est écrit dans le code.
- **Le premier vrai post** attend le mot écrit de Charles. Avant, tout se joue contre `FakeX`.
- Un compteur du code tient les envois du jour par compte ; le plan ne dépasse jamais le plafond saisi. Le plafond de dépense, lui, se règle dans la console de X par le propriétaire.

### 3. Le média

- Un post X porte une photo ou une vidéo d'une **catégorie publique**. Une catégorie de dépôt `x_post` est ajoutée (ADR 0055).
- **Amende l'ADR 0055 § 1** pour ce seul cas : le propriétaire peut, média par média, reprendre pour X un média d'une autre catégorie publique (`instagram_post`, `reveal_story`). Le code refuse toujours un média du feed des abonnés, un média vendu ou envoyé en payant, et un média déjà publié sur X (garde de l'ADR 0136 § 5).
- Rien de nu ni d'explicite, même marqué « sensible » : X le permet, l'agence non. Ce contrôle reste celui de la créatrice et de l'agence (ADR 0136 § 5).

### 4. La légende

- Le modèle de langage n'écrit que la légende, à partir de la description validée du média (ADR 0083), dans un prompt versionné `voice/x-post` avec son schéma de sortie, qui lit la fiche de la créatrice (sa persona active), mais seulement **ses panneaux publics** : sa voix, son ton, ce qu'elle montre en public (comme l'ADR 0122 § 2). Il ne choisit ni le média, ni l'heure.
- **Ses exemples** (demande de Charles du 03/12 : les posts X doivent reprendre la fiche et la voix de la créatrice, nourris de ses exemples) : une banque d'exemples « post X », par créatrice et par version de persona, remplie par l'agence avec des posts qu'elle aurait écrits. Le prompt en lit quelques-uns à chaque légende. Entraîner gagne un mode « Post X », comme le mode « Post du canal » de l'ADR 0080 : on y génère une légende sur un média, on la valide, la corrige ou la refuse, et les corrections rejoignent la banque. Rien ne part sur X depuis le Playground.
- **Garde X, dans le code** : la garde Instagram des légendes (ADR 0057 § 6 : aucune plateforme adulte, aucune adresse, aucun prix, aucun « lien en bio »), plus `public_explicit` et `ai_disclosure`, `meeting_promise`, `love_declaration`, `contact_info`, `discount` ; au plus 280 caractères, au plus deux mots-dièse, aucune mention d'un autre compte ; jamais deux fois la même légende (comparaison normalisée). Une légende refusée est redemandée une fois, puis le post passe en ambre ; elle ne part jamais telle quelle.
- **Aucune adresse dans un post** : le lien de suivi vit dans la bio du compte, posée à la main.
- Rien de sexuel où quelqu'un est présenté comme mineur, souvenir ou comparaison compris : la garde du chatting s'applique, sans exception.

### 5. Les réponses aux commentaires : préparées, envoyées par un humain

- Le connecteur lit les réponses **sous les posts du compte de la créatrice**, par l'API officielle, et rien d'autre. Ce qui est lu et gardé suit l'ADR 0122 § 6 : table sous RLS forcée, auteur en identifiant opaque, pseudo seulement affiché à un humain, durée bornée puis purge ; jamais de commentaire réel dans le MCP, une éval, une fixture ou le dépôt.
- Le modèle rend une issue comme l'ADR 0122 § 2 (`reply`, `skip`, `handoff`), avec les mêmes entrées (jamais le nom ni le pseudo de l'auteur) et les gardes de l'ADR 0122 § 3, la garde X du § 4 en plus. Un doute sur l'âge ou une détresse : aucune réponse, passage à un humain, relevé aussi par le code.
- **Aucune réponse ne part par l'API.** La réponse préparée attend dans le CRM. Un bouton « Répondre sur X » ouvre X, sur le commentaire, avec le texte déjà écrit (lien d'intention de X) ; la personne relit et appuie elle-même sur « Répondre », puis marque « Envoyé » dans Impera. Elle peut corriger ou refuser, et ces notes nourrissent la banque d'exemples comme l'ADR 0122 § 4.
- **Amende l'ADR 0122 § 5** : il n'y a pas de passage en autonome pour X, tant que X n'a pas donné son accord écrit à l'agence pour un robot de réponse. Si cet accord vient, une nouvelle ADR le décide.
- Masquer une réponse hostile (l'API le permet) n'est pas dans ce lot.

### 5 bis. L'appel vers Reveal sous un post qui décolle

- Le connecteur relit les chiffres publics de chaque post de la créatrice (vues, « j'aime », reposts, réponses) quelques heures après sa sortie, puis à intervalles bornés, et les compare à la médiane de ses posts récents (règle de l'ADR 0082 § 1).
- Un post qui dépasse la médiane d'un **facteur que le propriétaire saisit** (absent : l'appel est éteint) reçoit **une seule réponse de la créatrice sous son propre post**, publiée par l'API : une phrase courte dans sa voix et son lien de suivi X. Répondre à son propre post est permis par X ; c'est le seul cas où le connecteur écrit une adresse, et le code l'ajoute, jamais le modèle.
- Une fois par post au plus, avec sa clé d'idempotence ; jamais sous un post qui parle d'un doute d'âge ou d'une détresse dans ses réponses ; la phrase passe la garde X du § 4.

### 5 ter. Commenter chez d'autres comptes : proposé, jamais posté par Impera

- Le propriétaire saisit dans le CRM une liste de **comptes d'inspiration et de comptes où se montrer** ; ces noms sont des données réelles, jamais dans le dépôt, un prompt d'éval ou un fil de discussion.
- Chaque jour, Impera lit les posts récents de ces comptes (par l'API de X ou la recherche de Grok, au moins cher des deux, coût affiché avant d'allumer) et propose quelques posts où un commentaire de la créatrice aurait du sens, avec un brouillon dans sa voix qui passe la garde X.
- **Un humain poste lui-même**, par le même bouton que le § 5 (lien d'intention de X). Les règles de X interdisent les réponses automatiques non sollicitées et l'API les refuse : Impera ne poste jamais sous le post d'un autre.
- **Le volume** (demande de Charles du 03/12 : « faire du volume ») : un nombre de propositions par jour que le propriétaire saisit, étalées sur la journée, jamais en rafale. Les comptes listés peuvent être du milieu ou **grand public** (actualité, information, humour).
- **La fraîcheur** : un commentaire compte surtout dans les premières minutes d'un post. Impera relit les comptes listés à intervalles bornés et met en tête les posts les plus récents ; une proposition trop vieille sort de la file d'elle-même.
- **Sous un compte grand public**, la garde est plus stricte : rien de sexuel ni de suggestif, aucune adresse, aucun nom de plateforme, aucune mention d'un abonnement ; un commentaire drôle, piquant ou juste, dans sa voix. Sous un compte du milieu, la garde X du § 4 suffit.
- **Plusieurs personnes peuvent poster** (Charles le 03/12 : le propriétaire, la créatrice, ou les deux). Une proposition prise par l'une disparaît de la file de l'autre, et Impera garde qui a posté quoi et à quelle heure : jamais deux commentaires du compte sous le même post.
- La garde `repeated_reply` de l'ADR 0122 § 3 s'applique : jamais deux commentaires identiques ou presque le même jour.
- Le coût de lecture (API de X ou recherche de Grok) est affiché avant d'allumer, selon le nombre de comptes et l'intervalle choisis.
- Les mêmes comptes nourrissent la veille d'idées de posts (ADR 0060), sous sa propre décision de coût.

### 6. Les liens de suivi de Reveal

- Le connecteur CRM de Reveal (ADR 0050) lit chaque nuit les liens de suivi de chaque créatrice et leurs chiffres par jour : clics, nouveaux abonnés, chiffre en unités mineures (ADR 0011). Les abonnés payants ne se lisent que dans le total du lien, et ne sont jamais répartis sur des jours. Il relit aussi les derniers jours, que Reveal peut encore corriger.
- Un **relevé par lien et par jour** est gardé. Le couple lien et jour est unique : une relecture remplace le relevé du jour, un job rejoué n'écrit rien deux fois. Un jour sans activité n'est pas écrit (Reveal l'omet). Un lien créé avant le 11/09/2026 garde ses clics d'avant dans son total seul, jamais répartis sur des jours inventés.
- Chaque lien porte un **endroit**, choisi par le propriétaire dans une liste fermée du code : Instagram, TikTok, X, Telegram, Reddit, autre. Un lien sans endroit s'affiche « à renseigner », et aucune attribution n'est fabriquée. Le nom que Reveal donne au lien n'est qu'une aide au choix, jamais une règle.
- Ces relevés nourrissent l'entonnoir d'acquisition de l'ADR 0120 § 5 : les nouveaux abonnés et le chiffre **par endroit**. Ce sont des totaux de Reveal, sans aucune donnée de fan.
- Le montant d'un lien de suivi est le seul chiffre d'argent gardé hors du registre des ventes : il est lu par le propriétaire seul, jamais par un manager, un chatteur ou la créatrice.
- L'écran qui les montre suit sa maquette (Nuit/Jour, PC/téléphone, OK de Design, feu vert de Charles) ; la lecture et la route d'API viennent d'abord.

### 7. Ce qui reste à la main

- Brancher le compte, la bio, le post épinglé et le lien de suivi dans la bio : le propriétaire ou la créatrice.
- Commenter chez d'autres comptes, les collaborations, les messages privés : des humains, jamais l'API. Un fan qui écrit en privé sur X reçoit, à la main, une réponse courte et le chemin vers Reveal ; la vente se fait sur Reveal.
- Premium sur le compte : un choix du propriétaire, hors du code.

## Conséquences

Positives :
- X est nourri chaque jour sans que personne ne poste à la main, dans le même plan, les mêmes gardes et la même validation que le feed.
- Les réponses aux commentaires restent dans les règles de X sans coûter plus d'un geste par réponse.
- L'agence voit enfin combien d'abonnés et de chiffre chaque endroit rapporte, X compris.

Négatives, à surveiller :
- Chaque post coûte des crédits X ; le plafond du code et celui de la console bornent la dépense.
- Une réponse dépend d'un humain disponible ; sans lui, les commentaires attendent.
- X change ses règles d'API souvent (réponses en février, citations et mentions au printemps 2026 selon les éditeurs) : le connecteur dit ce qu'il sait faire par ses drapeaux, et un refus de X passe en ambre au lieu d'être contourné.
- Les liens de suivi n'attribuent un abonné qu'à un lien, pas à un post : le rapprochement entre un post et les abonnés du jour reste un indice (ADR 0120 § 5).

## Alternatives rejetées

- **Un robot qui répond seul aux commentaires** : refusé par l'API sans mention, demande un accord écrit de X, et met le compte en danger.
- **Suivre, aimer, envoyer des messages privés ou répondre chez les autres automatiquement** : contraire aux règles de X, fait fermer les comptes.
- **L'IA de chatting dans les messages privés de X** : la vente se fait sur Reveal, où sont l'agent et ses gardes ; les dupliquer sur X coûte pour rien.
- **Un outil tiers de programmation** : un fournisseur de plus qui verrait les médias, quand l'API officielle suffit (comme l'ADR 0057).
- **Un robot qui commente sous les posts des autres** : interdit par les règles de X et refusé par l'API ; le § 5 ter le remplace par des propositions qu'un humain poste.
- **Une adresse dans chaque post** pour pousser vers Reveal : remplacée par l'appel du § 5 bis, sous les seuls posts qui décollent.

## Avenant du 24/12/2026 : le revenu net d'un lien de suivi

Reveal donne maintenant, pour un lien et pour chacun de ses jours, le net : la part de l'agence plus celle de la créatrice, sans TVA ni commission. Il est gardé à côté du chiffre TTC, sous les mêmes droits (§ 6 : le propriétaire seul). Un net que Reveal ne donne pas reste vide, jamais zéro, et n'empêche pas la lecture du reste. Comme le TTC, il ne retire pas les remboursements.
