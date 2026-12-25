# 2026-12-25 — Fan bloqué et dernier passage : plus de relance inutile — review
Fait : le CRM garde, pour chaque fan, s'il est bloqué dans Reveal et son dernier passage (`fan_platform_presence`, migration 0378). Rien n'est écrit à un fan bloqué ; une relance attend qu'il soit repassé. Messages, la fiche et la liste des fans le montrent.
Pas fait : « a lu son message » (`memberLastReadAt`), rarement rempli par Reveal. Les relances jugées (`conversation.nudge`, PR à part) devront lire la même règle (`awaitsReturn`).
Décisions : ADR 0018, avenant « présence » (Charles, 25/12/2026).
Découvertes : rien.
Candidats à suppression : rien.
Vérifié : voir la PR.
