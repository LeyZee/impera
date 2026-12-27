# PUB-02 Connecteur de publication Instagram : Reels, stories, photos, avec l'accord de la créatrice
Statut : in_progress (lot a, l'envoi par l'API : fait, éteint, appelé par rien ; l'essai réel attend le compte professionnel de la créatrice et l'application Meta de l'agence)
Phase : publication (ADR 0057)
Dépend de : PUB-01 (port commun), CR-08, CR-06 (amendée)
Branche : task/pub-02-instagram

## Objectif
Les dépôts Instagram entrent dans le plan de la semaine et partent par l'API officielle, avec la garde de légende, le quota, l'accord de la créatrice et le mode assisté pour les Reels qui ont besoin d'un son.

## Contexte à lire
ADR 0057 (tout), ADR 0016, ADR 0055, la documentation officielle de l'API Instagram (publication de contenu) au moment du lot. ADR 0082 § 2 et PUB-03 : la fenêtre visible d'une légende et son aperçu, à brancher dans le lot des légendes.

## À faire
- [x] Lot a : le faux (`FakeInstagramPublisher`), puis l'adaptateur (`instagram-publisher.ts`) : conteneur, état, publication ; photo, carrousel, Reel, story.
- [ ] Branchement du compte par la connexion officielle ; jeton scellé ; expiration en ambre.
- [ ] Adresse signée d'une heure au plus vers une copie convertie (JPEG, vidéo), effacée après, au journal.
- [ ] Garde de légende dans le code (aucune plateforme adulte, lien, prix ou « lien en bio », cinq mots-clés au plus, longueur).
- [ ] Accord de la créatrice : notification la veille, écran d'accord, attente sans réponse à H-2.
- [ ] Mode assisté des Reels : notification avec la vidéo et la légende copiée, « Publié » marqué à la main.
- [ ] Statistiques à 48 h.
- [x] Lot a, règle ; reste sa table. Idempotence (relecture Bilan) : l'API n'a pas de clé ; l'identifiant du conteneur est écrit en base dans sa propre transaction avant `media_publish` ; une reprise relit l'état (`PUBLISHED`) et ne republie jamais.
- [x] Lot a (sans notre compteur : celui de Meta compte aussi ce qui part d'ailleurs). Quota lu chez Meta (`content_publishing_limit`) avant chaque publication, en plus de notre compteur (une publication faite à la main le consomme aussi).
- [ ] Jeton long (environ 60 jours) renouvelé par un job ; ambre seulement si le renouvellement échoue.
- [ ] Adresse signée effacée seulement après l'état `FINISHED` ou `PUBLISHED` du conteneur ; ni le proxy ni le stockage ne journalisent la signature des URL (même contrôle que `/v1/calendar-feed/`).
- [ ] Statistiques : des nombres seulement, jamais le texte ni le nom d'un commentateur (ADR 0010).

## Critères d'acceptation
- Tests contre le faux : quota jamais dépassé, reprise qui relit l'état du conteneur, légende refusée par la garde, publication qui attend sans accord.
- Une publication de test réelle, avec Charles et la créatrice.

## Hors périmètre
La voie Facebook Login (musique) : ADR à part si le mode assisté ne suffit pas.

## Notes de session
- 25/12/2026, lot a (demande de Charles : « Il faut que Impera publie automatiquement ») : `advancePublication` avance une publication d'un pas à chaque passage du worker. « En cours de publication » est écrit avant l'appel à Meta ; une réponse perdue est relue, jamais renvoyée, et finit en ambre « à vérifier » si Meta ne confirme pas. La garde de légende est rappelée juste avant l'envoi. Passé son heure limite, une publication ne part plus.
- Relu le 25/12/2026 dans la documentation de Meta : quota de 50 ou de 100 par 24 heures selon la page, donc lu chez Meta et jamais écrit dans le code ; une story publiée par l'API ne porte ni texte ni sticker lien ; une vidéo de story fait 60 secondes au plus.
- Reste, dans l'ordre : le second accord (droit de publier), la table des publications, l'adresse signée et la copie convertie, l'accord de la créatrice, la source « Instagram » de l'écran Publications (ADR 0181), puis l'essai réel sur le mot écrit de Charles.
