# 2026-12-26 — ADR 0205 Publier posts, stories et Mass DM par la clé officielle — review
Fait : le connecteur (programmer, relire, retrouver, supprimer) et ses étapes rejouables, contre FakeReveal étendu aux posts, stories et Mass DM. Appelé par rien.
Pas fait : la table des envois, l'interrupteur, le branchement sur les sorties, le rangement des séances dans le Vault, l'essai réel.
Décisions : avenant du 26/12 à l'ADR 0205 (la clé remplace la session ; liste vide refusée ; liste d'exclusion exigée pour un envoi à tous).
Découvertes : la clé ne crée pas de liste de fans, donc la liste calculée de l'ADR 0137 § 2 n'est pas possible par elle ; il faut décider qui tient la liste d'exclusion.
Candidats à suppression : aucun.
Vérifié : les tests du lot contre FakeReveal. Aucun appel au vrai Reveal ; les formes viennent de sa documentation du 26/12, qui ne donne pas les réponses complètes.
