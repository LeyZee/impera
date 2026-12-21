# 0187. « Aller à… » et « Voir comme » : chercher, et voir comme un membre, en lecture seule

Statut : accepted (Charles, 10/12/2026 : « Accepter les décisions écrites déjà codées mais restées proposées. Oui, en bloc » ; maquette validée par Charles et Design le 04/12/2026, constat L07-19 de la grande recette)
Date : 2026-12-04
Précise : l'ADR 0046 (accès au dashboard : confirmation d'identité, journal), l'ADR 0179 (Nuit pro).
Numéro donné par Bilan le 04/12 ; migration 0308 (numéro définitif de Bilan).

## Contexte

La recette de la navigation (L07) a montré qu'on se perd : pour retrouver une créatrice, un fan ou un membre, il faut savoir dans quel écran il vit. Charles a demandé une recherche « à la SaaS moderne », et une façon de voir Impera exactement comme un membre le voit, pour l'aider ou le former, sans jamais pouvoir agir à sa place. Sécurité a posé ses règles le 04/12 ; Charles a décidé que le membre vu n'est pas prévenu, la trace restant au journal de Sécurité.

## Décision

### 1. « Voir comme » est une ligne du serveur, liée à la session de celui qui regarde

- `POST /v1/view-as` (propriétaire, ou opérateur dont la règle le permet), après une confirmation d'identité récente (ADR 0046 § 3). La ligne `view_as_sessions` dit qui, qui est vu, le début et la fin prévue. Aucune session du membre n'est créée ni lue.
- La règle est pure et partagée (`viewAsRefusal`, `packages/contracts`) : le propriétaire voit tout membre de l'équipe, un manager actif un chatteur seulement, et seulement si **toutes** les créatrices de ce chatteur sont dans sa propre liste (refus, jamais une vue rétrécie aux créatrices communes ; la liste du chatteur est lue sur son compte, même absent) ; jamais soi-même, jamais une créatrice, jamais un membre parti. Le serveur la relit à **chaque** requête : une vue dont la règle ne tient plus, ou dont le temps est passé, se ferme.
- Tant que la page se croit dans une vue, elle envoie l'identifiant de cette vue sur chaque appel (en-tête `x-impera-view`). Si cette vue n'est plus ouverte sur la session (temps passé, révoquée, fermée par la tâche), le serveur refuse avec `view_as_gone` (410) sans rien servir, ni comme le membre ni comme celui qui regarde, et la page revient d'elle-même au compte par un rechargement complet : jamais de retour silencieux aux droits de celui qui regarde sous un bandeau « Vu comme ».
- Elle finit par « Revenir à mon compte » (`DELETE /v1/view-as`) ou à l'expiration, que le propriétaire règle (Réglages › Sécurité, 5 à 60 minutes). Une tâche ferme chaque minute les vues arrivées à leur terme, même si personne ne revient.
- Ouverture et fermeture vont au journal d'audit (catégorie Accès), lu par le propriétaire seul.

### 2. Lecture seule, deux barrières

- `requireRole` décide pour toutes les routes à la fois : dans une vue, seule une lecture d'une **liste blanche** de sections passe (`isShownInAView`) ; une section ajoutée demain reste fermée tant qu'elle n'y est pas nommée. Jamais un fichier qui sort de l'écran (PDF, export, CSV, archive, média, aperçu) ni les papiers du membre (dossier de prestataire, comptabilité).
- Aucune écriture au nom du membre ni sur ses données. Les routes hors `requireRole` (quitter la vue, se déconnecter, la connexion elle-même) agissent sur le compte de celui qui regarde : c'est voulu, pour qu'il puisse toujours sortir.
- « Aller à… » (`GET /v1/fans/goto`) et l'image des cartes de structure de script sont refusés dans une vue, comme les fichiers qui sortent de l'écran.
- Toute requête servie dans une vue tourne dans une transaction Postgres en lecture seule : une lecture qui écrirait en passant (présence, conversation lue, trace) est refusée par la base, quel que soit le code.
- Seule la session cookie du CRM peut être dans une vue : l'extension, le MCP et les agents viennent avec leurs propres jetons et n'en voient jamais.
- Le navigateur ajoute une garde (`installReadOnlyGuard`) et n'active ni notifications ni appareil dans une vue ; elle n'est qu'un confort, le serveur décide.

### 3. « Aller à… » ne cherche que ce que le rôle lit déjà

- Propriétaire et manager actif seulement, jamais dans une vue. Ctrl K ou ⌘ K, le bouton sous le sélecteur de créatrice, et en tête de page sur téléphone.
- Créatrices, équipe et pages viennent des listes que l'écran a déjà ; les fans de `GET /v1/fans/goto?q=`, qui lit créatrice par créatrice avec les droits de `GET /v1/fans` (ADR 0124) : 2 lettres au moins, longueur de la recherche bornée, quelques fans par créatrice, limite de débit par minute.
- Une ligne « Voir comme » n'apparaît que si `viewAsRefusal` laisse passer : absente, jamais grisée.
- Les récents restent sur l'appareil, par compte, sans aucun fan ni « Voir comme », et s'effacent à la déconnexion.

## Conséquences

- Une nouvelle section d'API n'est pas visible en « Voir comme » tant qu'on ne l'ajoute pas à la liste ; le balayage des routes (`view-as.integration.test.ts`) le vérifie, et refuse toute écriture au nom du membre ni sur ses données.
- Le membre vu n'est pas prévenu : c'est une décision de Charles du 04/12, à revoir avec lui seulement.
- Migration `view_as_sessions` et `view_as_settings`, RLS forcée, droits refaits de zéro pour le rôle de service (lecture, ajout, mise à jour de colonnes).

> Avenant du 21/12/2026 (audit des dashboards) : « Aller à… » cherche aussi les sous-onglets, les pages de Réglages, les parties de la fiche de chaque créatrice et les pages hors menu, par leur nom et, dès trois lettres, par d'autres mots (« taux », « trafic »). La liste vient de `goto/places.ts` et ne dépasse jamais ce que les gardes de route laissent ouvrir au rôle.
