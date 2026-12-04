# 2026-12-04 — Trois tests d'intégration qui tombaient entre minuit et 1 h à Paris — done
Fait : platform-scripts (revealSince lu sur le `since` rendu par le serveur), scheduling (jours du membre tirés d'un seul instant, `parisDay(days, at)`), creator-agenda (son « aujourd'hui » relu avant chaque test, hors de la minute qui précède minuit à Paris, `clearOfParisMidnight`). Aucun code produit ne change : la règle du jour coché (ADR 0042 § 8) et le calcul de la période sont justes, seuls les tests lisaient l'horloge à deux moments.
Pas fait : rien.
Décisions : aucune.
Découvertes : « measures her active scripts… » dure ~110 s sur 120 s de délai (une connexion TOTP par lecture : garder un cookie par rôle) ; `createApp` n'expose pas l'horloge des routes creator-tasks, contrairement à `teamClock` ou `payrollClock`.
Candidats à suppression : aucun.
Vérifié : les trois fichiers 48/48 sous Testcontainers ; échecs de la CI du 04/12 reproduits sur main avec une horloge décalée autour de minuit, puis verts après correction ; prettier, eslint et tsc sur apps/api.
