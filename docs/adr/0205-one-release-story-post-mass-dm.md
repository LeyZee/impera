# 0205. La sortie : une séance devient une story, un post et un Mass DM, validés d'un seul oui et programmés à la main

Statut : accepted (Charles, 24/12/2026 : « OK maquette » et « Oui, il valide seul » sur deux cartes, 1 h 07 Paris ; « Oui aux deux » le même jour, 0 h 55, pour les posts publics sages et l'essai aux visiteurs ; numéro provisoire)
Date : 2026-12-24
Amende : ADR 0136 § 5 (une publication publique du feed reste hors du plan) et § 6 (le manager ne voit ni ne touche le plan du feed) ; ADR 0137 § 2 (qui reçoit un Mass DM).
Précise : ADR 0181 (Publications), ADR 0055 § 7, ADR 0110 § 5.

## Contexte

Une séance de la créatrice sort en trois fois sur Reveal : une story, un post, puis un Mass DM qui l'annonce. Impera prépare chaque morceau à part et l'agence recopie. L'écriture vers Reveal n'est pas ouverte (question posée à Reveal) : une personne programme donc chaque morceau dans l'outil de Reveal, qui sait programmer les trois.

## Décision

### 1. Une sortie, trois parties

- Une **sortie** (`release`) tient au plus trois parties : la story, le post, le Mass DM, chacune avec son heure, son texte et son média. Elle vient d'une séance déposée par la créatrice.
- Un seul oui valide les trois. Une partie peut être écartée. Sans post, le Mass DM qui l'annonce est écarté aussi.
- Impera n'envoie rien. Les heures et les rythmes sont des réglages du CRM, jamais des valeurs du code.

### 2. Ce qu'Impera sait, et par qui

- « Programmé » et « en ligne » sont **déclarés par une personne**, jamais présentés comme vérifiés. L'heure passée sans réponse, la partie est « pas confirmée » et Impera pose la question.
- Si le post n'est pas sorti, le Mass DM programmé devient « à supprimer dans Reveal » : il annoncerait un post que personne ne voit.
- La lecture par la clé officielle pourra un jour confirmer le Mass DM seul. Tant que ce n'est pas prouvé, l'écran ne le dit pas.

### 3. Qui valide

- Le propriétaire, ou un **manager actif pour les créatrices de sa liste, seul**. Il voit donc la sortie et ses médias. Le réglage du mode automatique (ADR 0136 § 6) reste au propriétaire seul. Un chatteur ne lit ni n'écrit une sortie.

### 4. Le retrait par la créatrice

- Elle peut demander le retrait d'une partie à tout moment. Rien n'est programmé : la partie est retirée aussitôt. Déjà programmée, en ligne, ou programmée mais pas sortie : elle est « à supprimer dans Reveal » et la créatrice lit que ce n'est pas encore fait, puis « supprimée, d'après l'agence ».
- Retirer le post retire aussi le Mass DM qui l'annonce, tant qu'il n'est pas parti. Un Mass DM déjà parti ne se rattrape pas : le code ne le promet pas.
- Une suppression due est urgente. Si le manager ne l'a pas faite, le propriétaire est prévenu avant l'heure de sortie.
  - Précision du 24/12/2026 : le manager a la première moitié du temps qui reste, puis le propriétaire est prévenu par une notification, la nuit comprise. Déjà en ligne, ou l'heure passée : il l'est aussitôt. Une seule notification par partie et par retrait.
- **La séance retirée emporte sa sortie** (24/12/2026). La créatrice retire son dépôt, ou l'agence le retire ou le fait refaire : dans la minute, chaque partie de la sortie est retirée comme si on l'avait demandé une à une. L'écran dit « la séance n'est plus dans ses dépôts » quand ce n'est pas elle, jamais qu'elle a retiré. Une partie retirée ainsi ne repart jamais non plus.
- Elle peut proposer ses propres mots pour une partie ; l'agence les reprend, et les change à la main dans Reveal si c'est déjà programmé.

### 5. Pour qui

- **Sortie pour ses fans** : story publique, post réservé aux abonnés, Mass DM aux abonnés et anciens abonnés.
- **Sortie pour tout le monde** : story et post publics, Mass DM d'**essai** aux visiteurs jamais abonnés. Ce qui est public reste doux ou suggestif, d'après une description validée (ADR 0136 § 11). Le message aux visiteurs ne laisse jamais entendre qu'on sait qu'ils sont passés. L'essai s'arrête d'un geste du propriétaire.
- Un Mass DM de sortie est toujours gratuit. Une vente née d'un Mass DM ne compte pour aucun chatteur.

### 6. Ce que Lyah en dit

- Elle n'en parle qu'une fois la partie en ligne (ADR 0136 § 8). Elle ne dit jamais que le Mass DM est parti à tous, ni qu'il n'était que pour lui.

### 7. La préparation (Charles, 24/12/2026, carte : « Oui, textes par l'IA »)

- Tous les quarts d'heure, une créatrice à la fois, la plus ancienne **séance boudoir** prête, jamais copiée dans Reveal, dont chaque photo et vidéo a une description validée, devient une sortie `fans` à relire. Une séance par créatrice et par passage, une sortie par jour au plus, sept jours d'avance au plus.
- **Les jours et les heures sont un réglage** du propriétaire par créatrice (`release_settings`). Sans réglage, ou sans jour coché, rien n'est préparé et rien n'est payé. Un manager le lit. L'écran (Diffusion › À publier) dit le prochain jour sans sortie et ce qui lui manque, une séance ou une fiche active : c'est le serveur qui le calcule, sans IA (`GET /v1/release-days`).
- **Le code choisit, le modèle écrit.** Le post prend la séance entière. La story prend le média le plus doux. Le Mass DM prend une autre photo douce ou suggestive s'il y en a une. Sans média qui convienne, la partie n'existe pas. L'accroche de la story et celle du post viennent de la rotation (ADR 0190).
- Une séance qui montre plus que suggestif n'est pas préparée : la nudité ne sort qu'en contenu vendu. Le propriétaire en est prévenu une fois.
- Le prompt `voice/release` rend le titre, ce que Lyah pourra en dire et les textes. Le code les relit : ni prix, ni lien, ni nudité, ni lieu, jamais deux fois le même texte. Le Mass DM parle à une seule personne, finit par une question et ne prétend pas être pour lui seul. Refusés, ils sont réécrits une fois.
- **Le coût est borné** : deux appels par essai, deux essais par séance à plusieurs heures d'écart, puis le propriétaire est prévenu et la séance reste à faire à la main. Un essai est compté avant d'être payé ; il ne l'est plus quand aucun modèle n'a répondu et que rien n'a été facturé (panne, quota vide), sinon deux pannes laissaient la séance à la main pour de bon. Le plafond d'IA du jour s'applique, et l'usage se lit à part (« Textes des sorties »).
- Rien ne sort : la sortie attend le oui de l'agence comme si une personne l'avait préparée.
- Pas encore : le choix « pour tout le monde » au dépôt. Toute sortie préparée est pour ses fans.

### 8. Le bilan (Charles, 24/12/2026, carte : « OK maquette »)

- **Deux nombres, saisis par le propriétaire** par créatrice, avec les jours et les heures : après combien de jours le bilan arrive, et après combien de jours de silence un fan « ne parlait plus ». Sans le premier, pas de bilan ; sans le second, le bilan ne dit pas qui ne parlait plus.
- Seules comptent les parties qu'une personne a dites en ligne. La fenêtre part de la première, story ou Mass DM, et s'arrête au nombre de jours saisi, ou au départ de la sortie suivante : un achat compte pour une seule sortie, la dernière.
- **Ce qui est compté** : les fans qui ont répondu à la story, ceux qui ont écrit après le Mass DM, ceux qui ont fait les deux (une seule fois dans le total), leurs achats après leur premier message, en net Reveal, remboursements déduits, abonnements exclus, en euros. Les désabonnés sont dits à côté de l'habitude, sans cause.
- **Ce qui ne l'est pas** : les vues et les j'aime, qui a reçu le Mass DM. Reveal ne les donne pas. L'écran dit que certains fans auraient acheté sans elle.
- **Jamais un chiffre à moitié lu.** Le bilan n'est rendu qu'une fois les messages lus jusqu'à la fin de la fenêtre. Le montant attend que les ventes soient rattrapées jusque-là. Session Reveal fermée avant la fin : l'écran le dit, et propose de la rouvrir.
- « D'habitude » est la médiane de ses sorties passées, dite seulement quand il y en a assez pour la calculer.
- Le propriétaire, et le manager pour sa liste, lisent les montants. La créatrice lit combien de fans lui ont écrit, jamais un montant.
- Pas encore : l'essai « pour tout le monde » et son choix continuer ou arrêter. Aucune sortie de ce genre n'est préparée ; elle n'a pas de bilan.

## Conséquences

- Un module `releases` tient les sorties. `publications` les lira comme source du réseau Reveal.
- Si Reveal ouvre l'écriture, seul le geste « programmer » change de main ; les états restent.
- À surveiller : une déclaration oubliée laisse une sortie « pas confirmée ». C'est voulu, le code ne devine pas.

## Alternatives rejetées

- **Un écran de plus** : la sortie prend place dans Diffusion et dans « À toi ».
- **Marquer « en ligne » à l'heure prévue** : faux dès qu'un post est refusé ou retiré.

## Avenant du 25/12/2026 : Impera programme elle-même la sortie, par la session

Charles, 25/12/2026 : « Il faut que Impera publie automatiquement », puis « Par ta session Reveal, dès maintenant » sur une carte. Cet avenant remplace « Impera n'envoie rien » (§ 1) et le geste « programmer à la main » pour les sorties. Rien n'est codé à cette date.

- **Le chemin est celui des envois de l'agent** : la session capturée (ADR 0050). Reveal n'a pas validé ce chemin pour les posts, les stories et les Mass DM ; Charles a choisi en connaissance de ce risque. Quand Reveal ouvre l'écriture par la clé officielle, le connecteur y passe et le reste ne change pas.
- **Reveal programme, Impera ne fait que déposer.** Après le oui, chaque partie est créée dans Reveal avec son heure. La session n'a donc besoin d'être ouverte qu'à ce moment-là, pas à l'heure de sortie. Session expirée : la partie attend, l'écran le dit, et la main reste possible.
- **Un interrupteur à part, éteint par défaut**, distinct de la garde d'écriture qui ouvre les messages de l'agent : publier ne fait jamais écrire à un fan, et l'inverse non plus. Le propriétaire seul l'allume.
- **Le oui reste** : rien n'est programmé sans lui (§ 1, § 3). Le mode automatique avec droit de retrait suit l'ADR 0136 § 6, inchangé.
- **Jamais deux fois** : « en cours » est écrit avant l'appel ; une réponse perdue fait relire ce qui est programmé dans Reveal, jamais renvoyer à l'aveugle.
- « Programmé » et « en ligne » ne sont dits vérifiés que lus dans Reveal ; sinon ils restent déclarés (§ 2). Un retrait supprime la partie programmée dans Reveal et ne le dit fait qu'une fois relu.
- Les médias et les destinataires passent par les mêmes règles : ADR 0136 § 5 et § 11, ADR 0137 § 2.
- **Avant le code**, une capture anonymisée des écritures (post, story, Mass DM, suppression) : leurs formes exactes ne sont pas dans `docs/reference/reveal-api-observed.md`, et le code ne les devine pas.
- **Le premier envoi réel** attend le mot écrit de Charles, qui nomme l'action et le compte ; le premier Mass DM part vers la liste du seul compte de test.

## Avenant du 26/12/2026 : la sortie passe par la clé officielle

Reveal a ouvert l'écriture par la clé et envoyé sa documentation : posts, stories et Mass DM se créent, se programment et se suppriment. Comme prévu le 25/12, la clé remplace la session pour publier ; la capture des écritures n'est plus attendue. Le reste de l'avenant du 25/12 tient : interrupteur à part et éteint, le oui d'abord, premier envoi réel sur le mot écrit de Charles.

- **Toujours une heure.** Sans date, Reveal publie tout de suite. Impera envoie donc toujours l'heure, refuse une heure trop proche, et ne dit « programmé » qu'après avoir relu la partie dans Reveal à cette heure.
- **Jamais deux fois.** Reveal n'a pas de clé d'idempotence pour ces trois envois. Réponse perdue : le texte et l'heure sont cherchés dans ce que Reveal montre. Introuvable, ou deux qui se ressemblent : une personne regarde, le code ne renvoie jamais.
- **Un Mass DM sans liste partirait à tous les abonnés.** Une liste de destinataires vide est donc refusée, jamais lue comme « tout le monde ». Un envoi à tous les abonnés exige au moins une liste d'exclusion.
- **Ce que la clé ne permet pas** : créer une liste de fans, ni exclure un fan un par un. La liste calculée par le code (ADR 0137 § 2) n'est donc pas possible par la clé. À décider avant d'allumer un Mass DM à tous : qui tient à jour la liste d'exclusion dans Reveal.
- **Un Mass DM de sortie part toujours à zéro** : le code n'a aucun champ de prix.
- Les médias viennent du Vault de la créatrice. Y ranger une séance déposée dans Impera est un lot à part.
- **À confirmer au premier vrai appel** : la forme complète des réponses, et si la liste des posts montre ceux qui sont programmés. Une forme inattendue laisse la partie à une personne.

## Avenant du 26/12/2026 au soir : la sortie branchée sur la clé, éteinte

Charles, 26/12/2026 : « on peut continuer sur tout ce qui reste à faire ». Ce qui suit est codé et éteint. Aucun envoi réel avant son mot écrit, qui nomme le geste et le compte.

- **Deux interrupteurs, éteints au départ.** Celui du serveur, `REVEAL_PUBLISHING` : éteint, aucune adresse de Reveal n'est appelée, même pour lire. Puis un par geste et par créatrice (story, post, Mass DM), que le propriétaire seul allume, mot de passe redemandé. Un geste éteint ne programme plus rien ; ce qui était déjà programmé reste suivi et retiré si la créatrice le retire.
- **Un plafond sur 24 heures**, saisi avec les interrupteurs, par créatrice. Sans lui, aucun geste ne s'allume.
- **Le Mass DM ne part que vers la liste nommée « test »**, cherchée dans Reveal juste avant l'envoi. Absente ou en double, rien ne part. L'ouvrir à d'autres listes est un changement de code, sur le mot écrit de Charles. Il attend aussi que le post qu'il annonce soit programmé ou en ligne.
- **Une ligne par partie** (`release_sendings`), écrite avant l'appel sous le verrou de la sortie. Juste avant, la base relit : la partie est toujours approuvée, son texte et son heure n'ont pas changé, le média a toujours le droit de sortir, le geste est allumé, le plafond n'est pas atteint. Deux passages en même temps : un seul envoie.
- **Impera essaie une fois par partie.** Un refus, un média absent du Vault une heure avant, une heure trop proche : la partie revient à la personne, le propriétaire est prévenu, et le geste à la main reste possible. Pendant qu'Impera programme, le texte et l'heure ne changent pas.
- **Un retrait** supprime dans Reveal ce qu'Impera y a mis, puis relit. Refusé ou déjà parti, la partie reste « à supprimer » et le propriétaire est prévenu comme avant (§ 4).
- **Après l'heure, Impera regarde.** Vue dans Reveal, la partie passe « en ligne » ; absente un quart d'heure après, elle passe « pas en ligne », le Mass DM qui l'annonce est retiré et le propriétaire est prévenu. Reveal ne répond pas : rien n'est dit, la partie reste « pas confirmée » (§ 2). Une story se lit dans les stories en ligne ; la documentation ne donne pas de preuve aussi nette pour un post, dont la présence après son heure fait foi.
- Les médias sont ceux que le miroir du Vault relie déjà à la séance, ou qu'Impera y a rangés (avenant suivant). Une séance absente du Vault une heure avant revient à la main.
- **Avant d'allumer** : la clé d'envoi séparée de la clé de lecture (ADR 0213 § 8) ; l'écran des interrupteurs, sur maquette ; une preuve sur le compte d'essai : ce que Reveal fait d'une liste supprimée entre sa lecture et l'envoi du Mass DM.
- **Limite connue** : une partie restée une heure « en cours de programmation » est rendue à la personne, alors que Reveal la tient peut-être déjà. La notification dit de regarder dans Reveal avant de la programmer à la main ; Impera, elle, ne la renvoie jamais.

## Avenant du 26/12/2026 dans la nuit : une séance validée se range seule dans le Vault, éteint

Charles, 26/12/2026 : « c'est parfait […] elle range elle-même les photos et vidéos. Faut juste que ça soit bien organisé, bien ordonné avec une belle nomenclature […] avec le bon ordre. » Le rangement est codé et éteint. L'ADR 0044 permettait déjà de téléverser le contenu du feed. L'allumer, et le premier rangement réel, attendent le mot écrit de Charles.

- **Les mêmes interrupteurs.** Impera ne range que les photos et vidéos d'une partie approuvée, dont le geste est allumé, et que le Vault n'a pas. Serveur éteint : aucun appel. Une partie dont l'heure est à moins d'une heure est déjà à la personne.
- **Un seul dossier, « RÉSERVE · Feed »** (ADR 0145 § 3). Par défaut, une personne crée le dossier. Avec l’option de création et les droits du compte, la tâche peut réserver puis créer le dossier manquant. Elle vérifie son emplacement avant le rangement. En cas de doublon ou de parent inconnu, elle s’arrête.
- **Un nom qui se lit et se trie** : le jour de sortie, le titre de la sortie, la place dans la séance (« 2026-01-15 · la robe verte · 03 photo », inventé). Calculé par le code, gardé au premier envoi, jamais changé ensuite.
- **L'ordre de la séance.** Reveal montre en premier le dernier média ajouté : Impera envoie donc du dernier au premier, un à la fois, et un média qui attend retient le reste de sa séance. Le post garde l'ordre de la séance, 01 en tête.
- **Le fichier va directement à l'adresse que Reveal donne**, sans la clé. Cette adresse doit être publique, en HTTPS et sans redirection. Une tâche à part (`releases.shelve`, toutes les cinq minutes) s'en charge, pour qu'une longue vidéo ne retarde pas la programmation.
- **Jamais deux fois.** Une ligne par média et par compte (`release_shelvings`), écrite avant l'appel, après avoir relu que la partie est toujours approuvée. Tant que Reveal n'a pas reçu la demande d'ajout, rien n'apparaît dans le Vault et l'envoi peut recommencer. Ensuite, une réponse perdue fait chercher le média par son nom ; introuvable, une personne regarde.
- **Relié tout de suite** au média d'Impera dans la médiathèque : la synchronisation le retrouve déjà lié, et un média offert n'est pas pris pour un média à vendre (ADR 0145 § 2).
- **Une vidéo attend dix minutes** avant d'être programmée : Reveal l'encode et ne dit pas quand c'est fini.
- **Trop lourd, effacé d'Impera ou refusé par Reveal** : la partie revient à la personne une heure avant, comme aujourd'hui.
- **Limite connue** : si la créatrice retire la sortie après le rangement, le média reste dans son Vault, que la documentation ne permet pas de vider. Rien n'est publié pour autant.
- **À confirmer au premier vrai essai** : que les médias du Vault portent leur nom dans la liste de Reveal, que leur numéro est celui que la synchronisation lit, et la durée d'encodage. Sans nom, une réponse perdue revient à la personne ; avec un autre numéro, la synchronisation marque le média disparu et la partie revient à la personne.
