# 0215. La clé d'agence : ce qu'elle encaisse seule, et comment elle enverra

Statut : §§ 1 à 6 accepted (demande de Charles, 26/12/2026 : « que le système soit vraiment fluide, robuste et fiable ») ; §§ 7 à 9 proposed, à relire quand Reveal aura donné sa documentation (numéro provisoire, à confirmer à la fusion)
Date : 2026-12-26
Précise : l'ADR 0050 (§§ 1, 4, 7 et l'avenant du 24/12 au soir) et l'ADR 0008 (l'envoi).

## Contexte

Reveal propose maintenant à une clé d'agence des accès de bot : lire, envoyer, coffre, publications, Mass DM. Sa documentation n'en décrit encore aucune route. En attendant, la même clé lit déjà les ventes, l'équipe, les statistiques et, session expirée, les conversations. Elle doit tenir seule face à une panne, une clé remplacée ou une réponse perdue avant qu'on lui confie un envoi.

## Décision

1. **Un appel ne va qu'à l'adresse de Reveal.** Une redirection est un échec, jamais suivie.
2. **Un envoi dont la réponse s'est perdue est cherché par la clé quand la session est morte.** L'export dit le script, l'auteur et le texte. Le message trouvé clôt l'envoi comme parti. « Pas trouvé » ne veut pas dire « pas parti » : l'envoi reste incertain, rien n'est renvoyé. Cela ne vaut que sur un compte dont les numéros de messages ont été prouvés identiques des deux côtés (ADR 0050, avenant du 24/12 au soir).
3. **Une clé remplacée reprend la réception instantanée.** Le webhook appartient à la clé qui l'a créé : il est recréé avec la nouvelle, puis l'ancien est retiré. Si la nouvelle ne peut pas, Impera l'oublie, l'écran repropose de l'activer, et les ventes sont lues chaque minute.
4. **Une réception instantanée muette ne ralentit pas les ventes.** Une vente lue au rattrapage horaire sans avoir été annoncée remet la lecture à chaque minute, jusqu'à la prochaine annonce.
5. **Une clé refusée est réessayée seule**, une heure après, puis de moins en moins souvent, une fois par jour au moins. Reveal refuse aussi quand son accès est coupé un moment : personne n'a à recoller la même clé. L'alerte part une fois, le retour aussi.
6. **Le refus d'un appel fait avec l'ancienne clé ne dit rien de la nouvelle**, et une attente demandée par Reveal est bornée à une heure.
7. **L'envoi par la clé passera par le même port et les mêmes gardes que la session** (`outbound-sender`, `outbound_sends`) : droits, distance, cooldowns, prix, gel, une clé d'idempotence par envoi, une réponse perdue jamais renvoyée. La modèle visée est vérifiée côté serveur. Le plafond d'envois est un réglage.
8. **Deux clés, pas une** : celle qui lit chaque minute n'a pas à pouvoir envoyer. La clé d'envoi a sa propre ligne scellée et n'est ouverte qu'au moment d'envoyer.
9. **Un interrupteur par geste** (répondre, envoyer un script ou un média payant, publier, Mass DM), éteint au départ. Publication et Mass DM : propriétaire seul, mot de passe redemandé.

## Ce qui reste à brancher à la réception de la documentation

| Ce qu'elle doit dire | Ce qui en dépend |
| --- | --- |
| La route d'envoi, sa réponse, une clé d'idempotence ou non | l'envoi par la clé, et si le § 2 reste nécessaire |
| L'auteur donné au message envoyé par le bot | à qui revient la vente : décision de Charles |
| Médias payants et scripts : numéros acceptés, prix, limites | la vente par la clé |
| L'annonce d'un nouveau message, sa signature, son délai | la lecture sans session |
| Les limites d'appels de ces routes | le rythme, partagé avec la lecture des ventes |

## Conséquences

- Les attentes et la réception muette sont retenues dans le processus du worker : un redémarrage coûte au plus une heure.
- Un ancien webhook que l'ancienne clé, déjà révoquée, ne peut plus retirer reste chez Reveal : ses annonces sont refusées ici, sa signature n'est plus connue.

## Alternatives rejetées

- **Écrire l'envoi d'après une autre plateforme ou en essayant des adresses** : une route devinée peut écrire à un vrai fan.
- **Conclure « pas parti » de l'absence dans l'export** : il peut être en retard, le fan recevrait le message deux fois.
