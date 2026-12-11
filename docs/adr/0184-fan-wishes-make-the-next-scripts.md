# 0184. Envies des fans : ce que les payeurs veulent voir, regroupé par le code, fait la tenue du prochain script

Statut : accepted (Charles, 10/12/2026 : « Accepter les décisions écrites déjà codées mais restées proposées. Oui, en bloc » ; demande de Charles du 04/12/2026 ; plan et maquette validés le 04/12 à 14 h 33 UTC, « Go, plan et écran tels quels » ; déclencheurs et tenue automatique choisis le 04/12 à 14 h 37 UTC, « Automatique, je peux changer » ; fil « Proposer des scripts selon les envies des fans »)
Date : 2026-12-04
Précise : l'ADR 0085 (fiche du fan), l'ADR 0098 § 6 et son amendement du 26/11 (carte du désir, score de fantasme), l'ADR 0056 § 2 (demande de script), l'ADR 0128 § C (stock), l'ADR 0131 (goûts).

## Contexte

Charles (04/12) : ce que les payeurs et les baleines disent vouloir voir doit donner des idées de scripts à demander à la créatrice : ce qui revient le plus, ce qui manque. Une question posée à l'aftercare, tenue en base, fait aussi dire au fan ce qu'il aimerait voir. La réponse entre dans la fiche du fan comme toute envie (`outfits`, `desires`). Rien ne regroupe aujourd'hui ces envies entre fans.

## Décision

### 1. Une envie est un élément de sa fiche

- Une envie est un élément des cases `outfits` ou `desires` de la fiche d'un fan, encore vraie, dans ses mots. Le code n'en invente aucune et n'appelle aucun modèle : la fiche est déjà écrite par `fans.read_card` et corrigée par les chatteurs.
- Un thème interdit (Sécurité, #1043) n'est jamais compté ni montré. Une envie qui touche ses limites de persona (jamais fait, jamais montré, dégoûts) est comptée à part, « écartée », jamais proposée.

### 2. Le code regroupe et compare, avec les mots de l'agent

- Les envies se regroupent par leurs mots porteurs (`wishKeyOf`, les mots du score de fantasme : ordre, accents, pluriel lus pareil). Un fan compte une fois par envie ; le libellé est la tournure la plus dite.
- Une envie est **couverte** par un script jouable quand le score de fantasme de l'agent la lui ferait proposer (`scriptMeetsWish`) : jamais un second avis.
- Trois états : **Aucun script** ; **Déjà reçu** (des scripts la montrent, mais certains fans qui la veulent les ont tous déjà reçus) ; **Couverte**.
- Une envie dite par **un seul fan** n'est ni montrée ni proposée : c'est sa tournure, elle peut porter un détail de sa vie (plancher de confidentialité, pas un réglage de la méthode).
- Un fan dont l'âge est mis en doute, qui a été bloqué et signalé comme mineur, à qui rien ne s'écrit, ou dont les drapeaux ne se lisent plus (échec fermé) n'est jamais compté : ses envies ne remontent pas et ne décident d'aucun script (Sécurité, 04/12).
- Une envie **vaut un script** quand au moins N fans la veulent sans qu'aucun script puisse encore la leur offrir. Ordre : les plus de fans non servis, puis de baleines, puis de dépense.

### 3. Réglages de Charles, éteint par défaut

`creators.settings.fanWishes` (`FanWishesSettingSchema`) : l'interrupteur, la fenêtre en jours, le palier minimum, le nombre de fans. Rien n'est écrit dans le dépôt ; tant qu'un nombre manque, rien n'est proposé. Le propriétaire seul l'écrit, audité (`creator.fan_wishes`), dans Créatrices › Compte › Envies des fans ; la vue Scripts › Envies en dit une ligne (« Compté : … Réglé dans Compte ») et y renvoie, comme la maquette validée.

### 4. Qui lit

`GET /v1/creators/:id/fan-wishes` : le propriétaire et un manager actif qui l'a sur sa liste, sous la RLS de la créatrice ; un manager sans elle sur sa liste reçoit le même refus que pour toute route d'une créatrice (`creator_forbidden`). Jamais un nom de fan ni son identifiant Reveal. La créatrice ne le voit pas (ADR 0042).

### 5. Ce qui déclenche une demande (lot suivant)

- Les déclencheurs disent **quand** : la cadence (ADR 0056 § 2), le stock (ADR 0128 § C), et une **baleine à court** (moins de scripts jamais reçus que le seuil de Charles : la demande avance, alerte ambre à l'agence, une par baleine et par période).
- Les envies disent **quoi** : la prochaine demande prend pour tenue l'envie qui vaut un script en tête (celles des baleines d'abord quand une baleine a déclenché), posée automatiquement ; l'agence la change ou la retire avant le départ. Les envies seules ne déclenchent jamais de demande.
- Elle reçoit sa demande et ses cartons comme d'habitude, jamais les fans ni la raison.

### 6. Jamais de promesse

Lyah ne promet jamais au fan un média à venir : une envie n'entre jamais dans un prompt comme une chose à venir. Le script tourné passe d'abord chez ceux qui l'ont demandé, par le score de fantasme déjà en place.

## Conséquences

- L'agence voit ce que ses payeurs veulent et ce qui manque, sans coût d'IA.
- La couverture est celle que l'agent applique : un script tourné pour une envie lui sera vraiment proposé.
- Les envies dépendent de la fiche : une fiche mal remplie donne un tableau pauvre.

## Alternatives rejetées

- **Une table d'envies à part, écrite par un appel de modèle** : un coût de plus et une seconde lecture de la fiche, qui la contredirait.
- **Le vocabulaire fermé des tenues seul (ADR 0083)** : les fans parlent aussi de scénarios ; les mots de l'agent couvrent les deux.
- **Une demande de script par envie** : trop de demandes pour la créatrice, du bruit.
