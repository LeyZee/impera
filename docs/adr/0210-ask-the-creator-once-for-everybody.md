# 0210. Demander à la modèle : une question posée une fois, sa réponse sert à toute l'équipe

Statut : accepted (décisions de Charles, 24/12/2026, 18 h 57 heure de Paris, puis « OK maquette, code-la », 19 h 15)
Date : 2026-12-24
Complète : l'ADR 0153 (sa fiche, version chatteur) ; à côté de « Écrire à l'agence », qui va dans l'autre sens.

## Contexte

Un fan demande quelque chose sur elle que sa fiche ne dit pas. Le chatteur invente, esquive, ou lui écrit ailleurs. Elle reçoit alors la même question plusieurs fois, à n'importe quelle heure, et la réponse se perd au changement de shift.

## Décision

### 1. Ni messagerie, ni file de tickets

**Une question porte sur un sujet, et un sujet n'a qu'une question vivante.** Deux chatteurs qui demandent la même chose, avec d'autres mots, se rejoignent : elle la lit une fois, avec le nombre de fans que cela concerne. Le sujet se lit dans les mots, sans IA (`questionSubject`).

### 2. Chercher d'abord

« Demander » commence par une recherche dans sa fiche chatteur et dans ce qu'elle a déjà répondu. L'écran montre d'où vient la réponse. Rien trouvé : il le dit et propose de demander. Rien n'est jamais inventé. Un chatteur peut demander malgré une ligne de sa fiche ; la ligne part avec la question.

### 3. Elle décide

- Elle répond et choisit : « à dire aux fans » ou « pour l'équipe seulement », toujours vrai ou vrai cette semaine.
- « Je préfère ne pas répondre » **ferme le sujet** : plus personne ne peut le redemander, sous d'autres mots non plus. Elle seule le rouvre.
- Elle peut parler d'elle, ou fermer un sujet, sans qu'on lui ait rien demandé.
- « Ma fiche se trompe » : le propriétaire tranche avant que quiconque se serve de la réponse.

### 4. On ne la dérange pas

- Les questions l'attendent aux moments de la journée **qu'elle choisit**, trois au plus. Son téléphone sonne une fois par moment, et seulement s'il y a une question. Sans moment choisi, il ne sonne jamais.
  *(Avenant du 25/12/2026 : ces heures sont celles de « Ton moment », où sonne aussi tout ce qui peut attendre (ADR 0042 § 7). Tant qu'elle n'a rien choisi, une seule heure vaut, en fin d'après-midi ; si elle les ôte toutes, rien ne sonne.)*
- Un maximum par jour, **saisi par le propriétaire**. Tant qu'il ne l'est pas, personne ne peut rien demander. Le plus demandé passe d'abord, le reste attend le lendemain.
- Absente, elle n'est ni interrogée ni en retard.

### 5. Sans réponse

L'agence est prévenue une fois, après un délai saisi par le propriétaire. Il peut répondre à sa place tant qu'elle n'a pas parlé, jamais par-dessus ses mots.

### 6. La réponse va à qui tient le fan

Chaque question garde pour quel fan, par qui et quand elle a été posée. Celui qui tient le fan au moment de la réponse lit l'histoire : la question, qui, quand, les derniers mots du fan avant, et ce qu'on lui a dit depuis. Tout est relu dans la conversation, rien n'est résumé ni supposé.

### 7. « Demander » à portée de main, et ses demandes

(« OK maquette accès, code-la », Charles, 24/12, 20 h 21.) « Demander » est dans la conversation, dans le copilote, et sur l'« Aujourd'hui » du chatteur, où il retrouve ce qu'il a demandé : ce qui est arrivé d'abord, jamais plié, puis ce qui attend.

- Une demande faite depuis « Aujourd'hui » n'est liée à aucun fan (`conversation_id` vide) ; elle n'est pas comptée comme un fan, et chaque chatteur ferme la sienne.
- Hors de son shift, il lit seulement que sa question attend : ni le fan, ni la réponse.

### 8. Ce que chacun voit

- L'équipe qui lit sa fiche chatteur lit les questions et les réponses, sous les mêmes conditions de shift.
- Elle ne lit ni le nom du chatteur, ni le fan, ni un montant : seulement combien de fans.
- Le propriétaire lit et règle ; un manager actif lit pour les créatrices de sa liste.
- Les notifications ne nomment ni le sujet, ni un fan.

## Conséquences

- Cinq tables : `creator_questions`, `creator_question_asks`, `creator_question_uses`, `creator_question_settings`, `creator_question_moments`. Rien n'y est effacé : une question retirée ou finie change d'état.
- Elle ne sait jamais qui demande ni pour quel fan, en base non plus : `creator_question_asks` et `creator_question_uses` sont fermées à son compte, et `creator_questions` ne porte aucun nom. Deux fonctions lui rendent un nombre et rien d'autre : `creator_question_fans` (combien de fans) et `creator_question_served` (combien de fois ses réponses ont servi).
- Une réponse et un sujet fermé n'arrivent pas encore à Lyah. Un sujet fermé devra devenir une limite pour elle, et une réponse « pour l'équipe seulement » ne devra jamais entrer dans son prompt : lot suivant.
- Une cam, une vidéo ou une photo pour un fan passent par les demandes sur mesure, pas par ici.
- Un script qui manque se demande à l'agence, jamais à elle.

## Écarté

- **Une messagerie avec elle** : elle répondrait dix fois à la même chose, et rien ne serait retrouvé.
- **Une recherche par IA** : quelques dizaines de lignes courtes se cherchent par leurs mots, sans coût ni réponse inventée.
