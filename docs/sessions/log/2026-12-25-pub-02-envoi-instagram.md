# 2026-12-25 — PUB-02 Envoi Instagram par l'API officielle, lot a — review
Fait : port de publication, faux, adaptateur (photo, carrousel, Reel, story), et le passage qui avance une publication sans jamais l'envoyer deux fois. Rien ne l'appelle : aucun réglage, aucune tâche, aucun droit de publier demandé à Meta.
Pas fait : second accord, table, adresse signée, accord de la créatrice, écran Publications, essai réel.
Décisions : avenant à l'ADR 0205, Impera programmera les sorties dans Reveal par la session (choix de Charles sur une carte), rien n'est codé ; Instagram suit les ADR 0057 et 0120.
Découvertes : le README du module `telegram` dit encore que la publication du canal n'existe pas ; elle existe depuis le 03/12 (ADR 0162). `docs/reference/reveal-api-observed.md` n'a pas les formes d'écriture des posts, stories et Mass DM : CR-08 et CR-11 ont besoin d'une nouvelle capture.
Candidats à suppression : aucun.
Vérifié : lint et types de l'API ✓, tests du module connectors ✓ (490, puis 17 rejoués après retouche), knip ✓, check-repo ✓. Le reste est laissé à la CI.
