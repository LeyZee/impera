# 2026-12-04 — Le compte Reveal de l'agent s'appelle Lyah — review
Fait : Charles renomme dans Reveal le membre d'équipe de l'agent (« IA » avant) en « Lyah ». Les textes qui parlaient du « bot » (aide Reveal du téléphone, rappel de reconnexion, alertes de session, vérification des ventes, popup de l'extension, erreur de session d'un autre membre, runbooks `session-expired.md` et `alerts.md`) disent maintenant « le compte Reveal de Lyah ». L'import de l'équipe propose Lyah pour un compte nommé « Lyah » comme pour « bot », sans le cocher d'avance.
Pas fait : les commentaires du code et les runbooks de capture gardent « bot » (historique de la mise en place).
Décisions : Charles, 04/12/2026, fil « Renommer l'IA de chatting en Lyah ». Reveal ne montre jamais le nom d'un membre d'équipe aux fans (Charles). Le lien du compte se fait par son identifiant Reveal, jamais par son nom : le renommer ne change rien aux ventes ni aux messages (`botDisplayName` n'est pas posé en production).
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : vitest api (connecteurs, alertes), web (réglages, équipe, aide), extension ✓ ; pre-push (pnpm check, gitleaks).
