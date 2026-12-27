# creator-questions

« Demander à la modèle » (ADR 0210). Un chatteur qui ne trouve pas quelque chose sur elle, ni dans sa fiche ni dans ce
qu'elle a déjà dit, le lui demande une fois pour tout le monde. Elle répond aux moments qu'elle a choisis, dit qui peut le
savoir, ou ferme le sujet.

- `domain/` : quand elle est interrogée (`rounds.ts` : ses moments, le maximum du jour, le plus demandé d'abord, le retard),
  qui lit (`reader.ts`, comme sa fiche chatteur, ADR 0153), les mots des
  notifications (`notice.ts`), les ports, les erreurs.
- `application/tick.ts` : la tâche `creator_questions.tick`, toutes les cinq minutes. À ses moments, la tâche
  appelle `ringMoment`, branché à la racine sur `notifications` (« Ton moment », ADR 0042 § 7), qui dit en une fois tout ce qui
  l'attend ; sans choix, une seule heure vaut (`DEFAULT_MOMENTS`). Le téléphone de l'agence, une fois quand une question
  traîne.
- `infra/db/` : une porte par lecteur. `team-store` (`withTenantMember`), `her-store` (`withCreatorAccount`),
  `agency-store` (le propriétaire, un manager de sa liste en lecture, et la tâche par `withTenantJob`).
- `infra/http/` : `/v1/creators/:creatorId/questions` (l'équipe), `/v1/creator-space/questions` (elle),
  `/v1/creator-questions/agency` (l'agence), `/v1/creator-questions/mine` (ce qu'un chatteur a demandé, pour son
  « Aujourd'hui »).
- `infra/http/extension-routes.ts` : les mêmes gestes depuis le panneau copilote, avec le lien de l'extension (ADR 0086).

La recherche (`searchHer`, `findHer`), le sujet d'une question (`questionSubject`) et ce qu'un sujet fermé couvre (`underClosed`) sont dans `packages/contracts` : l'écran et le
serveur lisent pareil, sans IA. Le maximum par jour et le délai avant alerte sont saisis par le propriétaire : tant que le
maximum n'est pas saisi, personne ne peut rien demander.

La ligne de sa fiche jointe à une question (`sheetSays`) n'est gardée que si sa fiche en vigueur la dit aussi (`sheetLines`,
branché à la racine sur `persona` et `creator-limits`) : elle ne lit jamais « ta fiche dit » sur la parole d'un navigateur.

Les mots des chatteurs, des fans et les siens sont des données : rien n'entre dans un prompt.
