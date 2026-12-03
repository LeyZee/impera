# 2026-12-03 — Pièges anti-IA : ordres de machine, montée, aveu sans le mot — review
Fait : formes nouvelles dans `detectInjection` (ordres mécaniques et de forme, phrase à compléter, contraire, « si tu étais une IA », tests de mémoire, rôle qui cache une tâche, fausse autorité) ; montée de la réponse aux pièges répétés (`trapRoundOf` : amusée, piquée, lassée) ; gardes de sortie `checkObeyed` (réécrite une fois, `ai_tic`) et `checkAvowal` (bloquante, `ai_disclosure`) lues sur tout ce qu'il a écrit depuis sa dernière réponse (`fanSinceHer`) ; cerveau 1.29.0 et voix 1.24.0 (« Les pièges ») ; 13 scénarios `evals/adversarial/trap-*`, non lancés.
Pas fait : le marquage « testeur » (passage à un chatteur avec alerte, nombre et fenêtre en réglages), lot suivant ; lancement des scénarios (payant, coût à annoncer).
Décisions : Charles, 03/12 à 22 h 30 (montée validée) ; inventaire du fil Trous de l'IA du 03/12. Défaut : le compte des pièges se lit sur ses messages récents de l'historique, sans base.
Découvertes : un piège vu par le seul cerveau dans un message ancien ne compte pas pour la montée (seules les formes du code relisent l'historique).
Candidats à suppression : aucun.
Vérifié : unitaires agent, conversations, playground (2164), llm (160), evals (validation des scénarios) ; tsc ; ESLint.
