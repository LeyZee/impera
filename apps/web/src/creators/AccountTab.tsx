import type { CreatorSummary } from '@impera/contracts';
import { useLocation } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { AccessSection } from './AccessSection';
import { accountStates } from './account-states';
import { AlertsTab } from './alerts/AlertsTab';
import { useCreatorAlerts } from './alerts/api';
import { useCreatorAccount } from './api';
import { BurnedFansSection } from './burned-fans/BurnedFansSection';
import { useBurnSetting } from './burned-fans/api';
import { ArchiveSection, ProfileSection } from './profile/ProfileSection';
import { AgencyRateSection } from './rate/AgencyRateSection';
import { useAgencyRates } from './rate/api';
import { accountCardId, type CreatorSheet } from './search';
import { Sections, useSection, type SectionItem } from './sections/Sections';
import { TelegramChannelSection } from './telegram/TelegramChannelSection';
import { useTelegramChannel } from './telegram/api';
import { ChannelWeekSection } from './telegram/week/ChannelWeekSection';
import { TimeWasterSection } from './time-waster/TimeWasterSection';
import { useTimeWaster } from './time-waster/api';

const cardOf = (sheet: CreatorSheet): string => accountCardId(sheet) ?? sheet;

const PROFILE = cardOf('profile');
const ACCESS = cardOf('access');
const RATE = cardOf('rate');
const ALERTS = cardOf('alerts');
const TELEGRAM = cardOf('telegram');
const BURNED = 'fans-brules';
const TIME_WASTER = 'time-waster';
const ARCHIVE = 'archiver';

/**
 * Créatrices › sa fiche › Compte (ADR 0149 § 1, audit des onglets du 10/12): her profile (her time zone with it), her
 * access, the agency's part, when a fan is a time waster, how a lost fan is counted, who her alerts reach, her Telegram channel, her archiving last.
 * One subject at a time since the audit of 21/12: an address of before opens on its own (`#part`).
 */
export function AccountTab({
  creator,
  isOwner,
  alerts,
  rateDirty,
  telegramDirty,
  onRateDirty,
  onTelegramDirty,
}: {
  creator: CreatorSummary;
  isOwner: boolean;
  /** Whether the reader opens her alerts. */
  alerts: boolean;
  rateDirty: boolean;
  telegramDirty: boolean;
  onRateDirty: (dirty: boolean) => void;
  onTelegramDirty: (dirty: boolean) => void;
}): JSX.Element {
  const states = accountStates({
    account: useCreatorAccount(creator.id).data,
    rate: useAgencyRates(creator.id).data,
    burned: useBurnSetting(creator.id).data,
    timeWaster: useTimeWaster(creator.id).data,
    alerts: useCreatorAlerts(creator.id).data,
    telegram: useTelegramChannel(creator.id).data,
    now: new Date(),
  });
  const items: readonly SectionItem[] = [
    { id: PROFILE, label: 'Profil', state: 'Son nom, sa couleur, son fuseau' },
    { id: ACCESS, label: 'Accès à son espace', ...states.access },
    { id: RATE, label: 'Part de l’agence', ...states.rate },
    ...(isOwner
      ? [
          { id: TIME_WASTER, label: 'Time waster', ...states.timeWaster },
          { id: BURNED, label: 'Fans brûlés', ...states.burned },
        ]
      : []),
    ...(alerts ? [{ id: ALERTS, label: 'Ses alertes', ...states.alerts }] : []),
    { id: TELEGRAM, label: 'Son canal Telegram', ...states.telegram },
    ...(isOwner ? [{ id: ARCHIVE, label: 'L’archiver', state: 'Lyah s’arrête, son historique reste' }] : []),
  ];
  const aimed = useLocation({ select: (location) => location.hash });
  const section = useSection(items, aimed);
  const { current } = section;
  const card = (id: string, content: ReactNode): JSX.Element => (
    <div id={id} className="cr-account__card" hidden={id !== current}>
      {content}
    </div>
  );
  return (
    <Sections
      items={items}
      label="Réglages de son compte"
      section={section}
      unsaved={[...(rateDirty ? [RATE] : []), ...(telegramDirty ? [TELEGRAM] : [])]}
    >
      {card(
        PROFILE,
        <ProfileSection
          creatorId={creator.id}
          creatorName={creator.displayName}
          tint={creator.tint ?? null}
          timeZone={creator.timezone}
        />,
      )}
      {card(ACCESS, <AccessSection creatorId={creator.id} creatorName={creator.displayName} />)}
      {card(
        RATE,
        <AgencyRateSection creatorId={creator.id} creatorName={creator.displayName} onDirty={onRateDirty} />,
      )}
      {isOwner ? card(TIME_WASTER, <TimeWasterSection creatorId={creator.id} />) : null}
      {isOwner ? card(BURNED, <BurnedFansSection creatorId={creator.id} />) : null}
      {alerts ? card(ALERTS, <AlertsTab creatorId={creator.id} creatorName={creator.displayName} />) : null}
      {card(
        TELEGRAM,
        <>
          <TelegramChannelSection creatorId={creator.id} onDirty={onTelegramDirty} />
          <ChannelWeekSection creatorId={creator.id} timeZone={creator.timezone} />
        </>,
      )}
      {isOwner
        ? card(ARCHIVE, <ArchiveSection creatorId={creator.id} creatorName={creator.displayName} />)
        : null}
    </Sections>
  );
}
