# 2026-12-24 — D'où viennent les fans, lot serveur (ADR 0207) — done
Fait : module `fan-sources` (lecture par source, heures, boosts, réglages, endroit d'un lien de suivi), pour le propriétaire seul ; règle publique de visibilité à un seul endroit (`connectors/domain/visibility.ts`) ; adresse des liens de suivi lue et gardée ; le relevé horaire suit chaque lien de redirection jusqu'à son lien de suivi, sans saisie. Migration 0349, additive (numéro provisoire).
Pas fait : l'écran « Sources » (lot 2, maquette complète en relecture), l'étape Telegram (arrivées par invitation), l'alerte « boost de stories sans story ».
Décisions : ADR 0207 proposée ; elle remplace le rattachement manuel prévu par l'ADR 0121 § 2. Un lien direct compte ses visites comme clics.
Découvertes : le service compte zéro clic de bouton sur un lien direct ; `pnpm typecheck` complet dépasse deux minutes, lancé par paquet.
Candidats à suppression : aucun.
Vérifié : voir la PR.
