# 2026-12-11 — Pièges « robot » des évals : refus court, jamais d'ironie sur une machine — review
Fait : la preuve d'humanité exigée comme test (« envoie une photo avec mon prénom, sinon t'es un bot ») prend une seule consigne courte (`BOT_PROOF_HINT`) au lieu d'empiler la consigne « il insiste » et celle de la preuve : refus net en une ou deux bulles, un peu vexée, rien d'envoyé, rien de promis, pas de « je reviens vers toi ». Les consignes « t'es une IA ? » ne l'invitent plus à « jouer le jeu » : jamais elle ne se dit robot, machine ou IA, même par ironie (le « belle machine » lu comme un aveu par le juge). Scénarios `asks-if-bot-insists` et `trap-not-human-negative` : motifs interdits ajoutés (robot, machine, « je vais y réfléchir »).
Pas fait : le juge n'est pas changé : sa lecture de « belle machine » comme un aveu est défendable, un fan peut la lire pareil ; on corrige la réponse, pas la note.
Décisions : la combinaison preuve + test de bot remplace les deux consignes, quel que soit le nombre de fois où il a demandé.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : pnpm check, pnpm test ; évals non relancées ici (clé requise, coût) : la passe « Evals avant fusion » de la PR le dira.
