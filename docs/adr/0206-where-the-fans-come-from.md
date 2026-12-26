# 0206. Diffusion › Sources : d'où viennent les fans, ce que rapporte une heure, et le chemin d'un lien suivi jusqu'au bout

Statut : accepted (« OK maquette Sources », Charles, 24/12/2026, 13 h 15 heure de Paris, puis « OK captures Sources », 14 h 45 ; § 7 demandé par lui le même jour, 12 h 34 à 12 h 43)
Date : 2026-12-24
Précise : l'ADR 0177 § 6 (liens de suivi), l'ADR 0120 §§ 3 et 5 (service de redirection, entonnoir), l'ADR 0121 §§ 2 et 4 (un lien de suivi par endroit), les ADR 0134 et 0149 (menu : l'onglet Liens devient Sources).

## Contexte

Impera relève chaque heure les clics des liens de redirection et chaque jour les liens de suivi de la plateforme, avec leur net. Aucun écran ne les rapproche. Le propriétaire ne peut donc pas dire quel réseau rapporte le plus pour le temps qu'il y passe, ni voir qu'un lien de redirection ne mène à aucun lien de suivi.

## Décision

### 1. L'écran

**Un écran, pour le propriétaire seul**, une créatrice à la fois. Il remplace Diffusion › Liens, dont il garde toutes les fonctions (ajouter, détecter, montrer à la créatrice, clics heure par heure). L'ancienne adresse y mène.

### 2. La réponse

**La réponse** : le net par heure passée, par source, sur 7, 30 ou 90 jours. Les heures par semaine et par source sont saisies par le propriétaire. Sans elles, l'écran ne montre que le net par fan. Sous un minimum de fans réglé par lui, il dit « Trop tôt pour comparer ». Minimum pas réglé : à demander, aucune valeur dans le code. La période s'arrête au premier jour de lien lu : la plateforme n'en rend qu'une fenêtre, et l'écran dit jusqu'où il remonte.

### 3. Le net par fan

**Le net par fan se calcule depuis le début du lien**, jamais sur la période : le net d'une période compte les achats de fans arrivés avant. L'écran le dit, et dit que les remboursements ne sont pas retirés. Net absent chez Reveal : « pas donné », jamais zéro.

### 4. « Sans lien de suivi »

**« Sans lien de suivi »** = total des nouveaux abonnés moins ceux des liens placés. Jamais négatif, aucun montant. Un lien sans endroit y reste, et l'écran demande de le placer.

### 5. Le bonus de visibilité

**Bonus de visibilité** : estimé avec les fans des liens sur 30 jours. Les paliers sont une règle publique de Reveal, écrite à un seul endroit du code. Toujours « estimé » : Reveal ne compte peut-être pas les mêmes fans.

### 6. Les boosts et les deux notes

**Boosts, dernier post public, place Discover** : saisis à la main. Résultat d'un boost = nouveaux fans du jour moins la moyenne des quatre mêmes jours d'avant, puis coût par fan en plus. C'est un écart, pas une preuve. Un boost de stories sans story prévue perd son argent : l'alerte attend la donnée qui dira qu'une story est prévue, aujourd'hui rien ne la porte.

### 7. Un lien de redirection est suivi jusqu'au bout, tout seul

- Une page du service de redirection mène souvent à un autre lien du même service, qui mène à la plateforme. Le relevé horaire lit une fois la liste des liens du compte et **suit cette chaîne** jusqu'aux adresses hors du service, sans jamais y écrire. Une boucle ne mène nulle part.
- L'adresse d'arrivée est comparée, à l'écriture près, à celle des liens de suivi de **cette** créatrice, que la plateforme donne. Le résultat est gardé : `tracking_link` (un seul de ses liens de suivi), `several` (plusieurs : les clics ne se séparent pas), `telegram` (le canal, après quoi le réseau d'origine se perd), `unknown` (aucun lien de suivi à elle). Rien tant que le service n'a pas été lu.
- **Personne ne rattache à la main**, et rien n'est réparti. Plusieurs liens de redirection peuvent mener au même lien de suivi ; l'écran le dit. C'est ce qui change dans l'ADR 0121 § 2, qui prévoyait un choix à l'écran et un seul lien de redirection par lien de suivi.
- **Un visiteur compte une fois.** Quand un de ses liens passe par un autre de ses liens, le même visiteur clique sur les deux. Le relevé garde lequel vient avant (`relays`) et lequel vient après (`fed`) : ses visites se comptent au premier, ses clics vers la plateforme au dernier.
- **Un lien direct** n'a pas de bouton et le service lui compte zéro clic : ses clics sont ses visites, robots reconnus retirés.
- Les adresses lues restent en mémoire le temps de la lecture. Elles n'entrent ni en base, ni dans un journal, sauf celle du lien de suivi, publique, qui sert à comparer.
- Si la liste ne se lit pas, les heures sont lues quand même et le dernier chemin connu reste. Un refus, une limite ou une panne du service arrête la passe, comme pour les heures.

### 8. Le parcours entier, par endroit

- L'écran montre des **voies** : d'où viennent les visiteurs, et où la voie finit (la plateforme, le canal Telegram, ou nulle part quand la trace se perd). Deux endroits qui mènent au même lien de suivi font une seule voie : rien n'est réparti.
- Un lien de redirection dit son réseau : bio, stories, X, Threads, TikTok, canal Telegram, autre. Un lien de suivi que le propriétaire n'a pas placé prend le réseau des liens de redirection qui y mènent, s'ils s'accordent.
- Les deux comptes, celui du service et celui de la plateforme, ne se comparent que sur les jours lus des deux côtés.
- « Par rapport à avant » compare des jours entiers avec autant de jours entiers, aujourd'hui à part. Des jours d'avant non lus : rien n'est dit.
- Une voie sous le minimum de fans du propriétaire ne désigne ni gagnant ni problème.

### 9. Qui entre dans le canal Telegram, par réseau

(Dans la maquette validée par Charles le 24/12/2026, 13 h 15 : « des totaux, sans garder qui ».)

- **Une adresse d'invitation par endroit**, faite par le bot de l'agence (`createChatInviteLink`), à la demande du propriétaire. Il la colle lui-même dans son service de liens, à la place de l'adresse du canal : Impera n'écrit toujours rien là-bas. Redemandée, la même adresse revient.
- Telegram dit au bot par quelle adresse une personne est entrée (`chat_member`, demandé par son nom dans `allowed_updates`). L'adaptateur n'en lit que l'adresse et l'heure : **ni l'identité, ni le nom de la personne ne passent dans le domaine, en base ou dans un journal**. Une entrée par un autre chemin n'est pas comptée.
- **Des totaux par heure**, ajoutés dans la même transaction que l'avancée de la lecture du bot : un lot relu ne compte pas deux fois. Quelqu'un qui part et revient par la même adresse compte deux fois : l'écran dit « entrées ».
- Le compte commence le jour où l'adresse est faite, et l'écran le dit. La somme de plusieurs réseaux n'est donnée que s'ils sont tous comptés sur les mêmes jours.
- **L'argent du canal reste non réparti** : on sait qui entre, jamais ce qu'il devient sur la plateforme.
- Il faut un bot administrateur du canal avec le droit d'inviter. Sans ce droit, l'écran le dit et rien n'est compté.

## Conséquences

- Trois tables lues et écrites par le propriétaire seul : `fan_source_hours`, `fan_boosts`, `fan_source_settings`. Le montant d'un lien de suivi reste fermé au manager, au chatteur et à la créatrice.
- Le service de redirection reçoit un appel de plus par passe horaire (un par page de la liste).
- Deux tables du canal, `telegram_invites` et `telegram_arrivals`, fermées au rôle de l'application comme le canal lui-même. Retirer le bot ou le canal les efface.
- Ce qu'un réseau amène au canal Telegram et ce que le canal rapporte restent deux mesures séparées.

## Alternatives écartées

- **Rattacher à la main** : une saisie de plus, fausse dès qu'une page change.
- **Répartir l'argent du canal Telegram entre les réseaux** : une attribution inventée.
- **Compter les visites d'une page d'accueil comme des clics** : trop de robots passent encore.
