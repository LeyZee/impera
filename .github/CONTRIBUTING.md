# Contribuer à Impera

Impera est l'outil de travail d'une agence. Son code est ouvert à la lecture et à la réutilisation ([licence MIT](https://github.com/LeyZee/impera/blob/main/LICENSE)). Une idée ou un bug : ouvre une [issue](https://github.com/LeyZee/impera/issues/new/choose) avant d'écrire du code, pour ne pas travailler pour rien.

## Proposer un changement

1. Installe le projet : [le guide local](https://github.com/LeyZee/impera/blob/main/docs/runbooks/local-dev.md). Le [bac à sable](https://github.com/LeyZee/impera/blob/main/docs/recette/bac-a-sable.md) simule Reveal et les modèles d'IA, sans clé.
2. Lis [`CLAUDE.md`](https://github.com/LeyZee/impera/blob/main/CLAUDE.md) : les règles valent pour les humains comme pour les agents.
3. Une branche, un sujet, des tests avec le code.
4. Avant d'envoyer : `pnpm check` et `pnpm test`.
5. Ouvre une pull request et remplis son modèle. `main` ne change que par une PR verte et relue.

## Trois règles sans exception

- **Aucun secret et aucune donnée réelle**, même dans un test ou une capture.
- **Aucun prix, seuil ni délai de vente écrit dans le code** : ce sont des réglages.
- **Une faille ne se décrit jamais en public** : voir [`SECURITY.md`](https://github.com/LeyZee/impera/blob/main/.github/SECURITY.md).

Le code est en anglais, la documentation et l'interface en français.
