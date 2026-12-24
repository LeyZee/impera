# 2026-12-24 : « Prochain virement » dans Paie

Chantier 7 de l'avis Reveal, « OK maquette » de Charles le 24/12.

Fait :

- Règle publique des virements de Reveal et calcul pur (`connectors/domain/next-payout.ts`), route `GET /v1/settings/sales-feeds/:platform/next-payout` réservée au propriétaire, demandes de remboursement relues chez Reveal au plus toutes les dix minutes.
- Carte repliée sous « À verser » : le montant, ce qui a été retiré et pourquoi, le suivant ou le minimum, ce qu'Impera ne voit pas.
- `Fold` accepte une phrase sous son titre (`note`) ; `agencyTransferVat` passe dans les contrats, à côté de son taux ; `FakeReveal` gagne `askRefund`.
- ADR 0204.

Reste : comparer l'estimation au premier vrai virement affiché par Reveal.

Découvertes : aucune.
