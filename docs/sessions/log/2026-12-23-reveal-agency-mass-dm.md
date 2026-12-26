# 2026-12-23 — Reveal et le champ agencyMassDmAutoDeleteEnabled — review

Fait — Le schéma de `models.get` reconnaît `agencyMassDmAutoDeleteEnabled` comme champ inutilisé (`unread`, ADR 0191, point 7). Impera ne lit ni ne modifie ce réglage. Les autres ajouts continuent de déclencher une alerte.

Vérifié — Les quatre nouveaux cas reproduisent l’alerte sur l’ancien schéma. Avec le correctif, les 251 tests ciblés passent en local, dont la synchronisation avec FakeReveal pour les deux valeurs booléennes, un changement de type et un autre champ inconnu. Le contrôle complet et l’isolation des comptes en base relèvent de la CI.

Reste — Relecture de sécurité et fusion manuelles. Aucun déploiement.
