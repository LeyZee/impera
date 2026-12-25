# 2026-12-25 — Mémoire par fan : prête à l'essai avant allumage — agent
Fait : un souvenir a sa propre place en sortie (2 000 jetons au lieu des 800 du cerveau, réflexion de Grok comprise) ; un souvenir coupé ou sans modèle est journalisé avec ce que chaque modèle a fait, fait échouer le job pour que la file le retente, et se voit dans la santé de Lyah une fois épuisé ; seul le plafond du jour fait attendre sans échec ; script `memory:trial` (trois soirées inventées sur le vrai chemin, plafond en euros, rien d'enregistré) ; amendement du 25/12 de l'ADR 0198 § 8.
Pas fait : l'essai payant lui-même (mot de Charles, après le retour de Grok) ; l'allumage (`FAN_MEMORY=on`, mise en ligne).
Décisions : pas de reprise des anciens fans (lot 4) ni d'attente du lot 2 avant d'allumer (coordinateur et Charles, 25/12).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : typecheck, lint, prettier ; tests du writer, de la passerelle ; intégration `fan-memory.integration.test.ts` (souvenir coupé retenté, plafond sans échec).
