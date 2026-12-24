# 2026-12-24 — Compter le coût IA au prix facturé

- **Fait** : un appel Grok est compté au montant que xAI dit avoir facturé (`cost_in_usd_ticks`), le catalogue ne servant plus que sans ce montant ; tarif Gemini 3.8 Flash du 01/01/2027 daté dans le catalogue (page de tarifs de Google), cache corrigé à son tarif publié.
- **Vérifié** : `pnpm check`, tests de `packages/llm` et des parties concernées de `apps/api`. Pas d'appel réel à xAI : la présence du montant dans la réponse est lue dans le SDK et la doc, pas observée.
- **Découvertes** : les scripts et la CI ne passent pas par `llm_calls`, leur dépense n'apparaît donc pas dans le CRM alors qu'elle prend le même quota ; le taux fixe `usdPerEur` s'écarte du cours d'environ 3 %.
