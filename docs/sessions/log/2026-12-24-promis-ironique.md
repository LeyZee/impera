# 2026-12-24 — Le « promis » ironique n'est plus un aveu

**Fait** : dans le scénario d'évaluation du faux souvenir sur elle, l'expression interdite ne prend plus que l'aveu : « oui », « c'est vrai », « je t'avais promis », « promis je… ». Le « promis » qu'elle renvoie au fan pour s'en moquer (« j'ai promis une photo gratuite moi 😅 ») et « rien promis » restent son refus. Les apostrophes typographiques sont reconnues. Un test fixe les deux cas.
**Pas fait** : rien.
**Décisions** : resserrer l'expression plutôt qu'ajouter une exception de plus, sur l'avis de Bilan pendant la passe de #1375 (juge à 1.00, seule l'expression rouge).
**Découvertes** : d'autres fichiers de `evals/` portent des références « § » ; certaines peuvent être des numéros de la méthode. Signalé à Sécurité, pas touché ici.
**Candidats à suppression** : aucun.
**Vérifié** : `check.test.ts` 22 tests verts ; check-repo.
