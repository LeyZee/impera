# 2026-12-24 — Son « pourquoi » choisit la suite après un refus — agent
Fait : le cerveau lit la raison de son refus (`refusalReason`, prompt du cerveau 1.34.0) ; le moment donne une seule réponse qui garde la scène ouverte, la gêne une seule réponse douce, un paiement bloqué ni insistance ni bouderie ; prix, doute sur le contenu ou rien de dit gardent l'ordre d'avant ; les leviers de drague qui retiennent quelque chose gardent le mystère sur ce qu'il va voir, jamais sur le fait qu'il lui plaise.
Fait aussi : l'état du soir décide du geste (`hisEvening`, réglage `HIS_STATE` éteint par défaut : vidé, elle ne lance ni vente ni switch mais le suit s'il y va ; joueur ou tendre, le ton suit) et celui que l'émotionnel lasse a une découverte courte par ses envies (`prefersHeat`) ; une excuse de paiement répétée compte comme un refus (méthode § 2.3-4g).
Playground (fusion de main après #1433) : il lit aussi `HIS_STATE` (`readsHisState` passé comme dans les vrais brouillons), classé « given » dans la table de parité.

Pas fait : le silence après le plaisir va au fil Optimiser les ventes.
Décisions : deux avenants du 24/12/2026 à l'ADR 0156 ; termes « Frein (après un refus) » et « État du soir » au glossaire.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests unitaires ciblés (refus, indications, compositeur, passerelle) ; `pnpm check` et `pnpm test` par le hook avant envoi. La passe d'évals est à faire (prompt du cerveau changé).
