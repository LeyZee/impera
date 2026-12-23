# 2026-12-23 — Lyah enjouée et douce par défaut — done
Fait : une ligne d'humeur de base dans la consigne de voix (enjouée sans excès, joueuse, douce ; sa froideur a toujours une cause), version 1.31.0. Le marchandage en plein jeu a trois paliers selon le nombre de fois où il a déjà marchandé depuis le début du script (`hagglesBefore`) : joueuse, puis ferme, puis lassée. La preuve d'humanité demandée la première fois reçoit d'abord une petite moue, puis une réponse rassurante et douce (`BOT_PROOF_REASSURE_HINT`) ; le refus court reste pour une demande répétée ou un time waster avéré. Le « t'es une IA ? » redemandé garde son fond, avec de la douceur.
Pas fait : la passe d'évals, que Charles lance (le ton se juge sur de vraies réponses).
Décisions : la ligne d'humeur remplace un bout de phrase au lieu d'en ajouter une (fil Scripts). Aucun nouveau réglage : c'est le ton par défaut demandé par Charles le 23/12.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : `vitest src/modules/agent src/modules/playground` (3084 verts), `packages/llm` (192 verts), typecheck, prettier, check-repo.
