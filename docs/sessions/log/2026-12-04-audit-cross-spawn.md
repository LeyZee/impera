# 2026-12-04 — Audit des dépendances : seconde alerte cross-spawn — review
Fait : `GHSA-m6qr-m48x-3xhh` (cross-spawn < 7.1.0, publiée le 04/12 à 00:14 UTC) ajoutée aux alertes ignorées de `pnpm-workspace.yaml`, avec sa raison : même portée (Windows seulement, aucun transport stdio) et même correctif (7.1.0, en quarantaine jusqu'au 12/12) que `GHSA-ghv9-86vm-4v8m`. Elle faisait échouer « Dependency audit » sur toutes les PR.
Pas fait : passage à cross-spawn 7.1.x (le 12/12, les deux lignes partent ensemble).
Décisions : aucune.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : pnpm audit --audit-level high ; pnpm check.
