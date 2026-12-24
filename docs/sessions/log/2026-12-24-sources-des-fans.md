# 2026-12-24 — D'où viennent les fans (ADR 0206) — in progress
Fait : lot 1 (PR 1386), le module `fan-sources` pour le propriétaire seul et le relevé horaire qui suit chaque lien de redirection jusqu'à son lien de suivi. Lot 2, le parcours servi par endroit, par jour et par heure (migration 0363, qui élargit une liste de valeurs) et l'écran Diffusion › Sources, qui remplace Liens : le fleuve (`River`, brique neuve, dans la vitrine), une chose à régler, jour par jour, la visibilité et les boosts, la page d'un réseau, ses liens pliés.
Lot 3, les entrées dans le canal Telegram par réseau : une adresse d'invitation par endroit, créée par le bot, et des totaux par heure, jamais qui.
Pas fait : ce que les Reels attirent, qui attend le branchement d'Instagram ; l'alerte « boost de stories sans story ».
Décisions : ADR 0206. Un lien direct compte ses visites comme clics. Un jour de la semaine n'est dit meilleur que s'il dépasse nettement le suivant.
Découvertes : le service compte zéro clic de bouton sur un lien direct ; sur une petite machine, eslint de l'API et une autre tâche lourde ne tiennent pas ensemble en mémoire.
Candidats à suppression : aucun.
Vérifié : voir les PR.
