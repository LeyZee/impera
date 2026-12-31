# 2026-12-31 — Audit des dépendances rouge sur main (js-yaml) — review

Fait : surcharge pnpm qui monte js-yaml de 4.3.2 à 4.3.3 (avis GHSA-2xrw-5p2q-h55j, gravité haute), tirée par graphile-worker via cosmiconfig ; fichier de verrouillage régénéré.
Pas fait : rien d'autre ; la surcharge se retire quand la plage de cosmiconfig demande 4.3.3.
Décisions : 4.3.3 date du 06/12/2026, donc hors quarantaine de 14 jours.
Découvertes : exposition faible, ce chemin ne lit que la configuration du worker.
Candidats à suppression : aucun.
Vérifié : `pnpm audit --audit-level high` repasse (21 avis restants, aucun haut ni critique).
