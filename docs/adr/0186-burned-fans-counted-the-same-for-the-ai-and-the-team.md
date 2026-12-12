# 0186. Fans brûlés : une même règle pour l'IA et pour l'équipe, comptée par le code, réglée par le propriétaire

Statut : accepted (Charles, 10/12/2026 : « Accepter les décisions écrites déjà codées mais restées proposées. Oui, en bloc » ; définition validée par Charles le 27/11/2026 dans le fil « Compter les fans brûlés » ; lancement demandé le 04/12/2026)
Date : 2026-12-04
Précise : l'ADR 0078 (les chiffres de l'agence et qui les lit), l'ADR 0146 (la période du Dashboard), l'ADR 0170 § 7 (l'auteur déduit d'un message humain).

## Contexte

Charles estime que les chatteurs « brûlent » une grande part des fans et veut savoir si l'IA fait mieux. Rien ne le mesure : « brûlé » n'a pas de définition comptable, et une comparaison n'a de sens que si la même règle s'applique aux deux. Il a validé le 27/11 une définition (fan acquis, deux chiffres séparés, attribution à qui a écrit autour de la cassure, exclusions, réglages saisis par lui), et demandé le 04/12 qu'elle soit construite tout de suite.

Ce que la base permet, vérifié dans le code :

- chaque message garde son auteur (`fan`, `human`, `ai`) ; le chatteur humain n'est pas connu de Reveal, seulement déduit du planning ;
- les achats et les remboursements (faits ou demandés) sont au registre des ventes ;
- le renouvellement d'abonnement (`autoRenew`) n'est lu qu'une fois par fan et n'est pas gardé : il ne sert pas ici ;
- un fan qui bloque la créatrice ou supprime la conversation est invisible.

## Décision

### 1. Qui compte : le fan acquis

Un fan entre dans le compte s'il a acheté au moins une fois, ou s'il a écrit au moins N messages sur au moins J jours différents (jours dans le fuseau de l'agence). Avant, il n'est jamais compté : un curieux qui dit bonjour et repart n'est pas brûlé.

### 2. Trois chiffres, jamais mélangés

- **Brûlé certain** (« l'a dit ») : une plainte dans ses mots (il dit qu'elle est un bot, une IA, un chatteur, un faux profil ; il parle d'arnaque, de remboursement, de désabonnement), ou un remboursement demandé ou fait au registre. La plainte est lue par le code sur une liste fermée (français, anglais, espagnol, italien) ; un message qui pose une question (« t'es un bot ? ») n'en est jamais une : c'est un doute auquel elle répond.
- **Perdu en silence** : il répondait, puis plus un message depuis S jours alors que nous lui avons écrit après son dernier message. Compté le jour où les S jours sont atteints.
- **Revenu** : un fan perdu qui réécrit (après un silence) ou rachète (après une plainte). Il sort du compte de celui qui l'avait perdu et est montré à part, au crédit de qui lui a écrit juste avant son retour.

Une perte à la fois : après une perte, rien de nouveau ne compte pour ce fan tant qu'il n'est pas revenu (une plainte suivie d'un silence est une seule perte).

### 3. À qui on l'attribue

À celui des nôtres qui a écrit le plus de messages dans les H heures avant une plainte, ou autour du dernier message d'un silence (les réponses qui sont tombées à plat). Égalité : à l'équipe, jamais à l'IA. Côté équipe, le chatteur est nommé seulement s'il a écrit la majorité des messages humains de cette fenêtre, et un message humain n'est à lui que si le planning n'a que lui en poste sur le compte à cette minute (auteur déduit, ADR 0170 § 7) ; sinon la perte reste à l'équipe, sans nom. Aucun message de notre part dans la fenêtre : la perte n'est à personne, comptée à part.

La base de chaque taux est le nombre de fans acquis à qui ce côté (ou ce chatteur) a écrit pendant la période.

### 4. Ce qu'on sort du compte

Les fans dont les ventes sont gelées (manque d'argent, détresse, plafond qu'il a fixé, décision d'un humain), dont l'âge est en doute ou signalé, à qui l'on n'écrit plus, ou dont un épisode de soin est ouvert. Ces états sont lus tels qu'ils sont aujourd'hui.

Pas encore sortis, faute d'état gardé en base : le time waster (son statut est calculé à chaque réponse de l'IA, jamais stocké) et le silence voulu après une insulte. Ils le seront quand ces états seront gardés.

### 5. Les réglages

Les quatre nombres (S jours de silence, N messages et J jours pour « acquis », H heures d'attribution) sont saisis par le propriétaire, par créatrice, dans Créatrices › Compte › Fans brûlés (`creators.settings.burnedFans`, audité). Aucun n'est dans le dépôt. Tant qu'ils ne sont pas saisis, rien n'est compté et le Dashboard le dit.

### 6. Où on le lit, et qui

`GET /v1/dashboard/agency/burned-fans`, sur la période choisie en haut du Dashboard, lu par le propriétaire et un manager actif sur ses créatrices (règle de l'ADR 0078 § 1) ; jamais un chatteur, jamais la créatrice. Le Dashboard du propriétaire le montre dans « Pour creuser » : une ligne (« IA x % · équipe y % (n fans perdus) »), puis l'IA, l'équipe et chaque chatteur nommé. Jamais un fan, ni son pseudo ni ses mots.

### 7. Ce que ce compteur ne fait jamais

Aucune sanction, aucun malus, aucune prime automatique ; aucun modèle de langage ne lit quoi que ce soit (coût nul). Il n'est pas montré aux chatteurs : le leur montrer est une décision à part.

## Conséquences

- Premier chiffre « en silence » au plus tôt S jours après les premières conversations réelles.
- Le chatteur nommé est une déduction : avec deux chatteurs en poste en même temps sur un compte, la perte reste à l'équipe.
- Le compteur sera plus juste quand l'auteur réel des messages humains, le statut time waster et le renouvellement d'abonnement seront gardés en base.
