# 2026-12-28 — OPS-27 Connexion et limite des médias — review

Fait : après le deuxième facteur, le test décline la proposition de clé si elle apparaît et vérifie toujours le tableau de bord. Le simulateur vérifie les deux côtés de la limite, à un octet près.
Pas fait : aucune modification du produit.
Décisions : garder le client HTTP pour les images acceptées et passer directement par Fastify pour les deux tailles limites.
Découvertes : sous Windows, le client peut perdre la connexion avant la lecture du statut 413.
Candidats à suppression : aucun.
Vérifié : 35 tests du simulateur, 11 tests web de connexion et 6 scénarios de bout en bout avec comptes fictifs. Lint et format ciblés réussis. Les contrôles de stockage MinIO passent par la CI.
