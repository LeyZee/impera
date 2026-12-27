# 2026-12-24 — Une notification part au bon moment ou pas du tout — notifications
Fait : chaque raison a sa durée de validité et son urgence (`domain/delivery-timing.ts`) : un rappel de cam ou de shift ne sonne plus des heures après, une alerte réveille un téléphone en veille ; un service d'envoi occupé est réessayé deux fois, un envoi sans réponse à temps ne l'est pas (jamais deux fois la même).
Pas fait : aucun écran. Bilan du matin de la créatrice, bandeau unique des ventes, réglages et chiffre sur l'icône attendent l'accord de Charles sur la maquette.
Décisions : aucune ADR.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests unitaires du module et `notifications.integration.test.ts` (Postgres en conteneur) verts ; aucun essai sur un vrai téléphone.
