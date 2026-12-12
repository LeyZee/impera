# 2026-12-11 — Vente active de Lyah, lot 2 : score dans la trace, fiche d'abord (ADR 0196, avenant) — in progress
Fait : le score de moment (vente active allumée seulement) va dans la trace du copilote (`saleMoment.score`, contrat optionnel, extension relevée) et dans le banc des fans simulés : le journal écrit « porte ouverte » ou « porte fermée : codes (moment N/100) », et les mesures `agent.gate` comptent les lectures, les ouvertures, chaque condition manquante et le score maximal par jour. Le playground rend `saleGate` à chaque message. Allumée, les lignes de première vente passent en tête de `kyc_collect` (`firstSaleLinesFirst`).
Reste : pont du switch vers le teaser ; critère d'éval dans les deux sens (une persona d'éval avec la vente active allumée, valeurs inventées) ; entonnoir sur une série de fans simulés (payant, accord de Charles).
Découvertes : aucune.
Vérifié : tests unitaires agent (copilot-trace, kyc, persona-file), playground (session), fan-sim.
