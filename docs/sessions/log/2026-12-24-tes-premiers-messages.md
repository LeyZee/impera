# 2026-12-24 — L'arrivée d'un fan, lot 3 (sa relecture) — review
Fait : « Tes premiers messages » dans l'espace de la créatrice (`/aujourdhui/premiers-messages`), ouverte par une ligne de son « Pour toi » tant qu'elle n'a pas relu. Elle lit ses messages de bienvenue sans aucun chiffre, dit « Je dirais autrement » (sa version part par « Écrire à l'agence ») dont le texte reste affiché avec la réponse reçue, et dépose son vocal ou sa vidéo sans quitter la page (`DropSheet` avec un usage précis : le texte à dire, un seul type de fichier). Table `arrival_reads` (migration 0354), une ligne par version relue : un texte changé redemande.
Pas fait : l'agence ne voit pas encore qu'elle a relu ; elle ne peut pas revoir la vidéo en place, Impera n'en garde que le type et la durée.
Décisions : aucune ADR. Le vocal passe par la catégorie « Relance », la seule qui prend un vocal sans demande.
Découvertes :
- Un vocal de bienvenue déposé compte dans son stock de relances.
Candidats à suppression : aucun.
Vérifié : voir la PR.
