# 2026-12-25 — La note écrite sur un fan dans Reveal, copiée et lue par Lyah — review
Fait : la note client est copiée dans le CRM (`fan_platform_notes`, migration 0374) à chaque relève et une fois par jour avec la clé, et le moteur la lit avant de répondre, de relancer et après une vente. Les lignes du canevas complètent la fiche ; le texte libre ne va qu'au cerveau.
Pas fait : l'affichage de la note, laissé au fil qui refait la fiche du fan. Le point d'entrée est `platformNote` (`fans/application/fans.ts`) : une ligne écartée sur la fiche doit y disparaître pour Lyah aussi.
Décisions : ADR 0018, avenant du 25/12/2026 (carte de Charles).
Découvertes : rien.
Candidats à suppression : rien.
Vérifié : voir la PR.
