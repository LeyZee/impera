# Module `inbox` : « À toi », la boîte unique (ADR 0188)

Ce qui attend une personne, une ligne par geste, à un de trois niveaux (Urgent, Aujourd'hui, Quand tu peux). Au lot 1, les lignes se lisent encore là où le Dashboard les lisait ; ce module garde seulement, pour chaque compte, les lignes mises de côté (« Plus tard », trois jours au plus, jamais sur une ligne Urgent : l'écran ne cache jamais une ligne Urgent, même mise de côté).

- **Peut dépendre de** : aucun module (feuille).
- **Tables** : `inbox_snoozes` (migration 0318), FORCE RLS : chaque compte lit et écrit les siennes seulement ; aucun job ne la lit.
- **Routes** : `GET /v1/inbox/snoozes`, `PUT /v1/inbox/snoozes/:key` (`{ until }`), `DELETE /v1/inbox/snoozes/:key`, pour tout compte connecté.
