# 2026-12-10 — Doute d'âge à deux niveaux (serveur)

- **Fait** :
  - Le filet distingue un signal faible (`minor_hint`) d'un doute réel (`minor_suspected`).
  - Les faux doutes du banc de Sécurité sont corrigés. Un nombre qui répond à une question d'heure, de compte ou de note n'est pas un âge, pas plus que le passé, un tiers, « seconde division » ou « 17 minutes away ».
  - `ageDisputed.weak` existe : deux signaux faibles font un doute réel, un signal faible ne redescend jamais d'un doute réel.
  - `ageMuted` ne coupe plus les chatteurs sur un signal faible.
  - Une alerte « Âge à vérifier » part une seule fois, sans le fan.
  - Le banc est devenu un test (`age-bench.test.ts`).
  - Tout est derrière `AGE_TWO_LEVELS=off`.
- **Pas fait** :
  - Le bandeau chatteur « Âge à vérifier » avec la raison et le guide.
  - Le bloc « Voir le contexte » à déplier sur la carte d'âge (demandé par Charles le 10/12) : il va dans la PR web suivante, captures et OK Design.
- **Décisions** :
  - L'historique importé reste à un seul niveau.
  - Un nombre dans une langue non lue reste un doute réel (ADR 0168).
  - Interrupteur éteint : comme avant, plus les faux doutes corrigés.
- **Découvertes** : `GET /v1/conversations/:id/messages/around` existe déjà (ADR 0178 § 6) et servira pour l'extrait de la carte.
- **Candidats à suppression** : aucun.
- **Vérifié** : vitest des modules agent, fans, alertes et domaine conversations ; `pnpm check`.
