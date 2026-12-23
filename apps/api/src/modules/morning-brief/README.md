# Module `morning-brief` : le point du matin du propriétaire (ADR 0202)

Hier, relu une fois le matin : le total et son jour moyen, chaque créatrice, ce qui s'est passé depuis minuit. Éteint au départ.

- **Peut dépendre de** : aucun module (feuille). Les ventes, l'objectif, l'état des registres et l'envoi sont branchés par `src/wiring/morning-brief.ts`.
- **Table** : `morning_brief_settings` (migration 0335), FORCE RLS : chaque compte lit et écrit sa ligne seulement ; aucun droit pour le rôle de service.
- **Routes**, pour le propriétaire seul : `GET /v1/morning-brief`, `PUT /v1/morning-brief/seen` (`{ day }`, un jour terminé), `GET` et `PUT /v1/morning-brief/settings`.
- **Tâche** : `morning_brief.announce`, chaque heure ; une notification par propriétaire et par jour, dans les trois heures après son heure.
- **Jamais** : un chiffre, un nom ou un extrait dans la notification ; un seuil écrit dans le code ; « aucune vente » tant qu'hier n'est pas lu en entier ; un appel d'IA.
