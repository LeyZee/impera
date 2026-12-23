# 2026-12-23 — Audit des dépendances rouge sur toutes les PR — done
Fait : trois alertes hautes publiées le 23/12 rendaient « Dependency audit » rouge partout. better-auth monte de 1.7.7 à 1.7.16 (avec @better-auth/passkey et @better-auth/core en 1.7.16, better-call 1.4.5), toutes publiées le 03/11, hors quarantaine. Les deux alertes domutils sont ignorées dans `auditConfig.ignoreGhsas`, avec leur raison.
Pas fait : domutils, dont le correctif est dans une version majeure que htmlparser2 10 (via wxt > linkedom) refuse ; outil de build de l'extension seulement.
Décisions : aucune ADR. auth.ts importe le type de l'adaptateur de @better-auth/core pour que TypeScript nomme le type de createAuth.
Découvertes : les tests d'intégration ne démarrent pas en local sur ce poste (erreur de vite au démarrage) ; la CI les passe.
Candidats à suppression : aucun.
Vérifié : typecheck api ✓, pnpm test api ✓ (6607), pnpm audit --audit-level high ✓, prettier ✓.
