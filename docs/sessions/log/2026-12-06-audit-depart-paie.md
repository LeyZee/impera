# 2026-12-06 — Audit métier : accès Reveal d'un membre parti, préalable de la paie — review
Fait : point 12, job horaire `team.check_departures` et notification « Important » aux propriétaires (`departure_reveal_open`, une fois par départ, migration 0316 au numéro provisoire), ADR 0166 § 8, glossaire, plafond du rôle de service de `team` à 5 ; point 9, phrase en haut de Paie › Quinzaine pour le propriétaire tant qu'un compte d'une plateforme relevée est payé sur les rapports, avec le jour où la vérification de fiabilité devient possible (`reliabilityCheckFrom`, `firstLineAt` ajouté à l'état du flux de ventes) et le lien vers Réglages › Plateformes.
Retouches du 10/12 : ligne « À faire » tant que la coche « Accès Reveal retiré » manque (Sécurité, Bilan) ; note de Paie en deux états, en attente sous le résumé sans bouton, possible en haut en ambre avec le bouton (Design).
Pas fait : allumer le PPV après le shift (#1118), qui demande la saisie des fenêtres par Charles.
Décisions : constats d'audit corrigés sans redemander (Charles, 06/12). « Important », pas « Urgent » : la notification ne sonne pas la nuit.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : pnpm check ; pnpm test ; intégration du job et des départs ; ordre des migrations.
