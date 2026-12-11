# Module `creator-week` : la semaine de la créatrice (ADR 0140)

Chaque dimanche à 18 h dans son fuseau, le code calcule sa **semaine** suivante sur ses vrais chiffres : ses **jours de tournage**, ce qu'il y a à tourner chaque jour, et l'échéance de **Livrer ma semaine** (le dimanche à 23 h). Le propriétaire relit, corrige et valide ; la semaine entre alors dans son agenda, où elle l'accepte d'un geste.

**Peut dépendre de.** `creator-tasks`, par son `index.ts` (la porte `week` et `accept`, ADR 0140 § 22) et `scheduling`, par son `pure.ts`. Le stock, les scripts demandés et ce qui est arrivé de sa livraison (`content-drops`), la cadence de ses scripts (`scripts`, `scriptCadenceDaysUnscoped`), ses jours de tournage et ses dispos (`creator-tasks`) lui sont branchés par le composition root (`wiring/creator-week.ts`) : il ne lit aucune table d'un autre module.

**État.** Lot 1 : règles pures, contrats (`packages/contracts`, `creator-week.ts`), tables et RLS (migration 0237), job `creator_week.plan`, routes. Les écrans viennent au lot 2 ; les réglages par créatrice, le rappel du matin, le rappel au propriétaire du dimanche soir, la Relance, les idées et les mesures au lot 3.

## Ce que le code calcule (règles pures, `domain/plan.ts`)

- **Les besoins** (§ 4, avenant du 20/11) : chaque script demandé et sans dépôt, dû avant la fin de la semaine, ou « Ton prochain script » quand aucun n'est demandé ni arrivé depuis la cadence de ses scripts, celle d'Agenda › Demandes (ADR 0056 § 2 ; recette L08-B03 : une seule cadence, le `scriptEveryDays` hérité de son rythme est ignoré) ; les séances boudoir qui manquent pour 3 (stock déduit), chacune avec sa fiche (post du feed, média de Mass DM, et les photos « cadeaux » qui manquent à son coffre, réparties entre ses séances) ; les vidéos du jour qui manquent pour 7 et les stories qui manquent pour 7, chacune en une seule ligne coupée entre les jours. « Livrer ma semaine » demande en plus un média de Mass DM par séance. Les idées n'entrent qu'avec elles : rien n'est inventé. Depuis l'audit du 03/12, son Instagram aussi : les posts, les Reels et les photos de sa journée pour ses stories qui manquent pour sa semaine (son rythme × 7, stock déduit), chacun en une ligne coupée entre ses jours, les photos de sa journée en dernier.
- **La charge plafonnée** (§ 5) : chaque ligne va, dans l'ordre (script, feed, Relance, idées, stories), sur le jour qui a le plus de place, sans dépasser sa capacité ; les stories se coupent entre deux jours. Ce qui ne tient pas passe à la semaine d'après, et l'agence le voit (`deferred`).
- **Ses jours** (§ 1) : ceux qu'elle a gardés la semaine d'avant, tels qu'elle les a déplacés ; sinon les jours de ses dispos les plus longues ; sinon mercredi et samedi. Jamais plus que le nombre demandé.
- **Les réglages** viennent de son **rythme** (`weekSettingsOf`, audit du 03/12) : un réglage par créatrice que le propriétaire saisit (`creator_rhythms`), jamais une valeur du code public (règle 8 bis). Sans rythme, aucune semaine n'est proposée pour elle et le job le dit (`withoutRhythm`). L'échéance reste le dimanche à 23 h (§ 9).

## Qui lit, qui écrit (migration 0237)

- **Le job** (`withAdmin`) écrit le brouillon (`creator_weeks`, un par créatrice et lundi), et le rafraîchit chaque heure du dimanche soir sur le stock de l'heure tant qu'il n'est pas validé ; une semaine validée n'est jamais touchée. Une créatrice dont la semaine ne se calcule pas n'arrête pas les autres, et rien n'est proposé pour elle.
- **Le propriétaire** valide, à son nom (politique `owner_validate`) ; **un manager actif** lit ; un chatteur ne lit rien ; **elle** ne lit jamais le brouillon.
- **Ses tâches libres** (avenant du 06/12) : retenues dans le plan (`tasks`), écrites à la validation comme suggestions de l'agence (`domain/free-tasks.ts`) : tâche de son lundi, veille de chaque tournage, routine de chaque jour proposée une seule fois.
- **La validation** écrit d'abord ses « Jour de tournage » et « Livrer ma semaine » (suggestions d'un jour, `week_role`) et leurs lignes (`creator_shoot_items`), sous des identifiants tirés de (elle, la semaine, le rôle, le jour) : rejouée, elle n'ajoute rien ; puis elle marque la semaine validée. Rejouée avec le même plan, elle répond la semaine ; un autre plan répond 409.
- **Elle** coche une ligne (son droit `UPDATE` limité à `done_at`, `done_by`) une fois le jour accepté, jusqu'à deux jours après lui ; la tâche du jour se coche quand toutes ses lignes le sont, et se décoche avec une ligne. « Livrer ma semaine » se fait par ses dépôts arrivés depuis lundi (et, pour un script, par le dépôt qui répond à sa demande), jamais par une coche.

## Sa livraison pour le bilan de la semaine (ADR 0194 § 2, point 8)

`reads.deliveries` (par `index.ts`) lit, pour le bilan du propriétaire, comment « Livrer ma semaine » a fini sur ses dernières semaines : **à l'heure** (tout arrivé avant son dimanche 23 h), **en retard** (complété après, jusqu'à la fin de la semaine d'après), **pas livré** (encore court à la lecture, avec ce qui manque par besoin), **ouverte** avant l'échéance, rien quand aucune semaine validée ne lui demandait quelque chose. Même porte que « Où elle en est » (`teamWeek`, `teamArrivals`) : un chatteur est refusé ; réserver la lecture au propriétaire revient à l'appelant. `onTimeShare` (domaine, exporté par `index.ts` avec son premier appelant) rend deux comptes (à l'heure, semaines comptées), jamais un taux arrondi par le code. Rien de cela n'est montré à la créatrice. Un script compte s'il répond à sa demande avant la fin de la fenêtre lue.

## Routes

- `GET /v1/creators/:creatorId/weeks/:week` (propriétaire, manager actif) : le brouillon ou la semaine validée ; 204 avant le calcul.
- `POST /v1/creators/:creatorId/weeks/:week/validate` (propriétaire) : la semaine corrigée (jours, lignes déplacées, retirées ou reformulées) ; un jour hors de la semaine répond 422 `creator_week_plan_unprocessable`.
- `GET /v1/creator-space/week?week=` (créatrice) : ses jours de tournage et leurs lignes, sa livraison ligne par ligne, et pour chaque sorte de ligne la durée d'une unité et les réseaux qu'elle sert (`kinds`, de son rythme lu dans son compte ; avenant du 06/12) ; vide avant la validation.
- `POST /v1/creator-space/week/accept` (créatrice) : « Accepter ma semaine », chaque tâche par ses propres règles ; rejouable.
- `PUT /v1/creator-space/shoot-items/:id` (créatrice) : une ligne tournée, ou reprise.
- `GET /v1/creator-space/day?day=` (créatrice) : « Ma journée », aujourd'hui dans son fuseau sans `day` ; l'essentiel du jour d'abord, puis le bonus (`domain/day.ts`, `daySettingsOf` de son rythme ; sans rythme, rien n'est demandé).
- `PUT /v1/creator-space/day/:day/items/:item` (créatrice) : combien elle en a fait, de 0 à ce que la ligne demande (au-delà, compté jusqu'à la ligne) ; le jour même ou le lendemain, sinon 422 `day_item_late_unprocessable` ; rejouable. Sur son compte seul (`withCreatorAccount`), jamais par le rôle de service ; `creator_day_ticks` (migration 0243) se lit par son équipe.

- `GET /v1/creators/:creatorId/rhythm` (propriétaire, manager actif qui l'a sur sa liste) et `PUT` (propriétaire seul, audité `creator_rhythm.update`, `null` l'éteint) : son **rythme** (`creator_rhythms`, migration du 03/12), le seul réglage que lisent sa semaine, sa journée et son coffre (`rhythmIn`, exporté pour `content-drops` par la racine de composition). Pas encore d'écran : il attend sa maquette.

Une semaine se nomme par son lundi ; n'importe quel jour de la semaine lit la même.
