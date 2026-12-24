# 2026-12-24 — Recette : graphiques du Dashboard

- **Fait** : écran de #1404 rejoué dans la démo, propriétaire (ordinateur et téléphone) et manager. Jour, Semaine, Mois, période précédente, Cumulé ou Par jour, chaque tuile qui ouvre sa courbe et chaque pli de « Pour creuser » essayés. Un défaut corrigé.
  - « Réponds à … fans » d'« À toi » oubliait ceux qu'une personne tient : le nombre était plus petit que celui du menu et des lignes par créatrice. La ligne compte maintenant comme Messages, un fan grave à part puisqu'il a sa propre ligne (`apps/web/src/inbox/model.ts`).
- **Tests** : `inbox/model.test.ts` (fans tenus par une personne, fan grave à part).
- **Pas testé** : les vraies ventes de la plateforme.
- **Découvertes** : la tuile « Ventes » retire une vente remboursée, « net, sur … ventes » et « Qui a vendu » la gardent. C'est la règle écrite du contrat, mais deux nombres se lisent sous le même mot.
