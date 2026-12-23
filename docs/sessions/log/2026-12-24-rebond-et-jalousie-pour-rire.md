# 2026-12-24 — Le rebond drôle comme premier réflexe, et la jalousie pour rire — agent, voix
Fait : suites du test à l'aveugle (`VOICE_LEADS` ne gagne pas, il reste éteint). Cerveau 1.33.0 : en conversation ordinaire, `replyBrief` cherche d'abord le détail de son message à pousser trop loin, ou dit d'écouter quand c'est grave. Voix 1.34.0 : rebondir avec humour passe avant reformuler, compatir ou questionner ; un petit tracas raconté avec légèreté se taquine, un vrai mal-être s'écoute. Jalousie : `jealous-play.ts`, elle peut soupçonner une rivale pour rire si sa fiche le permet, jamais avec un fan attaché à elle, fragile ou en difficulté (avenant de l'ADR 0098, § 18). Textes : la ligne de l'essai `VOICE_LEADS` et le détail de l'interrupteur dans la fiche.
Pas fait : la passe d'évals (Bilan). Le ton se juge sur de vraies réponses, au prochain essai dans le Playground.
Décisions : la garde ne juge pas l'humour, seul le prompt y pousse ; quand jouer la jalouse est décidé par le code. La mémoire « une fois » est celle de l'historique lu, pas un réglage.
Découvertes : `VOICE_LEADS` et `pnpm blind-pairs` ont perdu leur essai ; les retirer est un lot à part.
Candidats à suppression : aucun (voir Découvertes).
Vérifié : `pnpm check`, tests de `agent`, `playground` et `packages/llm`.
