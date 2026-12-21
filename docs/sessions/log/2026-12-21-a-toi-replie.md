# 2026-12-21 — « À toi » se lit d'un coup d'œil (avis d'agence, point 5) — done
Fait : la liste « À toi » du Dashboard montre ses 3 premières lignes (toutes les urgentes s'il y en a plus), puis « Voir les N autres » ; le ménage administratif non urgent passe dans un bloc « Administratif » replié. `inboxFold` et `isChore` dans `apps/web/src/inbox/model.ts`, avenant à l'ADR 0188.
Pas fait : les points 1, 2, 3, 4 et 6 de l'avis viennent dans leurs propres PR.
Décisions : avenant du 21/12 à l'ADR 0188 (rien n'est retiré, seulement replié ; l'urgent ne se replie jamais).
Découvertes : aucune.
Candidats à suppression : aucun.
Relecture Design du 21/12 : une seule ligne en trop reste montrée ; une sauvegarde qui échoue et des ventes absentes du chiffre restent dans la liste ; un repli qui cache une ligne « Aujourd'hui » porte son point ambre ; « Administratif » prend la brique `nv-disclosure`.
Vérifié : pnpm check, tests de apps/web/src/inbox, captures Nuit et Jour, PC et téléphone.
