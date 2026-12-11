# 2026-12-11 — Lyah › Aperçu : l'écran — web
Fait : onglet « Aperçu » en tête de Lyah (propriétaire seul ; `/lyah` y ouvre le propriétaire, le manager garde le Playground). Écran `apps/web/src/lyah/overview/` : visage de Lyah et verdict du serveur, choix de période (cette nuit, 7, 30 nuits), qui répond maintenant (personne en ambre, lien vers À répondre), cinq voyants (gris tant que non mesurés, mini-courbe sur Vend et Rentable), nuits en colonnes (coût IA hachuré violet au pied, reste des ventes en encre, point ambre sous une nuit coupée par le plafond, bulle au survol, flèches/Début/Fin), causes de passage de main, Lyah face aux chatteurs, une ligne par créatrice, santé technique 24 h repliée. Tests de vue et d'écran ; onglets et redirections mis à jour.
Pas fait : jetons de sens et Readout du fil Graphiques (bascule par eux à leur sortie) ; teinte de créatrice dans l'avatar (le contrat ne la porte pas) ; pastille « qui répond » dans les conversations et À répondre.
Décisions : `--nv-agent` pour Lyah, `--nv-data-1` pour les ventes (fil Graphiques, 11/12). Le coût est empilé au pied de la colonne des ventes, la colonne totale reste la vente.
Découvertes : la bulle `useFloatingTip` vit encore dans `screens/dashboard/parts.tsx` (#1217 la déplace).
Candidats à suppression : aucun.
Vérifié : voir la PR.
