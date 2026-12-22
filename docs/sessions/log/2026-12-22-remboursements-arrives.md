# 2026-12-22 — Remboursements arrivés sur la période : le calcul — done
Fait : la réponse du Dashboard de l'agence porte les remboursements par leur jour d'arrivée (`refundsArrived`), avec la date de vente et les deux parts reprises. Avenant à l'ADR 0092. Commentaire de `unread` précisé (remarque Sécurité sur la PR de la synchro).
Pas fait : l'écran, dans « Pour creuser › Les remboursements », après la refonte « Le canal » du Dashboard. `refundList` part avec lui.
Décisions : maquette validée par Charles le 22/12/2026 ; affichage seul, paie inchangée.
Découvertes : la ligne d'un remboursement hors registre porte bien ses parts, la phrase de l'écran peut donc les compter.
Candidats à suppression : `refundListOf` et `refundList`, quand l'écran lira `refundsArrived`.
