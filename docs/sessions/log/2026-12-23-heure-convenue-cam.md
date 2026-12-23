# 2026-12-23 — L'heure convenue d'une cam payée — done
Fait : le propriétaire note, sur une cam payée, l'heure calée avec la créatrice et le fan, ou la change (« Heure convenue », oui de Charles du 23/12) ; route `POST …/custom-orders/:orderId/cam-time`, formulaire sur la carte de la commande, cams payées sans heure en tête de liste avec leur nombre en titre. L'agenda de la créatrice, ses commandes, son rappel et le panneau du chatteur lisent déjà ce créneau.
Pas fait : rien ne signale hors de l'onglet Commandes une cam payée qui attend son heure.
Décisions : amendement de l'ADR 0159, Mise en œuvre § 5 ; aucune migration.
Découvertes : Lyah ne lit pas l'heure d'une cam payée, ni celle du code ni celle convenue : si le fan la demande, elle ne peut pas la redire.
Candidats à suppression : aucun.
Vérifié : unitaires, intégration (commandes et balayages d'isolation), parcours joué sur la démo, PC et téléphone.
