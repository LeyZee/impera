# 2026-12-25 — « Ton moment » et « Tout de suite » (ADR 0042 § 7, avenant)

**Quoi** : tout ce qui peut attendre chez la créatrice sonne une fois, à son heure ; seul ce qui arriverait trop tard sonne tout de suite (payé, déplacé, annulé, pour ce soir, rappel avant un rendez-vous, qu'elle règle elle-même) ; rien ne sonne pendant une absence ; sa page Notifications suit.

**Preuves** : tests du domaine, des tâches et des routes (Postgres), de l'écran ; écrans relus à 360, 390 et 1 440 px, Nuit et Jour, sur des données inventées.

**À relire par Sécurité** : la porte admin de `notifications` lit en plus ce qui attend une créatrice (des nombres), le prix d'une commande payée pour en tirer sa part, et les rendez-vous annulés ; quatre motifs de plus ; `startsAt` dans l'événement d'une commande en pause.

**Reste** : au retour d'une absence de plusieurs jours, son matin ne raconte que la veille. Les réponses aux stories dans son matin. Rien n'a été essayé sur un vrai iPhone.

**Découvertes** : aucune.
