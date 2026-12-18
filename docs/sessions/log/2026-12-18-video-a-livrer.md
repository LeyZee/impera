# 2026-12-18 — Une vidéo à livrer — done
Fait : dans Commandes de fans, une commande faite à elle de faire montre son délai (« À livrer avant … », « Encore 2 jours pour la livrer. », puis « En retard » en rouge), ce qu'il demande, « Déposer la vidéo » (son Contenu) et « Je n'y arriverai pas à temps », qui prévient l'agence une fois (« L'agence est prévenue »). Le filet prévient aussi l'agence quand le délai de livraison est passé. Alerte « Vidéo en retard », fermée aux chatteurs. Migration 0333 (type d'événement, code d'alerte, index unique par commande).
Tests : domaine du délai (`delivery.test.ts`), routeur d'alertes, intégration `custom-order-answers` (délai lu, « pas à temps » une fois, 409 avant paiement et pour une cam, 404 pour une autre créatrice) et `custom-order-unanswered` (vidéo en retard prévenue une fois), modèle et page web.
Décisions : le délai court depuis le paiement, ou depuis son oui quand rien n'est payé d'avance ; sans « Délai de livraison » saisi, rien n'est dû ; la livraison reste marquée par l'agence (« Livrée »).
Reste : rien sur la part de la modèle des commandes ; captures à valider par Design.
Découvertes : aucune.
