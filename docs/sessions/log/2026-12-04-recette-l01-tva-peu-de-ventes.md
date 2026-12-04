# 2026-12-04 — Grande recette, lot L01 (propriétaire) : TVA lue sur peu de ventes — en revue
Fait : réglage « TVA sur peu de ventes » dans Réglages › Alertes (propriétaire, `PUT /v1/scheduling/vat-sample`, colonne `scheduling_settings.vat_min_sales`, migration 0309) ; la liste des règles de paie dit le nombre de ventes lues sur la quinzaine en cours (`fortnightSales`, propriétaire seul) et le seuil (`vatMinSales`) ; « À faire » prend une ligne ambre sous le seuil, une seule qui les compte quand plusieurs comptes sont concernés ; l'estimation du chatteur et la paie lisent la TVA par la même requête.
Pas fait : rien.
Décisions : ADR 0183 § 6, carte de Charles du 04/12 15 h 56 UTC (« Toujours la TVA lue, avec alerte ») ; numéro de migration à confirmer par Bilan.
Découvertes : aucune.
