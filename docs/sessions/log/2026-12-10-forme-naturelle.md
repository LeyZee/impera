# 2026-12-10 — Forme naturelle : bulles et questions selon le moment — agent, voix
Fait : interrupteur `NATURAL_FORM` (éteint par défaut, `.env.example`), lu par les brouillons et le playground. Allumé : budget de bulles = plafond `NATURAL_MAX_BUBBLES` (une seule bulle pour une relance, un au revoir ou un fan qui fait perdre du temps), la garde `too_many_bubbles` lit ce plafond ; ligne « Questions » de la consigne : autant que pertinentes, après un achat aussi ; le rythme ne retire la question qu'après deux réponses de suite qui en posaient ; quand il lui demande de parler d'elle (`asksAboutHer`), une ligne le dit à la voix et ses bulles peuvent être deux fois plus longues, comme en pleine action. Éteint : la consigne dit « Questions : au plus une. », ce que le prompt disait avant (prompt voix 1.28.0, la phrase déplacée dans la consigne).
Pas fait : rien de payant lancé ; la comparaison se fait au playground en allumant l'interrupteur, ou avec `pnpm fan-sim --natural-form`.
Décisions : le plafond reste un nombre technique (pas un seuil de la méthode) ; les relances ne changent pas.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests `packages/llm`, `agent` et `playground` de l'API, `compose-natural-form.test.ts`.
