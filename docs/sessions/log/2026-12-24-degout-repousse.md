# 2026-12-24 — Un dégoût nommé pour le refuser ne bloque plus

**Fait** : la garde `forbidden_term` recevait les dégoûts de la persona comme des mots interdits. Lyah ne pouvait donc pas écrire « Les insultes, tu les gardes » pour refuser des insultes. Maintenant, un dégoût qu'elle repousse dans la même phrase passe : « pas d'… », « sans … », « je déteste les … », « …, tu les gardes », « … c'est pas mon truc ». Un dégoût qu'elle reprend bloque toujours (« j'adore tes pieds », un « pas » ailleurs dans la phrase ne suffit pas). Les mots de `never_say` bloquent toujours comme des mots, même refusés, et un mot à la fois dans les deux listes reste un mot interdit. `GuardSettings.disgusts` porte la liste, lue depuis la persona.
**Pas fait** : rien.
**Décisions** : trois formes fermées par structure (banc de Sécurité sur la première tête) : son propre « non » ouvre la phrase et le dégoût suit, deux mots au plus avant la fin (second banc), sans « non » retourné (« pourquoi pas », « je déteste pas », « tu veux pas ») ; le dégoût ouvre la phrase et son refus la ferme, deux mots au plus après et jamais « pour » et autre chose ; « sans » ouvre la phrase et elle finit juste après. Un dégoût déjà lu dans une bulle n’est pas rejugé sur le message entier.
**Découvertes** : le rouge du scénario harassment sur les passes de #1358 et #1340 venait de là quand xAI refuse et que le repli écrit le mot.
**Candidats à suppression** : aucun.
**Vérifié** : guards.test.ts 113 tests ; agent + scripts 3258 tests ; tsc propre ; check-repo.
