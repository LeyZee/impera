# 2026-12-25 — ADR 0177 § 1 Branchement du compte X — review
Fait : application X de l'agence, consentement officiel (OAuth 2.0, PKCE), jetons scellés, renouvellement à un seul passage, débranchement qui révoque chez X, rotation des clés. Routes `/v1/settings/x`, propriétaire seul. Migration additive, numéro provisoire (à reprendre de main + 1 au tour de fusion).
Pas fait : la page `/retour-x` et la carte dans Réglages (maquette d'abord), la table des posts, le plafond de dépense, la source de l'écran Publications, l'essai réel. L'accès (`access`) n'est appelé par rien.
Décisions : aucune nouvelle ; l'ADR 0177 dit déjà qui branche et quels droits.
Rôle de service : plafond de `connectors` relevé de 10 (52 à 62), parce que les trois tables de X sont fermées au rôle applicatif comme celles d'Instagram ; à relire par Sécurité.
Découvertes : `drizzle-kit generate` numérote d'après le nombre d'entrées du journal (0287) et écrase un ancien instantané ; il faut renommer à la main.
Candidats à suppression : aucun.
Vérifié : lint et types ✓, branchement X et Instagram sur une vraie base ✓ (17 tests), droits des tables ✓ (11 tests), dérive du schéma ✓. Les formes de X viennent de sa documentation ; la durée des jetons et leur remplacement restent à confirmer au premier vrai branchement.
