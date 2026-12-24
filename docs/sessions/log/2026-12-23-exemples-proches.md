# 2026-12-23 — Les exemples de sa voix les plus proches de son message d'abord

**Fait** : dans l'intent lu par le cerveau, `pickExamplePairs` met d'abord les échanges dont le côté fan partage des mots avec son message (mots de quatre lettres ou plus, coupés à cinq, mots vides écartés), puis la rotation par tour comme avant. Sans mot commun, ou sans message, rien ne change. Aucun appel d'IA.
**Pas fait** : le champ « moment » sur un exemple, proposé par le fil Entraînement oral : le classement par mots suffit tant que la banque reste par intent.
**Décisions** : Charles, 23/12 : « pour telle situation, elle répond comme ça » ; la banque élargie (environ 26 exemples par intent ordinaire) n'en montre que 8.
**Découvertes** : aucune.
**Candidats à suppression** : aucun.
**Vérifié** : `vitest` agent, playground, conversations : 3294 passés.
