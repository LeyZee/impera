# Module `releases` : la sortie d'une séance sur Reveal (ADR 0205)

Une séance de la créatrice sort en trois **parties** au plus : une story, un post, un Mass DM. L'agence dit oui une fois, écarte ce qu'elle veut, programme chaque partie à la main dans Reveal, puis le déclare ici. Le module n'envoie rien et ne vérifie rien dans Reveal : « programmée » et « en ligne » sont ce qu'une personne a dit.

**Peut dépendre de.** Aucun autre module. Le droit d'un média à sortir (`mediaRefusal`) est branché par la racine de composition sur `content-drops`.

**État.** Le serveur : contrat (`packages/contracts`, `releases.ts`), tables et RLS (`releases`, `release_parts`), règles pures (`domain/parts.ts`), routes, porte `preparing`. Personne n'appelle encore cette porte et aucun écran ne lit ces routes : en production, il n'y a pas de sortie.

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

## Avant de préparer de vraies sorties

- Un dépôt retiré par la créatrice doit retirer aussi les parties de sa sortie déjà programmées.
- Un retrait dû que le manager n'a pas traité doit prévenir le propriétaire avant l'heure (ADR 0205 § 4).
