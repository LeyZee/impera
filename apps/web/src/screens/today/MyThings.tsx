import type { InvoiceListItem, Me, MyShift } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { AnnouncementsList, unreadOf } from './AnnouncementsList';
import type { ShiftReportState } from './MyShiftCard';
import type { FirstFan } from './to-talk/view';
import { standingOf, whenOf } from './to-talk/view';

import type { OrderToDo } from '@/ask-her/ticket/useOrderToDo';
import { useFileToDos } from '@/contractors/useFileToDos';
import { useInvoices } from '@/invoices/api';
import { deadlineText, kindLabel, periodText } from '@/invoices/model';
import { reportToDos, type MyReports } from '@/reports/MyReports';
import { useSchedulingSettings } from '@/reports/api';
import { amountText, signedAmountText } from '@/reports/model';
import { checkIn, useRefreshPlanning, useSwaps } from '@/scheduling/api';
import { ERROR_MESSAGES, platformName, swapShiftLine } from '@/scheduling/model';
import { clockAt, dayWordOf, rangeAt, untilOf } from '@/scheduling/time';
import { useAnnouncements } from '@/screens/team/announcements-api';
import { useMembers } from '@/screens/team/api';
import { fetchExtensionLinks } from '@/security/extension-links';
import { Dialog } from '@/shell/Dialog';
import { FirstThing, type Thing } from '@/shell/FirstThing';

type Wrap = NonNullable<Thing['wrap']>;

const press =
  (onPress: () => void, busy = false): Wrap =>
  (className: string, children: ReactNode) => (
    <button type="button" className={className} disabled={busy} aria-busy={busy} onClick={onPress}>
      {children}
    </button>
  );

const lead =
  (to: '/commissions/factures' | '/moi/dossier' | '/aide/extension' | '/suivi' | '/planning'): Wrap =>
  (className: string, children: ReactNode) => (
    <Link to={to} className={className}>
      {children}
    </Link>
  );

/**
 * « À toi » of a chatter: everything that waits on him, in the order he does it. The shift's own gesture first (his
 * report, his post), then what is urgent in Messages, his order to move on, then the fan to write to; off his shift, his reports, his
 * invoices, his extension, his file and what the agency wrote to him.
 */
export function MyThings({
  user,
  reports,
  shift,
  report,
  toTake,
  urgent,
  order,
  first,
  pending: talking,
  zone,
  today,
  now,
  onReport,
}: {
  user: Me;
  reports: MyReports;
  /** The shift his creator is open for, or just over; null off it. */
  shift: MyShift | null;
  report: ShiftReportState;
  /** « Je prends mon poste » is his to press. */
  toTake: boolean;
  /** The urgencies of Messages, while a creator is open to him. */
  urgent: number;
  /** What he has to do of what he asked for a fan: the money of one waits on it. */
  order: OrderToDo | null;
  /** The fan to write to now, when nothing goes before him. */
  first: FirstFan | null;
  /** What Messages holds is being read. */
  pending: boolean;
  zone: string;
  today: string;
  now: Date;
  onReport: (shiftId: string) => void;
}): JSX.Element {
  const members = useMembers();
  const me = members.data?.find((member) => member.userId === user.id) ?? null;
  const file = useFileToDos(me?.id ?? null);
  // His own, named: the server scopes a chatter to himself, but an owner or an active manager would get everyone's.
  const invoices = useInvoices(me === null ? null : { acceptance: ['pending'], memberId: me.id });
  const timeZone = useSchedulingSettings().data?.timeZone ?? null;
  // His linked browsers: none yet, and the extension joins the list. A read that fails says nothing.
  const links = useQuery({ queryKey: ['extension-links'], queryFn: fetchExtensionLinks, retry: false });
  // Not for a member who is out of work (suspended, gone): he has no shift to equip for (recette 04/12, L03-29).
  const atWork = user.team?.status !== 'suspended' && user.team?.status !== 'left';
  const announcements = useAnnouncements(user.team !== null);
  const unread = unreadOf(announcements.data ?? []);
  const post = useCheckIn(shift?.id ?? '', onReport);
  const [reading, setReading] = useState(false);

  const swaps = useSwaps();
  const { list } = reports;
  const accounts = new Map((list?.accounts ?? []).map((account) => [account.id, account]));
  const things: Thing[] = [];
  if (shift !== null && report.kind === 'due')
    things.push({
      key: 'report',
      title: 'Fais ton rapport',
      detail: `${rangeAt(shift.startsAt, shift.endsAt, zone)} chez ${shift.creatorName}`,
      urgent: false,
      gesture: 'Faire mon rapport',
      wrap: press(() => {
        onReport(shift.id);
      }),
    });
  if (shift !== null && toTake) {
    const until = new Date(shift.startsAt).getTime() - now.getTime();
    things.push({
      key: 'post',
      title: `Prends ton poste chez ${shift.creatorName}`,
      detail:
        until > 0
          ? `Ton shift commence à ${clockAt(shift.startsAt, zone)}, ${untilOf(until)}`
          : `Ton shift a commencé à ${clockAt(shift.startsAt, zone)}`,
      urgent: false,
      gesture: 'Je prends mon poste',
      wrap: press(() => {
        void post.take();
      }, post.busy),
    });
  }
  if (urgent > 0)
    things.push({
      key: 'urgent',
      title: urgent === 1 ? 'Traite une urgence' : `Traite ${String(urgent)} urgences`,
      detail: null,
      urgent: true,
      gesture: 'Ouvrir Messages',
      wrap: lead('/suivi'),
    });
  if (order !== null)
    things.push({
      key: order.key,
      title: order.title,
      detail: order.detail,
      urgent: false,
      gesture: 'Voir sa conversation',
      wrap: (className, children) => (
        <Link
          to="/suivi"
          search={{ conversation: order.conversationId, creatrice: order.creatorId }}
          className={className}
        >
          {children}
        </Link>
      ),
    });
  if (first !== null) {
    const { fan, creatorId } = first;
    things.push({
      key: fan.conversationId,
      title: `${{ waiting: 'Réponds à', newcomer: 'Accueille', silent: 'Relance' }[first.why]} ${fan.fanDisplayName}`,
      detail: `${whenOf(fan, now).text}, ${standingOf(fan, now).replace(' · ', ', ')}`.replace(
        /^./u,
        (letter) => letter.toUpperCase(),
      ),
      urgent: false,
      gesture: first.why === 'silent' ? 'Voir avant de le relancer' : 'Voir sa conversation',
      wrap: (className, children) => (
        <Link
          to="/suivi"
          search={{ conversation: fan.conversationId, creatrice: creatorId }}
          className={className}
        >
          {children}
        </Link>
      ),
    });
  }
  for (const { shift: past, report: made } of list === undefined
    ? []
    : // The shift under the eyes has its own line while its report is to make; once made, one sent back is said here.
      reportToDos(list, report.kind === 'made' ? null : (shift?.id ?? null), now)) {
    const account = accounts.get(past.platformAccountId);
    // Neither to make nor sent back: its gap with the platform waits for him (ADR 0073 § 5).
    const gap =
      made !== null && made.status !== 'rejected' && made.check?.state === 'complete' ? made.check : null;
    const when = swapShiftLine(past.startsAt, past.endsAt, account?.creatorName, zone);
    const note = gap === null ? (made?.reviewNote ?? null) : null;
    things.push({
      key: past.id,
      title:
        made === null
          ? 'Fais ton rapport'
          : gap === null
            ? 'Reprends ton rapport'
            : `Explique l’écart de ${signedAmountText(gap.gapMinor, made.amount.currency)} avec ${account === undefined ? 'la plateforme' : platformName(account.platform)}`,
      detail: note === null ? when : `${when}. «\u00a0${note}\u00a0»`,
      urgent: false,
      gesture: made === null ? 'Faire mon rapport' : gap === null ? 'Reprendre' : 'Expliquer',
      wrap: press(() => {
        onReport(past.id);
      }),
    });
  }
  // A colleague waits for his answer, and the swap lapses without it.
  for (const swap of me === null ? [] : (swaps.data?.swapRequests ?? [])) {
    if (swap.status !== 'proposed' || swap.targetMemberId !== me?.id) continue;
    const from = swaps.data?.members.find((member) => member.id === swap.requesterId)?.displayName;
    things.push({
      key: `swap-${swap.id}`,
      title: from === undefined ? 'Réponds à un échange de shift' : `Réponds à l’échange de ${from}`,
      detail: `${swapShiftLine(swap.shiftStartsAt, swap.shiftEndsAt, undefined, zone)}. À répondre avant ${dayWordOf(swap.shiftStartsAt, zone, today).toLocaleLowerCase('fr')} ${clockAt(swap.shiftStartsAt, zone)}`,
      urgent: false,
      due: true,
      gesture: 'Répondre',
      wrap: lead('/planning'),
    });
  }
  if (timeZone !== null)
    for (const item of invoices.data?.documents ?? []) things.push(invoiceThing(item, timeZone));
  if (atWork && links.data?.length === 0)
    things.push({
      key: 'extension',
      title: 'Relie l’extension',
      detail: 'C’est ton outil pendant le shift, à faire une fois sur ton ordinateur',
      urgent: false,
      gesture: 'Installer',
      wrap: lead('/aide/extension'),
    });
  // What only comes to its term waits behind what is asked now.
  for (const one of file.toDos.toSorted(
    (a, b) => Number(a.key.startsWith('reminder-')) - Number(b.key.startsWith('reminder-')),
  ))
    things.push({
      key: one.key,
      title: one.title,
      detail: one.text,
      urgent: false,
      gesture: one.go === 'text' ? 'Lire' : one.go === 'profile' ? 'Remplir' : 'Déposer',
      wrap: lead('/moi/dossier'),
    });
  if (unread.length > 0)
    things.push({
      key: 'announcements',
      title: unread.length === 1 ? 'Lis l’annonce de l’agence' : `Lis ${String(unread.length)} annonces`,
      detail: `De ${[...new Set(unread.map((one) => one.authorName))].join(', ')}`,
      urgent: false,
      gesture: 'Lire',
      wrap: press(() => {
        setReading(true);
      }),
    });

  // The shift's own gesture leads whatever comes after it: only without one does the card wait for every read.
  const certain = report.kind === 'due' || toTake;
  const waiting =
    !certain &&
    (members.isPending || (reports.list === undefined && !reports.isError) || file.isPending || talking);
  return (
    <>
      <FirstThing things={waiting ? [] : things} empty={waiting ? '…' : 'Rien ne t’attend'}>
        {post.said === null ? null : (
          <p role="alert" className="td-said">
            {post.said}
          </p>
        )}
      </FirstThing>
      {reading ? (
        <Dialog
          title="Annonces de l’agence"
          onClose={() => {
            setReading(false);
          }}
        >
          <AnnouncementsList zone={zone} today={today} />
        </Dialog>
      ) : null}
    </>
  );
}

function invoiceThing(item: InvoiceListItem, timeZone: string): Thing {
  const deadline = deadlineText(item.acceptance, timeZone);
  return {
    key: item.id,
    title: `Relis ${item.kind === 'credit_note' ? 'ton' : 'ta'} ${kindLabel(item).toLocaleLowerCase('fr')} ${item.number}`,
    detail: `${amountText(item.inclVatMinor, 'EUR')}, ${periodText(item)}${deadline === null ? '' : `, ${deadline}`}`,
    urgent: false,
    gesture: 'Répondre',
    wrap: lead('/commissions/factures'),
  };
}

/**
 * « Je prends mon poste » (EQ-12): one tap dates the real start of the shift, the server holding the window and the
 * member's own shift. A second tap answers the first instant; a refusal is said in the card, never in silence.
 */
function useCheckIn(
  shiftId: string,
  onFeedbackDue: (shiftId: string) => void,
): { readonly busy: boolean; readonly said: string | null; readonly take: () => Promise<void> } {
  const refresh = useRefreshPlanning();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const take = async (): Promise<void> => {
    setBusy(true);
    setSaid(null);
    const outcome = await checkIn(shiftId);
    if (outcome.kind === 'ok') {
      // The card says « En poste » once the shifts are read again; the button stays held until then.
      await refresh();
      setBusy(false);
      return;
    }
    if (
      outcome.kind === 'refused' &&
      outcome.code === 'shift_check_in_feedback_due_conflict' &&
      outcome.shiftId !== null
    ) {
      // The feedback of his last shift first: its panel opens, and the button waits for him to come back.
      onFeedbackDue(outcome.shiftId);
    }
    setSaid(
      outcome.kind === 'refused'
        ? ERROR_MESSAGES[outcome.code]
        : 'Le serveur ne répond pas. Réessaie dans un instant.',
    );
    setBusy(false);
    if (outcome.kind === 'refused') await refresh();
  };
  return { busy, said, take };
}
