# 0050. Reveal à deux voies : l'API CRM officielle pour les ventes et les chiffres, la session capturée pour tout le reste

<!-- bandeau-rangement-2026-11-27 -->
> **Changée en partie depuis.** Le texte ci-dessous est d’origine et reste valable, sauf pour les passages qu’une décision plus récente remplace. Ce qu’elle dit remplacer, avec ses propres mots :
>
> - [0084 · La quinzaine vérifiée peut être la première payée sur les ventes Reveal](0084-checked-fortnight-paid-on-platform-net.md) : Amende : l'ADR 0050 § 8, pour deux phrases : « posée à une frontière de période et jamais rétroactive » et « sur une quinzaine passée couverte par le registre […] La bascule se fait ensuite à une frontière de période ». Amende aussi la règle de départ des règles de paie (EQ-03 : de nouvelles règles partent d'une quinzaine qui n'a pas commencé). Ne change ni la vérification (CRM-02, `isCleanMatch`), ni le calcul (CRM-03), ni l'attribution d'une vente (ADR 0050 § 5).
>
> - [0101 · Une vente donnée, entière ou partagée, au chatteur qui a été décisif](0101-sale-given-to-the-decisive-chatter.md) : Amende : 0050 § 5 (une décision donne la vente à l'auteur Reveal ou à personne) et la phrase « Never another member » de la décision sur une vente (CRM-03 lot b3).
>
> Toutes les décisions du même sujet : [`docs/regles/reveal.md`](../regles/reveal.md).
<!-- /bandeau-rangement-2026-11-27 -->

Statut : accepted (Charles, 02/11/2026, « ok 0050 », après lecture de l'avis du même jour, fil « Évaluer l'API CRM de Reveal face à l'extension » ; § 8 : « ok netAmount », le même jour ; § 10 : « je valide l'option 3 », le même jour ; § 4 et part de la créatrice au § 8 : ses messages du même jour ; règles de paie d'Équipe aux §§ 5, 7 et 8 : « ok relecture », le même jour ; § 8 amendé le 11/11/2026 : le dashboard de Reveal n'offre pas d'export, la vérification se fait sur le registre et les statistiques par jour, l'export devient facultatif ; carte « Deux sources » et « ok phrases 0050 », 18 h 24)
Date : 2026-11-02
Complète : l'ADR 0008, dont la phrase « attendre une API officielle : il n'y en aura pas » est dépassée pour les ventes et les chiffres ; sa stratégie reste celle de tout le reste.
Remplace : dans l'ADR 0018, l'alternative rejetée « un second port », pour les seules ventes et les seuls chiffres ; dans l'ADR 0043 § 4, la phrase « une vente de la fenêtre sans attribution envoie le rapport au valideur » ; dans l'ADR 0043 § 5, la phrase « le rapport reste dû pour le commentaire, l'incident, les remontées et le contrôle ».
Précise : l'ADR 0023 (source « détectée » et, pour elle seule, le début de la chaîne de calcul), l'ADR 0025 et l'ADR 0049 (l'auteur Reveal d'une vente), l'ADR 0043 § 5.

## Contexte

Le 02/11, Charles a découvert dans le dashboard de Reveal une page Paramètres › CRM / API et sa documentation. L'API, authentifiée par une clé d'agence (`x-api-key`), révocable et limitable à certaines modèles, donne :

- les statistiques par modèle et par jour, et par chatteur, par modèle et par jour ;
- les fiches des modèles et l'équipe ;
- le registre des ventes et des remboursements, un par un, avec le fan et le chatteur, lu par un curseur qui ne périme pas ;
- les mêmes ventes poussées par webhook signé, en 10 à 30 secondes, ouvert par le support agence par agence.

La documentation dit aussi ce qu'elle ne fait pas : la clé ne peut « ni lire les conversations » ni rien modifier d'autre que ses webhooks. Aucune route ne couvre la boîte de réception, les messages, l'envoi, les scripts, les notes, le coffre, le feed ou l'envoi de Mass DM.

Cette ADR s'appuie sur la seule documentation : aucune clé n'existe encore, aucun appel réel n'a été fait. Les CGU de Reveal restent à lire (ADR 0008). La documentation cite aussi « les bots des clés d'API » : une autre sorte de clé existe peut-être, sans preuve à ce jour ; Charles décide de poser la question au support.

## Décision

1. **Deux voies.** Ventes, statistiques, modèles et équipe se lisent par l'API CRM. Conversations, envois, scripts, notes, coffre, feed et Mass DM restent sur la session capturée (ADR 0008). L'extension garde ses fonctions. Si Reveal ouvre une API de messagerie, une nouvelle ADR rouvrira l'ADR 0008.

2. **Un second port, `PlatformSalesFeed`**, séparé de `PlatformConnector` : lecture par curseur stocké des ventes et des remboursements, statistiques, équipe, avec des capacités déclarées. Il fonctionne sans session. `PlatformConnector` impose `listConversations` et `sendText`, qu'un adaptateur à clé ne peut pas fournir, et la clé n'a ni la portée ni la durée de vie d'une session : l'argument de l'ADR 0018 contre un second port ne vaut donc pas ici. Le cœur ne voit aucune forme Reveal (ADR 0003). `listTransactions` n'est pas branché sur cette source : sa lecture par date perdrait une vente confirmée tard (après un 3-D Secure), que Reveal enregistre après des ventes plus récentes.

3. **Fiabilité.** Le curseur de `/v1/sales` est lu une fois par minute pour commencer. Les webhooks s'ajoutent ensuite : signature vérifiée, `t` refusé au-delà de 5 minutes, lecture par curseur gardée une fois par heure pour le rattrapage. Une vente est unique en base sur `sale.id` et `event`, et un webhook rejoué n'a aucun effet. Des schémas Zod lisent chaque réponse ; une valeur de `type` ou de `status` inconnue, dont Reveal prévient qu'elle peut s'ajouter, passe en `other` et se signale. Un `429` respecte `Retry-After`. Un `401` ou un `403` arrête la lecture et alerte le propriétaire, sans toucher à la voie capturée.

4. **La clé se connecte depuis les Réglages, comme une clé d'IA** (Charles, même jour). Elle suit l'ADR 0016 et le même coffre : seul le propriétaire la connecte, la remplace ou la déconnecte, avec ré-authentification ; elle n'est gardée qu'après un appel de vérification réussi (`/v1/models`, plus `/v1/sales` pour l'accès Ventes) ; chiffrée en base ; écriture seule, aucune route ne la renvoie, même masquée ; jamais dans le dépôt, le chat ou un log ; en production, seule la base fait foi. Le secret d'un webhook se garde au même endroit. Un `401` ou un `403` passe la connexion en « à reconnecter ».

   Une clé par usage, au niveau de l'agence, jamais une par créatrice : Reveal limite à 10 clés actives et partage ses limites de statistiques entre toutes les clés de l'agence. La révoquer se fait dans Reveal, qui la refuse aussitôt. Le pseudo et l'identifiant du fan qu'elle donne suivent les règles des données de fans : hors du dépôt, des fixtures et des logs.

5. **Attribution.** `chatterId` est « l'auteur Reveal » de l'ADR 0025. Une vente portant le membre « bot » revient à l'agent, sans commission. Avec plusieurs membres en poste, l'ADR 0049 s'applique dès que les fans sont confiés ; avant, `chatterId` fait foi. Une vente attribuée à un membre qui n'était ni en poste ni dans sa marge d'accès (ADR 0025) à l'heure de la vente passe au valideur. En attendant, elle ne compte pour personne. Une fois attribuée par le valideur, elle compte dans la quinzaine de la vente, ou, si celle-ci est clôturée, dans la première quinzaine non clôturée, comme un rapport tardif (ADR 0032).

6. **Contrôle du rapport (ADR 0043 § 4).** Le rapport se compare à `amountTtc` des ventes attribuées au membre. Seuls les `ppv`, `tip` et `paid_message` sans chatteur envoient le rapport au valideur. Les autres ventes sans chatteur (abonnements, renouvellements, liens de paiement, boudoir, Mass DM) n'appartiennent à aucun shift : sinon presque chaque shift en aurait une, et la validation automatique ne se déclencherait jamais. Le contrôle repasse à l'arrivée d'une vente tardive ou d'un remboursement.

7. **Remboursements.** `sale_refunded` retranche les montants de la vente. S'il arrive après la validation du relevé de la vente, il compte comme une vente tardive négative dans la première quinzaine non clôturée de l'équipe (ADR 0032), avec sa ligne sur le relevé, sans jamais rouvrir l'ancien relevé ni écrire d'avoir pour lui. Pour un membre parti, il suit la correction d'un membre parti (ADR 0039 § 6). `refund_asked` compte encore, et se signale.

8. **Le calcul des montants se fait par plateforme** (Charles, « ok netAmount », puis son message du même jour : « un système de calcul par plateforme »). Chaque plateforme a ses commissions et ses règles : la façon d'obtenir la base d'une vente dépend donc de la plateforme.

   - **Reveal, en source « détectée »** : la base est `netAmount`, soit `agencyRevenue` + `modelRevenue`, une fois retirés la TVA selon le fan, la commission de Reveal et les frais de paiement. Nirvana ne calcule ni TVA ni commission de plateforme.
   - **Les autres plateformes** : notre chaîne (brut, euros, hors TVA, net de la commission, ADR 0023) reste, paramétrée par plateforme.
   - **Un compte en source « déclarée »**, Reveal compris tant qu'il n'a pas basculé : la chaîne de l'ADR 0023 reste entière, puisque la plateforme ne donne alors aucun net.
   - **Partout**, Nirvana garde le reste de la paie : taux de chaque chatteur, paliers, objectif collectif, primes, malus, report, relevés et factures.

   La base d'un compte (`netAmount` ou la chaîne de l'ADR 0023) est une règle de paie datée du compte, posée à une frontière de période et jamais rétroactive. Chaque relevé garde dans ses entrées la base qu'il a lue, et son `inputs_hash` la couvre : recalculer une quinzaine passée ne change jamais de base. Si le compte n'est pas en euros, `netAmount` passe par le taux BCE de l'ADR 0033, comme le brut. Une vente sans chatteur, ou de l'agent, ne compte dans le relevé d'aucun membre ni dans le net de l'équipe (objectif collectif, part d'équipe), comme aujourd'hui.

   **Part de la créatrice sur Reveal** (Charles : « c'est le chiffre de Reveal […] c'est le plus fiable ») : sur un compte basculé, `modelRevenue` fait foi, y compris sur son écran (CR-04), et non le pourcentage réglé dans Nirvana (ADR 0042). Un écart avec ce pourcentage se signale au propriétaire, à titre d'information, sans changer aucun montant.

   **Vérification avant toute bascule.** Aucun compte ne passe en « détecté » avant que Charles ait vu, sur une quinzaine passée couverte par le registre : la somme des `netAmount` face à `/v1/stats/daily`, qui doivent concorder au centime, et face à l'export du dashboard quand il y en a un, puisque le dashboard de Reveal n'en offre pas (constat du 11/11/2026) ; et les commissions de chaque chatteur calculées sur `netAmount` face à celles de la chaîne de l'ADR 0023, avec l'écart expliqué. La bascule se fait ensuite à une frontière de période (ADR 0023).

9. **Tests.** `FakeReveal` gagne l'API CRM : curseur, vente tardive, remboursement, webhook rejoué ou mal signé, `429`, `401`. Aucun appel au vrai Reveal sans la demande de Charles.

10. **Sur Reveal, ventes automatiques et mini feedback** (Charles, « je valide l'option 3 »). L'API sait ce qui a été vendu, pas ce qui s'est passé.

    - **Une fois le compte passé en source « détectée »**, le chatteur ne saisit plus de vente et ne déclare plus de montant. Son téléphone montre ses ventes lues chez Reveal, sa commission estimée et son palier (ADR 0043 § 7, sans « + Vente »).
    - **Le mini feedback** (`shift_feedback`) remplace pour ce compte le rapport de fin de shift : à la fin du shift, le chatteur voit ses ventes déjà remplies, en lecture seule, et ajoute un commentaire, un incident ou une remontée (mêmes catégories que l'ADR 0043 § 2), ou touche « rien à signaler ». Il ne porte aucun montant et personne n'a à le valider.
    - **La paie ne dépend pas de lui** : elle lit les ventes de Reveal, attribuées selon le § 5. Un feedback manquant se rappelle au chatteur et n'enlève ou ne bloque aucun montant.
    - **Il n'y a plus de rapprochement ni de validation automatique pour ce compte**, puisque plus rien n'est déclaré. Restent deux signaux au manager en poste ou au propriétaire : une vente attribuée à un membre qui n'est pas en poste, et une vente `ppv`, `tip` ou `paid_message` sans chatteur. Ils remplacent l'envoi au valideur des §§ 5 et 6 pour ce compte. Le § 6 ne s'applique plus qu'au temps de la transition, si un compte Reveal a encore des ventes saisies alors que ses ventes sont lues.
    - **Jusqu'à la bascule, et sur les autres plateformes**, l'ADR 0043 s'applique telle quelle : ventes saisies, rapport, contrôle.

## Conséquences

Positives :
- La lecture des ventes, CR-09, `sale_detected` et le CA du Dashboard ne dépendent plus de la capture, et la source est officielle.
- Une session expirée n'arrête plus la lecture des ventes.
- La paie détectée part d'un montant réel, sans taux à tenir à jour.
- Sur Reveal, le chatteur ne saisit plus rien et ne peut plus déclarer un montant faux ; il garde 10 secondes de feedback pour ce que l'API ne sait pas.
- La capture a moins à prouver : le registre répond à la question des ventes et de leur auteur.

Négatives, à surveiller :
- Deux voies et deux secrets à surveiller.
- Un feedback sans conséquence sur la paie peut être négligé : le taux de réponse est à suivre, et le rappel à revoir s'il ne suffit pas.
- `netAmount` retire aussi les frais de paiement : à taux égal, une commission peut baisser par rapport à la chaîne de l'ADR 0023, d'où la comparaison du § 8.
- La voie capturée garde tout son risque, et Reveal a maintenant un canal officiel qui en exclut volontairement les conversations : les CGU sont à lire avant toute écriture réelle.
- Le registre ne remonte qu'à 31 jours avant son ouverture ; pour plus ancien, l'export du dashboard ou les statistiques par jour.
- L'API ne donne les messages que par jour : le signal de rush heure par heure de l'ADR 0049 reste lié à la capture, comme le feed et les Mass DM (ADR 0044) et les retours de l'IA (ADR 0043 § 6).
- Une vente ne porte ni conversation, ni message, ni bundle : le nom du pack dans une alerte et l'entonnoir par bundle restent liés à la capture.
- À vérifier au premier appel réel : que `memberId` et le fan de la session capturée sont le même identifiant, et que le membre « bot » remonte sous son propre `chatterId`.

## Alternatives rejetées

- **Tout passer par l'API** : impossible, elle ne lit pas les conversations et n'envoie rien.
- **Ignorer l'API et tout capturer** : un risque inutile pour des données officielles.
- **Greffer l'API sur `PlatformConnector`** : des méthodes obligatoires impossibles à fournir, et une lecture par date qui perd des ventes.

## Avenant du 24/12/2026 : ce que la clé sait faire maintenant (constat, et la règle de paie du Mass DM)

Demandé par Charles le 24/12/2026 à 0 h 13 (« mets à jour le CRM avec tout ce que […] l'API permet de faire aujourd'hui »). La documentation de la clé a été relue en entier avec son accord. La phrase du contexte « la clé ne peut ni lire les conversations ni rien modifier d'autre que ses webhooks » ne vaut plus :

- **Conversations** : un accès à part les donne avec leurs messages datés, leur auteur et l'état d'achat d'un contenu payant, « à jour en direct ». Ni fichier de média, ni envoi.
- **Scripts et séquences** : un accès les lit ; un autre crée et supprime des scripts avec les médias du coffre. Aucune route ne crée une séquence.
- **Chatteurs** : fans contactés et acheteurs, PPV débloqués, délai de réponse, sur une période.
- **Ventes** : une vente de Mass DM porte maintenant le membre qui a créé la campagne ; elle ne portait personne. Le § 6 (« Mass DM […] n'appartiennent à aucun shift ») a été écrit sur l'ancien comportement. **Règle de paie décidée par Charles le 24/12/2026** (« Non, à personne ») : une vente de Mass DM ne compte pour aucun chatteur, relié ou non, en poste ou non, et ne part pas « à décider ». Le valideur peut encore la compter ou la donner à la main, depuis « Donner une vente » (ADR 0101). Les quinzaines clôturées ne bougent pas.
- **Liens de suivi** : leur revenu net est lu et gardé (ADR 0177 § 6, avenant du même jour).

Le § 1 reste en vigueur : conversations et envois passent par la session. Lire les conversations ou créer un script par la clé demande une nouvelle décision ; pour les scripts, l'ADR 0161 § 1 le prévoit déjà.

## Avenant du 24/12/2026 au soir : les conversations lues par la clé quand la session est expirée

Charles a retenu ce chantier le 24/12/2026 (« il faut appliquer tout ce que tu as vu […] dans ton avis »), puis autorisé une lecture d'essai, qui a montré la forme de l'export sans aucune valeur. Le § 1 est amendé pour la lecture seule ; aucun envoi ne passe par la clé.

1. **La session reste la première voie.** Elle dit plus : la sorte d'un média, une réponse à une story, le nom de qui a écrit, le rappel de fin d'abonnement. La clé ne lit qu'un compte dont la session est `expired`, dont le modèle est relié dans Réglages et dont ce modèle est celui de la session (`session_owner`), jamais celui d'une créatrice archivée.
2. **Une preuve avant le premier message.** L'ingestion reconnaît un message à son identifiant chez Reveal. Rien n'est enregistré tant que des messages gardés par la session ne sont pas retrouvés dans l'export sous le même identifiant, avec le même texte et le même fan. Un même message sous un autre identifiant, ou un autre fan, et la clé ne lit pas ce compte ; l'essai est refait une heure plus tard. La preuve est gardée (`key_read_proved_at`).
3. **Une date à part.** `key_read_at` n'avance que quand toutes les conversations ont été lues. `last_poll_at` ne bouge pas : la session revenue relit depuis son propre arrêt et complète ce que la clé ne disait pas (la sorte d'un média passe de `unknown` à la vraie, une fois).
4. **Personne n'est oublié au retour.** Un message lu par la clé est déjà connu à la relève suivante et ne déclencherait aucune réponse. Une session enregistrée sur un compte `expired` lu par la clé pose donc un `conversation.reopen` : les fans qui attendent et ont écrit depuis peu ont leur réponse.
5. **En Copilote, le brouillon s'écrit encore** tant que la clé lit : une personne le pose à la main dans Reveal. En Automatique, rien n'est écrit. Aucun envoi ne part sans session, dans les deux cas.
6. **Un auteur que l'export ne sait pas nommer, ou un message effacé, est laissé de côté** : la session le dira. Rien n'est deviné.
7. **La note du fan chez Reveal n'est pas lue** : l'ADR 0018 interdit de la garder. Son changement serait une autre décision. *(Avenant du 25/12/2026 : Charles l'a prise, la note est lue et copiée, ADR 0018, avenant du 25/12/2026.)*

Ne sont pas couverts : les fichiers des médias, les photos, la fiche et les listes du fan, qui demandent la session ; l'historique d'avant Impera ; une panne de la session qui n'est pas une expiration.

## Avenant du 26/12/2026 : la signature des annonces

La documentation du bot (26/12/2026) signe les webhooks au format Standard Webhooks : l'identifiant de livraison, l'heure et le corps sont signés ensemble, avec la clé en base64 derrière `whsec_`. Impera vérifie ce format, et encore la première forme (`X-Reveal-Signature`) si une annonce l'emploie. Le refus au-delà de 5 minutes ne change pas.

## Avenant du 26/12/2026 : combien de fans sont en ligne, compté tous les quarts d'heure

Demandé par Charles le 26/12/2026 (« on peut continuer sur tout ce qui reste à faire »), maquette « Ses fans en ligne » validée le même jour. La clé dit quels fans sont en ligne ; Impera n'en garde que le nombre.

1. **Un nombre, jamais qui.** La réponse est comptée en mémoire puis jetée : ni identifiant ni pseudo n'est écrit, dans la base ou dans les journaux.
2. **Une lecture par quart d'heure et par compte relié**, sans reprise. Une limite d'appels atteinte ou une panne laisse un trou, que la moyenne n'invente pas. Une clé refusée se voit sur la page.
3. **La moyenne se fait par jour de la semaine et par heure**, à l'horloge de la créatrice, sur les quatre dernières semaines complètes. L'heure qui suit un Mass DM connu d'Impera est mise à part.
4. **Impera propose, une personne décide** : ni l'heure d'un Mass DM ni un shift ne changent seuls.
5. **Un interrupteur du serveur, éteint au départ** : `REVEAL_FANS_ONLINE`. Éteint, rien n'est demandé à Reveal ; il s'allume sur le mot de Charles.
6. **Pas essayé sur le vrai Reveal** : l'adresse et sa forme viennent de la documentation du 26/12/2026.
