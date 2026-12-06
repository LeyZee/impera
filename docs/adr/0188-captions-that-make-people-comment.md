# 0188. Légendes et réponses publiques : une voix, une mécanique d'engagement choisie par le code

Statut : accepted (« go légendes » de Charles le 06/12/2026, fil « Écrire les légendes dans la voix de la créatrice »)
Date : 2026-12-06
Amende : ADR 0136 § 4 (la question obligatoire de chaque légende Reveal devient une mécanique obligatoire).
Précise : ADR 0164 § 9 (les légendes proposées pour un Reel), ADR 0122 (les réponses aux commentaires), ADR 0080 (le post du canal Telegram), ADR 0177 (les posts X).

## Contexte

Charles veut que l'IA écrive toutes les légendes (feed et story Reveal, Reels et posts Instagram, X, Telegram), les réponses aux commentaires et les bios, dans la personnalité de la créatrice. Leur but est un seul : l'engagement. Une vidéo commentée est montrée à plus de monde ; il faut faire commenter même ceux qui ne commentent jamais, et créer un petit débat, avec de vraies techniques de marketing et de psychologie. Les questions sont bienvenues, à condition de ne pas être bateau.

Ce que le code faisait au 06/12/2026 (main adc34c17) :

- les Reels : trois légendes de trois styles sur une carte « À décider » (ADR 0164 § 9), mais sans aucun exemple de ses légendes (`examples` vide) ;
- Reveal : les gardes de la légende sont écrites (`reveal-caption.ts`), dont **une question dans chaque légende** ; le rédacteur ne l'est pas encore ;
- Telegram : un post du canal écrit par la voix ; X : des posts écrits à l'avance par un humain ; les bios : rien ;
- les réponses aux commentaires : une question au plus une réponse sur N, décidée par le code (ADR 0122).

Ce qui rend une légende « IA » : la même question à chaque post, les formules de créatrice génériques (« Qui est d'accord ? », « Like si… »), une voix qu'aucun exemple n'a calée.

## Décision

### 1. Une voix publique, des règles par plateforme

Légendes, réponses aux commentaires et bios sont écrites par la même voix publique, à partir de sa fiche persona et de ses propres exemples. Ce qui change d'une plateforme à l'autre (longueur, niveau de suggestif, lien, plateforme adulte, mots-clés, nudité) est une règle du code de chaque sortie, jamais une phrase de prompt.

### 2. La mécanique d'engagement, choisie par le code

Chaque légende porte une **mécanique d'engagement**, prise dans une liste fermée du code (`ENGAGEMENT_MECHANICS`, contracts) :

| Code | Mécanique | Ce qu'elle obtient |
|---|---|---|
| `choice` | Choix en un mot | Le commentaire le moins coûteux : on répond sans réfléchir. |
| `you_decide` | Vous décidez | Le choix des fans fait la publication suivante ; ils reviennent voir. |
| `hot_take` | Avis tranché, léger | On vient la contredire : le débat. |
| `deliberate_slip` | Erreur volontaire | On vient la corriger. |
| `hidden_detail` | Détail caché | On regarde jusqu'au bout, puis on commente. |
| `finish_sentence` | Phrase à finir | On complète. |
| `rating` | Note | Un chiffre, sans effort. |
| `confession` | Petit aveu | « Moi aussi ». |
| `cliffhanger` | Suite demain | On revient le lendemain. |
| `relatable` | Situation vécue | On s'y reconnaît et on l'envoie à quelqu'un : le partage, signal fort d'Instagram en 2026. |
| `charm` | Charme seul | Aucune mécanique : la légende reste humaine. |

Le code choisit, le modèle exécute : la demande donne au modèle la mécanique de chaque légende, et la sortie dit laquelle elle porte.

- Les légendes d'une même carte portent des mécaniques différentes.
- **Jamais deux fois de suite** : une mécanique proposée pour la dernière publication de la même créatrice sur la même plateforme n'est pas reprise pour la suivante.
- **Charme seul** n'est proposé qu'une publication sur N, réglage borné par le code.
- La première ligne porte l'accroche : c'est la seule lue avant « … plus ». Sur Instagram, un ou deux mots-clés naturels dans la phrase aident la plateforme à montrer la vidéo aux bonnes personnes ; jamais un mur de mots-clés.
- La légende rebondit toujours sur un détail que la description du média dit vraiment.
- Le débat reste léger : la liste n'a pas de mécanique qui porte sur la politique, la religion ou le corps des autres, et les gardes publiques existantes s'appliquent.

### 3. Pas de question bateau, garde du code

Une garde `generic_engagement` refuse les formules d'engagement génériques (liste fermée, normalisée : « vous en pensez quoi », « qui est d'accord », « double tap », « like si », « dis-moi en commentaire », « petit cadeau pour vous »…). Une légende dont la mécanique demande une réponse (`choice`, `you_decide`, `hidden_detail`, `rating`) porte un point d'interrogation ; une légende `charm` n'en porte pas. Une légende refusée n'est jamais montrée ; la réécriture unique existante reçoit le nom de la règle.

### 4. Reveal (amende l'ADR 0136 § 4)

« Une question présente » devient « la mécanique choisie par le code ». Sur le feed des abonnés, comme Reveal ne donne pas les commentaires d'une publication, la mécanique pousse à lui écrire en privé ; sur la story et le feed vidéo publics, elle reste une accroche sur ce qu'on voit. Le reste du § 4 tient : longueur, aucun prix, aucun lien, jamais deux fois la même légende, nudité jamais en public.

### 5. Réponses aux commentaires

Même voix, même but : la règle de question de l'ADR 0122 tient (le code dit quelle réponse peut relancer). Une relance peut aussi prendre parti dans le débat lancé par la légende. La garde `generic_engagement` s'y applique.

### 6. Ses exemples

Les exemples viennent de ses propres légendes passées, lues par l'API officielle de Meta sur son compte (le champ légende de ses médias), et des légendes qu'elle a choisies ou corrigées dans Impera. Ils restent **en base**, derrière la RLS de la créatrice ; jamais dans le dépôt, le dossier partagé, un ticket ou le chat. Une période écrite par d'autres qu'elle est écartée par un réglage que Charles saisit, comme pour la banque des commentaires. Le choix des exemples se fait par proximité de texte, sans IA payante.

### 7. Mesure

Chaque publication garde sa mécanique. Instagram : commentaires et portée de ses propres statistiques ; Reveal : les mesures de l'ADR 0136 § 9. Quand une créatrice a assez de publications mesurées (seuil saisi par Charles), le code favorise dans sa rotation les mécaniques qui marchent pour elle, sans jamais en exclure une.

### 8. Bios

Trois propositions par plateforme, à la demande, que l'humain colle lui-même. Elles demandent un bloc d'écran : maquette et feu vert de Charles d'abord.

### 9. Calibrage

Un test à l'aveugle comme pour les commentaires (ADR 0122) : elle lit un mélange de ses légendes et de légendes écrites par l'IA. Coût annoncé avant, lancé sur son mot, rien de réel ne sort de sa machine.

### 10. Lots

1. Les mécaniques, la rotation, la garde `generic_engagement`, l'historique des mécaniques proposées, les Reels branchés, la garde Reveal amendée (cette PR).
2. Ses exemples lus par Meta (après le passage de son compte en professionnel).
3. Le rédacteur Reveal, Telegram et X sur la même voix ; les réponses aux commentaires.
4. La mesure par mécanique et la rotation pondérée.
5. Les bios (maquette d'abord).
6. Le calibrage à l'aveugle.

Rien n'est publié automatiquement par ce lot : les Reels restent une proposition qu'elle choisit, et l'écriture vers Reveal reste éteinte (ADR 0136 § 11).

## Conséquences

- Le modèle n'invente plus son hameçon : le code le choisit et le vérifie, donc il varie et se mesure.
- Une table `engagement_mechanics_used` garde, par créatrice, plateforme et sujet, les mécaniques proposées : la rotation la lit, la mesure du lot 4 s'y accroche.
- Le prompt des Reels passe en 1.1.0 : il reçoit les mécaniques et en rend une par légende.

## Alternatives rejetées

- **Une question à chaque légende** (ADR 0136 § 4 d'origine) : c'est ce qui sonne le plus « IA ».
- **Laisser le modèle choisir sa mécanique** : il revient toujours aux deux mêmes, et on ne peut ni varier ni mesurer.
- **Écrire les mécaniques dans le prompt seulement** : une règle métier vit dans le code (CLAUDE.md, règle 3).
