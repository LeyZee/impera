# 2026-12-26 — Répondre aux fans par la clé, session morte — review
Fait : un texte approuvé en Copilote part avec la clé d'agence quand la session Reveal est expirée (ADR 0213 §§ 10 à 14, migration 0383, `REVEAL_KEY_SENDS` éteint, plafond `REVEAL_KEY_SENDS_PER_DAY`) ; jamais deux fois le même message, réponse perdue comprise ; un texte refusé par Reveal est dit dans le Suivi.
Pas fait : scripts et médias payants par la clé, clé d'envoi séparée (ADR 0213 § 8, condition avant d'allumer), annonce des nouveaux messages.
Décisions : avenant du 26/12 au soir à l'ADR 0213.
Découvertes : les écrans disent « Lyah ne répond plus » dès que la session expire ; à revoir (maquette) avant d'allumer l'interrupteur.
Candidats à suppression : aucun.
Vérifié : contre FakeReveal et Postgres de test ; rien essayé sur le vrai Reveal.
