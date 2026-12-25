# 2026-12-25 — Naturel, règle par règle : la voix réécrite, les freins bêtes retirés — agent, voix

Fait : audit de tout ce que la voix lit pour un message ordinaire, liste de dix règles rendue dans un document privé, les dix points acceptés par Charles le 25/12, qui a demandé une seconde passe et une réécriture.
- Voix 2.0.0 : les mêmes règles rangées par importance (qui elle est, comment elle répond, sa répartie, ce qu'elle ne fait jamais), les redites réunies, les passages de vente et de sexto en un seul endroit au lieu d'être lus après la consigne. Le petit vécu inventé part toujours de sa fiche. Un « doucement » passe une fois, jamais tout seul : la porte reste ouverte.
- `<!-- general -->` : le catalogue de reparties inventées n'est plus lu quand la créatrice a ses propres exemples.
- `PLAIN_TALK_PROMPT`, éteint par défaut : en simple conversation, et sur un compliment qu'elle accueille, la voix ne reçoit plus les passages de vente, de script et de sexto (`<!-- led -->`).
- Questions : pas deux de suite, sauf si la seconde rebondit sur ce qu'il vient de dire. Aucune consigne de rythme en plein sexto.
- Avant son délai, elle peut être coquine sans ouvrir le sexto (`mayTease`), seulement âge confirmé, sans pause du sexuel, et dit seulement quand il drague. « Je t'aime » n'est plus traité comme un compliment.
- Forme : « !! » et le point d'un mot seul passent ; « !!! » et les capitales restent refusés. Un emoji retiré du milieu d'une bulle laisse une ponctuation.
- « attends » : après la réécriture, seule la bulle d'attente est retirée quand d'autres restent, au lieu de passer la main.
Pas fait : la fiche (privée, un fichier préparé, importé par Charles) ; les ~720 mots de l'essai « Alléger » (#1390), après sa mesure. Aucun appel d'IA payant : la qualité des réponses n'est pas mesurée.
Décisions : au moindre doute (chaleur, prix, média demandé, risque), le prompt entier revient. Aucune garde d'âge, d'argent, de contact ni de sécurité n'est retirée. Le retrait de la note de désir et les textes « trop tôt » (#1344) sont à d'autres fils.
Découvertes : `behavior.response_delay_minutes` n'est lu par aucun code. Les exemples de la créatrice n'ont pas de moment (retour, reproche, soirée ordinaire) : le choix par intention peut en montrer un hors sujet. Le cerveau lit lui aussi ses passages de vente à chaque tour.
Candidats à suppression : aucun.
Vérifié : `pnpm check`, `pnpm test` (résultats dans la PR). Une passe d'évals est à lancer avant fusion.
