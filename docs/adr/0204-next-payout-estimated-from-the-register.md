# 0204. Le prochain virement de Reveal est estimé depuis le registre des ventes, jamais lu

- Statut : acceptée
- Date : 2026-12-24
- Validée par : Charles, « OK maquette » le 24/12/2026
- Complète : l'ADR 0050 (registre des ventes) et l'ADR 0106 § 6 (TVA du virement)

## Contexte

L'agence verse ses chatteurs avec l'argent que Reveal lui envoie, et Paie ne disait rien de cet argent. La clé officielle donne les ventes et les remboursements, pas les virements. Le guide public de Reveal ([`reveal-guide.netlify.app`](https://reveal-guide.netlify.app)) donne la règle : virements automatiques le 1er et le 14, une vente versée après 15 jours, 100 € HT au moins, sinon le montant attend le suivant ; un remboursement arrivé après un virement est retiré du suivant ; une demande de remboursement retient la vente le temps de la décision.

## Décision

1. **Une estimation, dite comme telle.** Paie › Quinzaine montre au propriétaire « Prochain virement, environ tant », sur la quinzaine en cours et la dernière close. Le montant est la part de l'agence seule, hors TVA ; la TVA est dite à part (ADR 0106). La paie ne lit jamais ce montant.
2. **La règle de Reveal est à un seul endroit**, `connectors/domain/next-payout.ts` : jours, délai, minimum. Ce n'est pas un réglage de l'agence : c'est la règle publique d'une plateforme, qui change quand son guide change. Une plateforme sans règle connue n'a pas d'estimation.
3. **Une vente est dans un virement** si elle a 15 jours ce jour-là et n'était pas dans un virement déjà parti. Les six virements passés sont rejoués pour savoir lequel est parti en dernier : un montant sous le minimum attend, avec ses ventes.
4. **Trois retraits, chacun sur sa ligne** : remboursée avant le virement, en cours d'étude, remboursée après avoir été versée.
5. **Les demandes en cours sont relues chez Reveal**, toutes les dix minutes au plus : le registre garde le statut de la première lecture. Seuls des numéros de vente restent, en mémoire. Si Reveal ne répond pas, l'écran le dit ; rien n'est compté à zéro en silence.
6. **Un seul minimum pour l'agence** : le guide décrit un virement d'agence unique, avec le détail par créatrice. Les ventes d'une créatrice pas encore reliée comptent aussi.

## Conséquences

- Aucune migration, aucune écriture. Une route en lecture, réservée au propriétaire.
- L'écran dit ce qu'il ne voit pas : un boost ou un abonnement payé avec le solde, le parrainage. Le montant exact est dans Reveal, Paramètres › Virements.
- Limites connues : l'heure de coupure n'est pas publiée (un remboursement du jour du virement va au suivant) ; une demande refusée repart pour 15 jours sans que la clé le montre, la vente revient donc trop tôt dans l'estimation ; une demande sur une vente déjà versée n'est pas lue ; si les virements automatiques sont coupés dans Reveal, rien ne part.

## Alternatives écartées

- **Lire les virements par la session capturée** : la clé officielle suffit pour une estimation (ADR 0050 § 1).
- **Enregistrer chaque changement de statut dans le registre** : une migration et une relecture permanente pour une seule ligne d'écran.
- **Un réglage pour les jours et le minimum** : l'agence ne les choisit pas.
