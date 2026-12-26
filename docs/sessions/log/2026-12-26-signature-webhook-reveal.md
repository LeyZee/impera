# 2026-12-26 — Réception instantanée au format de la doc du bot — review
Fait : la création d'un webhook Reveal se lit dans sa forme actuelle (`{ endpoint: { id }, secret }`) et ses annonces se vérifient au format Standard Webhooks ; la première forme documentée reste lue. FakeReveal suit la documentation du 26/12.
Pas fait : la lecture et l'envoi des messages par la clé (ADR 0213 §§ 7 à 9), dans une PR suivante.
Décisions : avenant du 26/12 à l'ADR 0050.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : contre FakeReveal et Postgres de test ; rien essayé sur le vrai Reveal.
