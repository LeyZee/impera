# Module `releases` : la sortie d'une séance sur Reveal (ADR 0205)

Une séance de la créatrice sort en trois **parties** au plus : une story, un post, un Mass DM. L'agence dit oui une fois, écarte ce qu'elle veut, programme chaque partie à la main dans Reveal, puis le déclare ici. Quand `REVEAL_PUBLISHING` est allumé, et pour les gestes que le propriétaire a ouverts, Impera la programme, la retire et regarde si elle est sortie. Éteint (par défaut), le module n'appelle pas Reveal : « programmée » et « en ligne » sont ce qu'une personne a dit.

**Peut dépendre de.** `content-drops` et `scheduling`, par leur `pure.ts` seulement : les règles d'une légende, les jours et les heures. Les séances prêtes, celles retirées, le droit d'un média à sortir, la voix de la créatrice et la notification aux propriétaires sont branchés par `wiring/releases.ts`.

**État.** Serveur et écrans d'une sortie, préparation automatique, réglage et bilan. Sans réglage saisi, rien n'est préparé et aucun bilan n'est fait.

## Où en est une partie

`to_review` → `approved` ou `set_aside` (le oui) → `scheduled` → `online` ou `not_online` (déclarés, après son heure). `removal_due` : à supprimer dans Reveal. `removed` : sortie de la liste.

- Le Mass DM d'une sortie `fans` annonce le post : il part après lui, il est écarté sans lui, et il est à supprimer si le post n'est pas sorti. Celui d'une sortie `everyone` (l'essai aux visiteurs) vit seul.
- Une partie que la créatrice a retirée ne repart jamais : le trigger `guard_release_part_change` le tient, quel que soit le compte.
- Un Mass DM dont l'heure est passée est compté comme parti : le retirer est refusé (409).
- Avant le oui et avant « programmée », chaque média est relu : encore dans son dépôt, et doux ou suggestif d'après sa description validée quand un inconnu peut le voir.

## Qui

- Propriétaire, et manager actif pour les créatrices de sa liste : lecture, oui, texte, heure, déclarations. Un chatteur n'y a pas accès.
- La créatrice : lit les siennes (sans ce que Lyah en sait, ni qui a dit quoi), retire une partie, propose ses mots.

## Routes

- `GET /v1/releases` : toutes les créatrices à portée, ce qui presse en premier.
- `POST /v1/creators/:creatorId/releases/:id/approve`, `PATCH …/:id`, `PATCH …/parts/:part`, `POST …/parts/:part/say`.
- `GET /v1/creator-space/releases`, `POST …/:id/parts/:part/withdraw`, `POST …/:id/parts/:part/words`.

- `GET /v1/release-days` : pour chaque créatrice à portée, ses jours et ses heures, le prochain jour sans sortie et ce qui lui manque (une séance, ou une séance déjà demandée qu'on attend, une fiche active). Le propriétaire et le manager de sa liste lisent.
- `PUT /v1/creators/:creatorId/release-settings` : les jours et les heures, par le propriétaire seul.
- `GET` et `PUT /v1/creators/:creatorId/release-publishing` : ce qu'Impera programme seule (story, post, Mass DM, plafond sur 24 heures), par le propriétaire, mot de passe redemandé pour écrire. `open` : l'interrupteur du serveur. Pas encore d'écran.
- `GET /v1/release-reviews` : le bilan de la dernière sortie de chaque créatrice à portée (ADR 0205 § 8). `running` : ses jours courent ; `done` : tout est lu ; `stopped` : la session Reveal s'est fermée avant la fin. Les règles sont dans `domain/review.ts`, sans base.
- `GET /v1/creator-space/release-review` : le sien, sans montant.

## Tâches

- `releases.prepare` (tous les quarts d'heure, `application/prepare.ts`) : la prochaine séance devient une sortie (ADR 0205 § 7). Une issue par créatrice : `off`, `full`, `nothing`, `no_persona`, `budget`, `unavailable` (l'IA en panne, rien de facturé), `unfit`, `refused`, `prepared`.
- `releases.watch` (chaque minute, `application/watch.ts`) : une séance retirée retire ses parties (`media_gone` si c'est l'agence, `withdrawn` si c'est elle), Impera fait sa part dans Reveal si c'est ouvert (ci-dessous), puis le propriétaire entend parler d'un retrait que personne n'a fait.
- `releases.shelve` (toutes les cinq minutes, `application/shelve.ts`) : les photos et vidéos des parties approuvées qu'Impera va programmer, et que le Vault n'a pas, y sont rangées (ci-dessous).

Les trois tournent sous le rôle de l'application, une créatrice à la fois (`withTenantJob(…, 'releases', …)`). La base leur permet d'écrire une sortie, de retirer une partie et de dire où en est ce qu'Impera a programmé, jamais de changer un texte ni une heure.

## Ce qu'Impera programme dans Reveal (avenant du 26/12/2026 au soir)

`application/publish.ts`, `domain/sending.ts`, `infra/db/sending-book.ts` ; l'appel lui-même est dans `connectors` (`publicationsOf`), branché par `wiring/releases.ts`.

- Une ligne `release_sendings` par partie, pour toujours : Impera essaie une fois, une personne fait le reste.
- `move` écrit chaque étape avant l'appel suivant, sous le verrou de la sortie. Juste avant de demander, il relit tout : oui, texte, heure, média, geste, plafond.
- Le Mass DM ne part que vers la liste « test » (`MASS_DM_LIST`). En changer est un changement de code, sur le mot écrit de Charles.
- Un geste éteint ne programme plus rien, mais ce qui est déjà dans Reveal reste suivi et retiré.
- Le rangement dans le Vault suit les mêmes interrupteurs. Une ligne `release_shelvings` par média et par compte (`infra/db/shelf-book.ts`) ; l'envoi est dans `connectors` (`application/shelve-reveal.ts`), le fichier vient de `content-drops` (`releasable.openMedium`). Le dossier, les noms et l'ordre sont dans `domain/shelving.ts`. Une vidéo n'est programmée que dix minutes après son rangement.

### Dossier du Feed

La création automatique (`REVEAL_VAULT_FOLDER_CREATION`) est éteinte par défaut. Elle exige aussi la publication ouverte pour le geste, une partie approuvée, un fichier manquant, une liaison unique au modèle, un compte autorisé en écriture et les droits Vault en lecture et écriture. Les hôtes de stockage autorisés sont configurés côté serveur dans `REVEAL_UPLOAD_HOSTS`, séparés par des virgules.

Avant la création, la tâche réserve en base la destination du compte et du modèle. Après une réponse perdue, elle relit les dossiers sans recréer. Elle exige un seul nom exact et un parent explicite (`null` pour la racine). Si l’emplacement reste inconnu, le rangement attend une vérification humaine. Aucun dossier existant n’est renommé, déplacé ou supprimé. Seule la réserve Feed est demandée par le parcours des sorties.
