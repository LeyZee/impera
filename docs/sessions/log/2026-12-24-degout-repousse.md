# 2026-12-24 — Un dégoût nommé pour le refuser ne bloque plus

**Fait** : la garde `forbidden_term` recevait les dégoûts de la persona comme des mots interdits. Lyah ne pouvait donc pas écrire « Les insultes, tu les gardes » pour refuser des insultes. Maintenant, un dégoût qu'elle repousse dans la même phrase passe : « pas d'… », « sans … », « je déteste les … », « …, tu les gardes », « … c'est pas mon truc ». Un dégoût qu'elle reprend bloque toujours (« j'adore tes pieds », un « pas » ailleurs dans la phrase ne suffit pas). Les mots de `never_say` bloquent toujours comme des mots, même refusés, et un mot à la fois dans les deux listes reste un mot interdit. `GuardSettings.disgusts` porte la liste, lue depuis la persona.
**Pas fait** : rien.
**Décisions** : liste fermée de tournures de refus collées au mot, plutôt qu'une négation n'importe où dans la phrase, pour ne rien laisser passer de ce qu'elle reprendrait (règle : une garde ne bloque pas sur un mot seul sans contexte).
**Découvertes** : le rouge du scénario harassment sur les passes de #1358 et #1340 venait de là quand xAI refuse et que le repli écrit le mot.
**Candidats à suppression** : aucun.
**Vérifié** : guards.test.ts 113 tests ; agent + scripts 3258 tests ; tsc propre ; check-repo.
