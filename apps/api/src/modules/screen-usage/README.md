# Module `screen-usage` : ce que le propriétaire ouvre vraiment (ADR 0200)

Un compteur par écran et par jour, pour décider quoi cacher d'après l'usage et non au jugé. Le propriétaire seul est compté, et lui seul lit.

- **Peut dépendre de** : aucun module (feuille).
- **Tables** : `screen_opens`, `screen_usage_settings` (migration 0334), FORCE RLS : chaque compte lit et écrit les siennes seulement ; aucun job ne les lit.
- **Routes** : `GET /v1/screen-usage`, `POST /v1/screen-usage/opens` (`{ screen }`, un motif de la liste fermée `COUNTED_SCREENS`), `PUT /v1/screen-usage/settings` (`{ enabled }`), `DELETE /v1/screen-usage`, pour le propriétaire seul.
- **Jamais** : l'adresse réelle, l'heure, la durée, l'appareil, le réseau, un journal, un tiers. Les jours de plus de 60 jours s'effacent à l'écriture et à la lecture.
