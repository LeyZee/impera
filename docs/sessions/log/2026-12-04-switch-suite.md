# 2026-12-04 — Le switch, suite de la relecture — agent
Fait : trois suites de la relecture Sécurité de #1139. 1) Un cran ne monte que sur une réponse chaude de lui (`warmAnswerOf`) ; un « ok » ou un « lol » neutre la laisse à son cran. 2) Le jour où il l'a suivie dans le switch, un message banal de lui ne ferme plus le curseur (`triedToday` ne vaut plus que pour l'esquive ; `done` arrête les nouveaux crans) : plus de consigne « elle n'ouvre pas » ni de garde d'accueil en plein sexto. 3) Espacement choisi par Charles (carte du 04/12) : esquives de suite comptées sur `fan_availability.opening.dodges`, pause réglée par `strategies.sexualization.dodges_before_pause` et `pause_days_after_dodges` (persona, éditeur Stratégies › Sexualisation), absents = chaque jour ; la pause s'arrête s'il y va lui-même.
Pas fait : rien.
Décisions : les deux nombres sont des réglages de la persona, sans valeur par défaut dans le code (CLAUDE.md 8 bis).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests du module agent, du playground, de l'éditeur de persona ; check complet au pre-push.
