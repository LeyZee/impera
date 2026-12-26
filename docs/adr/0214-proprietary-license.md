# 0214. Impera devient propriétaire : tous droits réservés

Statut : accepted (Charles, 26/12/2026)
Date : 2026-12-26
Remplace : la licence MIT du dépôt.

## Contexte

Le dépôt portait la licence MIT, qui laisse chacun copier, modifier et vendre le code. Charles veut garder les droits sur le code.

## Décision

1. **Tous droits réservés.** Le code reste visible tant que le dépôt est public, sans droit de l'utiliser, le copier, le modifier ni le vendre. Le texte est dans `LICENSE`.
2. **Titulaire : Charles Altman**, à sa demande. Son nom ne va que dans la mention de copyright.
3. **Pas de code venu de l'extérieur** sans accord écrit préalable, pour que les droits restent en une seule main. Les bugs et les idées sont bienvenus.
4. **Une exception, la recherche de failles** : installer Impera sur sa machine avec des données inventées, pour signaler selon `.github/SECURITY.md`.
5. Les paquets portent `"license": "UNLICENSED"`, la valeur que npm donne à un logiciel propriétaire.

## Conséquences

- Une licence ne vaut que pour l'avenir : elle ne retire pas les droits donnés avec les versions précédentes.
- Une bibliothèque sous licence à réciprocité forte (GPL, AGPL) n'entre plus dans le code sans décision. Aucune bibliothèque de production n'est dans ce cas au 26/12/2026. FFmpeg, sous GPL, est un programme séparé, appelé par le serveur.
- Les bibliothèques et les polices gardent leur licence, et leurs mentions sont dues à qui reçoit le logiciel. La construction les écrit seule dans `licences.txt`, avec le CRM et dans le dossier de l'extension (`packages/design-system/src/third-party-notices.ts`). Un élément recopié à la main s'y ajoute à la main.

## Alternatives rejetées

- **Garder MIT** : n'importe qui peut revendre Impera.
- **Une licence à code visible avec droits limités** (BSL, FSL) : elle autorise des usages que personne n'a demandés.
