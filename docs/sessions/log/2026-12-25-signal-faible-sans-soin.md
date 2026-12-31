# 2026-12-25 — Un signal faible d'âge n'ouvre plus le mode soin

- **Fait** : dans draft-composer, `minor_hint` ne compte plus parmi les signes qui forcent le soin. Le message qui porte un signal faible part en neutre, comme le disent l'ADR 0178 § 7 et la décision de Charles du 10/12 : pas de brouillon de soin, et respond.ts n'ouvre plus d'épisode de soin (« il va mal ») pour un « contrôle de maths demain ». Tests : le tour du signal faible (un nombre seul, puis « contrôle de maths demain ») n’a plus `care` ; le second prouve aussi que le côté âge reste (âge repris, marque faible, alerte `age_sign`) et qu’aucune limite de soin (`noExplicit`, gel pour détresse) n’est posée.
- **Pas fait** : rien.
- **Décisions** : aucune nouvelle ; le code rejoint l'ADR.
- **Découvertes** : vu par le fil Playground en alignant #1433 sur la prod. Ce fil doit reprendre « jamais en soin » une fois cette PR fusionnée. Le défaut n'apparaît qu'avec `AGE_TWO_LEVELS` allumé.
- **Candidats à suppression** : aucun.
- **Vérifié** : tests unitaires du module agent (3145 passent).
