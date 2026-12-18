# 2026-12-18 — L'agence est prévenue d'une commande restée sans réponse — done
Fait : le job `custom_orders.unanswered` (toutes les 5 minutes) publie `custom_order_unanswered` une fois par commande quand une commande « Attend sa réponse » dépasse le « Temps pour répondre » de sa grille ; l'alerte « Commande sans réponse » va au propriétaire et aux managers, fermée aux chatteurs par le code (audit des workflows du 06/12, point 1, liste rouge R4). Migration 0330 (index unique de l'événement).
Tests : unitaire du domaine (`unanswered`), classement et routage de l'alerte, contrat des alertes fermées aux chatteurs ; intégration `custom-order-unanswered` (grille en vigueur = dernière version, sans délai saisi rien ne part, créatrice archivée exclue, second passage sans doublon).
Décisions : sans « Temps pour répondre » saisi, aucune alerte (le délai est un réglage de Charles) ; la commande ne change pas d'état.
Reste : rappel avant la cam (nouveau réglage, maquette d'abord), vidéo à livrer et soir de la cam dans son app.
Découvertes : —
