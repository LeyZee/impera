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
- Elle peut proposer ses propres mots pour une partie ; l'agence les reprend, et les change à la main dans Reveal si c'est déjà programmé.

### 5. Pour qui

- **Sortie pour ses fans** : story publique, post réservé aux abonnés, Mass DM aux abonnés et anciens abonnés.
- **Sortie pour tout le monde** : story et post publics, Mass DM d'**essai** aux visiteurs jamais abonnés. Ce qui est public reste doux ou suggestif, d'après une description validée (ADR 0136 § 11). Le message aux visiteurs ne laisse jamais entendre qu'on sait qu'ils sont passés. L'essai s'arrête d'un geste du propriétaire.
- Un Mass DM de sortie est toujours gratuit. Une vente née d'un Mass DM ne compte pour aucun chatteur.

### 6. Ce que Lyah en dit

- Elle n'en parle qu'une fois la partie en ligne (ADR 0136 § 8). Elle ne dit jamais que le Mass DM est parti à tous, ni qu'il n'était que pour lui.

## Conséquences

- Un module `releases` tient les sorties. `publications` les lira comme source du réseau Reveal.
- Si Reveal ouvre l'écriture, seul le geste « programmer » change de main ; les états restent.
- À surveiller : une déclaration oubliée laisse une sortie « pas confirmée ». C'est voulu, le code ne devine pas.

## Alternatives rejetées

- **Un écran de plus** : la sortie prend place dans Diffusion et dans « À toi ».
- **Marquer « en ligne » à l'heure prévue** : faux dès qu'un post est refusé ou retiré.
