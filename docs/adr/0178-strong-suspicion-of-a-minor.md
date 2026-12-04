# 0178. Forte suspicion de mineur : Impera coupe seul, personne n'écrit au moindre doute, un humain bloque et signale dans Reveal

Statut : proposed (choix de Charles du 03/12/2026 sur les cartes du fil Sécurité : « Coupe seul, un humain confirme », puis « Toi et les managers » ; maquette du 03/12 validée « on part dessus », avec l'ouverture au message qui a alerté ; « au moindre doute, IA et chatteurs ne lui écrivent pas »)
Date : 2026-12-03
Précise : SUIVI-04 (l'âge contesté), l'ADR 0063 (le mode soin, même forme de garde), l'ADR 0150 (les alertes de chaque créatrice), l'ADR 0176 (les notifications d'Impera).
Numéro à confirmer par Bilan.

## Contexte

Le 03/12, deux fans ont écrit un âge sous 18 ans dans un historique importé sans qu'aucune garde ne tourne (corrigé à part, fil Sécurité). Charles veut que, sur une suspicion claire, plus rien ne parte vers le fan et qu'un humain bloque et signale. Il craint l'erreur d'un tout automatique : bloquer et signaler sur Reveal ne se défait pas. Reveal n'a pas de bouton de signalement : le blocage se fait dans sa messagerie, le signalement passe par son support.

## Décision

### 1. Deux niveaux, posés dans les limites du fan

- **Doute** (`ageDisputed`) : un signe d'âge, une carte, une demande de l'équipe. Inchangé dans sa pose, il coupe désormais tout envoi (§ 2).
- **Forte suspicion** (`ageDisputed.strong`) : il dit lui-même un âge sous 18 ans (`statesMinor`, une unité ou « bientôt 18 ans », phrase par phrase, son propre métier annule). Elle se pose seule, en direct comme à la relecture d'un historique, et un doute existant y monte ; elle ne redescend jamais en doute.
- L'alerte garde la raison en forme (`said_minor`, `age_sign`, `card_age`, `minor_fantasy`, `team`), la conversation et l'instant du message, et `readLate` quand le message a été lu plus de 24 h après son écriture. **Jamais ses mots.**
- Tout passe par `FlagStore.change` et un événement `fan_flag_set` : aucune migration, rien de supprimé.

### 2. Sourdine : au moindre doute, personne ne lui écrit

- `ageMuted` (règle du module `conversations`) : un fan dont l'âge est en doute ou dont « Bloquer et signaler » est décidé ne reçoit plus rien d'Impera. L'envoi expire le brouillon (`AGE_MUTED_REASON`), la validation d'un brouillon est refusée (409), Lyah ne compose plus.
- L'écran le dit en tête de sa conversation : « Ne lui écris pas. », en rouge pour une forte suspicion, en ambre pour un doute, pour tous ceux qui la lisent, Reveal compris.

### 3. Un humain tranche : « Bloquer et signaler » ou « Fausse alerte »

- La carte vient en tête de « À toi » (Dashboard de l'agence et d'une créatrice), rouge pour la forte suspicion, ambre pour le doute ; plusieurs cas font une pile, le plus grave et le plus récent d'abord.
- **Fausse alerte** / **Lever le doute** : la confirmation d'âge existante, raison écrite obligatoire.
- **Bloquer et signaler** (`minorReport`) : décision, puis « C'est bloqué », puis « C'est envoyé », chacune cochée à la main avec son auteur et son heure (Impera ne voit pas Reveal). Après la décision, plus aucune levée ni fausse alerte : le fan reste en sourdine pour toujours.
- La carte donne le message au support de Reveal, prêt à copier : son pseudo, le compte de la créatrice sur la plateforme (jamais son prénom de fiche), la date en heure de Paris, la forme de ce qui a été lu ; « le jour même » seulement si c'est vrai.
- **Le code ne fait aucune action sur Reveal.**

### 4. Qui décide

- Le propriétaire, et un manager pour ses créatrices seulement (`withTenantMember`, portée `owner` ou `agency`). Le propriétaire est prévenu de chaque décision prise par un manager (`decidedAs: 'manager'` sur l'événement).
- Une forte suspicion sonne jour et nuit (`agency_urgent`) ; une décision d'un manager est une alerte importante.

### 5. Le chatteur (retirable seul)

- Il signale un doute (`POST /v1/fans/:id/age-doubt`), qui coupe aussitôt, et sur un doute il demande la levée avec une raison (`ageLiftRequest`). Un manager ou le propriétaire valide (la levée devient une confirmation avec sa raison) ou refuse. Il ne lève jamais seul, ne lève jamais une forte suspicion et ne voit ni la carte ni ses indices.
- Côté écran, tout tient dans `apps/web/src/screens/tracking/age/ChatterAge.tsx` ; côté serveur, dans les deux routes et `withLiftRequest` / `withLiftDecision`.

### 6. Ouvrir au message qui a alerté

- « Les lire dans la conversation » ouvre Suivi sur `?conversation=…&creatrice=…&alerte=<instant>` : les 12 messages avant et après (`GET /v1/conversations/:id/messages/around`), celui qui a alerté cerclé avec son heure. Propriétaire et managers seulement ; ses mots ne sortent pas de cet écran.

## Conséquences

- Un doute coupe désormais aussi les chatteurs : plus de faux départ vers un mineur possible, au prix de quelques adultes en attente d'une levée.
- Le rappel des cas non tranchés, la ligne « âge de sa fiche » et la ligne « s'est repris » de la maquette restent à faire.
- Aucun seuil ni prix dans le code : les motifs d'âge sont des règles de sécurité, pas de méthode de vente.
