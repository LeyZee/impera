# 2026-12-25 — Lyah se souvient qu'un média a été envoyé — agent
Fait : une note écrite par le code dit au cerveau et à la voix qu'un média était là dans un tour déjà répondu (fan) ou juste avant sa réponse (créatrice), jamais ce qu'il montrait. La vue a un troisième modèle (Mistral), deux nouveaux essais avant de passer à un humain, et l'alerte dit qu'un média n'a pas été vu. `pnpm probe:vision` regarde aussi des photos ordinaires, floues et noires, avec les trois modèles, et tourne en CI à la main (`vision-probe.yml`).
En Copilote, Lyah reprend une conversation arrêtée par un média non vu, une panne ou le plafond dès qu'un chatteur a répondu. Juste avant d'envoyer, le code relit la plateforme : si un chatteur ou le fan vient d'écrire, le brouillon tombe.
L'interrupteur de la vue a son écran : Lyah, « Selon le fan », « Photos et vidéos des fans », livré éteint.
Pas fait : garder la description d'un média, qui demanderait de changer l'ADR 0199 § 2.
Décisions : avenants aux ADR 0199 et 0195.
Découvertes : le GIF d'un message n'est pas transmis par le connecteur Reveal (`mapping.ts`).
Candidats à suppression : aucun.
Vérifié : `pnpm check` et `pnpm test` ; passe d'évals à faire avant fusion (la note change ce que Lyah reçoit).
