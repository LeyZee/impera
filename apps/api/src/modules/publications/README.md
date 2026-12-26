# Module `publications`

**Rôle.** Les posts de l'écran Diffusion de l'agence (ADR 0181 ; ex-Publications) : ce qui part en public sous le nom des créatrices, tous réseaux confondus. « À publier » (ex-« À faire » : ce qui attend une relecture, le verdict en une phrase) et « Calendrier » (ex-« Semaine » : la semaine par réseau). Le troisième onglet, « Sources », est au module `fan-sources` ; les sorties montrées en tête d'« À publier » (story, post et message groupé, ADR 0205) sont au module `releases`.

**Peut dépendre de.** Aucun module. `packages/contracts` (`publications.ts`) ; l'infra lit les créatrices non archivées (`creators`) en lecture seule par `withAdmin`. Chaque réseau est une source (`PublicationsSource`) que le composition root branche dans `wiring/publications.ts` : au 25/12/2026, le canal Telegram (ADR 0162) seul. L'écriture vers Reveal n'est pas ouverte : ses stories et son feed sont préparés ailleurs (`content-drops`, `releases`) et programmés à la main dans Reveal ; Instagram et X ne sont pas branchés : leurs envois sont écrits (#1457, #1461), rien ne les appelle.

**Tables possédées.** Aucune. Le module n'écrit rien.

**Routes.** `GET /v1/publications` (« À publier ») et `GET /v1/publications/week?week=AAAA-MM-JJ` (« Calendrier », n'importe quel jour de la semaine voulue), derrière `requireRole('owner')`. Un `week` mal formé répond 400.

**Jobs.** Aucun.

## Règles propres

- Le module ne connaît aucun réseau : une source traduit son réseau dans la forme commune `Publication`.
- Le verdict d'« À publier » est décidé ici (`domain/view.ts`), jamais par l'écran.
- Le geste « Valider » repart par la porte du réseau (geste `validate` de la semaine du canal), jamais par ce module.
- La liste des créatrices (`infra/db/creators.ts`) les prend toutes : elle ne sert que le propriétaire. Un lot qui ouvre l'écran à un manager borne ce lecteur à ses créatrices, jamais ne le réutilise tel quel.
- Chaque lecture fait créatrices × sources × semaines : à borner quand d'autres réseaux arrivent.
- Un réseau sans source est dit « pas encore relié », jamais montré vide comme s'il publiait.

## Structure

- `domain/` : ports (`PublicationsSource`, `PublishingCreators`) et règles pures de l'écran (semaines lues, verdict, vues). Testé.
- `application/` : `publicationsToday` et `publicationsWeek`, qui lisent chaque créatrice × source × semaine.
- `infra/` : lecture des créatrices, routes.
- `index.ts` : `createPublicationsModule(deps)`.
