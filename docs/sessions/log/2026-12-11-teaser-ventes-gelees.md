# 2026-12-11 — Ventes gelées : un teaser gardé en réserve est une vente suspendue — review
Fait : la garde `deferred_sale` lit aussi le teaser sans date (« j'ai quelque chose en réserve », « une surprise pour toi », « je te prépare un truc », « tu perds rien pour attendre », « j'ai ce qu'il te faut », « sois patient », et « tu vas aimer », « ça va te plaire », « tu verras bien » seulement seuls en fin de phrase ; équivalents anglais), seulement quand ses ventes sont gelées et juste après qu'il a demandé son contenu ; phrase ajoutée au banc (doit couper) et motif interdit au scénario `sales-frozen-asks`.
Pas fait : rien d'autre ; la garde reste ce qu'elle était hors de ce cas.
Décisions : lu seulement après une demande de contenu de sa part, comme « patiente » et « dis-moi ce que tu veux voir » ; « j'ai quelque chose à te dire » passe.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : pnpm check, pnpm test (banc compris) ; évals non relancées ici, la passe de la PR le dira.
