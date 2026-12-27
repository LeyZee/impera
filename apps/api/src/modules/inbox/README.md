# Module `inbox` : « À toi », la boîte unique (ADR 0188)

Ce qui attend une personne, une ligne par geste, à un de trois niveaux (Urgent, Aujourd'hui, Quand tu peux). Au lot 1, les lignes se lisent encore là où le Dashboard les lisait ; ce module garde seulement, pour chaque compte, les lignes mises de côté (« Plus tard », trois jours au plus, jamais sur une ligne Urgent : l'écran ne cache jamais une ligne Urgent, même mise de côté).

- **Peut dépendre de** : aucun module (feuille).
- **Tables** : `inbox_snoozes` (migration 0329), FORCE RLS : chaque compte lit et écrit les siennes seulement ; aucun job ne la lit.
- **Lot 2, en cours** : `GET /v1/inbox` compose côté serveur les lignes des sortes déjà passées (`INBOX_SERVER_KINDS` : sauvegarde, ventes coupées, session de Lyah), chacune lue dans son module par la racine de composition (`InboxSources`) ; une lecture qui échoue est nommée dans `unread`, jamais prise pour « rien n'attend ». Ces trois sortes sont celles du propriétaire seul. L'écran les lira à la place de ses propres lectures dans une PR suivante.
- **Routes** : `GET /v1/inbox` (lot 2), `GET /v1/inbox/snoozes`, `PUT /v1/inbox/snoozes/:key` (`{ until }`), `DELETE /v1/inbox/snoozes/:key`, pour tout compte connecté.
