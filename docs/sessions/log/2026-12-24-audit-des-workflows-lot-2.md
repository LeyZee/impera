# 2026-12-24 — Audit de tous les workflows, second lot : les six écrans validés — content-drops, custom-orders, web

Fait : les six écrans de la maquette validée par Charles (« Ok maquette, code les six ») et leur serveur. Une vidéo, une photo ou une note commandée par un fan se dépose depuis sa commande et lui reste liée : l'agence est prévenue, la voit, l'envoie, et « Marquer envoyée » ferme les deux ; « Ce n'est pas la bonne » la redemande à la créatrice avec une phrase. Le repérage des time wasters, le seuil de vente, le stock demandé à la créatrice, la performance d'un script et le départ d'un membre à une date ont leur champ ou leur écran.
Aussi : « Valide la semaine de… » dans « À toi » du propriétaire, qui ouvre la bonne semaine ; un shift au nom d’un membre parti n’a rien à enregistrer.
Pas fait : rien de la maquette.
Décisions : ADR 0159 amendée (Mise en œuvre). Migration `0368_custom_order_drop.sql`, numéro provisoire.
Découvertes : une commande annulée alors que la créatrice a déjà déposé laisse son dépôt « Pour une commande » dans Créatrices › Contenu ; il ne part nulle part.
Candidats à suppression : aucun.
Vérifié : tests unitaires, intégration et web, contrôles statiques ; joué de bout en bout dans la démo inventée (dépôt au téléphone, « Ce n’est pas la bonne », nouveau dépôt, « Marquer envoyée »). Aucun envoi réel.
