import type {
  Platform,
  SalesFeedAccountChoice,
  SalesFeedModelLink,
  SalesFeedOverview,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { linkModel, useTeamImportCounts } from './api';
import { platformName, shownOf } from './shown';
import { accountOptionsOf, modelLabel, modelQuarantineLine } from './view';

import { newcomersLine, removalsLine } from '@/screens/team/reveal';
import { SignInAgain } from '@/settings/services/PasswordPrompt';
import type { ShownError } from '@/settings/services/api';
import { Select } from '@/shell/Select';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';

/** The list's value for a model tied to no account: the API's `null`. */
const NO_ACCOUNT = '';

/** The row being saved, and the refusal of the last row saved: one at a time, said under that row. */
interface RowState {
  readonly busy: string | null;
  readonly failed: { readonly id: string; readonly error: ShownError } | null;
}
const IDLE: RowState = { busy: null, failed: null };

function useRows(onChanged: (overview: SalesFeedOverview) => void): {
  rows: RowState;
  save: (id: string, lead: string, call: () => Promise<SalesFeedOverview>) => void;
} {
  const [rows, setRows] = useState<RowState>(IDLE);
  const save = (id: string, lead: string, call: () => Promise<SalesFeedOverview>): void => {
    setRows({ busy: id, failed: null });
    call().then(
      (overview) => {
        setRows(IDLE);
        onChanged(overview);
      },
      (error: unknown) => {
        setRows({ busy: null, failed: { id, error: shownOf(error, lead) } });
      },
    );
  };
  return { rows, save };
}

function RowError({ id, rows }: { id: string; rows: RowState }): JSX.Element | null {
  if (rows.failed?.id !== id) return null;
  return (
    <>
      <p className="sv-notice" role="alert" data-tone="error">
        {rows.failed.error.message}
      </p>
      {rows.failed.error.isSessionExpired ? <SignInAgain /> : null}
    </>
  );
}

/**
 * Each model of the platform and the Impera account its sales count for (ADR 0050 § 3). A model nobody linked keeps
 * its sales in quarantine, counted nowhere; linking it moves them into the register in the same step.
 */
export function ModelLinks({
  platform,
  models,
  accounts,
  onChanged,
}: {
  platform: Platform;
  models: readonly SalesFeedModelLink[];
  accounts: readonly SalesFeedAccountChoice[];
  onChanged: (overview: SalesFeedOverview) => void;
}): JSX.Element | null {
  const { rows, save } = useRows(onChanged);
  if (models.length === 0) return null;
  const name = platformName(platform);
  return (
    <SettingCard
      title="Créatrices reliées"
      lead={`Chaque modèle de ${name} compte pour un compte d’Impera. Sans lien, ses ventes attendent à part et ne comptent nulle part.`}
    >
      {models.map((model) => {
        const id = model.platformModelId;
        const label = modelLabel(model);
        const options = accountOptionsOf(model, accounts, models);
        // Linked to an account no longer offered: its creator is archived (L01-24). Said, never to confirm.
        const archived =
          model.platformAccountId !== null &&
          !accounts.some((account) => account.platformAccountId === model.platformAccountId);
        /** Linked on its own, the handle being the same: to be confirmed. */
        const auto = model.linkedBy?.kind === 'auto' && !archived;
        return (
          <SettingLine
            key={id}
            name={label}
            value={
              auto
                ? 'Relié par pseudo identique'
                : archived
                  ? 'Créatrice archivée'
                  : model.platformAccountId === null
                    ? 'Reliée à aucun compte'
                    : 'Reliée'
            }
            tone={auto || model.platformAccountId === null ? 'warn' : 'quiet'}
            hint={auto ? 'Vérifie que c’est le bon compte, puis confirme.' : undefined}
            below={
              model.quarantined > 0 || rows.failed?.id === id ? (
                <div className="sf-below">
                  {model.quarantined > 0 ? (
                    <p className="sf-warn">{modelQuarantineLine(model.quarantined)}</p>
                  ) : null}
                  <RowError id={id} rows={rows} />
                </div>
              ) : undefined
            }
          >
            {auto ? (
              <>
                {/* The same link posed again by the owner confirms it (#413): nothing moves. */}
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm"
                  aria-label={`Confirmer le compte de ${label}`}
                  disabled={rows.busy !== null}
                  onClick={() => {
                    save(id, `${label} n’a pas été confirmé.`, () =>
                      linkModel(platform, id, model.platformAccountId),
                    );
                  }}
                >
                  {rows.busy === id ? 'Confirmation…' : 'Confirmer'}
                </button>
              </>
            ) : null}
            <Select
              className="sf-select"
              ariaLabel={`Compte de ${label}`}
              value={model.platformAccountId ?? NO_ACCOUNT}
              disabled={rows.busy !== null}
              options={[
                { value: NO_ACCOUNT, label: 'Aucun compte' },
                ...options,
                ...(archived && model.platformAccountId !== null
                  ? [
                      {
                        value: model.platformAccountId,
                        label: 'Compte d’une créatrice archivée',
                        disabled: true,
                      },
                    ]
                  : []),
              ]}
              onChange={(value) => {
                const account = value === NO_ACCOUNT ? null : value;
                save(id, `${label} n’a pas été relié.`, () => linkModel(platform, id, account));
              }}
            />
          </SettingLine>
        );
      })}
    </SettingCard>
  );
}

/**
 * Who is who in the platform's team (ADR 0050 § 5, ADR 0076): reviewed in Équipe › Comptes Reveal, where an active manager
 * links and invites too. Here, the way there and what waits in it.
 */
export function TeamLink({ platform }: { platform: Platform }): JSX.Element | null {
  const counts = useTeamImportCounts(platform, platform === 'reveal').data;
  if (platform !== 'reveal') return null;
  const name = platformName(platform);
  const waits =
    counts === undefined
      ? []
      : [
          ...(counts.newCount > 0 ? [newcomersLine(counts.newCount, name)] : []),
          ...(counts.removalCount > 0 ? [removalsLine(counts.removalCount, name)] : []),
        ];
  return (
    <SettingLine
      name={`Équipe ${name}`}
      value={waits.length === 0 ? 'Qui est qui dans l’équipe : la paie lit ces liens.' : waits.join(' · ')}
      tone={counts !== undefined && counts.removalCount > 0 ? 'warn' : 'quiet'}
    >
      <Link to="/equipe/reveal" className="nv-btn nv-btn--soft nv-btn--sm">
        Ouvrir
      </Link>
    </SettingLine>
  );
}
