# 0194. Le bilan de la semaine du propriétaire : tout ce qui s'est passé dans l'agence, compté par le code, figé le lundi, lu sur un écran

Statut : proposed (choix de Charles du 10/12/2026 dans le fil « Concevoir le bilan global de la semaine » : « Oui, écran sans IA (0 €) » ; contenu revu avec lui le 11/12 : « je suis d'accord avec tes 8 points », retraits et couleurs acceptés ; numéro confirmé par Bilan)
Date : 2026-12-10
Précise : l'ADR 0081 (abonnés), l'ADR 0092 § 6 (objectifs), l'ADR 0106 (net de l'agence), l'ADR 0078 et l'ADR 0146 (les chiffres de l'agence et la semaine du lundi au dimanche), l'ADR 0140 § 11 et § 21 (la livraison en retard et le taux de livraison à l'heure), l'ADR 0170 (le bilan du chatteur et sa couverture), l'ADR 0176 § 7 (les récaps lus par l'agent IA de Charles), l'ADR 0186 (fans brûlés), l'ADR 0188 (« À toi »).

## Contexte

Charles veut, en plus du bilan de chaque chatteur, un bilan de la semaine de toute l'agence : Lyah, les chatteurs, les créatrices qui tardent à livrer ou ne tiennent pas leurs engagements, les ventes, et ce qui demande son attention (10/12 : « je dois être au courant de tout »).

Ce qui existe déjà, vérifié sur main e549e76b :

- les chiffres de vente de la semaine du lundi au dimanche, comparés à la précédente, avec les vendeurs, la part du premier fan et des dix premiers, le pilotage et les fans brûlés (`/dashboard/agency` et ses sous-routes) ;
- l'aperçu de Lyah du jour (`/dashboard/lyah`), les gardes et passations du jour par cause, la consommation IA lue dans `llm_calls`, qui porte la créatrice ;
- la semaine de chaque créatrice (`creator-week`, échéance du dimanche), le stock du coffre en jours (ADR 0163), la série de ses tâches, les demandes de tournage, les commandes sur mesure ;
- les alertes par créatrice, les choses à traiter, les cas d'âge, les incidents de shift, la prise de poste des chatteurs.

Ce qui manque : rien n'assemble ces chiffres. Lyah n'a pas de fenêtre de 7 jours. La livraison en retard et le taux de livraison à l'heure de l'ADR 0140 ne sont pas codés. Aucun cumul par chatteur des retards de prise de poste ni des shifts manqués. Aucun job ne tourne pour un bilan de la semaine, et rien ne fige une semaine passée : ses chiffres se recalculent et peuvent bouger quand une vente arrive en retard.

## Décision

### 1. Qui le lit, quand

1. Le bilan de la semaine est réservé au **propriétaire**. Un manager ne le voit pas : il voit ses créatrices dans les écrans qui existent.
2. La semaine va du lundi au dimanche, dans le fuseau de l'agence, comme le Dashboard (ADR 0146). Le bilan est calculé le **lundi matin**, après l'échéance de livraison du dimanche (ADR 0140 § 10). L'heure est un réglage du propriétaire, et une notification push le prévient quand il est prêt (`notifications`, ADR 0176).
3. Le bilan reste **figé** une fois calculé : un instantané par semaine et par agence, en base, sous RLS. Les semaines suivantes se comparent à ce qui était écrit, pas à un recalcul. Le job est rejouable : il refait la même semaine sans doublon (clé d'idempotence : agence et lundi de la semaine).

### 2. Ce qu'il dit, dans cet ordre (revu avec Charles le 11/12)

La question du lundi n'est pas « que s'est-il passé ? » mais « où j'en suis face à l'objectif, qu'est-ce qui me coûte, et que décider pour la semaine qui vient ? ». Le bilan répond dans cet ordre :

1. **Le verdict face à l'objectif.** Le chiffre de la semaine comparé à l'objectif de la semaine (la part, sur 7 jours, des objectifs du mois que le propriétaire saisit déjà, ADR 0092 § 6), et la marge de la semaine. Sur téléphone, le verdict, l'objectif et « À toi de jouer » tiennent sur le premier écran.
2. **À toi de jouer.** Quelques lignes au plus, classées par gravité : d'abord ce qui touche à la sécurité (âge, signalements), puis ce qui attend son accord (bilans des chatteurs pendant la période de validation de l'ADR 0170, échantillons, commandes), puis ce qui dérive (une créatrice qui manque sa livraison plusieurs semaines de suite, un chatteur souvent absent, Lyah coupée plus que d'habitude). Chaque ligne mène à l'écran où l'on agit.
3. **Tes priorités.** Le propriétaire écrit quelques priorités pour la semaine (un texte court chacune, en base, jamais dans un prompt). Le bilan suivant les reprend et lui demande, pour chacune, si c'est fait. Rien n'est noté automatiquement.
4. **Ce que l'agence gagne.** Le chiffre, le net de l'agence (ADR 0106), moins ce que coûtent les chatteurs sur la semaine (commissions des ventes de la semaine et heures de shift, au taux de chacun) et le coût IA (`llm_calls`) : la **marge de la semaine**. Le coût des chatteurs est une estimation, marquée comme telle, tant que la quinzaine de paie n'est pas close ; la paie reste la seule source pour payer.
5. **Ventes et abonnés.** Par créatrice et pour l'agence : chiffre et écart à la semaine d'avant, nouveaux abonnés et désabonnements (photo quotidienne, ADR 0081), nouveaux acheteurs, et les **acheteurs par tranche de panier** de la semaine (les bornes des tranches sont un réglage) avec la part des dix premiers fans. C'est la mesure de l'objectif « des ventes réparties sur beaucoup de fans ». Les fans brûlés de l'IA et de l'équipe, comptés selon l'ADR 0186.
6. **Lyah face à l'équipe.** Sur la même ligne, pour Lyah et pour l'équipe : ventes par fan actif, fans brûlés, coût par vente (IA pour Lyah, chatteurs pour l'équipe). Puis, par créatrice : conversations, coupures par cause et leur écart, passations aux humains, pannes du fournisseur. Le bilan du lundi des coupures prévu par le fil Robustesse entre ici : il n'y a pas de second rapport.
7. **Chatteurs.** Une ligne par chatteur : ventes par heure de shift face à ce qu'il coûte par heure, manque à gagner estimé (le même chiffre que son bilan, ADR 0170 § 44), retards de prise de poste, shifts manqués, lignes rouges, et un lien vers son bilan. Comparé à lui-même, jamais classé entre chatteurs (ADR 0170).
8. **Créatrices.** Par créatrice : prévu, livré à l'heure, livré en retard, pas livré (ADR 0140 § 11), taux de livraison à l'heure sur plusieurs semaines (§ 21), demandes de tournage sans réponse, commandes sur mesure en retard. Le code ne sanctionne rien ; la créatrice ne voit jamais ce bilan.
9. **La semaine qui vient.** Ce qui est prévisible : places du planning sans chatteur, stock du coffre qui tombe sous un seuil en jours, scripts épuisés, dates de la semaine (fêtes, lives prévus). Pour anticiper, pas pour revoir les alertes déjà reçues.
10. **Couverture.** Une ligne, montrée seulement quand quelque chose manque : synchro des conversations incomplète (la partie chatteurs est alors marquée « partiel »), créatrice sans données, mesure pas encore codée. **Une mesure absente s'affiche « pas encore mesurée », jamais zéro.**

Les seuils, les bornes de tranche, le nombre de lignes et de priorités sont des réglages ; un réglage absent éteint ce qui en dépend.

### 3. Ce qu'il ne fait pas

1. **Aucun appel à une IA.** Tout est compté par le code à partir de ce que la base sait déjà. Une phrase d'ouverture écrite par l'IA pourra venir plus tard, par un avenant, après que son coût a été chiffré et accepté par Charles. Elle ne lira alors que des chiffres, jamais un message de fan.
2. Aucun fan nommé, aucun extrait de conversation : on y trouve des comptes et des liens. Le nom d'un fan n'apparaît qu'en suivant le lien, dans l'écran qui le montre déjà.
3. Aucun seuil, prix ni pourcentage de la méthode écrit dans le code ou dans le dépôt : ce sont des réglages du propriétaire, et un réglage absent éteint la ligne qui en dépend.
4. Aucun envoi hors d'Impera : ni e-mail, ni Telegram (ADR 0176). Plus tard, comme les autres récaps, le bilan deviendra une lecture du serveur MCP pour l'agent IA de Charles (ADR 0176 § 7).

### 4. Où il vit

1. Un écran « La semaine » dans l'espace du propriétaire, avec une semaine par page et des flèches vers les semaines passées. On y entre le lundi par une carte « Ta semaine est prête » en tête de l'Aperçu du Dashboard, sans changer la tête du Dashboard. Les figures suivent la règle d'écran des chiffres : une couleur de série par créatrice, une série dans le temps dessinée avec la ligne d'objectif, une petite courbe sur chaque chiffre clé, un survol ou un toucher qui donne le détail, des figures qui se dessinent à l'ouverture ; rouge et ambre restent réservés à l'urgence et à l'avertissement. C'est un nouvel écran : maquette en Nuit et en Jour, sur PC et sur téléphone, OK Design, puis le feu vert de Charles, avant tout code d'interface.
2. Côté serveur, un module de lecture qui assemble les lecteurs des modules existants par leur `index.ts`, un job hebdomadaire dans la crontab et une table d'instantanés. La migration est numérotée par Bilan.
3. Le contenu de l'instantané a un schéma Zod partagé dans `packages/contracts`. Chaque rubrique porte sa propre couverture.

### 5. Par lots

| Lot | Quoi | Dépend de |
|---|---|---|
| a | Cette décision | — |
| b | Livraison à l'heure, en retard ou pas livrée, par créatrice et par semaine (ADR 0140 §§ 11 et 21) | a |
| b2 | Coût des chatteurs sur la semaine (commissions et heures), marge, ventes par heure de shift | a |
| b3 | Acheteurs par tranche de panier ; priorités du propriétaire (table, migration numérotée par Bilan) ; « la semaine qui vient » | a |
| c | Cumuls par chatteur : retards de prise de poste, shifts manqués | a |
| d | Lyah sur 7 jours et coût IA par créatrice | l'aperçu de Lyah (PR #1218) |
| e | Instantané, job du lundi, notification | b à d (une rubrique pas encore faite sort « pas encore mesurée ») |
| f | Écran « La semaine » | maquette, OK Design, feu vert de Charles ; e |

## Conséquences

- Positives : Charles lit tout au même endroit une fois par semaine, sans ouvrir dix écrans, et les comparaisons d'une semaine à l'autre ne bougent plus. Aucun coût d'IA. Les chiffres viennent des mêmes lecteurs que le Dashboard, il n'y a donc pas deux vérités.
- Négatives : une table de plus, et un job qui dépend de nombreux modules. Le bilan sera incomplet tant que les lots b à d ne seront pas faits.
- À surveiller : la longueur. Si « À toi de jouer » déborde, ce sont les seuils qui sont mauvais, pas la règle. Surveiller aussi une synchro en retard qui ferait passer une semaine creuse pour une bonne semaine : la couverture doit rester visible.

## Alternatives rejetées

- **Un rapport rédigé par l'IA** : des centimes par semaine, mais des chiffres qui peuvent être mal recopiés, et un coût de plus. Écarté pour la v1 (choix de Charles du 10/12).
- **Un e-mail ou un message Telegram** : aucun expéditeur d'e-mail aujourd'hui, et Telegram ne prévient plus l'agence (ADR 0176).
- **Un PDF** : possible plus tard pour archiver la semaine ou la partager, pas nécessaire pour la lire.
- **Le recalcul à la demande, sans instantané** : une semaine passée changerait sous les yeux, et la comparaison au fil des semaines perdrait son sens.
- **Un rapport séparé pour les coupures de Lyah** : il est absorbé dans la rubrique Lyah, pour garder une seule lecture.

> Avenant du 21/12/2026 (audit des dashboards) : « Ta semaine » n'était accessible que par la carte du lundi, alors que l'heure qui fait naître la première semaine se règle dans la page. Quand la carte n'annonce rien, une ligne discrète au pied de l'Aperçu y mène, et « Aller à… » la trouve. La tête du Dashboard ne change pas.

> Avenant du 21/12/2026 (choix de Charles, « Le registre des ventes ») : dans « Lyah face à l'équipe » (§ 2, point 6), comme sur la carte « Lyah aujourd'hui » et dans Lyah › Aperçu, les ventes de Lyah et de l'équipe sont celles que le registre de la plateforme attribue à leur compte, remboursements déduits, et non plus les messages payants achetés. Une vente sans vendeur, ou d'un vendeur que personne n'a relié, n'est à aucun des deux. La paie ne change pas.
