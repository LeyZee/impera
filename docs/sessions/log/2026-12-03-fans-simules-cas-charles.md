# 03/12/2026 · Fans simulés : les cas demandés par Charles

- **Fiche** : EVAL-01 (fans simulés).
- **Fait** : nouveau fan `luc.yaml` (les petits cas chiants) ; demande de cam privée au jour 5 de Thierry ; une séance peut porter un média envoyé par le fan (`sends`, décrit comme le ferait le modèle de vision, inventé) ; `pnpm fan-sim --agency-style-from-crm` lit le style de base actif dans le CRM, en lecture seule, comme la boîte de réception.
- **Tests** : `fan-sim.test.ts`, 16 tests, dont le média du fan joint à son premier message de la séance.
- **Découvertes** : `pnpm evals` ne charge pas non plus le style de base de l'agence ; ses notes sous-mesurent donc la voix réelle.
