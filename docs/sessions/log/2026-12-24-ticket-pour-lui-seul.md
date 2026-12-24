# 2026-12-24 — « Pour lui seul », le ticket de cam, de vidéo et de photo — en cours
Fait : un chatteur demande une photo, une vidéo ou une cam pour un fan, case par case ; la modèle accepte, refuse, propose une autre heure ou demande une précision. Serveur dans `custom-orders` (migration 0365), écrans du chatteur dans `ask-her/ticket/`, écran de la modèle dans `screens/orders/`, phrases « Demande-lui » dans la grille du propriétaire.
Pas fait : le même ticket dans le panneau copilote ; Lyah qui reprend un fan avec ce contexte.
Décisions : ADR 0208 (numéro provisoire, comme la migration).
Découvertes : un sujet qu'elle a fermé en question n'est pas relu dans un ticket.
Candidats à suppression : aucun.
Vérifié : tests des contrats, du domaine, de l'intégration Postgres et des écrans, captures nuit et jour, ordinateur et téléphone.
