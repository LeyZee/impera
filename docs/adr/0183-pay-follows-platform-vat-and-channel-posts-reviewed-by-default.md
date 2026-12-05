# 0183. La paie prend la TVA lue par la plateforme, et un post du canal attend sa relecture par défaut

Statut : accepted (Charles, 04/12/2026, 14 h 42 UTC, réponses aux questions de la recette L01)
Date : 2026-12-04
Amende : l'ADR 0023 (chaîne de calcul de la paie : la TVA retirée d'un montant déclaré) et la phrase de PARC-10 « un signal seulement : la paie garde les règles du propriétaire » ; l'ADR 0080 § 2.6 (« Publier sans validation » allumé par défaut).

## Contexte

La grande recette du 04/12 (lot L01, persona propriétaire) a relevé deux réglages qui jouent contre lui sans qu'il le voie.

- **TVA de la paie.** Un rapport de fin de shift déclare un montant payé par les fans, TVA comprise. La paie en retire la TVA des règles de paie du compte (Réglages › Règles de paie), puis la commission de la plateforme. Quand les règles disent une autre TVA que celle que la plateforme lit sur les ventes du compte, l'écran le signale (PARC-10) mais la paie garde les règles : une TVA réglée à 0 % alors que la plateforme en retire environ 20 % paie les commissions sur un net trop haut. Charles : « il faut toujours suivre ce que Reveal dit ».
- **Canal Telegram.** « Publier sans validation » était allumé par défaut (ADR 0080 § 2.6) : le jour où le canal publie, un post part à l'heure si personne ne l'arrête. Charles veut une relecture à chaque fois, la modèle ou lui pouvant modifier le post avant qu'il parte.

## Décision

1. **La TVA d'un rapport déclaré est celle que la plateforme a lue** sur les ventes du compte pendant la quinzaine du rapport, dans sa devise : ce qu'elle a retiré du prix payé, rapporté à ce qui reste, comme `observedVatBps` le calcule pour l'écran. Les jours de la quinzaine sont pris en UTC : une vente au bord ne déplace qu'un échantillon d'un taux, jamais une somme.
2. **Les règles de paie servent de repli** : leur TVA s'applique à une quinzaine où la plateforme n'a lu aucune vente du compte dans la devise du rapport. La commission de la plateforme reste celle des règles. Une paie sur le net de la plateforme (ADR 0050 § 8) ne change pas : la plateforme a déjà tout retiré.
3. **Un écart reste dit** : Réglages › Règles de paie montre l'écart et dit que la paie suit la plateforme ; le Dashboard en fait une ligne « À faire » qui mène aux règles. L'écart de part d'agence (ADR 0054 § 6) entre aussi dans « À faire ». Rien n'est changé dans les règles saisies : le propriétaire les corrige lui-même.
4. **Une quinzaine close ne bouge pas** : la TVA retenue est écrite sur chaque ligne de relevé au calcul, et une période close garde ses lignes.
6. **Une TVA lue sur peu de ventes reste celle de la paie, et se dit** (Charles, 04/12/2026, 15 h 56 UTC, après la relecture Sécurité) : la paie suit toujours la TVA lue, même sur une seule vente. Le propriétaire saisit dans Réglages › Alertes (« TVA sur peu de ventes ») le nombre de ventes sous lequel il veut être prévenu ; un compte dont la quinzaine en cours compte moins de ventes lues prend une ligne ambre dans « À faire » (une seule ligne qui les compte quand ils sont plusieurs). Aucun seuil n'est écrit dans le code : sans réglage, rien n'est dit.
5. **« Publier sans validation » est éteint par défaut** pour un canal nouveau : chaque post attend « Valider » avant son heure, sinon il ne part pas. Le propriétaire peut l'allumer exprès. Les canaux déjà enregistrés gardent leur réglage.

## Conséquences

- Une commission calculée sur un rapport peut baisser là où les règles disaient une TVA plus basse que celle de la plateforme. L'estimation montrée au chatteur pendant son rapport (reco 19) prend la même TVA, lue par la même requête : elle ne diffère pas du relevé.
- Sans vente lue sur la quinzaine (compte non relié, aucune vente), rien ne change : les règles s'appliquent.
- Un canal Telegram créé après cette décision ne publie rien sans relecture, même une fois « Publier » allumé.

## Alternatives rejetées

- **Corriger les règles de paie en base** : Charles saisit lui-même ses réglages, et la paie doit suivre la plateforme même si une règle est fausse plus tard.
- **TVA lue sur les 30 derniers jours au moment du calcul** : le taux d'une quinzaine passée changerait avec les ventes d'après.
