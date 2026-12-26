# 2026-12-25 — Une seule fiche du fan, dans Messages et dans le Copilote — web, extension, api
Fait : la même fiche dans les deux écrans (`fanSheetOf`, `planFanForm`, brique `nv-fan`) : prénom, métier, passions et ce qu'il ne veut pas se lisent d'un coup d'œil ; les notes de l'équipe à part. Le panneau n'a plus d'onglets, sa fiche est au-dessus du brouillon, et le chatteur y corrige la fiche et ajoute une note par la liaison de l'extension.
Pas fait : la note écrite dans Reveal, à afficher dans cette fiche (seconde livraison).
Décisions : ADR 0086, 0085 et 0141 amendées (« ok maquette » de Charles, 25/12).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : `pnpm check` et les tests ; le vrai panneau et le vrai écran Messages sur des fans inventés, Nuit et Jour, PC, fenêtre basse, panneau étroit et téléphone ; chaque lettre de raccourci muette pendant la saisie.
