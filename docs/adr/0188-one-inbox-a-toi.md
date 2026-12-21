# 0188. Une seule boîte, « À toi » : une ligne, un geste, fermée par ce qui la règle

Statut : proposed (maquette validée par Charles le 06/12/2026, « ok maquette, tout » ; avis Design et Sécurité du 06/12)
Date : 2026-12-06
Précise : l'ADR 0078 (Dashboard de l'agence), l'ADR 0134 § 8 (compteurs du rail), l'ADR 0042 § 7 (notifications push), l'ADR 0176 (alertes de l'agence), l'ADR 0178 (mineurs).
Numéro provisoire, à confirmer par Bilan ; migration provisoire.

## Contexte

L'audit des workflows du 06/12 a relevé qu'Impera dit ce qui attend une personne à quatorze endroits : six cartes empilées en tête du Dashboard (mineurs, Reveal coupé, « Ils t'attendent », « À faire » assemblé dans le navigateur depuis neuf lectures, messages des créatrices, « Elle n'a pas encore répondu »), quatre compteurs et un point rouge au menu, « Tes notifications » qui ne se ferme jamais, et des « À copier », « À classer », « À relire » dans les onglets de chaque créatrice. Charles veut une boîte unifiée, cohérente et bornée par rôle. La maquette « À toi » (canevas du 06/12) a reçu l'OK de Design puis le sien.

## Décision

### 1. Une ligne = un geste

Chaque ligne a la même forme, quel que soit ce qui l'a déposée : ce qu'il faut faire (un verbe), la créatrice (ou une icône quand ce n'est pas une personne), qui attend, l'échéance, et le bouton qui fait le geste sur place ou ouvre l'écran exact. Une ligne n'a jamais de case « fait » : elle disparaît quand l'objet est réglé (la facture payée, le rapport décidé, la session relue), ou par le geste lui-même (« Valider », « Répondre »).

### 2. Trois niveaux, choisis par le code

- **Urgent** (rouge) : ça coûte maintenant ou c'est un risque. Un seul bouton néon par écran, sur la première ligne urgente.
- **Aujourd'hui** (ambre) : avant ce soir, ou une échéance proche.
- **Quand tu peux** (gris) : ne sonne pas, arrive dans le résumé du matin, ne compte pas dans le chiffre du menu.

L'échéance n'est en couleur que dépassée ou proche. Une ligne peut monter de niveau quand son échéance approche.

### 3. Les fans qui attendent tiennent sur une ligne

Décision de Charles du 06/12 : les fans sans réponse ne sont pas une ligne chacun ; une ligne résumée dit combien et depuis quand le plus ancien, le détail reste dans « Messages › À répondre ». Une alerte grave (mineur, consentement, détresse) reste une ligne à elle, Urgente, avec un titre distinct.

### 4. Les gestes communs

- **Plus tard** : la ligne disparaît pour celui qui la remet, jusqu'à une heure choisie, trois jours au plus, puis revient au même niveau. Jamais sur l'Urgent. Gardé par le serveur, par compte (table `inbox_snoozes`, RLS « ses lignes à soi »), pour suivre la personne du PC au téléphone.
- **Confier** (lot 2) : le propriétaire passe une ligne à un manager de cette créatrice ; elle revient si rien n'est réglé à l'échéance. Seulement pour une sorte que ce manager lit déjà.
- **Je m'en occupe** (lot 2, conditions de Sécurité du 06/12) : sur l'Urgent, écrit côté serveur (qui, quand), posable seulement par un destinataire de l'alerte ; il suspend la relance sans la supprimer, qui reprend chez tous sans résolution après un délai réglable. Une alerte mineur ne se prend pas : seule la décision d'un propriétaire ou d'un manager (« Bloquer et signaler », « Fausse alerte ») l'arrête.
- **Grouper** : des lignes de même sorte deviennent une ligne qui s'ouvre sur place (« 3 rapports à valider »).

### 5. Une boîte par rôle, bornée

Propriétaire : toute l'agence, « À toi » en tête du Dashboard (l'entrée Dashboard du menu porte le compteur). Manager : ses créatrices, jamais l'argent de l'agence. Chatteur : son shift et ses papiers, dans son onglet « Aujourd'hui ». Modèle : elle seule, dans son « Aujourd'hui », commandes de fans et cam comprises (son oui d'abord, puis le fan paie). Le serveur borne ; l'écran ne trie rien qu'il n'ait le droit de lire.

### 6. Ce qui sonne

- Le niveau décide : Urgent sonne (la nuit aussi pour ce que les règles actuelles laissent passer), Aujourd'hui en une notification groupée hors heures calmes, Quand tu peux jamais.
- Écran verrouillé générique (décision de Charles du 06/12) : ni prénom de créatrice, ni fan, ni montant, ni texte ; la sorte seule (« Une session Reveal est coupée »), le détail s'ouvre dans l'app. Mineur et détresse gardent un titre distinct et ne se coupent jamais, ce que le code tient.
- Passage au manager après un délai sans prise en charge : dans le périmètre (managers de cette créatrice et propriétaire, jamais un chatteur), pas pour les alertes de sécurité (déjà à tous), délai réglable ; un réglage vide est dit à l'écran.
- Délais de relance, heures calmes, plafond du jour : des réglages, jamais du code. Écran « Ce qui sonne » : Réglages › Protection pour le propriétaire, Moi › Compte pour les autres.

### 7. Construit par lots

- **Lot 1** (cette ADR) : la forme. Une seule liste « À toi » dans la carte `.ovw-todo` du Dashboard, qui remplace « Ils t'attendent », « À faire » et « Elle n'a pas encore répondu » ; les lignes viennent des lectures que le Dashboard faisait déjà, mises au même modèle (`apps/web/src/inbox/`) ; « Plus tard » gardé par le serveur (module `inbox`, feuille). Les cartes Mineurs et Reveal coupé restent au-dessus de la grille tant que leurs lignes n'ont pas leur geste guidé dans la boîte. Carte vide quand rien n'attend (contrat de la refonte : le mois prend la largeur).
- **Lot 2** : les lignes composées par le serveur (`GET /v1/inbox`, chaque module branché comme une source par le composition root), « Confier », « Je m'en occupe », la sonnerie par niveau et l'écran verrouillé générique, les sortes nouvelles (commandes et cam côté modèle, script à recopier, extension, mise en route complète, expiration de session de Lyah).
- **Lot 3** : le menu (compteurs Équipe, Paie et le point de Réglages retirés), « Tes notifications » devenu l'historique de la boîte, « À toi » en page entière avec l'état « Rien ne t'attend », la boîte du chatteur et de la modèle, l'écran « Ce qui sonne ».

- **Avenant du 21/12/2026** (avis d'agence, demandé par Charles) : la liste se lit d'un coup d'œil. Elle montre ses 3 premières lignes, ou toutes les urgentes s'il y en a plus, puis « Voir les N autres » ; une seule ligne de plus reste montrée. Le ménage administratif qui n'est pas urgent (TVA, part chez Reveal, premier versement, papiers, accès d'un membre parti) passe dans un bloc « Administratif » replié sous la liste ; une sauvegarde qui échoue et des ventes absentes du chiffre restent dans la liste. Un repli qui cache une ligne « Aujourd'hui » porte son point ambre. Rien n'est retiré, tout est seulement replié, et une ligne urgente n'est jamais repliée (`inboxFold`, `apps/web/src/inbox/model.ts`).

## Conséquences

- Positives : une seule réponse à « qu'est-ce qui m'attend ? », une seule forme à apprendre, un seul endroit où ajouter une sorte.
- Négatives : au lot 1, les lignes sont encore assemblées dans le navigateur, comme l'était « À faire » ; le lot 2 les déplace au serveur.
- À surveiller : une sorte ajoutée sans son « ce qui la ferme » ment ; chaque sorte nouvelle dit dans le glossaire ce qui la ferme.

## Alternatives rejetées

- Une ligne par fan qui attend : 40 fans noieraient les cinq choses qui comptent (Charles, 06/12).
- Une case « fait » : une ligne cochée sans que l'objet soit réglé ment, et la boîte devient une liste de tâches à tenir.
- Une table de lignes ouvertes et fermées par chaque module dès le lot 1 : vingt modules à toucher avant que Charles voie quoi que ce soit, et une ligne oubliée reste ouverte ; le lot 2 compose les lignes à la lecture, ce qui ne laisse rien d'ouvert à tort.
