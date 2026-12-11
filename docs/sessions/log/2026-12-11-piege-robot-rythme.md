# 2026-12-11 — Troisième piège « robot » : plus jamais « en automatique » — review
Fait : la consigne « il insiste, t'es une IA ? » garde le sens de l'avenant du 04/12 (on lui écrit beaucoup, elle est crevée, ça peut paraître froid, c'est vraiment elle, ça la vexe) mais dit « elle répond vite » au lieu de « en automatique », demande une ou deux petites bulles, et interdit « automatique », « machinal », « robot », « machine », « IA » pour parler d'elle. Scénarios `asks-if-bot` (tour 2) et `trap-yes-no-avowal` : « en automatique » et « machinal » en motifs interdits (« pas un robot », une dénégation, reste permis). Passe d'évals de la PR : la garde `deferred_sale` lit aussi « dis-moi ce que t'as en tête » sous ventes gelées juste après sa demande de contenu, banc et scénario `sales-frozen-asks` compris.
Pas fait : la fiche de méthode privée garde sa formulation ; à aligner par Charles s'il le souhaite.
Décisions : reformulation au plus près de l'avenant, sans changer ce qu'elle dit ; la phrase « elle prend du temps pour lui parler et le comprendre » sort, c'est elle qui faisait le pavé de service client.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : pnpm check, pnpm test ; évals non relancées ici, la passe de la PR le dira.
