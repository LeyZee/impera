# 2026-12-10 · Copilote : plus d'interrupteur « Brouillons »

- **Fil** : Copilote (projet Impera Studio), branche `claude/project-thread-4vr33v`.
- **Fait** : point 17 de l'audit des workflows du 06/12, accepté par Charles le 10/12. L'interrupteur « Brouillons de l'agent dans l'extension » est retiré : contrat (`CopilotSwitches` garde `fanCard`, l'état `off` du panneau disparaît), route copilote, réglages (l'ancienne clé est ignorée à la lecture, sans migration), statut `drafts_off` du Dashboard, écran Créatrices › IA (un seul interrupteur, la phrase d'en-tête dit ce que les chatteurs ont). Avenant du 10/12/2026 à l'ADR 0086 (§ 17 et 18).
- **Tests** : contrats, statut de l'agent, écran Copilote, panneau de l'extension ; intégration copilote mise à jour. Données inventées seulement.
- **Reste** : § 18, un brouillon, un endroit par rôle (le chatteur décide dans l'extension, Suivi en lecture pour lui) et la raison du prix de l'étape dans le panneau : maquette, OK de Design, puis « ok maquette brouillons » de Charles.
- **Découvertes** : aucune.
