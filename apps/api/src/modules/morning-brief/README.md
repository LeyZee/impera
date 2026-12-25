# Module `morning-brief` : le point du matin du propriétaire (ADR 0202)

Hier, relu une fois le matin : le total et son jour moyen, chaque créatrice, ce qui s'est passé depuis minuit. Éteint au départ.

- **Peut dépendre de** : aucun module (feuille). Les ventes, l'objectif, l'état des registres et l'envoi sont branchés par `src/wiring/morning-brief.ts`.
- **Table** : `morning_brief_settings` (migration 0336), FORCE RLS : chaque compte lit et écrit sa ligne seulement ; aucun droit pour le rôle de service.
- **Routes**, pour le propriétaire seul : `GET /v1/morning-brief`, `PUT /v1/morning-brief/seen` (`{ day }`, un jour terminé), `GET` et `PUT /v1/morning-brief/settings`.
- **Tâche** : `morning_brief.announce`, chaque heure ; une notification par propriétaire et par jour, dans les trois heures après son heure.
- **Jamais** : un chiffre, un nom ou un extrait dans la notification ; un seuil écrit dans le code ; « aucune vente » tant qu'hier n'est pas lu en entier ; un appel d'IA.

## Le matin de la créatrice (ADR 0202, avenant du 24/12/2026)

Sa part d'hier, à côté de ses sept jours d'avant, et la nuit. Allumé au départ.

- **Domaine** : `domain/creator-morning.ts`. Le code ne rend que ce qui est en sa faveur ; un jour lu en partie ne se compare à rien.
- **Table** : `morning_brief_settings`, partagée avec le propriétaire, une ligne par compte, sous la même RLS.
- **Routes**, pour la créatrice seule : `GET /v1/creator-space/morning`, `PUT /v1/creator-space/morning/seen`, `GET` et `PUT /v1/creator-space/morning/settings`.
- **Tâche** : `morning_brief.announce_creators`, chaque heure ; une notification par compte et par jour, qui attend que les ventes soient lues, puis dit que le bilan arrive.
- **Jamais** : qui a vendu, un fan, l'agence, un total du mois sur l'écran verrouillé.
