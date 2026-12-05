# 2026-12-04 — Compter les fans brûlés — done (PR brouillon)
Fait : définition validée le 27/11 codée (ADR 0186 proposée) : calcul pur dans `supervision/domain/burned-fans.ts` (fan acquis, brûlé certain, perdu en silence, revenu, attribution à qui a écrit autour, chatteur déduit du planning), lecture en base par créatrice sous RLS, `GET /v1/dashboard/agency/burned-fans`, réglage propriétaire `GET/PUT /v1/creators/:id/burned-fans-setting` (audité), carte « Fans brûlés » dans « Pour creuser » du Dashboard, section Créatrices › Compte › Fans brûlés ; glossaire.
Pas fait : sortie des time wasters et du silence voulu après insulte (états non gardés en base) ; renouvellement d'abonnement (`autoRenew` lu une fois par fan, jamais gardé) ; détail fan par fan.
Décisions : ADR 0186 proposée (numéro à confirmer par Bilan).
Découvertes : `getFanProfile` (avec `autoRenew`) n'est appelé nulle part ; le statut time waster n'est stocké nulle part, ce qui empêche tout compte rétrospectif.
Candidats à suppression : aucun.
Vérifié : pnpm check ✓ (local), tests unitaires supervision, persona, Dashboard et Créatrices ✓ ; test d'intégration écrit, non lancé ici (pas de Docker), laissé à la CI. Données de test inventées.
