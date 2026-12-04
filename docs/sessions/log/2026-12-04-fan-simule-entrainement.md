# 2026-12-04 — EVAL-01 Fans simulés, le mode entraînement des chatteurs — in_progress
Fait : `pnpm fan-sim --human` : un chatteur en formation écrit à la place de la créatrice de démo (`fan-sim/human.ts`, commandes `/media`, `/gratuit`, `/fin`, `/aide`, une relance proposée par silence), le fan simulé répond ; le run s'arrête sur `/fin` (`isOver`) ; `compte-rendu.md` (`debriefOf`) donne ce que le fan testait, ses pensées message par message, la note du juge du plus faible au plus fort et ses fautes. Pas de modèle de voix ni de clé xAI dans ce mode. Tests : `fan-sim.test.ts`, 21 tests.
Pas fait : aucune séance lancée (pas de dépense) ; pas d'écran dans le CRM (nouvel écran, à décider par Charles).
Découvertes : aucune.
