# 2026-12-10 — « Commandes de fans » dans l’app de la modèle (tableau et décider) — review
Fait : la modèle voit ses commandes et répond elle-même (maquette « Commandes de fans » v4, « ok maquette commandes » de Charles le 06/12). Serveur : `GET /creator-space/custom-orders` et `POST /creator-space/custom-orders/:orderId/decision` (rôle créatrice, sa seule créatrice, audit « par la créatrice » sans montant), étapes `decide / payment / todo / done` dans `@impera/contracts`, montant dépensé par le fan, heure limite de réponse lue du réglage « Temps pour répondre ». App : Agenda › Commandes de fans (`/agenda/commandes`), pipeline à icônes qui filtre, groupes par urgence, écran décider (ce qu’il veut, ce qu’il a dépensé chez elle, prix de sa grille modifiable, Oui / Non), entrée dans l’Agenda avec le compte « à décider · à faire ».
Pas fait : vidéo à livrer, soir de la cam (« C’est fait » / « Il n’est pas venu », reports), notification d’une nouvelle demande et rappel de cam, filet de l’agence après le temps pour répondre.
Décisions : Charles, 06/12 : elle voit ce que le fan a dépensé ; le pseudo Instagram n’apparaît qu’une fois l’acompte reçu.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : réponses aux commandes (intégration) ✓, écran Commandes de fans ✓, Agenda ✓ ; pnpm check.
