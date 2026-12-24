# Module `fan-sources` : d'où viennent les fans d'une créatrice (ADR 0207)

Fans et net par source, ce que rapporte une heure passée, le bonus de visibilité estimé, les boosts, et où mène chaque lien de redirection.

- **Peut dépendre de** : aucun module (feuille). Les liens de suivi et la règle de visibilité (`connectors`), les liens de redirection (`redirect-links`) et les nouveaux abonnés par jour sont branchés par `src/wiring/fan-sources.ts`.
- **Tables possédées** : `fan_source_hours`, `fan_boosts`, `fan_source_settings` (migration 0349), FORCE RLS, propriétaire seul ; aucun droit pour le rôle de service. L'endroit d'un lien de suivi (`platform_tracking_links.placement`) s'écrit par `connectors`.
- **Routes**, pour le propriétaire seul, sous `/v1/creators/:creatorId/fan-sources` : `GET ?days=`, `PUT /hours`, `PATCH /settings`, `PUT` et `DELETE /boosts/:boostId`, `PUT /links/:platform/:platformLinkId` (l'endroit).
- **Jobs émis** : aucun. Le chemin des liens de redirection est écrit par `connector.read_link_hours`.
- **Jamais** : un net absent compté zéro ; un net par fan calculé sur la période ; l'argent du canal Telegram réparti entre les réseaux ; un minimum de fans écrit dans le code ; un montant montré à un autre que le propriétaire.
