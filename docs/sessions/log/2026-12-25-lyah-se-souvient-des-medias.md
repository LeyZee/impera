# 2026-12-25 — Lyah se souvient qu'un média a été envoyé — agent
Fait : une note écrite par le code dit au cerveau et à la voix qu'un média était là dans un tour déjà répondu (fan) ou juste avant sa réponse (créatrice), jamais ce qu'il montrait.
Pas fait : garder la description d'un média, qui demanderait de changer l'ADR 0199 § 2.
Décisions : avenant à l'ADR 0199.
Découvertes : le GIF d'un message n'est pas transmis par le connecteur Reveal (`mapping.ts`) ; l'interrupteur de la vue des médias n'a pas d'écran ; l'alerte d'un média non vu ne dit pas qu'il s'agit d'un média.
Candidats à suppression : aucun.
Vérifié : `pnpm check` et `pnpm test` ; passe d'évals à faire avant fusion (la note change ce que Lyah reçoit).
