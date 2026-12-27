# 2026-12-25 — Recette : l'âge hors du Dashboard, les entrées du canal Telegram

**Quoi** : les écrans de #1422, #1421 et #1409 rejoués dans la démo inventée. Âge : un chatteur signale un doute, demande la levée ; le propriétaire valide, réactive avec une raison ; un manager bloque et signale jusqu'à la dernière étape ; signal faible, filtre, notifications. Telegram : sans canal, sans bot valide, adresses créées et entrées comptées, téléphone, refus au manager.

**Défauts corrigés** (tous de #1421, rien sur les deux autres) :

- « C'est un mineur » faisait disparaître le guide aussitôt : plus moyen de cocher « C'est bloqué » ni de copier le message au support. Le serveur ne propose plus de confirmer l'âge une fois le signalement décidé, et l'écran s'en servait aussi pour montrer le guide. Il suit maintenant le dossier que le serveur donne au lecteur.
- Un fan arrêté par son âge restait dans « À traiter » avec « Un brouillon attend d'être validé », alors que personne ne doit lui écrire.
- Après un signalement, une levée ou une réactivation, la liste à côté gardait l'ancien état.
- Le guide ouvert écrasait le brouillon de Lyah sur ses propres mots.

**Preuves** : tests de `AgeDecision` (guide, listes relues) et de « À traiter » (Postgres, doute réel et signal faible) ; parcours refait dans la démo après correction ; toutes les pages de quatre comptes parcourues.

**Reste** : la création d'une adresse par le vrai bot Telegram n'est pas essayée.

**Découvertes** : aucune.
