# 2026-12-10 — Le playground lit le doute d'âge en deux niveaux — playground, fan-sim
Fait : le playground lit l'interrupteur `AGE_TWO_LEVELS` comme les brouillons (filet en deux niveaux, langue gardée). Sur un signal faible, il retire l'âge confirmé : ni sexuel (`noExplicit`), ni vente, ni script, ni relance, score de désir à 0, jamais en soin. Un second signal, dans un message postérieur à celui qui l'a ouvert, devient un doute réel : un humain répond. Confirmer son âge efface le signal faible. `pnpm fan-sim --age-two-levels` l'allume pour les fans simulés, qui passent par `createPlaygroundSession`.
Pas fait : l'alerte au propriétaire n'existe pas au playground (rien n'y est envoyé ni enregistré).
Décisions : éteint, le playground lit un seul niveau, comme la production éteinte.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests du playground et de fan-sim, `parity.test.ts`.
