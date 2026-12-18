# 2026-12-11 — Graphiques, lots B et C : une couleur par sens, une seule bulle — design
Fait : planche « couleurs de sens et survol unique » relue deux fois par le fil Design, « ok maquette graphiques » de Charles le 11/12. Lot B :
- `--nv-kind-1..4` prennent une vraie teinte par source d'argent, la même la nuit et le jour (seule la clarté change) : PPV cuivre, abonnements bleu ciel, tips rose, Mass DM indigo. « Autres » (`--nv-series-other`) devient un gris opaque.
- La part de l'agence passe en vrai bleu le jour (le marine du logo se lisait comme l'encre).
- Les alias de sens `--nv-mean-*` sont créés.
- La carte des heures (`--nv-heat`) passe à l'encre. Les courbes de l'argent (`ins-curve`, `nv-spark`) aussi, la tendance restant dans la pastille. Le `--_c` par défaut de `nv-chart` est l'encre, plus le néon.
- Lyah en violet et l'équipe en gris dans « Qui a vendu », les gros fans et la courbe des ventes. L'or `--nv-sale`/`data-2` quitte ces graphiques.
- Parts créatrice/agence par sens (verdict, Overview). Entonnoir en couleur des fans, poids des gros fans à l'encre, jours tenus/manqués à l'encre et en gris (le rose disait « part créatrice »).
- Courbe et plages du prévisionnel IA en violet de Lyah.
- ADR 0106 : avenant du 11/12. Tests de contraste : 15 d'écart au moins entre sources, et face aux statuts, au néon et à l'encre.

Lot C :
- La bulle `nv-tip` reçoit dans le design-system ses parties `__note`, `__key` et `--compact`, plus l'ombre `--nv-shadow-lift`. `tip.css` est supprimé. `nv-chart__tip` prend la même plaque.
- Sur un téléphone, une bulle ouverte au doigt sur un graphique (`data-readout`) se place au-dessus du graphique (`overPlacement`).
- Les colonnes (`Columns`) se lisent au doigt glissé de côté (`touch-action: pan-y`).
- `shell/figures/readout.ts` ajoute `readoutStep`, `readoutNext` et `useReadoutRelease` : un toucher hors du graphique ou Échap ferme la lecture.
- La courbe des ventes se lit au clavier. La courbe d'argent du propriétaire et le désir prennent Début et Fin.

Pas fait :
- Les cas de fans (`insights-view`) ne prennent plus le violet ni l'or, mais restent colorés par position (séries 1, 4, 2).
- Les parts « Par créatrice » de la paie (`PeriodPage`, `SPLIT_COLORS`) ne prennent pas encore les teintes des créatrices (`--nv-identity-N`).
- Consommation IA : les usages et les fournisseurs partagent encore `--nv-series-1..4`.
- Lot D (graphiques neufs) : maquettes à faire.

Décisions : Charles a validé la planche le 11/12. PPV reste cuivre le jour aussi : une teinte cuivre plus claire passe à 15 de l'ambre, de l'interrupteur et des autres sources, et à 3:1 sur le fond. Trois paires restent proches et ne vont jamais dans un même graphique : tips et part créatrice, tips et Lyah, Mass DM et agence.
Découvertes : l'extension (`sidepanel.css`) utilise encore `--nv-sale` et `--nv-series-1..3` par position. Le bleu ciel des abonnements, le jour, est sous 3:1 sur le blanc (2,4:1) : légende et nom dans la bulle obligatoires.
Candidats à suppression : aucun.
Vérifié :
- suite web complète : 423 fichiers, 3 712 tests ;
- design-system : 201 tests ;
- `pnpm check` vert ;
- cliquet `design:drift` abaissé (2 545).
