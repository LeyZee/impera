# 2026-12-26 — Répondre aux fans par la clé, session morte — review
Fait : un texte approuvé en Copilote part avec la clé d'agence quand la session Reveal est expirée (ADR 0213 §§ 10 à 14, migration 0383, `REVEAL_KEY_SENDS` éteint, plafond `REVEAL_KEY_SENDS_PER_DAY`) ; jamais deux fois le même message, réponse perdue comprise ; un texte refusé par Reveal est dit dans le Suivi ; quand on ne sait pas si le message est parti, le Suivi et le Dashboard envoient regarder dans Reveal avant de renvoyer.
Fait aussi : l'étape d'un script, média payant compris, part par la clé sous les mêmes conditions (ADR 0213 §§ 15 et 16).
Fait aussi : relecture de la conversation avant chaque envoi, Lyah s'arrête derrière un chatteur et se retire en Automatique (§ 17) ; un refus de Reveal ferme l'envoi au premier essai, un texte refusé n'est plus redemandé (§ 18).
Fait aussi : « En train d'écrire » (§ 19, `REVEAL_TYPING`) et la story à laquelle il répond, vue par Lyah (§ 20, `REVEAL_STORY_SIGHT`), éteints tous les deux ; les appels de la clé partagés, réponses aux fans d'abord (§ 21).
Fait aussi : les droits de la clé relus chaque jour (§ 23) et une clé d'envoi séparée, fermée au moindre doute (§ 24).
Fait aussi : « Retirer » un message, « Peut-être parti » réglé par une personne (§§ 25 et 26), la clé d'envoi dans Réglages, la session expirée relayée par la clé dite en ambre (§ 27).
Pas fait : annonce des nouveaux messages ; ligne « sessions IA » de « À traiter » ; captures et relecture Design des nouveaux écrans.
Décisions : avenant du 26/12 au soir à l'ADR 0213.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : contre FakeReveal et Postgres de test ; rien essayé sur le vrai Reveal.
