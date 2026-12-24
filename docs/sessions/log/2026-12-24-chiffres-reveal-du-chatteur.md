# 2026-12-24 — « Son travail dans Reveal » : les chiffres d'un chatteur — terminé
Fait : lecture quotidienne de `/v1/chatter-stats` (7 et 30 jours, et la même durée avant), deux tables (0350, numéro provisoire), droits de chacun en base ; la carte dans Équipe › Membres et dans Moi › Mon bilan (sans le nombre de messages) ; le minimum pour comparer dans Réglages › Protection › Qui prévenir ; la phrase de « Mon bilan » dit les chiffres que l'agence voit. Dans « Mon bilan », les dates du bilan passent de l'en-tête à son titre, et un montant n'est plus coupé sur téléphone.
Décisions : ADR 0092, avenant du 24/12/2026 (carte « OK, et le chatteur voit les siens »).
Pas fait : l'état « l'agent écrit depuis son compte » de la maquette, qu'Impera ne peut pas détecter.
Découvertes : un message parti d'Impera passe par la session de la créatrice ; la plateforme ne le compte donc pas au chatteur (lu dans le code, pas vérifié dans le vrai Reveal).
Vérifié : tests unitaires, d'intégration sur FakeReveal, droits en base et `pnpm check` ✓.
