# 2026-12-23 — La vente et l'envoi des médias testés de bout en bout — done
Fait : parcours complet sur FakeReveal par le chemin de production (`script-staircase.integration.test.ts` : import, reconnaissance, catalogue, historique, envoi, achat, étape suivante, fin offerte, autre script plus tard) et ses pannes (réponse perdue, prix changé, média retiré, tarif réduit, Reveal en panne). Défauts corrigés : déroulé jamais fermé, fin offerte jamais envoyée, étape payante partie sans prix, fan taquiné pour une étape jamais reçue.
Pas fait : aucun envoi réel sur Reveal, aucune lecture de la base de production, aucun appel d'IA payant.
Décisions : avenant du 23/12/2026 de l'ADR 0098 (la fin d'un déroulé).
Découvertes : `human_took_over` et `no_answer` (ADR 0098 §§ 10-11) ne sont appelés par aucun code. `sendMedia` (vocal du coffre) n'a aucun appelant : Lyah n'envoie de média que par une étape de script. Un GIF posé sur un script Reveal n'est pas lu par le connecteur, sa forme réelle n'a pas été vue. Au retour d'un fan un autre soir, son premier message ferme l'ancien déroulé et un nouveau script ne s'ouvre qu'au message suivant.
Candidats à suppression : aucun.
Vérifié : voir la PR.
