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
