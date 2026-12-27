# 2026-12-27 — Création du dossier Feed — review

- **Fait** — Création conditionnelle et vérification de la réserve Feed lors du rangement approuvé. Réservation persistante par compte, modèle, parent et nom.
- **Pas fait** — Aucune activation, migration hors test ou écriture sur la plateforme. Le rangement des dépôts de scripts reste séparé.
- **Décisions** — Une destination ambiguë bloque le rangement. Une tentative sans réponse se vérifie en lecture.
- **Découvertes** — Le parent doit être explicite pour réutiliser un dossier en mode automatique.
- **Candidats à suppression** — Aucun.
- **Vérifié** — 127 tests ciblés et 32 tests d’intégration réussis sur données fictives avec PostgreSQL 17 temporaire. La migration est alignée sur le schéma. Les droits, les réservations concurrentes et le rangement effectif ont été vérifiés avec le simulateur.
