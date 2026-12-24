import {
  ACTIVE_SELLING_FIELDS,
  BANKED_OBJECTION_KINDS,
  DESIRE_BAND_FLOORS,
  KycSlotSchema,
  OBJECTION_KIND_LABELS,
  OBJECTION_REPLIES_MAX,
  OBJECTION_REPLY_MAX_LENGTH,
  PERSONA_BOUNDS,
  PERSONA_EMOJIS_MAX,
  PERSONA_OPTIONS,
  type PersonaAgentRules,
  type PersonaAgentSettings,
  type PersonaFollowUps,
  type PersonaNotifications,
  type PersonaStrategies,
  type BankedObjectionKind,
  type ObjectionReplies,
  type ObjectionReply,
} from '@impera/contracts';
import { useId, useState, type JSX, type ReactNode } from 'react';

import {
  CodeTag,
  Entries,
  Field,
  Fold,
  NumberInput,
  Picker,
  Segment,
  SwitchRow,
  TextArea,
  TextInput,
} from './fields';
import {
  activeSellingMissingLabel,
  activeSellingSet,
  activeSellingSummary,
  collectOrAll,
  desireHint,
  emojiKey,
  followUpsSummary,
  hoursLabel,
  issuesOf,
  minutesLabel,
  nudgesSummary,
  strategySummaries,
  type FieldIssue,
} from './model';

/**
 * « Réglages de l'agent » (ADR 0079 § 4): what the code applies, block by block, never a question of her sheet. Each
 * block edits its own part of `agent`; its fields read their issues and changes under the same path without `agent.`
 * (`strategies.kyc.max_messages`). The numbers the policy enforces carry « Règle stricte », said once per group
 * (CREA-08): on the title of the block or of the fold that holds the rules, never on each field.
 */

export interface TabProps<T> {
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly issues: readonly FieldIssue[];
}

/** Placed under a heading of the onglet Lyah, that already names the block and says « Règle stricte ». */
interface BareProps {
  readonly bare?: boolean;
}

/** Empty text, or only spaces, is « not given » (null) for the optional fields of the schema. */
export const orNull = (text: string): string | null => (text.trim() === '' ? null : text);

type AgentBehavior = PersonaAgentSettings['behavior'];

/** Numbers the policy enforces, side by side, under one title that carries the mark for the group. */
function Coded({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <div className="ps-coded">
      <p className="ps-coded__title">
        {title}
        <CodeTag />
      </p>
      {children}
    </div>
  );
}

/**
 * A block of a tab. Its title is a heading in ink above the labels it covers (CREA-17); `code` puts « Règle stricte »
 * on it once, for every field of the block.
 */
export function Block({
  title,
  lead,
  code = false,
  children,
}: {
  title?: string;
  lead?: ReactNode;
  code?: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="ps-block">
      {title === undefined ? null : (
        <h3 className="nv-h3 ps-block__title">
          {title}
          {code ? <CodeTag /> : null}
        </h3>
      )}
      {lead === undefined ? null : <p className="ps-lead">{lead}</p>}
      {children}
    </section>
  );
}

/**
 * How she writes, as the code applies it when sending: split messages, jealousy, stage directions, her short silence,
 * her pet names.
 * « Délai avant de répondre » is no longer shown (audit des onglets, 10/12): no code reads it, the rhythm of her
 * answers is the code's; its value stays in her versions untouched.
 */
export function AgentBehaviorTab({
  value: b,
  onChange,
  bare = false,
}: TabProps<AgentBehavior> & BareProps): JSX.Element {
  const id = useId();
  const set = <F extends keyof AgentBehavior>(field: F, v: AgentBehavior[F]): void => {
    onChange({ ...b, [field]: v });
  };
  return (
    <Block {...(bare ? {} : { title: 'Comportement', code: true })}>
      <SwitchRow
        label="Découper ses messages"
        path="behavior.split_messages"
        detail="Plusieurs bulles courtes plutôt qu’un long message."
        checked={b.split_messages}
        onChange={(v) => {
          set('split_messages', v);
        }}
      />
      <SwitchRow
        label="Elle peut jouer la jalouse"
        path="behavior.plays_jealous"
        detail="Pour rire, quand il parle d’une autre femme ou n’a pas eu le temps pour elle. Jamais avec un fan attaché à elle ou fragile."
        checked={b.plays_jealous ?? false}
        onChange={(v) => {
          set('plays_jealous', v);
        }}
      />
      <SwitchRow
        label="Elle écrit des didascalies"
        path="behavior.stage_directions"
        detail="« *rougit* », « (rires) ». Désactivé : elle n’en écrit pas."
        checked={b.stage_directions ?? false}
        onChange={(v) => {
          set('stage_directions', v);
        }}
      />
      <Field
        label="Silence court"
        id={`${id}-ss`}
        hint="Quand il la rabaisse ou se moque d’elle, elle dit une fois que ça l’a vexée, puis ne répond plus pendant ce temps. Une excuse, un achat ou un signe de détresse y met fin."
        path="behavior.short_silence_hours"
      >
        <NumberInput
          id={`${id}-ss`}
          unit="h"
          nullable
          bounds={PERSONA_BOUNDS.shortSilenceHours}
          value={b.short_silence_hours ?? null}
          onChange={(v) => {
            set('short_silence_hours', v ?? undefined);
          }}
        />
      </Field>
      <Field
        label="Au plus un silence court tous les"
        id={`${id}-ssg`}
        hint="Temps minimum entre deux silences pour un même fan. Il faut remplir les deux : si l’un est vide, elle ne se tait jamais."
        path="behavior.short_silence_gap_hours"
      >
        <NumberInput
          id={`${id}-ssg`}
          unit="h"
          nullable
          bounds={PERSONA_BOUNDS.shortSilenceGapHours}
          value={b.short_silence_gap_hours ?? null}
          onChange={(v) => {
            set('short_silence_gap_hours', v ?? undefined);
          }}
        />
      </Field>
      <Field
        label="Surnoms"
        id={`${id}-pet`}
        hint="Les seuls surnoms qu’elle donne aux fans : elle n’en utilise aucun autre."
        path="behavior.pet_names"
      >
        <Entries
          id={`${id}-pet`}
          values={b.pet_names}
          maxLength={30}
          placeholder="Ajouter un surnom"
          onChange={(v) => {
            set('pet_names', v);
          }}
        />
      </Field>
    </Block>
  );
}

type Strategy = PersonaStrategies[keyof PersonaStrategies];

/** Style and instructions, shared by the four strategies: instructions exist only for the custom style. */
function StyleFields<S extends Strategy>({
  value,
  onChange,
  options,
  path,
}: {
  value: S;
  onChange: (value: S) => void;
  options: readonly { readonly value: S['style']; readonly label: string }[];
  path: string;
}): JSX.Element {
  const id = useId();
  return (
    <>
      {/* What the two styles mean is said once, in the lead of the tab (CREA-09). */}
      <Field label="Style" path={`${path}.style`}>
        <Segment
          label="Style"
          options={options}
          value={value.style}
          onChange={(style) => {
            onChange({
              ...value,
              style,
              instructions: style === 'custom' ? (value.instructions ?? '') : null,
            });
          }}
        />
      </Field>
      {value.instructions === null ? null : (
        <div className="ps-reveal">
          <Field
            label="Comment elle doit faire"
            id={id}
            hint="Le ton et la manière, pas les chiffres : ceux-là sont réglés plus bas."
            path={`${path}.instructions`}
          >
            <TextArea
              id={id}
              value={value.instructions}
              maxLength={2000}
              onChange={(instructions) => {
                onChange({ ...value, instructions });
              }}
            />
          </Field>
        </div>
      )}
    </>
  );
}

/** The four strategies, in the order of a conversation, each one a fold that names what it holds. */
export const STRATEGY_KEYS = ['kyc', 'sexualization', 'script_launch', 'post_offer'] as const;
export type StrategyKey = (typeof STRATEGY_KEYS)[number];

/** What the four strategies mean, said once above them (CREA-09). */
export const STRATEGIES_LEAD = (
  <>
    Comment elle mène la conversation jusqu’à la vente, étape par étape. Les prix ne se négocient jamais : ce
    n’est pas un réglage. Pour chaque étape, le style par défaut suit la méthode de l’agence ; Personnalisé :
    tu écris comment elle doit faire.
  </>
);

export function StrategiesTab(props: TabProps<PersonaStrategies>): JSX.Element {
  return (
    <Block title="Stratégies" lead={STRATEGIES_LEAD}>
      {STRATEGY_KEYS.map((which) => (
        <StrategyFold key={which} which={which} {...props} />
      ))}
    </Block>
  );
}

/**
 * One strategy, folded: the onglet Lyah places each where it falls in a conversation, the texts of the scripts
 * between the launch of a script and what follows an offer.
 */
export function StrategyFold({
  which,
  value: s,
  onChange,
  issues,
  bare = false,
}: TabProps<PersonaStrategies> & BareProps & { readonly which: StrategyKey }): JSX.Element | null {
  const id = useId();
  const summaries = strategySummaries(s);
  const set = <F extends keyof PersonaStrategies>(field: F, v: PersonaStrategies[F]): void => {
    onChange({ ...s, [field]: v });
  };
  const at = (field: string): FieldIssue[] => issuesOf(issues, `strategies.${field}`);
  const openIf = (field: string): boolean | undefined => (at(field).length > 0 ? true : undefined);
  switch (which) {
    case 'kyc':
      return (
        <Fold title="Faire connaissance" summary={summaries.kyc} open={openIf('kyc')}>
          <StyleFields
            path="strategies.kyc"
            value={s.kyc}
            options={PERSONA_OPTIONS.strategyStyle}
            onChange={(v) => {
              set('kyc', v);
            }}
          />
          {/* CREA-11, accepted by Charles on 29/10: the list the code applies first, OnlyChat's free text after. */}
          <Field
            label="Infos à collecter"
            id={`${id}-c`}
            hint="Dans cet ordre. Celles retirées ne sont jamais demandées au fan."
            path="strategies.kyc.collect"
          >
            <Picker
              id={`${id}-c`}
              label="Infos à collecter"
              options={PERSONA_OPTIONS.kycSlots}
              values={s.kyc.collect ?? KycSlotSchema.options}
              placeholder="Ajouter une info"
              empty="Aucune info de ce nom"
              keepOrder
              onChange={(v) => {
                set('kyc', { ...s.kyc, collect: collectOrAll(v) });
              }}
            />
          </Field>
          <Field
            label="Autre chose à savoir (facultatif)"
            id={`${id}-t`}
            hint="Ce que la liste ne dit pas, en quelques mots."
            path="strategies.kyc.targets"
          >
            <TextArea
              id={`${id}-t`}
              rows={2}
              value={s.kyc.targets ?? ''}
              maxLength={500}
              onChange={(v) => {
                set('kyc', { ...s.kyc, targets: orNull(v) });
              }}
            />
          </Field>
          <Coded title="Limites de temps">
            <div className="ps-grid ps-grid--3">
              <Field label="Au plus, en messages" id={`${id}-m`} path="strategies.kyc.max_messages">
                <NumberInput
                  id={`${id}-m`}
                  unit="messages"
                  bounds={PERSONA_BOUNDS.kycMaxMessages}
                  value={s.kyc.max_messages}
                  onChange={(v) => {
                    set('kyc', { ...s.kyc, max_messages: v ?? Number.NaN });
                  }}
                />
              </Field>
              <Field
                label="Au plus, en temps"
                id={`${id}-d`}
                hint={
                  Number.isFinite(s.kyc.max_duration_minutes)
                    ? minutesLabel(s.kyc.max_duration_minutes)
                    : undefined
                }
                path="strategies.kyc.max_duration_minutes"
              >
                <NumberInput
                  id={`${id}-d`}
                  unit="min"
                  bounds={PERSONA_BOUNDS.kycMaxDurationMinutes}
                  value={s.kyc.max_duration_minutes}
                  onChange={(v) => {
                    set('kyc', { ...s.kyc, max_duration_minutes: v ?? Number.NaN });
                  }}
                />
              </Field>
              <Field
                label="S’il chauffe, le suivre après"
                id={`${id}-f`}
                hint="Avant, elle ramène doucement la conversation."
                path="strategies.kyc.min_hours_before_following"
              >
                <NumberInput
                  id={`${id}-f`}
                  unit="h"
                  bounds={PERSONA_BOUNDS.kycMinHoursBeforeFollowing}
                  value={s.kyc.min_hours_before_following}
                  onChange={(v) => {
                    set('kyc', { ...s.kyc, min_hours_before_following: v ?? Number.NaN });
                  }}
                />
              </Field>
            </div>
          </Coded>
        </Fold>
      );
    case 'sexualization':
      return (
        <Fold
          title="Sexualisation"
          code={!bare}
          summary={summaries.sexualization}
          open={openIf('sexualization')}
        >
          <StyleFields
            path="strategies.sexualization"
            value={s.sexualization}
            options={PERSONA_OPTIONS.strategyStyle}
            onChange={(v) => {
              set('sexualization', v);
            }}
          />
          <Field
            label="Elle lance le sujet après"
            id={`${id}-sx`}
            hint="Temps de relation avec le fan. S’il le lance avant, c’est la règle de « Faire connaissance » qui joue."
            path="strategies.sexualization.initiate_after_hours"
          >
            <NumberInput
              id={`${id}-sx`}
              unit="h"
              bounds={PERSONA_BOUNDS.sexualizationInitiateAfterHours}
              value={s.sexualization.initiate_after_hours}
              onChange={(v) => {
                set('sexualization', { ...s.sexualization, initiate_after_hours: v ?? Number.NaN });
              }}
            />
          </Field>
          <Field
            label="Elle ne l’ouvre qu’à partir d’une note de désir de"
            id={`${id}-sd`}
            hint={desireHint(s.sexualization.min_desire_to_open, DESIRE_BAND_FLOORS.playful)}
            path="strategies.sexualization.min_desire_to_open"
          >
            <NumberInput
              id={`${id}-sd`}
              unit="sur 100"
              nullable
              bounds={PERSONA_BOUNDS.sexualizationMinDesireToOpen}
              value={s.sexualization.min_desire_to_open ?? null}
              onChange={(v) => {
                // Emptied, the default applies: an absent key, which the saved version leaves out.
                set('sexualization', { ...s.sexualization, min_desire_to_open: v ?? undefined });
              }}
            />
          </Field>
          <Field
            label="Elle fait une pause après"
            id={`${id}-sp`}
            hint="Il esquive le sujet ce nombre de jours de suite, elle laisse reposer. Vide, elle retente chaque jour."
            path="strategies.sexualization.dodges_before_pause"
          >
            <NumberInput
              id={`${id}-sp`}
              unit="jours d’esquive de suite"
              nullable
              bounds={PERSONA_BOUNDS.sexualizationDodgesBeforePause}
              value={s.sexualization.dodges_before_pause ?? null}
              onChange={(v) => {
                set('sexualization', { ...s.sexualization, dodges_before_pause: v ?? undefined });
              }}
            />
          </Field>
          <Field
            label="Elle retente après"
            id={`${id}-spd`}
            hint="Jours sans relancer le sujet après ces esquives. S’il y vient lui-même, la pause s’arrête."
            path="strategies.sexualization.pause_days_after_dodges"
          >
            <NumberInput
              id={`${id}-spd`}
              unit="jours"
              nullable
              bounds={PERSONA_BOUNDS.sexualizationPauseDaysAfterDodges}
              value={s.sexualization.pause_days_after_dodges ?? null}
              onChange={(v) => {
                set('sexualization', { ...s.sexualization, pause_days_after_dodges: v ?? undefined });
              }}
            />
          </Field>
        </Fold>
      );
    case 'script_launch':
      return (
        <Fold
          title="Lancement des scripts"
          code={!bare}
          summary={summaries.script_launch}
          open={openIf('script_launch')}
        >
          <StyleFields
            path="strategies.script_launch"
            value={s.script_launch}
            options={PERSONA_OPTIONS.scriptLaunchStyle}
            onChange={(v) => {
              set('script_launch', v);
            }}
          />
          <Field
            label="Attendre au moins, avant un nouveau script"
            hint="Pour un même fan."
            id={`${id}-sc`}
            path="strategies.script_launch.cooldown_hours"
          >
            <NumberInput
              id={`${id}-sc`}
              unit="h"
              bounds={PERSONA_BOUNDS.scriptCooldownHours}
              value={s.script_launch.cooldown_hours}
              onChange={(v) => {
                set('script_launch', { ...s.script_launch, cooldown_hours: v ?? Number.NaN });
              }}
            />
          </Field>
          <Field
            label="Un script ne part qu’à partir d’une note de désir de"
            id={`${id}-sm`}
            hint={desireHint(s.script_launch.min_desire, DESIRE_BAND_FLOORS.hot)}
            path="strategies.script_launch.min_desire"
          >
            <NumberInput
              id={`${id}-sm`}
              unit="sur 100"
              nullable
              bounds={PERSONA_BOUNDS.scriptMinDesire}
              value={s.script_launch.min_desire ?? null}
              onChange={(v) => {
                set('script_launch', { ...s.script_launch, min_desire: v ?? undefined });
              }}
            />
          </Field>
          <Field
            label="Première vente, après au moins"
            id={`${id}-fsh`}
            hint="Temps de relation avec un nouveau fan avant qu’elle ouvre elle-même son premier script. Vide : pas d’attente."
            path="strategies.script_launch.first_sale_after_hours"
          >
            <NumberInput
              id={`${id}-fsh`}
              unit="h"
              nullable
              bounds={PERSONA_BOUNDS.scriptFirstSaleAfterHours}
              value={s.script_launch.first_sale_after_hours ?? null}
              onChange={(v) => {
                set('script_launch', { ...s.script_launch, first_sale_after_hours: v ?? undefined });
              }}
            />
          </Field>
          <Field
            label="Il paie puis se tait : pont offert après"
            id={`${id}-sbm`}
            hint="Minutes de silence après un achat avant qu’elle lui offre, une fois, le pont qui suit l’étape. Jamais une payante. Vide : éteint."
            path="strategies.script_launch.silent_bridge_minutes"
          >
            <NumberInput
              id={`${id}-sbm`}
              unit="min"
              nullable
              bounds={PERSONA_BOUNDS.scriptSilentBridgeMinutes}
              value={s.script_launch.silent_bridge_minutes ?? null}
              onChange={(v) => {
                set('script_launch', { ...s.script_launch, silent_bridge_minutes: v ?? undefined });
              }}
            />
          </Field>
          <Field
            label="Infos à connaître avant la première vente"
            id={`${id}-fsk`}
            hint="Parmi les infos à collecter. Vide : aucune."
            path="strategies.script_launch.first_sale_kyc"
          >
            <Picker
              id={`${id}-fsk`}
              label="Infos à connaître avant la première vente"
              options={PERSONA_OPTIONS.kycSlots.filter((option) =>
                (s.kyc.collect ?? KycSlotSchema.options).includes(option.value),
              )}
              values={s.script_launch.first_sale_kyc ?? []}
              placeholder="Ajouter une info"
              empty="Aucune info de ce nom"
              onChange={(v) => {
                set('script_launch', { ...s.script_launch, first_sale_kyc: v.length === 0 ? undefined : v });
              }}
            />
          </Field>
          <Field
            label="Hausse légère des prix dès l’étape"
            id={`${id}-slr`}
            hint="À partir d’elle, l’éditeur ne signale plus les fortes hausses : chaque étape payante reste seulement plus chère que la précédente. Vide : il les signale toutes."
            path="strategies.script_launch.light_rise_from_step"
          >
            <NumberInput
              id={`${id}-slr`}
              unit="de l’éditeur"
              nullable
              bounds={PERSONA_BOUNDS.scriptLightRiseFromStep}
              value={s.script_launch.light_rise_from_step ?? null}
              onChange={(v) => {
                set('script_launch', { ...s.script_launch, light_rise_from_step: v ?? undefined });
              }}
            />
          </Field>
          <Fold
            title="Vente active"
            summary={activeSellingSummary(s.script_launch)}
            open={
              activeSellingSet(s.script_launch) > 0 || openIf('script_launch.moment_threshold')
                ? true
                : undefined
            }
          >
            <p className="ps-hint">
              Chaque condition remplie apporte ses points ; le total, ramené sur 100, est comparé au score
              d’ouverture. Une info qui manque apporte seulement le pourcentage choisi de ses points. Tout
              vide : vente active éteinte.
            </p>
            {activeSellingSet(s.script_launch) > 0 &&
            activeSellingSet(s.script_launch) < ACTIVE_SELLING_FIELDS.length ? (
              <div className="nv-note nv-note--warn" role="status">
                {activeSellingMissingLabel(ACTIVE_SELLING_FIELDS.length - activeSellingSet(s.script_launch))}
              </div>
            ) : null}
            <Field
              label="Ouvrir un script dès un score de"
              id={`${id}-m-threshold`}
              path="strategies.script_launch.moment_threshold"
            >
              <NumberInput
                id={`${id}-m-threshold`}
                unit="sur 100"
                nullable
                bounds={PERSONA_BOUNDS.scriptMomentThreshold}
                value={s.script_launch.moment_threshold ?? null}
                onChange={(v) => {
                  set('script_launch', { ...s.script_launch, moment_threshold: v ?? undefined });
                }}
              />
            </Field>
            <Field
              label="Poids de son désir"
              id={`${id}-m-weightdesire`}
              path="strategies.script_launch.moment_weight_desire"
            >
              <NumberInput
                id={`${id}-m-weightdesire`}
                unit="points"
                nullable
                bounds={PERSONA_BOUNDS.scriptMomentWeight}
                value={s.script_launch.moment_weight_desire ?? null}
                onChange={(v) => {
                  set('script_launch', { ...s.script_launch, moment_weight_desire: v ?? undefined });
                }}
              />
            </Field>
            <Field
              label="Poids de sa sexualisation"
              id={`${id}-m-weightsexting`}
              path="strategies.script_launch.moment_weight_sexting"
            >
              <NumberInput
                id={`${id}-m-weightsexting`}
                unit="points"
                nullable
                bounds={PERSONA_BOUNDS.scriptMomentWeight}
                value={s.script_launch.moment_weight_sexting ?? null}
                onChange={(v) => {
                  set('script_launch', { ...s.script_launch, moment_weight_sexting: v ?? undefined });
                }}
              />
            </Field>
            <Field
              label="Poids de sa disponibilité"
              id={`${id}-m-weightavailability`}
              path="strategies.script_launch.moment_weight_availability"
            >
              <NumberInput
                id={`${id}-m-weightavailability`}
                unit="points"
                nullable
                bounds={PERSONA_BOUNDS.scriptMomentWeight}
                value={s.script_launch.moment_weight_availability ?? null}
                onChange={(v) => {
                  set('script_launch', { ...s.script_launch, moment_weight_availability: v ?? undefined });
                }}
              />
            </Field>
            <Field
              label="Poids de ce qu’elle sait de lui"
              id={`${id}-m-weightcard`}
              path="strategies.script_launch.moment_weight_card"
            >
              <NumberInput
                id={`${id}-m-weightcard`}
                unit="points"
                nullable
                bounds={PERSONA_BOUNDS.scriptMomentWeight}
                value={s.script_launch.moment_weight_card ?? null}
                onChange={(v) => {
                  set('script_launch', { ...s.script_launch, moment_weight_card: v ?? undefined });
                }}
              />
            </Field>
            <Field
              label="Une info qui manque compte pour"
              id={`${id}-m-unknownpercent`}
              path="strategies.script_launch.moment_unknown_percent"
            >
              <NumberInput
                id={`${id}-m-unknownpercent`}
                unit="% de son poids"
                nullable
                bounds={PERSONA_BOUNDS.scriptMomentUnknownPercent}
                value={s.script_launch.moment_unknown_percent ?? null}
                onChange={(v) => {
                  set('script_launch', { ...s.script_launch, moment_unknown_percent: v ?? undefined });
                }}
              />
            </Field>
          </Fold>
        </Fold>
      );
    case 'post_offer':
      return (
        <Fold title="Suivi d’offre" code={!bare} summary={summaries.post_offer} open={openIf('post_offer')}>
          <StyleFields
            path="strategies.post_offer"
            value={s.post_offer}
            options={PERSONA_OPTIONS.strategyStyle}
            onChange={(v) => {
              set('post_offer', v);
            }}
          />
          <Field label="Reproposer après un refus" id={`${id}-po`} path="strategies.post_offer.delay_days">
            <NumberInput
              id={`${id}-po`}
              unit="jours"
              bounds={PERSONA_BOUNDS.postOfferDelayDays}
              value={s.post_offer.delay_days}
              onChange={(v) => {
                set('post_offer', { ...s.post_offer, delay_days: v ?? Number.NaN });
              }}
            />
          </Field>
        </Fold>
      );
  }
}

/** Up to five delays, in hours after the fan's last message; kept sorted, so they are always increasing. */
function Delays({
  values,
  onChange,
}: {
  values: readonly number[];
  onChange: (v: number[]) => void;
}): JSX.Element {
  const id = useId();
  const [next, setNext] = useState<number | null>(null);
  const [min, max] = PERSONA_BOUNDS.followUpDelayHours;
  const canAdd =
    next !== null &&
    Number.isInteger(next) &&
    next >= min &&
    next <= max &&
    !values.includes(next) &&
    values.length < 5;
  return (
    <div className="ps-delays">
      {values.map((h) => (
        <span key={h} className="ps-entry">
          <span className="ps-entry__text">{hoursLabel(h)}</span>
          <button
            type="button"
            className="ps-entry__remove"
            aria-label={`Retirer la relance à ${hoursLabel(h)}`}
            onClick={() => {
              onChange(values.filter((v) => v !== h));
            }}
          >
            ×
          </button>
        </span>
      ))}
      {values.length < 5 ? (
        <form
          className="ps-delays__add"
          onSubmit={(event) => {
            event.preventDefault();
            if (next === null || !canAdd) return;
            onChange([...values, next].sort((a, b) => a - b));
            setNext(null);
          }}
        >
          <label className="sr-only" htmlFor={id}>
            Nouvelle relance, en heures
          </label>
          <NumberInput
            id={id}
            nullable
            unit="h"
            bounds={PERSONA_BOUNDS.followUpDelayHours}
            value={next}
            onChange={setNext}
          />
          <button type="submit" className="nv-btn nv-btn--soft nv-btn--sm" disabled={!canAdd}>
            Ajouter
          </button>
        </form>
      ) : null}
    </div>
  );
}

export function FollowUpsTab({
  value: f,
  onChange,
  issues,
  bare = false,
}: TabProps<PersonaFollowUps> & BareProps): JSX.Element {
  const id = useId();
  const set = <F extends keyof PersonaFollowUps>(field: F, v: PersonaFollowUps[F]): void => {
    onChange({ ...f, [field]: v });
  };
  const n = f.nudges;
  const setNudge = <F extends keyof typeof n>(field: F, v: (typeof n)[F]): void => {
    set('nudges', { ...n, [field]: v });
  };
  const at = (field: string): FieldIssue[] => issuesOf(issues, `follow_ups.${field}`);
  return (
    <>
      <Block {...(bare ? {} : { title: 'Relances', code: true })}>
        <SwitchRow
          label="Relancer un fan qui ne répond plus"
          path="follow_ups.enabled"
          detail={followUpsSummary(f)}
          checked={f.enabled}
          onChange={(v) => {
            // Switched off, the type and its text are hidden: a custom text left empty would block the save unseen.
            const unwritten = f.type === 'custom' && (f.text ?? '').trim() === '';
            onChange(!v && unwritten ? { ...f, enabled: v, type: 'soft', text: null } : { ...f, enabled: v });
          }}
        />
        {f.enabled ? (
          <div className="ps-reveal ps-stack">
            <Field
              label="Quand relancer"
              hint="Heures après son dernier message, cinq relances au plus."
              path="follow_ups.delays_hours"
            >
              <Delays
                values={f.delays_hours}
                onChange={(v) => {
                  set('delays_hours', v);
                }}
              />
            </Field>
            <Field
              label="Type de relance"
              hint="Douce : un message léger écrit par Lyah. Personnalisée : elle envoie ton texte."
              path="follow_ups.type"
            >
              <Segment
                label="Type de relance"
                options={PERSONA_OPTIONS.followUpType}
                value={f.type}
                onChange={(type) => {
                  onChange({ ...f, type, text: type === 'custom' ? (f.text ?? '') : null });
                }}
              />
            </Field>
            {f.text === null ? null : (
              <div className="ps-reveal">
                <Field label="Texte de la relance" id={`${id}-txt`} path="follow_ups.text">
                  <TextArea
                    id={`${id}-txt`}
                    rows={2}
                    value={f.text}
                    maxLength={500}
                    onChange={(text) => {
                      set('text', text);
                    }}
                  />
                </Field>
              </div>
            )}
          </div>
        ) : null}
      </Block>

      <Fold
        title="Petits rappels"
        summary={nudgesSummary(n)}
        code={!bare}
        open={at('nudges').length > 0 ? true : undefined}
      >
        <SwitchRow
          label="Envoyer des petits rappels"
          path="follow_ups.nudges.enabled"
          detail="Un mot court quand le fan lit sans répondre."
          checked={n.enabled}
          onChange={(v) => {
            setNudge('enabled', v);
          }}
        />
        <div className="ps-grid ps-grid--3">
          <Field label="Après" id={`${id}-nd`} path="follow_ups.nudges.delay_minutes">
            <NumberInput
              id={`${id}-nd`}
              unit="min"
              bounds={PERSONA_BOUNDS.nudgeDelayMinutes}
              value={n.delay_minutes}
              onChange={(v) => {
                setNudge('delay_minutes', v ?? Number.NaN);
              }}
            />
          </Field>
          <Field label="Par jour au plus" id={`${id}-nm`} path="follow_ups.nudges.max_per_day">
            <NumberInput
              id={`${id}-nm`}
              unit="rappels"
              bounds={PERSONA_BOUNDS.nudgesPerDay}
              value={n.max_per_day}
              onChange={(v) => {
                setNudge('max_per_day', v ?? Number.NaN);
              }}
            />
          </Field>
          <Field
            label="Attendre après une conversation"
            id={`${id}-nh`}
            path="follow_ups.nudges.min_hours_after_conversation"
          >
            <NumberInput
              id={`${id}-nh`}
              unit="h"
              bounds={PERSONA_BOUNDS.nudgeMinHoursAfterConversation}
              value={n.min_hours_after_conversation}
              onChange={(v) => {
                setNudge('min_hours_after_conversation', v ?? Number.NaN);
              }}
            />
          </Field>
        </div>
        <SwitchRow
          label="Effacer le rappel précédent"
          path="follow_ups.nudges.delete_previous"
          detail="Un seul rappel visible à la fois."
          checked={n.delete_previous}
          onChange={(v) => {
            setNudge('delete_previous', v);
          }}
        />
      </Fold>
    </>
  );
}

/**
 * « Mots-clés d’alerte », the one part of `notifications` the code reads (persona-file: `alertKeywords`). The four
 * switches « Te prévenir quand » are no longer shown (audit des onglets, 10/12): since the alerts of each creator
 * (ADR 0150) no code reads them, her tab Alertes says who is told; their values stay in her versions untouched.
 */
export function AlertKeywordsBlock({
  value: v,
  onChange,
  bare = false,
}: TabProps<PersonaNotifications> & BareProps): JSX.Element {
  const id = useId();
  return (
    <Block {...(bare ? {} : { title: 'Mots-clés d’alerte', code: true })}>
      <Field
        label="Mots-clés d’alerte"
        labelHidden={!bare}
        id={`${id}-kw`}
        hint="Toujours actifs. Un fan qui en écrit un met Lyah en pause pour lui ; l’équipe et la créatrice sont prévenues, même la nuit. Pour un mot long, une faute de frappe ou le pluriel comptent aussi."
        path="notifications.alert_keywords"
      >
        <Entries
          id={`${id}-kw`}
          values={v.alert_keywords}
          maxLength={40}
          placeholder="Ajouter un mot-clé"
          onChange={(alert_keywords) => {
            onChange({ ...v, alert_keywords });
          }}
        />
      </Field>
    </Block>
  );
}

const RULES: readonly {
  readonly field: Exclude<keyof PersonaAgentRules, 'emojis_forbidden' | 'close_only_words' | 'own_accounts'>;
  readonly label: string;
  readonly placeholder: string;
  readonly hint?: string;
  readonly max: number;
}[] = [
  { field: 'never_do', label: 'Ce qu’elle ne fait jamais', placeholder: 'Ajouter une pratique', max: 120 },
  {
    field: 'never_show',
    label: 'Ce qu’elle ne montre jamais',
    placeholder: 'Ajouter ce qu’elle cache',
    max: 120,
  },
  {
    field: 'never_say',
    label: 'Ce qu’elle ne dit jamais',
    placeholder: 'Ajouter un mot ou un sujet',
    max: 120,
  },
  {
    field: 'disgusts',
    label: 'Ses dégoûts',
    // Short enough to stay whole in the field (CREA-29); the rest goes under it.
    placeholder: 'Ajouter un dégoût',
    hint: 'Variantes comprises.',
    max: 120,
  },
  {
    field: 'degrading_words',
    label: 'Les insultes qu’elle n’écrit jamais',
    placeholder: 'Ajouter une insulte',
    hint: 'Même dans le feu de l’action. Si le fan en emploie une envers elle, elle le recadre gentiment.',
    max: 120,
  },
];

/**
 * Her own accounts (Charles 27/11): the only ones the guard lets out, exactly as typed here, each in its context. The
 * rest of « sortie de Reveal » stays blocked.
 */
const OWN_ACCOUNTS: readonly {
  readonly platform: 'instagram' | 'tiktok';
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    platform: 'instagram',
    label: 'Son Instagram',
    hint: 'Donné seulement si le fan le demande : pour voir sa wishlist en story à la une, ou pour une cam. Jamais de lui-même.',
  },
  {
    platform: 'tiktok',
    label: 'Son TikTok',
    hint: 'Donné seulement pour ses lives. Tout autre pseudo, lien, Snap, Telegram, WhatsApp ou numéro reste bloqué.',
  },
];

/**
 * The guards' lists (ADR 0079 § 4): only these are applied word for word. « Zones interdites » of her sheet is free
 * text the model reads, never a guard: a guard does not apply to a sentence.
 */
export function RulesTab({
  value: r,
  onChange,
  bare = false,
}: TabProps<PersonaAgentRules> & BareProps): JSX.Element {
  const id = useId();
  return (
    <Block
      {...(bare ? {} : { title: 'Règles strictes' })}
      lead="Lyah n’envoie jamais un message qui en franchit une. Seules ces listes sont appliquées à la lettre : « Zones interdites » de sa fiche est lu par le modèle, sans garde."
    >
      {RULES.map((item) => (
        <Field
          key={item.field}
          label={item.label}
          hint={item.hint}
          id={`${id}-${item.field}`}
          path={`rules.${item.field}`}
        >
          <Entries
            id={`${id}-${item.field}`}
            values={r[item.field] ?? []}
            maxLength={item.max}
            placeholder={item.placeholder}
            onChange={(values) => {
              onChange({ ...r, [item.field]: values });
            }}
          />
        </Field>
      ))}
      <Field
        label="Émojis qu’elle n’utilise jamais"
        id={`${id}-emojis`}
        hint={`Retirés de chaque message, quoi que Lyah écrive. Un émoji par pastille, ${String(PERSONA_EMOJIS_MAX)} au plus.`}
        path="rules.emojis_forbidden"
      >
        <Entries
          id={`${id}-emojis`}
          values={r.emojis_forbidden}
          maxLength={16}
          keyOf={emojiKey}
          placeholder="Ajouter un émoji"
          onChange={(emojis_forbidden) => {
            onChange({ ...r, emojis_forbidden });
          }}
        />
      </Field>
      {OWN_ACCOUNTS.map((item) => (
        <Field
          key={item.platform}
          label={item.label}
          hint={item.hint}
          id={`${id}-own-${item.platform}`}
          path={`rules.own_accounts.${item.platform}`}
        >
          <TextInput
            id={`${id}-own-${item.platform}`}
            value={r.own_accounts?.[item.platform] ?? ''}
            // Long enough to show a pasted link whole: the schema refuses it, never the field.
            maxLength={120}
            placeholder="Son pseudo, sans lien"
            onChange={(typed) => {
              const handle = typed.trim() === '' ? null : typed.trim();
              onChange({ ...r, own_accounts: { ...r.own_accounts, [item.platform]: handle } });
            }}
          />
        </Field>
      ))}
    </Block>
  );
}

/** An id drawn once for a new reply, never reused: what the journal names, never the text (ADR 0090 § B). */
function newReplyId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => alphabet[byte % 36]).join('');
}

/** The replies of one kind of objection: each one a text to adapt, removable, in the order the agent tries them. */
function ObjectionList({
  kind,
  values,
  onChange,
}: {
  kind: BankedObjectionKind;
  values: readonly ObjectionReply[];
  onChange: (values: ObjectionReply[]) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="ps-replies">
      {values.map((reply, index) => (
        <div key={reply.id} className="ps-reply">
          <label className="sr-only" htmlFor={`${id}-${reply.id}`}>
            {`Réplique ${String(index + 1)} à ${OBJECTION_KIND_LABELS[kind]}`}
          </label>
          <TextArea
            id={`${id}-${reply.id}`}
            rows={2}
            value={reply.text}
            maxLength={OBJECTION_REPLY_MAX_LENGTH}
            invalid={reply.text.trim() === ''}
            placeholder="L’idée de sa réponse, qu’elle dira avec ses mots"
            onChange={(text) => {
              onChange(values.map((r) => (r.id === reply.id ? { ...r, text } : r)));
            }}
          />
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm ps-reply__remove"
            onClick={() => {
              onChange(values.filter((r) => r.id !== reply.id));
            }}
          >
            Retirer
          </button>
        </div>
      ))}
      {values.length < OBJECTION_REPLIES_MAX ? (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm ps-replies__add"
          onClick={() => {
            onChange([...values, { id: newReplyId(), text: '' }]);
          }}
        >
          Ajouter une réplique
        </button>
      ) : null}
    </div>
  );
}

/**
 * Her replies to a price objection (ADR 0090 § B): a bank per kind of objection, an agency method. The agent picks
 * one when a fan discusses a price, never the same twice to one fan, and says it in her words; it never lowers a price.
 * Only the owner reads it: the others never receive it.
 */
export function ObjectionRepliesTab({
  value,
  onChange,
  bare = false,
}: TabProps<ObjectionReplies> & BareProps): JSX.Element {
  const id = useId();
  return (
    <Block
      {...(bare ? {} : { title: 'Réponses aux objections de prix', code: true })}
      lead="Quand un fan discute un prix, Lyah dit avec ses mots la première réplique qu’il n’a jamais reçue. Elle ne baisse jamais un prix. Seul le propriétaire les voit."
    >
      {BANKED_OBJECTION_KINDS.map((kind) => (
        <Field
          key={kind}
          label={OBJECTION_KIND_LABELS[kind]}
          id={`${id}-${kind}`}
          path={`objection_replies.${kind}`}
        >
          <ObjectionList
            kind={kind}
            values={value[kind] ?? []}
            onChange={(replies) => {
              onChange({ ...value, [kind]: replies });
            }}
          />
        </Field>
      ))}
    </Block>
  );
}
