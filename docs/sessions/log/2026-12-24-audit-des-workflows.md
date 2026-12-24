# 2026-12-24 — Audit de tous les workflows, premier lot de corrections — notifications, persona, web

Fait : les passages de main qui se perdaient. Le job `notifications.team_notices` prévient l'équipe (shift, planning, échange, congé, rapport, annonce) et l'agence (ce que la créatrice dit). Ce qu'elle ne fait plus entre dans la persona lue par Lyah sans attendre une nouvelle version. « À toi » garde les congés, dépôts, corrections, ventes signalées, échanges et rapports renvoyés jusqu'à ce qu'ils soient réglés. Les commandes de fans sont sur l'accueil de la créatrice et dans sa journée. Boutons ajoutés pour deux routes qui n'en avaient pas : « Accès Reveal retiré » et « Ce n'était pas ça ». Les noms des membres d'une ligne de « À toi » étaient cachés par une règle CSS : la ligne ne menait nulle part.
« Ajouter un membre » demande le pays avant l'heure de là-bas, l'accueil nomme « À toi », et un manager ne lit plus deux fois le même congé.
Pas fait : ce qui demande un nouvel écran (dépôt d'une vidéo commandée relié à sa commande, réglages sans champ, performance des scripts, départ à une date) attend une maquette.
Décisions : aucune ADR.
Découvertes : le texte de l'extension « Relie l'extension depuis « Ma sécurité » » nomme un écran qui n'existe plus ; à corriger avec le prochain numéro d'extension. Le rappel réglable avant un shift demande un réglage.
Candidats à suppression : aucun.
Vérifié : `pnpm check` et `pnpm test` verts ; intégration des notifications, des limites et de la persona ; parcours rejoués dans la démo inventée (propriétaire, manager, chatteurs, créatrice).
