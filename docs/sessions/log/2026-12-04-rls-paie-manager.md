# 2026-12-04 — Politiques de lecture de la paie bornées à la portée d'un manager — sécurité
Fait : migration 0311 (numéro donné par Bilan, selon l'ordre de fusion). Les politiques `member_read` des dossiers, régimes, documents (et leurs contrôles et effacements), acceptations de contrats et factures ne donnent plus tout à la portée `agency` : le propriétaire lit tout, un manager actif les lignes d'un membre à sa portée qui n'est pas manager (mêmes bornes que `payInReach`), un membre les siennes. Lignes, événements et PDF des factures suivent par leur facture. Test en SQL direct sous les politiques (invoices-rls) : un manager lit les lignes des chatteurs de sa créatrice et les siennes, jamais celles d'un collègue manager ni d'un chatteur d'une autre créatrice ; un manager d'une autre créatrice ne lit aucune facture.
Pas fait : rien de ce qui était demandé.
Décisions : FORCE ROW LEVEL SECURITY était déjà posé sur ces tables (0041) ; la migration ne change que des politiques de lecture, aucune donnée.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : voir la PR.
