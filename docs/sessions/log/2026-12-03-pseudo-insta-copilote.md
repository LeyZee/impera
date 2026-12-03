# 2026-12-03 — Le pseudo Instagram du fan pour le chatteur en poste — review
Fait : la lecture du panneau du copilote (`/v1/copilot`) rend les cams payées du fan (`CopilotConversation.cams` : heure, type de cam, pseudo Instagram), lues par `custom-orders` dans la même transaction sous RLS. Seul le chatteur en poste sur elle, le propriétaire et un manager de sa liste la lisent ; rien avant le paiement complet.
Pas fait : l'affichage dans le panneau (fil Copilote) ; la demande du pseudo par l'IA (fil Agent).
Décisions : Charles, 27/11 et 03/12 : redemander le pseudo d'un fan pour une cam payée n'est pas une faute, le copilote le garde ; jamais dans un prompt, un journal ni ce que lit l'agent IA de la modèle. ADR 0159 § 5 amendé en place.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : intégration du panneau du copilote ✓ (en poste voit, pas payé rien, hors poste 403), contrat ✓ ; pnpm check.
