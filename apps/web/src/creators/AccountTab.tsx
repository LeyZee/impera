import type { CreatorSummary } from '@impera/contracts';
import { useLocation } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { AccessSection } from './AccessSection';
import { AlertsTab } from './alerts/AlertsTab';
import { BurnedFansSection } from './burned-fans/BurnedFansSection';
import { ArchiveSection, ProfileSection } from './profile/ProfileSection';
import { AgencyRateSection } from './rate/AgencyRateSection';
import { accountCardId, type CreatorSheet } from './search';
import { Sections, useSection, type SectionItem } from './sections/Sections';
import { TelegramChannelSection } from './telegram/TelegramChannelSection';
import { ChannelWeekSection } from './telegram/week/ChannelWeekSection';

const cardOf = (sheet: CreatorSheet): string => accountCardId(sheet) ?? sheet;

const PROFILE = cardOf('profile');
const ACCESS = cardOf('access');
const RATE = cardOf('rate');
const ALERTS = cardOf('alerts');
const TELEGRAM = cardOf('telegram');
const BURNED = 'fans-brules';
const ARCHIVE = 'archiver';

/**
 * Créatrices › sa fiche › Compte (ADR 0149 § 1, audit des onglets du 10/12): her profile (her time zone with it), her
 * access, the agency's part, how a lost fan is counted, who her alerts reach, her Telegram channel, her archiving last.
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
  const items: readonly SectionItem[] = [
    { id: PROFILE, label: 'Profil', short: 'Profil' },
    { id: ACCESS, label: 'Accès à son espace', short: 'Accès' },
    { id: RATE, label: 'Part de l’agence', short: 'Part' },
    ...(isOwner ? [{ id: BURNED, label: 'Fans brûlés', short: 'Fans brûlés' }] : []),
    ...(alerts ? [{ id: ALERTS, label: 'Ses alertes', short: 'Alertes' }] : []),
    { id: TELEGRAM, label: 'Son canal Telegram', short: 'Telegram' },
    ...(isOwner ? [{ id: ARCHIVE, label: 'L’archiver', short: 'Archiver' }] : []),
  ];
  const aimed = useLocation({ select: (location) => location.hash });
  const [current, pick] = useSection(items, aimed);
  const card = (id: string, content: ReactNode): JSX.Element => (
    <div id={id} className="cr-account__card" hidden={id !== current}>
      {content}
    </div>
  );
  return (
    <Sections
      items={items}
      label="Dans cet onglet"
      current={current}
      unsaved={[...(rateDirty ? [RATE] : []), ...(telegramDirty ? [TELEGRAM] : [])]}
      onPick={pick}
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
