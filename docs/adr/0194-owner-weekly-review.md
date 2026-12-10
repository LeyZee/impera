# 0194. Le bilan de la semaine du propriétaire : tout ce qui s'est passé dans l'agence, compté par le code, figé le lundi, lu sur un écran

Statut : proposed (choix de Charles du 10/12/2026 dans le fil « Concevoir le bilan global de la semaine » : « Oui, écran sans IA (0 €) » ; numéro provisoire, donné par Bilan à la fusion)
Date : 2026-12-10
Précise : l'ADR 0078 et l'ADR 0146 (les chiffres de l'agence et la semaine du lundi au dimanche), l'ADR 0140 § 11 et § 21 (la livraison en retard et le taux de livraison à l'heure), l'ADR 0170 (le bilan du chatteur et sa couverture), l'ADR 0176 § 7 (les récaps lus par l'agent IA de Charles), l'ADR 0186 (fans brûlés), l'ADR 0188 (« À toi »).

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

### 2. Ce qu'il dit, dans cet ordre

1. **À toi de jouer.** Quelques lignes au plus, classées par gravité : d'abord ce qui touche à la sécurité (âge, signalements), puis ce qui attend son accord (bilans des chatteurs pendant la période de validation de l'ADR 0170, échantillons, commandes), puis ce qui dérive (une créatrice qui manque sa livraison plusieurs semaines de suite, un chatteur souvent absent, Lyah coupée plus que d'habitude). Chaque ligne mène à l'écran où l'on agit. Le nombre de lignes et les seuils sont des réglages.
2. **Ventes.** Par créatrice et pour l'agence : chiffre, net, comparaison à la semaine d'avant, nouveaux acheteurs, panier moyen par acheteur, part du premier fan et des dix premiers. Le bilan lit les mêmes lecteurs que le Dashboard et ne refait aucune somme. Les fans brûlés de l'IA et de l'équipe, comptés selon l'ADR 0186.
3. **Lyah.** Par créatrice : conversations, ventes, coupures par cause, passations aux humains, coût IA comparé au plafond, et les pannes du fournisseur. Le bilan du lundi des coupures prévu par le fil Robustesse entre ici : il n'y a pas de second rapport.
4. **Chatteurs.** Une ligne par chatteur : ventes et leur évolution, retards de prise de poste, shifts manqués, rapports en retard, lignes rouges de la semaine, et un lien vers son bilan (ADR 0170). Aucun classement entre chatteurs (ADR 0170).
5. **Créatrices.** Par créatrice : ce qui était prévu cette semaine, livré à l'heure, livré en retard ou pas livré (ADR 0140 § 11), taux de livraison à l'heure sur plusieurs semaines (§ 21), stock du coffre en jours, demandes de tournage sans réponse, commandes sur mesure en retard. Le code ne sanctionne rien ; la créatrice ne voit jamais ce bilan (§ 21).
6. **Couverture.** Ce que le bilan n'a pas pu voir : une synchro des conversations incomplète (la partie chatteurs est alors marquée « partiel », même règle que le bilan du chatteur), une créatrice sans données, une mesure pas encore codée. **Une mesure absente s'affiche « pas encore mesurée », jamais zéro.**

### 3. Ce qu'il ne fait pas

1. **Aucun appel à une IA.** Tout est compté par le code à partir de ce que la base sait déjà. Une phrase d'ouverture écrite par l'IA pourra venir plus tard, par un avenant, après que son coût a été chiffré et accepté par Charles. Elle ne lira alors que des chiffres, jamais un message de fan.
2. Aucun fan nommé, aucun extrait de conversation : on y trouve des comptes et des liens. Le nom d'un fan n'apparaît qu'en suivant le lien, dans l'écran qui le montre déjà.
3. Aucun seuil, prix ni pourcentage de la méthode écrit dans le code ou dans le dépôt : ce sont des réglages du propriétaire, et un réglage absent éteint la ligne qui en dépend.
4. Aucun envoi hors d'Impera : ni e-mail, ni Telegram (ADR 0176). Plus tard, comme les autres récaps, le bilan deviendra une lecture du serveur MCP pour l'agent IA de Charles (ADR 0176 § 7).

### 4. Où il vit

1. Un écran « La semaine » dans l'espace du propriétaire, avec une semaine par page et des flèches vers les semaines passées. C'est un nouvel écran : maquette en Nuit et en Jour, sur PC et sur téléphone, OK Design, puis le feu vert de Charles, avant tout code d'interface.
2. Côté serveur, un module de lecture qui assemble les lecteurs des modules existants par leur `index.ts`, un job hebdomadaire dans la crontab et une table d'instantanés. La migration est numérotée par Bilan.
3. Le contenu de l'instantané a un schéma Zod partagé dans `packages/contracts`. Chaque rubrique porte sa propre couverture.

### 5. Par lots

| Lot | Quoi | Dépend de |
|---|---|---|
| a | Cette décision | — |
| b | Livraison à l'heure, en retard ou pas livrée, par créatrice et par semaine (ADR 0140 §§ 11 et 21) | a |
| c | Cumuls par chatteur : retards de prise de poste, shifts manqués | a |
| d | Lyah sur 7 jours et coût IA par créatrice | l'aperçu de Lyah (PR #1218) |
| e | Instantané, job du lundi, notification | b, c, d (une rubrique pas encore faite sort « pas encore mesurée ») |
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
