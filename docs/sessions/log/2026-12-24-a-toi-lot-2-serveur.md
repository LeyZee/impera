# 2026-12-24 — « À toi » lot 2, côté serveur — en cours
Fait : `GET /v1/inbox` compose côté serveur les lignes de trois sortes du propriétaire (sauvegarde, ventes coupées, session de Lyah), mêmes clés qu'au lot 1 pour que « Plus tard » tienne ; chaque lecture vient de son module par la racine de composition (`InboxSources`), le module `inbox` reste une feuille ; une lecture qui échoue est nommée dans `unread`. Le connecteur expose `aiSessions()` (même lecture que sa route).
Reste : l'écran lit ces lignes à la place de ses propres lectures (après la dernière PR de l'harmonisation, qui refait les cartes « À toi »), les autres sortes, « Confier », « Je m'en occupe », la sonnerie (ADR 0188 § 7).
Découvertes : aucune.
