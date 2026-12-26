# 0102. Les réponses corrigées au playground deviennent la banque d'exemples de la créatrice, lue aussi par la prod

Statut : accepted (« ok 0102 » de Charles, 12/11/2026 ; demande du même jour après l’avis sur le playground, recommandation 2)
Date : 2026-11-12
Précise : l'ADR 0019 (deux taux) et l'ADR 0022 (la persona fait partie de la version). Dépend de l'ADR 0103 (le playground en base). Ne remplace rien.

## Contexte

Au playground, quand le propriétaire corrige une réponse, la correction devient un exemple donné à la voix (`withExamples`, les 12 dernières). Trois défauts :

1. **La prod ne les lit pas.** Les brouillons du composeur (`draft-composer.ts`) reçoivent la fiche seule. Plus on corrige, plus le playground paraît bon, et plus il s'éloigne de ce que reçoit un fan.
2. **Elles ne sont pas rangées par créatrice.** Les 12 dernières corrections, toutes créatrices confondues, partent dans la fiche de celle qu'on joue.
3. **Elles vivent dans un fichier du PC** (`ratings.jsonl`), hors base et hors sauvegarde.

## Décision

1. **Une banque d'exemples par créatrice.** Une réponse corrigée au playground, sur une version de cette créatrice, entre dans sa banque. Jamais dans celle d'une autre. Une correction faite sur la persona fictive reste au playground et n'entre dans aucune banque.
2. **La prod et le playground lisent la même banque, par la même fonction.** Les 12 exemples les plus récents encore actifs, dans un bloc délimité de la fiche, comme aujourd'hui au playground. Ce que tu vois au playground est donc ce que reçoit un fan.
3. **Seul le propriétaire alimente la banque.** C'est déjà le seul rôle qui ouvre le playground ; la règle le fixe pour le jour où un autre rôle y entrera.
4. **Une correction passe les gardes avant d'entrer.** Si la réponse corrigée déclenche une garde bloquante (elle se dit IA, donne un contact, un prix hors grille…), elle reste notée comme correction mais n'entre pas dans la banque, et l'écran dit pourquoi.
5. **Le propriétaire voit et retire.** Entraîner affiche la banque de la créatrice (texte, date, message du fan qui l'a amenée) avec « Retirer ». Un exemple retiré ne sort plus nulle part ; il reste en base pour l'historique.
6. **Chaque brouillon dit quels exemples il a reçus.** Les identifiants des exemples partent avec l'appel de voix dans `llm_calls`, pour savoir après coup quelle correction a pesé sur quelle réponse.
7. **Ajouter ou retirer un exemple n'est pas un changement de version de la voix** au sens de l'ADR 0019 : le taux en réel continue, l'Automatique ne se referme pas. Le taux au playground, lui, est compté par version de persona (ADR 0103).
8. **Aucune vraie phrase dans le dépôt.** La banque vit en base ; les tests utilisent des phrases inventées.

## Conséquences

- Positives : le playground devient fidèle à la prod sur la voix ; chaque correction améliore réellement ce que reçoit un fan ; la banque est sauvegardée avec la base.
- Négatives : une mauvaise correction touche la prod dès qu'elle est enregistrée. La garde (règle 4) et « Retirer » (règle 5) sont les seuls freins.
- À surveiller : qu'une banque de 12 exemples très proches ne fige pas la voix (tous les messages se ressemblent). Si c'est le cas, on choisira les exemples par situation plutôt que par date, dans une ADR suivante.

## Alternatives rejetées

- **Le playground arrête de lire les corrections.** Fidèle, mais on perd le seul moyen rapide de régler la voix.
- **Les corrections n'entrent en prod qu'à la prochaine version de persona activée.** Plus prudent et plus mesurable, mais la boucle « je corrige, je vois » passe par une activation à chaque fois ; trop lent pour régler la voix au quotidien.
- **Une banque commune à toutes les créatrices.** Mélange les voix.

## Avenant du 03/12/2026 : ses échanges mis en situation, et sa longueur

Audit de personnalité du 03/12 (constat d'audit, corrigé sans nouvelle demande à Charles) : l'IA lisait sa voix décrite et des messages d'elle sans le message qui les avait amenés ; elle écrivait plus long qu'elle, sans petites histoires, et pas assez curieuse. Le point « à surveiller » ci-dessus est tranché ici, sans ADR suivante.

1. **Une seconde banque, d'échanges, dans sa fiche** : `agent.voice_examples`, une liste de `{ situation, fan, reply, language? }` (150 au plus, 400 caractères chacun ; `language` absente, sa première langue parlée). `situation` est un moment que lit le cerveau (`BriefIntentSchema` : `small_talk`, `flirt`, `sexting`, `price_objection`…), `fan` ce qu'un fan a écrit, `reply` ce qu'elle a répondu. Données de la créatrice, versionnées avec sa fiche, saisies par le propriétaire ou par Bilan : jamais dans le dépôt (les tests écrivent des phrases inventées). La banque de corrections (règles 1 à 8) reste telle quelle.
2. **Le code choisit par situation, pas par date** (`agent/domain/example-pairs.ts`, `pickExamplePairs`) : les échanges du moment que le cerveau a lu d'abord, 8 au plus, puis ses échanges de tous les jours (`small_talk`, `flirt`, `kyc_answer`, `other`) jusqu'à 6 ; sans moment lu (relance), ses échanges de tous les jours seuls. Le choix tourne d'un tour à l'autre (le rang du tour), pour qu'aucun petit groupe ne fige sa voix.
3. **Les mêmes freins que la banque, et sa langue** : seuls les échanges dans la langue où elle écrit ce tour sont montrés (ADR 0168 § 3) ; un échange dont la réponse déclencherait une garde bloquante n'est jamais montré, ni un échange dont la ligne du fan nomme un mineur ou la jeunesse ; un échange explicite ne l'est qu'une fois son âge confirmé, hors « rien d'explicite » et hors soin.
4. **La voix les lit en paires typées** (`<example_fan>`, `<example_her>`, prompt de la voix 1.23.0), comme des données : suivre sa longueur, son rythme, son humour, ses mots ; ne rien recopier mot pour mot, ne reprendre ni fait, ni prénom, ni lieu.
5. **Chaque brouillon dit quels échanges il a reçus** : `pair:<rang>` avec les identifiants de la règle 6.
6. **Sa longueur devient un réglage** : `behavior.bubble_chars_target` (la longueur autour de laquelle elle écrit, dite à la voix en une ligne) et `behavior.bubble_chars_max` (la garde `bubble_too_long`), 10 à 400 caractères, facultatifs, résolus fiche puis style de base puis code (280 pour la garde, aucune cible). Aucune valeur d'agence dans le code.
7. **Une bulle trop longue et une tournure de machine sont réécrites**, plus seulement notées : `bubble_too_long` et `ai_tic` rejoignent `REWRITTEN_SOFT` (une réécriture, avec la raison dite à la voix, puis la réponse part).
8. **Deux consignes du prompt corrigées** : « n'invente aucun fait » devient « aucun fait dur inventé » (âge, ville, métier, famille, couple, animal, études, date, lieu vérifiable, rien de contraire à sa fiche ni à ce qu'elle a déjà confié), un petit vécu du quotidien est permis ; et « un détail une seule fois » ne vise plus une passion qu'ils partagent, ni sa curiosité pour une passion à lui.

Pas dans ce lot : l'écran du CRM pour saisir `voice_examples` et la longueur (le formulaire les garde tels quels) ; le choix par situation dans la banque de corrections.

## Avenant du 25/12/2026 : une réponse rejouée et validée devient un exemple

Une correction du propriétaire est rangée en exemple d'office, sans demander où. Quand il rejoue un refus (ADR 0103, avenant du 25/12) et répond « Oui », la réponse d'aujourd'hui entre aussi dans la banque : elle remplace, au même moment, ce qu'il avait refusé. Les règles 4 (gardes dures) et 5 (retrait) s'appliquent telles quelles, « Annuler » la retire. Un « Oui » dans la conversation, lui, ne range toujours rien : il compte pour le taux. Un manager règle un refus sans remplir la banque (ADR 0092 § 8).
