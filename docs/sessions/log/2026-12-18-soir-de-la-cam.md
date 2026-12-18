# 2026-12-18 — Le soir de la cam — done
Fait : dans Commandes de fans, une cam payée dont l'heure est passée propose « C'est fait » (commande livrée) et « Il n'est pas venu » (pas de remboursement, créneau libéré, alerte « Cam à reprendre » à l'agence pour un autre créneau ; au-delà des reports de sa grille, cam perdue et commande annulée). Le balayage du filet sort aussi de l'agenda une cam payée dont le fan est devenu injoignable, avec la même alerte (choix « Mettre en pause » de Charles). Migration 0332 (`cam_no_shows`, alerte `custom_order_held`, index unique de la pause).
Tests : routeur d'alertes (classement, trois phrases), intégration `custom-order-answers` (409 avant l'heure, fait, absent, cam perdue) et `custom-order-unanswered` (pause une seule fois, signal faible laissé), page web Commandes de fans.
Décisions : rien n'est remboursé ni annulé par le code dans la pause ; le compteur d'absences est comparé aux reports de la grille en vigueur, sans reports saisis, une absence ne perd jamais la cam d'office (l'agence décide).
Reste : la vidéo à livrer (compte à rebours, « Déposer la vidéo », « Je n'y arriverai pas à temps »).
Découvertes : aucune.
