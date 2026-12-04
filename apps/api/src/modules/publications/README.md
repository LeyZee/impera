# Module `publications`

**Rôle.** L'écran Publications de l'agence (ADR 0181) : ce qui part en public sous le nom des créatrices, tous réseaux confondus. « À faire » (ce qui attend une relecture, le verdict en une phrase) et « Semaine » (la semaine par réseau).

**Peut dépendre de.** Aucun module. `packages/contracts` (`publications.ts`) ; l'infra lit les créatrices non archivées (`creators`) en lecture seule par `withAdmin`. Chaque réseau est une source (`PublicationsSource`) que le composition root branche dans `wiring/publications.ts` : aujourd'hui le canal Telegram (ADR 0162) seul.

**Tables possédées.** Aucune. Le module n'écrit rien.

**Routes.** `GET /v1/publications` (À faire) et `GET /v1/publications/week?week=AAAA-MM-JJ` (Semaine, n'importe quel jour de la semaine voulue), derrière `requireRole('owner')`. Un `week` mal formé répond 400.

**Jobs.** Aucun.

## Règles propres

- Le module ne connaît aucun réseau : une source traduit son réseau dans la forme commune `Publication`.
- Le verdict d'« À faire » est décidé ici (`domain/view.ts`), jamais par l'écran.
- Le geste « Valider » repart par la porte du réseau (geste `validate` de la semaine du canal), jamais par ce module.
- La liste des créatrices (`infra/db/creators.ts`) les prend toutes : elle ne sert que le propriétaire. Un lot qui ouvre l'écran à un manager borne ce lecteur à ses créatrices, jamais ne le réutilise tel quel.
- Chaque lecture fait créatrices × sources × semaines : à borner quand d'autres réseaux arrivent.
- Un réseau sans source est dit « pas encore relié », jamais montré vide comme s'il publiait.

## Structure

- `domain/` : ports (`PublicationsSource`, `PublishingCreators`) et règles pures de l'écran (semaines lues, verdict, vues). Testé.
- `application/` : `publicationsToday` et `publicationsWeek`, qui lisent chaque créatrice × source × semaine.
- `infra/` : lecture des créatrices, routes.
- `index.ts` : `createPublicationsModule(deps)`.
