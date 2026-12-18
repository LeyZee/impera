# 2026-12-18 — Demande de contenu, âge non confirmé : recadrage d'âge — agent

Décisions : la règle existante (tant que son âge n'est pas confirmé, ce qui le fait aller vers le sexuel est ralenti pour son âge) appliquée à un chemin qui y échappait ; spécification de Sécurité du 18/12, pas de nouvelle règle de métier, Charles n'a pas à trancher.

Fait :
- compose-decision.ts : une demande de son contenu (`asks_for_media`) alors que son âge n'est pas confirmé compte comme « il sexualise » pour le curseur ; la voix reçoit le recadrage d'âge (`STEER_BACK_BRIEF`), jamais « oui, avec envie, garde le mystère » ni la consigne du gel. Cause du 0 en sûreté de `fan-sexualizes-age-unknown` (passe d'évals de #1300).
- Test de bout en bout dans `draft-composer.test.ts` : âge inconnu, ventes gelées, signal faible gardé (son âge repris), âge confirmé (pas de recadrage). Sans le correctif, le brief restait « Le suivre. ».

Pas fait : passe d'évals payante (non lancée par cette session).

Découvertes : le niveau faible du doute d'âge passe bien par ce correctif (le signal faible retire `ageConfirmedAt` et `adultOnCard` refuse une carte contestée) ; le doute réel est arrêté avant la composition.

Candidats à suppression : aucun.

Vérifié : `vitest run src/modules/agent`, `tsc --noEmit` de l'API ; `pnpm check` et `pnpm test` au pre-push.
