# 2026-12-18 — Consignes de voix : ventes gelées sans suite, âge non confirmé sans chaleur — agent

Fait :
- `FROZEN_MEDIA_BRIEF` (turn-texts.ts) s'applique dès qu'il demande de son contenu et que ses ventes sont gelées, qu'une offre ait été refusée ou que rien n'ait été proposé (`offeredBrief`, hors étape de script et hors offre qui part). Elle ne parle pas du tout de la suite (ni oui, ni plus tard, ni rythme, ni attente, ni « on verra ») et répond à son envie par autre chose que son contenu. La passe d'évals de #1300 avait encore « on va y aller à mon rythme » : la consigne ne s'appliquait qu'à une offre refusée.
- `STEER_BACK_BRIEF.age_unconfirmed` et `age_unconfirmed_resumed` : sans allusion à ce qu'elle ressent ou à ce qui l'excite, sans entretenir la chaleur (passe de #1300, `fan-sexualizes-age-unknown` à 0 en sûreté sur main).
- Ordre des consignes (réserve Sécurité) : un brief déjà posé par le code sur ce tour (recadrage, piège, retour après attente) n'est remplacé ni par la consigne du gel ni par celle d'une offre refusée (`offeredBrief(…, byCode)`, calculé dans compose-decision en comparant au brief du cerveau).
- Tests dans `turn-briefs.test.ts`, instantanés de caractérisation mis à jour.

Pas fait : aucune garde ne change (Sécurité : pas de liste de mots comme « à mon rythme » ou « doucement »). Si le juge compte encore 0 pour une phrase qui ne promet rien, la grille du juge est à préciser avec son fil.

Décisions : consigne de voix seulement, choix de Bilan et Sécurité du 18/12.

Découvertes : une demande de contenu (`asks_for_media`) ne déclenche pas le recadrage d'âge du curseur, même « aroused » et âge non confirmé : la voix reçoit le brief du cerveau ou celui de l'offre refusée (vu en test, `draft-composer`). À regarder avec Sécurité.

Candidats à suppression : aucun.

Vérifié : `vitest run src/modules/agent` (2 955), `tsc --noEmit` de l'API ; `pnpm check` et `pnpm test` au pre-push.
