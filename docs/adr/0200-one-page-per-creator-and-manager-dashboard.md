# 0200. Une seule page par créatrice, et un Dashboard à part pour le manager

Statut : proposed (décisions de Charles le 21/12/2026, cartes « Oui, une seule page », « Le registre des ventes », « Oui, comme aujourd'hui » et « Ok maquette, code les deux ») ; numéro provisoire
Date : 2026-12-21
Précise : 0078 (chiffres de l'agence), 0134 § 3 (sélecteur « Toutes »), 0149 (fiche à sept onglets), 0188 (« À toi »). Ne remplace aucune ADR.

## Contexte

L'audit des dashboards du 21/12 a montré qu'une créatrice avait deux pages qui disaient la même chose avec des chiffres différents : son Dashboard (`/?creatrice=`) et l'onglet Aperçu de sa fiche. Et qu'un manager ouvrait le Dashboard du propriétaire, qui parle d'abord du mois, alors que son travail est de savoir qui répond aux fans maintenant.

## Décision

1. **Une créatrice a une seule page : l'Aperçu de sa fiche.** `/?creatrice=` y mène pour le propriétaire et le manager. Le Dashboard est celui de toute l'agence, quel que soit le choix du sélecteur. Un membre qui ne lit pas les chiffres de l'agence garde l'écran d'avant.
2. **L'Aperçu ne dit chaque chose qu'une fois** : son mois, ce qui attend sur elle, quatre chiffres, Lyah, qui répond, sa semaine, puis les analyses repliées sous la réponse qu'elles donnent, et sa mise en route au pied.
3. **Le manager a son propre Dashboard** (`screens/dashboard/manager/`). Dans l'ordre : qui répond ce soir et jusqu'à quand, ce qui l'attend, les fans que personne ne tient, les rapports à valider, puis le mois, l'équipe et ses créatrices. Il continue de lire la part de l'agence et celle des créatrices.
4. **« Ce soir » se lit dans le calendrier de l'équipe**, sans nouvelle route : le créneau en cours et le suivant. Une heure est tenue par un shift dont le membre est là, ou par Lyah en Automatique ; en Copilote elle attend un humain, l'heure est donc un trou. « Trouver quelqu'un » ouvre le panneau de shift du Planning sur le premier trou.
5. **Un rapport se valide depuis le Dashboard** quand Reveal ne le contredit pas, avec les mêmes cinq secondes pour annuler ; un écart se tranche dans Équipe › Rapports, là où il est détaillé.
6. **Un échange de shift n'est « à toi » que s'il t'est proposé** : c'est le collègue qui l'accepte, pas l'agence (ADR 0031).

## Conséquences

- Aucun contrat ni droit ne change : les deux pages lisent des routes qui existaient, le serveur filtre comme avant.
- Le Dashboard d'une créatrice (`DashboardPage`) ne sert plus qu'aux membres sans les chiffres de l'agence.
- « Plus tard » de « À toi » (ADR 0188) n'est pas sur le Dashboard du manager : il y a quatre lignes, le reste derrière « Et N autres ».
