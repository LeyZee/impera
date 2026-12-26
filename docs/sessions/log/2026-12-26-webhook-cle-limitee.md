# 2026-12-26 — Webhook des ventes avec une clé limitée — review
Fait : « Réception instantanée » s'active aussi avec une clé Reveal limitée à une seule modèle. Reveal exige alors son `modelId` ; l'adaptateur le donne après un premier refus 400.
Pas fait : une clé limitée à plusieurs modèles (il faudrait un webhook par modèle) ; l'activation est refusée et les ventes restent lues chaque minute.
Décisions : aucune.
Découvertes : Reveal propose maintenant à une clé des accès de bot (lire, envoyer, coffre, publication, Mass DM), sans route documentée ; rien n'est codé avant la documentation.
Candidats à suppression : aucun.
Vérifié : `crm.test.ts` contre FakeReveal ; pas essayé sur le vrai Reveal.
