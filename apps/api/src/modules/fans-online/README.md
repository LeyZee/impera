# Module `fans-online` : ses fans en ligne (Charles, 26/12/2026)

Le jour et l'heure où le plus de ses fans sont en ligne, pour choisir quand part un Mass DM et quand l'équipe est en poste. Le module compte et propose : il ne déplace aucune heure et n'envoie rien.

- **Le compte** : `connectors` demande à la plateforme, tous les quarts d'heure, combien de fans de chaque compte relié sont en ligne, et l'écrit par `keepOnlineCount`. Un nombre, jamais qui. Le premier compte d'un quart d'heure reste ; une lecture qui échoue laisse un trou, jamais un zéro ; une clé refusée laisse une ligne sans nombre.
- **L'interrupteur** : `REVEAL_FANS_ONLINE`, éteint par défaut. Éteint, `connectors` ne demande rien.
- **La moyenne** (`domain/week.ts`, pur) : à son horloge, un jour entre dans la moyenne quand presque toutes ses heures ont été lues, sur quatre semaines au plus. Pas de réponse avant une semaine complète.
- **Une heure ressort** quand, la plupart des semaines, l'heure la plus forte est la même à une heure près. Sinon l'écran dit que l'heure change.
- **L'heure qui suit un Mass DM est mise à part** : il fait venir des fans et donnerait toujours raison à sa propre heure. Seuls ceux qu'Impera connaît (`release_parts` en ligne) le sont : un Mass DM fait à la main dans la plateforme, hors d'une sortie, reste dans la moyenne.
- **Peut dépendre de** : `scheduling` (les jours, par `pure.ts`).
- **Table** : `fans_online_counts`, une ligne par compte et par quart d'heure, FORCE RLS, fermée à la créatrice ; jamais modifiée ni effacée.
- **Route** : `GET /v1/creators/:creatorId/fans-online` (propriétaire, manager actif qui l'a dans sa liste).
- **Écran** : la fiche de la créatrice › Aperçu › « Ses fans en ligne », et la proposition d'heure dans « Les sorties de … ».
