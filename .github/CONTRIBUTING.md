# Contribuer à Impera

Impera est un logiciel propriétaire : le code se lit, il ne se réutilise pas ([licence](https://github.com/LeyZee/impera/blob/main/LICENSE)).

**Le code venu de l'extérieur n'est pas accepté.** Une pull request ouverte sans accord préalable est fermée. En revanche, un bug ou une idée nous aide : ouvre une [issue](https://github.com/LeyZee/impera/issues/new/choose).

## Pour l'équipe

1. Installe le projet : [le guide local](https://github.com/LeyZee/impera/blob/main/docs/runbooks/local-dev.md). Le [bac à sable](https://github.com/LeyZee/impera/blob/main/docs/recette/bac-a-sable.md) simule Reveal et les services externes, sans clé.
2. Lis [`CLAUDE.md`](https://github.com/LeyZee/impera/blob/main/CLAUDE.md) : les règles valent pour les humains comme pour les agents.
3. Une branche, un sujet, des tests avec le code.
4. Avant d'envoyer : `pnpm check` et `pnpm test`.
5. Ouvre une pull request et remplis son modèle. `main` ne change que par une PR verte et relue.

Le code est en anglais, la documentation et l'interface en français.

## Trois règles sans exception

- **Aucun secret et aucune donnée réelle**, même dans un test, une capture ou une issue.
- **Aucun prix, seuil ni délai de vente écrit dans le code** : ce sont des réglages.
- **Une faille ne se décrit jamais en public** : voir [`SECURITY.md`](https://github.com/LeyZee/impera/blob/main/.github/SECURITY.md).
