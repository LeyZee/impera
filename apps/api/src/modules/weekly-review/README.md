# Module `weekly-review`

**Rôle.** Le bilan de la semaine du propriétaire (ADR 0194) : ce qu'il saisit lui-même pour son bilan. Aujourd'hui ses réglages du bilan et ses priorités de la semaine (§ 2, point 3) ; l'assemblage du bilan, son instantané figé et le job du lundi viennent au lot e.

**Peut dépendre de.** Aucun module métier (`eslint.config.js`). Les lectures des autres modules (livraisons, Lyah, coût et shifts des chatteurs) lui seront données par le composition root au lot e.

**Les réglages** (`GET`/`PUT /v1/weekly-review/settings`, table `owner_weekly_review_settings`, une seule ligne) : les bornes des tranches de panier (en centimes, croissantes, au plus `OWNER_REVIEW_BOUNDS_MAX`), le nombre de priorités qu'il se donne et le nombre de lignes « À toi de jouer ». Tous saisis par Charles, aucun écrit en dur (dépôt public) : `settings: null` tant qu'il n'a rien saisi, et sans nombre de priorités aucune priorité ne s'enregistre.

**Les priorités** (`GET /v1/weekly-review/priorities?week=`, `PUT /v1/weekly-review/priorities/:week`, `PUT /v1/weekly-review/priorities/:week/:id/outcome`, table `owner_weekly_priorities`) : une semaine se nomme par son lundi (`owner_review_week_unprocessable`). Le `PUT` donne la liste voulue, dans l'ordre, chaque priorité avec un identifiant choisi par l'écran : rejouable, une priorité connue est déplacée ou réécrite, une nouvelle insérée, une absente sort de la liste (position `null`) sans être effacée, puisque son issue peut déjà avoir été répondue. Au-delà de son réglage, `owner_priorities_too_many_unprocessable`. Un identifiant d'une autre semaine, `owner_priority_not_found`. Le bilan suivant lui demande « fait » ou « pas fait » (`outcome`). Le plan est pur (`domain/priorities.ts`), l'écriture se fait sous un verrou consultatif de la semaine.

**Sécurité.** Le propriétaire seul : `requireRole('owner')` sur chaque route, puis les politiques FORCE RLS de la migration 0323 (portée `owner` et auteur = lecteur), fermées au manager, au chatteur, à un compte de créatrice et au rôle de service. Aucune suppression, aucun changement de semaine (droits de colonnes). Le texte d'une priorité est borné (`OWNER_PRIORITY_TEXT_MAX`) et ne va jamais dans un prompt, une notification ou le MCP.

**Tests.** `domain/__tests__/priorities.test.ts` ; `packages/db/src/owner-weekly-review-rls.integration.test.ts` (politiques) ; `apps/api/src/__tests__/weekly-review.integration.test.ts` (routes).
