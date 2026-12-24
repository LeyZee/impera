# 2026-12-24 — Trois leviers de vente pour Lyah — terminé
Fait : (1) avenant à l'ADR 0156 : quand un fan qui n'a jamais rien acheté parle d'autre chose juste après une étape payante, elle lui demande une fois si ça s'ouvre bien chez lui (`checksOpening`), et l'aide au paiement nomme le vrai bouton de Reveal ; (2) avenant à l'ADR 0128 : elle peut tenter le switch avant son délai avec un fan qui drague, seul et libre (`readyTonightOf`) ; (3) avenant à l'ADR 0110 : la bienvenue et le rappel d'expiration ne comptent plus comme une réponse au fan (`isAutomation`).
(4) « ma carte ne passe pas » (`paymentBlockOf`) : jamais acheté, une seule aide, puis un refus si l'excuse revient sans rien préciser ; un payeur garde le bénéfice du doute.
Pas fait : ce qui s'affiche après le bouton de paiement (carte, refus de la banque) n'a pas été vu ; elle demande donc au fan ce qu'il voit. Pas de passe d'évals (quota xAI vide) : les phrases de la voix n'ont pas été jugées avec un vrai modèle.
Reste avant fusion : jouer `payment-help-card-refused` et `payment-help-excuse-again` (consigne du cerveau 1.34.0) avec un vrai modèle ; faire passer #1340 avant, sinon l'âge pas encore dit bloque presque toujours le premier soir.
Décisions : le compte de messages ignorés pour un refus ne change pas ; après une esquive, plus d'essai anticipé avec ce fan.
Découvertes : `fanAwaitsAnswer` lit la date du dernier message sortant, automatismes compris : un envoi bloqué, ou un brouillon refusé, après une bienvenue ne garde pas le fan en attente.
Candidats à suppression : aucun.
