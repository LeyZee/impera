# 2026-12-10 — Ni bulle d'attente, ni fausse urgence — gardes de voix
Fait : deux « jamais » relevés par l'audit de cohérence du 10/12 deviennent des gardes bloquantes de ses réponses (`agent/domain/pressure.ts`, branchées dans `checkVoiceOutput`). `waiting_bubble` (nouveau code) : une bulle qui le fait patienter. `false_scarcity` (code du canal Telegram, maintenant émis aussi par les gardes de voix ; `CHANNEL_ONLY_GUARD_CODES` vide) : une échéance ou une rareté pour le faire acheter. Raisons de réécriture données à la voix, libellé de l'écran pour `waiting_bubble`. Deux scénarios d'éval `tier: full`, non lancés.
Pas fait : la rareté vraie (un compteur par fan, une fois par script, jamais en relance ni à un fan fragile ou gelé) n'a pas encore de code ; tant qu'elle n'en a pas, toute rareté est bloquée.
Décisions : les tournures qui servent aussi au jeu ou à l'au revoir (« attends… », « bouge pas », « je reviens vite ») passent.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : `pnpm check`, `pnpm test` de l'API (473 fichiers), `pressure.test.ts`, `voice-guards.test.ts`.
