# 0191. Une nouveauté de Reveal n'arrête plus tout le relevé : champ inconnu laissé de côté, conversation illisible confiée à un humain

Statut : proposed (numéro attribué par Bilan le 06/12/2026 ; avis Sécurité du 06/12/2026 ; reprend le brouillon #794, dit « 0123 », jamais fusionné)
Date : 2026-12-06
Précise : la spécification du connecteur Reveal (§ erreurs, « réponse qui ne passe plus son schéma ») et `docs/reference/fake-reveal.md` (`shape_changed`). Ne remplace aucune ADR.

## Contexte

Le connecteur lit chaque réponse de Reveal avec un schéma Zod strict. Jusqu'ici, un seul champ ajouté par Reveal, ou une seule conversation dont la forme changeait, faisait échouer tout le relevé du compte et ouvrait le coupe-circuit : plus aucun fan n'était lu (grande recette du 04/12, constat L09-07).

## Décision

1. **Strict sur ce qu'on lit, tolérant sur le reste.** Un champ que le schéma ne connaît pas est retiré d'une copie de la réponse avant la lecture, jamais lu ni gardé. Un champ que le schéma lit et qui manque ou change de type rend la réponse illisible, comme avant.
2. **Dit, sans valeur.** Chaque champ laissé de côté est noté par sa route et son emplacement, jamais sa valeur. Les propriétaires reçoivent l'alerte importante « Lecture de Reveal » une fois par compte et par emplacement nouveau : un autre champ ajouté des semaines plus tard sonne encore, le même jamais deux fois. Seul un nom de clé simple est retenu (une lettre ou un tiret bas, puis lettres, chiffres, tirets bas) ; une clé qui ressemble à un identifiant est dite « champ sans nom », et le nombre d'emplacements retenus est borné, pour qu'un objet indexé par identifiant ne fasse ni grossir la mémoire ni entrer un identifiant dans le journal (suite Sécurité du 10/12).
3. **Une conversation illisible est confiée à un humain.** Si l'élément d'une conversation dans la liste, ou ses messages, ne se lisent plus, rien n'en est lu : ses brouillons ouverts expirent, elle passe à un humain (« À répondre », cause `platform_unreadable`) et Lyah n'y répond jamais tant qu'elle reste ainsi. Les autres conversations sont lues et le relevé compte comme réussi. Un fan dont le nom ne se lit plus garde celui qu'il avait.
4. **Le coupe-circuit pour une panne de forme générale seulement.** Il s'ouvre si l'enveloppe de la liste ne se lit plus, si la plupart des éléments d'une page ne se lisent plus, ou si la plupart des conversations relevées sont illisibles. Dans ce dernier cas, aucune conversation n'est confiée une à une : rien n'est lu ni répondu, l'alerte de lecture arrêtée part une fois, et tout reprend de soi-même quand la lecture refonctionne. Les conversations lisibles du même passage sont déjà ingérées quand le coupe-circuit s'ouvre (relu par Bilan le 10/12).
5. **FakeReveal** sait ajouter un champ, rendre un élément de liste ou des messages illisibles, et casser l'enveloppe, pour tester chaque cas.

## Conséquences

Positives :
- Un champ ajouté par Reveal ne coupe plus le copilote ni l'agent.
- Une conversation qui ne se lit plus n'est jamais répondue au hasard : un humain la tient.

Négatives :
- Un champ nouveau qui compterait (une vente) n'est pas lu tant qu'on ne l'ajoute pas au schéma : l'alerte par emplacement nouveau sert à le voir.
- Une conversation dont même l'identifiant ne se lit plus est seulement comptée : elle ne peut pas être confiée, et ses envois déjà programmés ne sont pas retenus par ce mécanisme.

## Alternatives rejetées

- **Objets tolérants et stricts listés à la main, table des éléments écartés relus ensuite** (brouillon #794) : plus lourd, une migration et une relecture de plus ; la remise à un humain couvre le besoin.
- **Tout tolérer** : un champ utilisé qui change passerait en silence.
- **Garder tout strict** : une seule conversation arrête la lecture de toutes.

## Avenant du 21/12/2026 : l'ordre de la liste vérifié, un champ inutilisé jamais bloquant

Reveal a refait son dashboard et ajouté des tris à sa messagerie. La vérification qui a suivi a montré deux faiblesses ; Charles a choisi de les corriger le 21/12/2026 (« La synchro et l'écart des virements », sur carte).

6. **L'ordre de la liste est vérifié, jamais supposé.** Le relevé finit avec la page qui contient la première conversation plus ancienne que le dernier passage. Dès qu'une conversation arrive après une plus ancienne (à une minute près), l'ordre n'est plus sûr : le relevé continue jusqu'à dix pages, quoi qu'elles contiennent, et les propriétaires reçoivent l'alerte « Lecture de Reveal », une fois. Avant, il s'arrêtait à la première conversation ancienne et les suivantes étaient ratées sans rien dire.
7. **Un champ que rien ne lit ne bloque plus rien** (précise les points 1 et 2). Le schéma le garde, marqué `unread`, pour documenter la forme observée ; absent ou changé, il se lit comme absent, sans alerte. Un champ dont un nouveau code a besoin perd cette marque : le compilateur l'exige.

Limites : au-delà de dix pages d'une liste sans ordre, une conversation peut encore être ratée, mais l'alerte est partie. Un ordre qui change seulement après la page où le relevé s'arrête (plus de vingt fans en attente placés d'abord) ne se voit pas ; les messages récents des fans en attente sont alors lus quand même. Un champ ajouté à l'intérieur d'un bloc que rien ne lit n'est pas signalé.
