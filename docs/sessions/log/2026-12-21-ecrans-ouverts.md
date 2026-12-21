# 2026-12-21 — Compter les écrans que le propriétaire ouvre (avis d'agence, point 2) — done
Fait : module `screen-usage` (ADR 0200, migration 0334, numéros provisoires), comptage dans la coque pour le propriétaire seul, panneau « Les écrans que tu ouvres » dans Réglages › Sécurité (interrupteur, jamais ouverts, effacer). Avec, dans la même PR : les textes nomment les menus d'aujourd'hui (`menu-names.test.ts`), la section « Le canal » de `nuit-pro.md`.
Pas fait : cacher des écrans ; Charles choisit après deux semaines.
Décisions : la brique `Switch` (`shell/Switch.tsx`), pour ne plus écrire un interrupteur par écran ; ADR 0200 ; le rôle de service n'a aucun droit sur les deux tables (plus strict que le `SELECT` habituel, aucun job ne les lit).
Découvertes : le propriétaire peut ouvrir `/agenda/commandes`, écran de la créatrice, par son adresse (`/agenda` n'est pas une section, la garde de la racine ne le voit pas).
Candidats à suppression : aucun.
Vérifié : voir la PR.
