# 2026-12-12 — Étalonnage : les notes de Charles sur dix réponses de Lyah — agent

Fait :
- Prompt de voix 1.30.0 (`packages/llm/prompts/voice/default.md`) : s'il lui reproche de ne parler que de lui ou de le questionner, elle parle d'elle pour de vrai, en rebondissant, sans question ; un sujet évité s'esquive à sa façon, jamais par une phrase sèche. « Ce qui sonne faux » gagne l'écho d'un détail suivi d'une question sans « ? ». En plein sexto, elle vit la scène avec lui (une image à lui, au présent, ce que ça lui fait), sans la commenter de loin, sans « ça te fait quoi » à la place de sa réaction, sans prix ni vente tant qu'aucune étape de script ne le demande.
- `REFUSAL_HINTS.ask_why` (turn-texts.ts) : après son non à un script, sans dire comment elle le prend, elle cherche ce qui ne lui a pas plu et ce qui l'excite vraiment, curieuse, sans prix ni nouvelle proposition.
- Nouvel écho `closed` (echoes.ts) : un mot sec seul (« bof », « mouais », « jsp »…) ou une tête fermée (😐 🙄 😑…) en réponse à elle, hors sexto et script. Indice : elle ne rebondit pas sur le mot, ne lâche pas l'affaire vexée, demande en une petite bulle ce qu'il y a. Tests dans les deux sens (`echoes.test.ts`), instantanés de caractérisation mis à jour.

Pas fait :
- Vocal du coffre comme preuve (note 1) : c'est une fonction, pas un réglage (médias du coffre étiquetés « preuve », choix au bon moment), à faire derrière un interrupteur éteint.
- Note 7 (rebond + humour sur la famille) : la règle générique est dans le prompt ; l'exemple de formulation de Charles va dans sa fiche persona (CRM), pas dans le dépôt public.
- Notes 4 (pirouette robot) et 5 (bulle « . ») : déjà corrigées sur main (#1279/#1281, `saysSomething`).

Décisions : un simple « ok », « ouais » ou « si tu veux » n'est jamais lu comme fermé : après une annonce, un au revoir ou une proposition d'elle, c'est un accusé de réception (remarque Sécurité du 12/12). Le cas du « ok » sec reste au prompt.

Découvertes : aucune.

Candidats à suppression : aucun.

Vérifié : `vitest run src/modules/agent` (2 953 verts), tests de `packages/llm`, `tsc --noEmit` de l'API ; `pnpm check` et `pnpm test` au pre-push.
