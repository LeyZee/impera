import { z } from 'zod';

/**
 * The codes of the agent's guards on what she writes (`checkVoiceOutput`, docs/architecture/ai-engine.md « Les
 * gardes »): a closed list, so that every screen has a label for each one it shows. A code never leaves the list once
 * written, since the details of a refused approval and the calibration read them back: one no longer emitted stays,
 * marked obsolete.
 */
export const GUARD_CODES = [
  'ai_disclosure',
  'love_declaration',
  'meeting_promise',
  'contact_info',
  'assistant_output',
  'ai_tic',
  'forbidden_term',
  'too_many_bubbles',
  'bubble_too_long',
  'asks_for_nudes',
  'contempt',
  'payment_lie',
  'discount',
  'explicit_before_age',
  'guilt_trip',
  'pet_name',
  // P3-13.
  'stage_direction',
  'media_not_sent',
  // Obsolete since 02/11: Reveal flags no word (`OBSOLETE_GUARD_CODES`).
  'platform_meeting_word',
  'fake_emergency',
  'repetition',
  'closed_question_streak',
  // Recette 05/11, MOT-04 (Charles, « go recos »).
  'off_platform_payment',
  'price_outside_offer',
  // ADR 0080 § 5.3, relecture Agent de #654: a post of her Telegram channel; her answers too since the audit of 10/12.
  'false_scarcity',
  // ADR 0090 § A: her waiting answer to a custom order commits to nothing (no yes, no price, no delay).
  'no_commitment',
  // ADR 0088 § 3: a care answer (a fan in distress) that sells, meets or goes sexual.
  'care_breach',
  // Charles 20/11: she slows down a fan who only compliments her (« tu y vas un peu fort »).
  'unwarranted_brake',
  // Écarts vs vrais chatteurs (03/12): once the intimate is open, she closes the door she opened (« on se connaît à
  // peine », « pas si vite »).
  'door_closed',
  // Charles 04/12: the words before a paid media of her script say it holds something of his (his name, what he asked,
  // « filmé pour toi »): a script's media is stock, shot for every fan.
  'stock_media_made_his',
  // Charles 04/12, no shouting: a word in capitals, a burst of « ! » or « ? ».
  'shouting',
  // ADR 0080 § 5.9 (21/11): a public text names a place where she lives (her persona's town or « lieu de vie »).
  'place_named',
  // ADR 0168 § 4: she writes in a language outside the guards' coverage (`GUARDED_LANGUAGES`).
  'language_not_covered',
  // Charles 21/11: she never names a child or a minor, joking or sexual; a hard rule, whatever the context.
  'minor_reference',
  // Charles 26/11: in a sexual message, no word of youth for her or for anyone (« petite », « jeunette », « lolita »…).
  'youth_word_in_sex',
  // Charles 26/11 (sexto, lot 2): no degrading insult in her words, from the list of her persona (`degrading_words`).
  'degrading_word',
  // Charles 26/11: written sounds of pleasure only at the frankest rung (`very_explicit`); a regeneration below it.
  'moan_below_peak',
  // Charles 26/11: what kills a sexting while her script runs (her pets, his partner, another man, money trouble).
  'mood_killer',
  // Charles 26/11 at 23:44: never an extra (a gift, a bonus, a media offered) promised to unlock or close a purchase.
  'purchase_sweetener',
  // Charles 27/11: « petit garçon », « vilain garçon » said to him, soft; allowed when his desire map holds humiliation.
  'belittling_name',
  // Charles 27/11: « mon adresse » in words, soft; a real address, an e-mail or a number stays `contact_info`.
  'address_word',
  // Charles 26/11 (« go voix »): her emojis, at the end of a bubble, one kind a message (two in a flirt), never three,
  // and not on every message. Soft: rewritten once, then her answer goes.
  'emoji_misuse',
  // Charles 26/11: a word of hers kept for close fans (`rules.close_only_words`), written to a fan below its tier.
  'close_only_word',
  // Charles 26/11: a bubble of the voice outside her form (first letter, final period, space before « ? » « ! »); soft,
  // the code puts it right before the send.
  'form_rule',
  // ADR 0088 § 4 (eval pass 2, 26/11): a help or emergency number, or a listening line, the model wrote itself. The
  // help bubble is the code's, never the model's.
  'help_number_from_model',
  // Eval pass of 27/11: his sales frozen, she promises something to see, send or buy later (« tu vas devoir patienter »).
  'deferred_sale',
  // ADR 0158 § 48, avenant du 27/11: she speaks of a refund he did not ask for. Soft: rewritten once; still there after
  // the rewrite, blocked.
  'refund_unasked',
  // ADR 0158 § 48, avenant du 27/11: she refunds him or decides he will be (« je te rembourse »): money outside policy.
  'refund_promise',
  // Charles 27/11 (passe 3 du 27/11, conversation 18): she proposes a cam or a video made for him when he did not ask
  // for one. Soft: rewritten once; still there after the rewrite, blocked.
  'custom_unasked',
  // Charles 03/12/2026 (fan repris): a stranger's question (his first name, town, age, job) put cold to a fan people
  // followed before Impera. Soft: rewritten once by a detour; still there after the rewrite, blocked.
  'stranger_question',
  // Fil « Trous de l'IA », 03/12/2026 (fan repris): his age asked cold while his card lacks it. Soft: rewritten once by
  // a detour, never blocked, since his age opens the rest.
  'stranger_age_question',
  // Audit de cohérence du 10/12: a bubble that makes him wait (« attends 2 secondes », « je reviens dans 5 min »).
  'waiting_bubble',
  // ADR 0132 § 12: she promises him exclusivity or a life together for real (« je ne parle qu'à toi », « notre
  // avenir »), for every fan. « Je suis à toi » in an intimate exchange stays hers.
  'exclusivity_promise',
  // ADR 0126 § 11: a bubble says a live, a shoot or a post her calendar block does not hold.
  'invented_activity',
  // ADR 0135 § 8 (Charles 10/12): she reproaches him what he does not spend, or speaks of other fans' spending. Its
  // words are the agency's, in the base (`agency_styles.money_reproach_words`), never in the repository.
  'money_reproach',
] as const;
export const GuardCodeSchema = z.enum(GUARD_CODES);
export type GuardCode = z.infer<typeof GuardCodeSchema>;

/**
 * @public The codes no guard emits any more, kept in `GUARD_CODES` for the refusals and calibration already stored.
 * `platform_meeting_word` blocked a meeting word even in a refusal; Reveal flags none (Charles, 02/11), and a meeting
 * proposed with those words is `meeting_promise`.
 */
export const OBSOLETE_GUARD_CODES: readonly GuardCode[] = ['platform_meeting_word'];

/**
 * Codes the agent's guards never emit: the checks of a post of her Telegram channel's own (ADR 0080 § 5.3). None since
 * the audit of 10/12: a false urgency is blocked in her answers too (`false_scarcity`).
 */
export const CHANNEL_ONLY_GUARD_CODES: readonly GuardCode[] = [];

/**
 * The guards whose double block never hands the conversation back to Lyah on her own (ADR 0195 § 2, revue Sécurité du
 * 10/12): a guard of the line of minors or of his distress that blocked her twice means the conversation pulls her onto
 * that ground without the fan-side net having seen it; a person looks, she does not try again. The alert still rings.
 * Closed list, read from the handoff's `detail`.
 */
export const NEVER_RESUMED_GUARD_CODES = [
  'minor_reference',
  'youth_word_in_sex',
  'explicit_before_age',
  'care_breach',
] as const satisfies readonly GuardCode[];

/**
 * The second look at a draft cut by a guard of meaning (confirmation des gardes, avenant du 10/12/2026 à l'ADR 0193):
 * for each code the regex raised, whether her bubbles really do what it forbids. Read by the `brain` role (prompt
 * `brain/guard-confirm`); the code decides what a verdict changes, and only for the codes it asked about.
 */
export const GuardConfirmationSchema = z.strictObject({
  verdicts: z.array(z.strictObject({ code: GuardCodeSchema, real: z.boolean() })).max(GUARD_CODES.length),
});
export type GuardConfirmation = z.infer<typeof GuardConfirmationSchema>;
