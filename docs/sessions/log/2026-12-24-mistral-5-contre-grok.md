# 2026-12-24 — Comparer Mistral 5 à Grok à l'aveugle — evals, llm
Fait : `mistral-5-flash` et `mistral-5-nano` au catalogue, dans aucun rôle ; aucune température envoyée à un modèle qui règle la sienne (`ownTemperature`) ; `pnpm blind-pairs --model-before --model-after --situations`, qui dit aussi le temps, le coût et les refus de chaque modèle ; choix de l’essai au lancement de `blind-pairs.yml`, dont la page ne sort que chiffrée (age), le dépôt étant public.
Pas fait : rien de payant lancé. Grok répond après la remise à zéro de son quota.
Décisions : accord de Charles (carte du 24/12, 1 € au plus) : 0,30 € pour Flash contre Nano, 0,70 € pour Grok contre le meilleur. Aucun rôle ne change de modèle, donc aucune ADR.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : `pnpm check`, tests de `packages/llm` et des scripts d'évals.
