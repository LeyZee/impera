# 2026-12-24 — Les conversations lues par la clé quand la session expire — review
Fait : quand la session Reveal d'un compte expire, la clé de l'agence prend le relais pour lire les messages des fans, chaque minute (`connector.read_by_key`, migration 0372). Rien n'est enregistré avant d'avoir retrouvé les messages de la session sous les mêmes identifiants. Le Copilote continue de préparer ses brouillons ; aucun envoi ne part. Au retour de la session, les fans qui attendent ont leur réponse. Les textes « rien n'est lu » deviennent « Lyah n'envoie rien », vrais dans les deux cas.
Pas fait : l'historique d'avant Impera, la note du fan (ADR 0018), le relais quand Reveal ne répond plus sans que la session soit expirée.
Décisions : ADR 0050, avenant du 24/12/2026 au soir.
Découvertes :
- L'export ne donne ni la sorte d'un média, ni la réponse à une story, ni le nom de qui écrit : la session complète à son retour, sauf la réponse à une story et le rappel de fin d'abonnement, qui restent sans origine.
- Jamais vu rempli dans l'export : l'état d'achat d'un contenu, le Mass DM et le script d'un message.
Candidats à suppression : `ops:reveal-export-shape` (la lecture d'essai a servi).
Vérifié : voir la PR.
