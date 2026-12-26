# 0214. L'accueil écrit dans Reveal, et la liste de ceux qui n'ont jamais écrit

Statut : accepted (« Ok maquette » de Charles pour les deux écrans, 26/12/2026 ; numéro provisoire)
Date : 2026-12-26
Précise : les ADR 0050 (ce que lit la clé d'agence), 0213 § 9 (un interrupteur par geste) et 0110 (origine d'un message).

## Contexte

Les messages de bienvenue étaient écrits dans Impera puis collés à la main dans Reveal : rien ne disait si le bon texte partait, et un message changé là-bas passait inaperçu. La documentation du bot (26/12/2026) donne à la clé d'agence la lecture et le remplacement de l'accueil (`/v1/welcome-message`, trois messages au plus) et la liste des abonnés (`/v1/subscribers`).

## Décision

### L'accueil

1. **En place = relu dans Reveal.** Reveal est lu avant toute écriture et juste après. Une réponse de réussite seule ne suffit pas.
2. **La demande est écrite avant l'appel** (`welcome_writes`), une seule ouverte par compte. Une réponse perdue est cherchée par une lecture, jamais redemandée à l'aveugle.
3. **Un accueil changé dans Reveal n'est jamais écrasé en silence.** L'écran montre les deux versions ; le propriétaire garde l'une ou remet l'autre.
4. **Seul le propriétaire met en place**, coupe ou revient en arrière. Un manager lit et prépare. L'interrupteur serveur `REVEAL_WELCOME_WRITES` est éteint au départ : les textes se collent alors à la main, comme avant.
5. **Un média de l'accueil part gratuitement** : un média vendu, à prix ou placé dans un script n'est pas proposé, et une chaîne qui en contient un est refusée par le serveur.
6. **L'accueil lu sert aussi à la relève** : elle reconnaît les trois messages automatiques, qui ne passent plus pour écrits par quelqu'un.

### « Jamais écrit »

7. **Qui** : un abonné actuel, dont l'accueil est fini, sans aucun message de lui et sans accroche touchée. Un fan bloqué, sous arrêt ou à qui l'on ne doit plus écrire n'y est pas.
8. **On ne devine pas.** Un abonné dont Impera n'a pas lu la conversation depuis le début est compté à part (« on ne sait pas »). Une lecture jamais faite ou trop ancienne ne donne aucun nombre.
9. **Un message automatique ou un Mass DM ne compte pas comme « on lui a écrit ».** Un Mass DM se reconnaît aux mêmes mots partis à plusieurs d'entre eux au même moment : Reveal ne le dit pas dans la conversation.
10. **Personne n'est en retard avec eux** : la liste n'entre ni dans le compteur du menu ni dans « À répondre », et Lyah ne leur écrit pas d'elle-même.
11. **Partir lui écrire, c'est prendre la main.** Les autres voient qui s'en occupe. La main est rendue quand Impera lit ce premier message, ou à la main (« Le laisser »). Un chatteur ne prend pas le fan d'un autre.
12. **Le chatteur ne voit que la créatrice de son shift**, et la liste ne lui est pas proposée hors shift.

## Conséquences

- La liste des abonnés est lue chaque heure (`connector.read_subscribers`) et remplacée seulement par une lecture entière.
- Le taux de « L'arrivée d'un fan » garde sa mesure actuelle. Prendre la vraie date d'abonnement changera la mesure : les deux chiffres seront alors donnés ensemble.

## À vérifier sur le vrai Reveal, avec l'accord de Charles

- Les noms de champs de `/v1/subscribers`, que la documentation ne donne pas. Une forme inattendue est refusée entière : l'écran dit que Reveal n'a pas répondu, sans nombre.
- Que la chaîne relue après un remplacement est identique à celle demandée (délais, ordre des médias).

## Alternatives écartées

- **Faire confiance à la réponse de l'écriture** : une réponse perdue ou un texte retouché par Reveal resterait invisible.
- **Une page à part pour ceux qui n'ont jamais écrit** : un choix de plus dans Messages suffit.
