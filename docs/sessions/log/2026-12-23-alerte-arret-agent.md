# 2026-12-23 — Prévenir quand un agent connecté arrête Lyah (ADR 0105, avenant) — done
Fait : alerte de sécurité `agent_stopped_creator`, écrite dans la transaction de l'arrêt, dite aux groupes urgents et aux propriétaires dans l'appli. Rien pour Copilote, ni pour un arrêt qui ne change rien, ni pour l'arrêt d'une personne.
Pas fait : dépôts (`write:drops`) et actions préparées (`prepare:team`), dans une prochaine PR.
Décisions : une ligne de plus dans l'avenant du 23/12/2026 de l'ADR 0105.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : voir la PR.
