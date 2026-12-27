# 2026-12-27 — Attribution des envois aux scripts — review

- **Fait** — Le connecteur peut transmettre le script de l’étape approuvée avec le message. Le simulateur vérifie le modèle.
- **Pas fait** — Aucun envoi réel, changement de configuration déployée ou rattrapage des ventes antérieures.
- **Décisions** — Option distincte éteinte par défaut. Les envois libres et la comptabilité restent inchangés.
- **Découvertes** — Un changement de réglage entre deux tentatives impose de distinguer les deux empreintes.
- **Candidats à suppression** — Aucun.
- **Vérifié** — 110 tests ciblés sur données fictives et ESLint. Le contrôle TypeScript complet attend la dépendance de navigateur. Les statistiques réelles restent à observer.
