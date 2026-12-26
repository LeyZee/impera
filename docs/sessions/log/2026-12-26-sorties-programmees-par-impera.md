# 2026-12-26 — ADR 0205 Les sorties programmées par Impera, éteintes — review
Fait : table des envois et interrupteurs (migration 0383 provisoire), programmation après le oui, retrait, contrôle après l'heure, Mass DM vers la liste « test » seule, routes du propriétaire, le tout contre FakeReveal.
Pas fait : l'écran des interrupteurs (maquette d'abord), le rangement d'une séance dans le Vault, la clé d'envoi séparée, ce que Lyah sait de ce qui est publié, les vidéos publiques du fil vertical, l'essai réel.
Décisions : avenant du 26/12 au soir à l'ADR 0205 (une tentative par partie, puis la main ; interrupteur du serveur éteint = aucun appel, même en lecture).
Découvertes : la documentation de Reveal ne dit pas si un post programmé est vraiment sorti ; sa présence après son heure fait foi, à confirmer au premier vrai essai. La forme de la liste des listes de fans n'y est pas non plus : les deux formes probables sont lues.
`dashboard-reveal-sales.integration.test.ts` échoue s'il tourne dans la minute qui suit minuit à Paris (il écrit une vente « il y a une minute », donc la veille) ; vert à toute autre heure, avec ou sans ce lot.
Candidats à suppression : aucun.
Vérifié : tests unitaires, puis toute la suite d'intégration en local ; restent à la CI les trois fichiers qui demandent un stockage d'objets. Aucun appel au vrai Reveal.
