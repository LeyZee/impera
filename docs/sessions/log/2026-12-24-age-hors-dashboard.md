# 2026-12-24 — L'âge d'un fan quitte le Dashboard — done
Fait : plus rien sur l'âge d'un fan sur le Dashboard, dans « À toi » ni sur l'Aperçu d'une créatrice (Charles, 24/12) ; la décision (« Vérifier », « Réactiver », « Bloquer et signaler ») se prend sur sa conversation ; filtre « Âge à vérifier » dans les fans d'une créatrice ; un simple soupçon ne prévient plus personne, un doute réel prévient une fois (propriétaire, managers, chatteur en poste) sans rappel ; un fan arrêté par son âge ne compte plus parmi ceux qui attendent une réponse.
Pas fait : l'enquête de Lyah (questions naturelles sur un signe flou), qui touche ses consignes : fil Agent. `AGE_TWO_LEVELS` reste éteint tant que Charles ne l'allume pas.
Décisions : avenant du 24/12/2026 à l'ADR 0178, § 8.
Découvertes : la composition serveur de « À toi » (lot 2) devra aussi laisser de côté les lignes `minor`.
Candidats à suppression : aucun.
Vérifié : pnpm check, tests unitaires, intégration `fan-list` et `router-reads` ; parcours complet joué sur une démo inventée, réactivation comprise.
