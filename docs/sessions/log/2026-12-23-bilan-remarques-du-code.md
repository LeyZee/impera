# 2026-12-23 — « Mon bilan » : les remarques que le code voit — in_progress
Fait : « Mon bilan » d'un shift a une source, sans IA (EQ-30 lot 5, ADR 0170 §§ 49 à 52). Le code trouve deux fautes et les ventes réussies dans les messages attribués à un chatteur ; le propriétaire décide chacune ; le chatteur ne lit que celles envoyées. Table `chatter_remarks`, quatre routes du propriétaire, parcours complet joué par HTTP.
Pas fait : les écrans du propriétaire (relier les noms, décider, saisir une faute) sont une PR à part : maquette validée par Charles le 23/12, code après la refonte de Rapports et de Comptes Reveal (#1350). Tant qu'aucun nom n'est relié, rien n'est attribué. Délais et omissions attendent leurs réglages ; la lecture des conversations par l'IA attend un accord chiffré.
Décisions : calcul à la lecture plutôt qu'une tâche de fond, donc aucun rôle de service.
Découvertes : `/v1/team/sender-labels` existe sans aucun écran.
Vérifié : voir la PR.
