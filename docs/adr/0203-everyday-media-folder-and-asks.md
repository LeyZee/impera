# 0203. Les photos du quotidien : un dossier par sujet, et la créatrice prévenue de ce qui manque

Statut : proposed (demande de Charles à la voix le 23/12/2026, « ok maquette » le 24/12/2026)
Date : 2026-12-24
Précise : ADR 0021 (gardes), 0055 (catégories de dépôt), 0150 § 16 ter (ce qui sonne chez elle), 0163 (coffre). Amende la décision du 17/10 (ADR 0018 : le bot n'envoie jamais de média libre) par une seule exception, § 7.

## Contexte

Un fan parle d'une photo précise : elle avec son animal, elle qui dessine. Lyah n'a pas ce média, et rien ne prévenait la créatrice. Le danger est double : promettre ce qui n'existe pas, et laisser passer une envie que plusieurs fans partagent.

## Décision

1. **Un sujet du quotidien** est une chose habillée et ordinaire que l'on voit sur une photo ou une vidéo d'elle (« en train de dessiner »). Il appartient à une créatrice, il porte un nom court et une sorte (photo ou vidéo). Le nu et le sexy restent aux scripts et au sur-mesure.
2. **Deux déclencheurs, lus par le cerveau et décidés par le code** : le fan demande ce média, ou le sujet revient dans la discussion et une photo d'elle servirait, même s'il ne demande rien. Le cerveau choisit un sujet connu ou en nomme un nouveau ; il ne décide de rien d'autre.
3. **Le code refuse** un nom trop long, qui contient un contact ou un lien, un mot intime ou un terme interdit de sa fiche. Rien n'est noté pour un fan en soin, dont les ventes sont gelées ou dont l'âge est en doute, ni sur un message qui porte un risque.
4. **Une demande par sujet, jamais une par fan.** Un fan compte une fois par sujet. Le même sujet, écrit autrement (majuscules, accents, article), est le même. Deux bornes techniques, dans le code, limitent les sujets nouveaux : par fan, et au total en attente de sa réponse. Un sujet déjà connu continue de compter ses fans.
5. **Elle répond oui ou non**, dans son compte. Un non est définitif tant qu'elle ne revient pas dessus : on ne redemande pas, même si d'autres fans en parlent. Elle est prévenue une fois par sujet, avec la sorte « Une demande de l'agence » qu'elle peut couper, et un texte générique : ni sujet, ni fan. Cette notification ne sonne qu'une fois l'écran qui montre la demande en place (`createCreatorNoticeSource`).
6. **Les demandes partent même quand les envois sont éteints** (Charles, 24/12) : elle prépare son dossier.
7. **Lyah ne dit jamais qu'un média existe ou arrive** tant que le code ne lui en donne pas un. **Seule exception à la règle du 17/10** (Charles, carte du 24/12) : une photo ou une vidéo de ce dossier, habillée et dont la description est validée, part hors script, offerte, dans les limites que le propriétaire saisit. L'envoi est un lot à part, éteint au départ.
8. **Elle ne voit pas quels fans** : un nombre seulement. L'agence voit les fans, comme dans la boîte de réception.

9. **Combien, et à qui.** Le propriétaire saisit, par créatrice, l'interrupteur et deux limites : combien de médias du dossier un fan reçoit en tout tant qu'il n'a rien acheté, combien par semaine glissante ensuite. Tant que l'un des trois manque, rien ne part. Les nombres ne sont montrés qu'à lui ; elle et son manager lisent seulement « éteint », « incomplet » ou « allumé ». Le code choisit le média, jamais le modèle : celui du sujet dont le fan parle à ce tour, sinon, sur une conversation légère, celui d'un sujet dont il avait parlé avant qu'elle l'ait. Jamais le même deux fois au même fan, jamais à un profil qui fait perdre du temps, jamais dans un tour sexuel, un script, un soin, une offre refusée ou un message à risque. La voix ne reçoit que la description validée, en bloc de donnée, et n'en dit rien de plus.
10. **L'envoi.** Le média accompagne un brouillon : la personne qui l'approuve le voit et approuve les deux. Il part avant les mots, seul, offert, sous sa propre clé d'idempotence. Il est relu juste avant : retiré du dossier entre-temps, le brouillon expire et Lyah répond autrement. Le fichier va à l'adresse que la plateforme signe, seulement si son hôte est nommé en entier dans le code (`REVEAL_UPLOAD_HOSTS`), jamais vers une adresse privée, sans rien de la session. Cette liste est **vide** : la capacité `mediaUpload` reste fausse, et aucun média n'est proposé à Lyah.

    Avant de l'ouvrir, dans l'ordre : l'hôte et la forme de la clé observés sur un import fait à la main, l'écran d'approbation qui montre le média, une PR relue par Sécurité, puis le mot écrit de Charles pour le premier envoi réel.

## Écarté

- Chercher les sujets par mots-clés : la liste serait toujours en retard sur ce que les fans imaginent.
- Un appel d'IA de plus par message : le cerveau lit déjà le message, une case suffit.
- Passer par `content_requests` : une demande y porte un jour limite et une raison écrite par l'agence, ce que ces envies n'ont pas.

## Conséquences

- Trois tables en FORCE RLS : `everyday_subjects`, `everyday_mentions` (fermée à la créatrice et aux chatteurs, lue par le propriétaire et le manager de sa liste) et `everyday_settings` (écrite par le propriétaire seul, fermée aux chatteurs).
- La consigne du cerveau gagne une case, vide quand rien n'est branché (évaluations, playground) : une passe d'évaluation est nécessaire avant la fusion.
