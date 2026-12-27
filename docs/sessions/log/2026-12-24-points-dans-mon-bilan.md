# 2026-12-24 — Les points envoyés se lisent dans Moi › Mon bilan — done
Fait : le chatteur retrouve dans Moi › Mon bilan les shifts qui portent un point envoyé par le propriétaire, le plus récent ouvert, les autres dans une liste ; avant, l'écran répondait « Pas encore de bilan » alors que le propriétaire lisait « trouve ses points dans Moi › Mon bilan ». Un point relu garde le ton de sa première lecture, il ne devient plus « Rappel ferme » après une simple relecture. Route `GET /team/review/shifts`, sans migration.
Décisions : ADR 0170 § 54.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests unitaires et d'intégration (un autre chatteur, un manager et une autre créatrice ne trouvent rien), balayages des routes, écran du chatteur sur la démo en Nuit et Jour, ordinateur et téléphone ; données inventées, IA jamais appelée.
