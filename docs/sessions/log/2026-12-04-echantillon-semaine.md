# 2026-12-04 — Équipe : l'échantillon de la semaine (EQ-29) — review
Fait : contrat `weekly-sample` ; réglage du tirage saisi par le propriétaire, absent = rien de tiré (réserve de Sécurité, règle 8 bis) ; migration 0312 (numéro provisoire) avec FORCE RLS, ajout seul, droits par colonne ; file à valider du propriétaire (retirer, remettre, raison qu'il est seul à lire, valider), carte « Mon bilan » du chatteur, expiration du non validé à l'arrivée du suivant ; amendement ADR 0170 § 33, glossaire.
Pas fait : le champ du réglage dans Réglages (avec le lecteur, maquette avant) ; le lecteur du module `agent` (tirage et lecture des conversations) et le job planifié : le port reste vide, aucun échantillon n'est créé avant ; captures du vrai code.
Décisions : Charles 04/12 (méthode § 10.18, « ok maquette échantillon », expiration acceptée). Défaut : le tirage est par chatteur et par créatrice. Le message du premier commit de la branche cite les nombres de la méthode ; l'historique n'est pas réécrit (signalé à Sécurité).
Découvertes : les extraits du bilan (`remarkExcerpts`) ne sont pas branchés non plus, comme pour les cartes de faute.
Candidats à suppression : aucun.
Vérifié : pnpm check ; unitaires ; intégration RLS et store.
