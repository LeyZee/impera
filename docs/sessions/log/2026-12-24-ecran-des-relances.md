# 2026-12-24 — Écran « Relances » de Lyah — done (PR à relire)

Fait : Créatrices › Lyah › Relances, selon la maquette validée par Charles : ce qu'elle a décidé aujourd'hui et pourquoi, quand elle écrit la première, la ronde des fans qui attendent ; un seul « Enregistrer », aucun nombre proposé. Côté serveur, la lecture de ses décisions du jour (`GET /v1/creators/:creatorId/nudges/today`, propriétaire seul). Tout reste éteint tant que le propriétaire n'enregistre rien.
Pas fait : la phrase « Seulement les fans que tu lui confies » et son lien vers « Avec qui elle parle », à ajouter quand le choix des listes de fans est fusionné ; elle serait fausse avant. Le coût affiché par jour est une estimation, à mesurer.
Décisions : ADR 0208 (conséquence sur l'écran mise à jour). La relance courte de la persona reste dans la même rubrique, sous les nouvelles cartes ; elle s'efface, côté serveur et à l'écran, tant que Lyah choisit le moment (sinon un fan recevait les deux).
Découvertes : les « Petits rappels » de la persona (`follow_ups.nudges`) ne sont lus par aucun code, leur pli quitte l’écran, leurs valeurs restent ; éteindre la ronde efface ses deux nombres (la règle vaut `null`), alors qu'éteindre les relances garde les siens.
Candidats à suppression : aucun.
