# 2026-12-10 — Dashboard du propriétaire : « Lyah aujourd'hui » et la ligne « Équipe » — done
Fait : carte « Lyah aujourd'hui » (route GET /v1/dashboard/lyah de #1200) sous « À toi » : mascotte en petit dont l'humeur suit l'état (au repos si tout va, « needs_you » à l'ambre ou au rouge), la phrase du serveur, conversations et coût IA de la nuit, les cinq voyants (un voyant pas encore lu le dit en gris), lien vers Lyah. « Équipe » réduite à une ligne : qui a pris son poste, lien vers le Planning ; un membre en retard reste dans « À toi ».
Pas fait : rien de ce lot.
Décisions : les ventes et le rapport ventes/IA ne sont pas répétés dans les chiffres de la carte (ils sont les voyants Vend et Rentable) ; les lignes de la grille qui changent selon les cartes présentes passent par des propriétés personnalisées.
Découvertes : avec « À toi » et Lyah empilés, la courbe du mois s'étire sur leur hauteur (règle « pas de trou » du lot 2) ; à trancher par Design.
Candidats à suppression : aucun.
Vérifié : tests du Dashboard, tsc, eslint, prettier ; captures recette/2026-12-04/refonte-saas/lyah-aujourdhui/.
