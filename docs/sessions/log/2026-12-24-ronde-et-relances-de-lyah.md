# 2026-12-24 — Ronde et relances de Lyah — done (PR à relire)

Fait : la ronde de chaque heure retrouve les fans qui attendent encore, payeurs d'abord, sans IA (`conversation.round`) ; les relances que Lyah juge elle-même (`conversation.nudge`, prompt `brain/nudge`), toujours en brouillon à valider ; la relecture complète des conversations passe de la semaine au mois (ADR 0085, avenant). Réglages par créatrice `creators.settings.outreach`, au propriétaire seul, vides par défaut : rien ne tourne après la fusion.
Pas fait : l'écran des réglages et « Ce qu'elle a décidé » (maquette d'abord) ; le choix des listes de fans (autre fil) ; aucun essai avec un vrai modèle, donc la qualité du jugement n'est pas mesurée.
Décisions : ADR 0208 ; migration 0355 (deux types d'événements, additive).
Découvertes : la remise en marche après un Arrêt et l'ouverture de ses heures (`setAgentMode`, `conversation.reopen`) répondent encore à l'attente la plus longue d'abord, sans regarder les payeurs. Une promesse faite par un chatteur dont la date est passée n'est suivie par rien d'autre que le jugement de Lyah. Rien n'empêche d'approuver une relance dans l'heure qui sépare le début des heures calmes et le passage de la ronde.
Candidats à suppression : aucun.
