import type {
  ContractorDocumentKind,
  ContractorFile,
  ContractorFileDocument,
  ContractText,
} from '@impera/contracts';
import { useState, type JSX, type ReactNode } from 'react';

import {
  DocumentsPanel,
  IdentityFacts,
  ReviewDialog,
  TextDialog,
  TextsPanel,
  UploadDialog,
  type FileReader,
} from './FileParts';
import { FileState } from './FileState';
import { OwnerIdentityTools, RegimePanel } from './OwnerTools';
import { ProfileDialog } from './ProfileDialog';

import { useBillingRegimes, useContractorFile, useContractTexts } from '@/contractors/api';
import { fileNeeds, regimeInForce, type FileNeed, type TextStanding } from '@/contractors/model';
import { cn } from '@/lib/utils';
import '@/payroll/pay.css';
import { useSchedulingSettings } from '@/reports/api';
import '@/reports/reports.css';
import '@/scheduling/scheduling.css';
import { Loading, Unreachable } from '@/screens/pay/parts';
import '@/screens/team/team.css';
import { Panel } from '@/shell/layout';

/** What the reader opened on the file. */
type Opened =
  | { readonly kind: 'profile' }
  | { readonly kind: 'text'; readonly text: ContractText; readonly standing: TextStanding }
  | { readonly kind: 'upload'; readonly document: ContractorDocumentKind }
  | { readonly kind: 'review'; readonly document: ContractorFileDocument };

/** Without it his commission waits, whatever the rest of the file. */
const PAYOUT_NEED: FileNeed = {
  key: 'payout',
  title: 'Où te verser',
  waitsOn: 'contractor',
  part: 'payout',
};

/**
 * A contractor's file, whole (EQ-06 lot 8b): his identity, his regime for the owner, his contract and mandate, his
 * documents. Moi › Dossier reads it as his own; Équipe › Membres › Dossier as the owner's, who checks it.
 */
export function FileBoard({
  memberId,
  name,
  reader,
  payout,
}: {
  memberId: string;
  /** The member's name, for the owner's sentences. */
  name: string;
  reader: FileReader;
  /** On his own file, where he is paid: first of what is asked, and counted with the rest once it is read. */
  payout?: { readonly missing: boolean | null; readonly card: ReactNode };
}): JSX.Element {
  const file = useContractorFile(memberId);
  const texts = useContractTexts();
  const regimes = useBillingRegimes();
  const timeZone = useSchedulingSettings().data?.timeZone ?? null;
  const [opened, setOpened] = useState<Opened | null>(null);
  const close = (): void => {
    setOpened(null);
  };

  if (file.isError && file.data === undefined)
    return (
      <Panel className="nv-enter">
        <Unreachable
          what={reader.self ? 'ton dossier' : 'son dossier'}
          onRetry={() => {
            void file.refetch();
          }}
        />
      </Panel>
    );
  if (file.data === undefined || timeZone === null)
    return (
      <Panel className="nv-enter">
        <Loading rows={4} />
      </Panel>
    );

  const data = file.data;
  const inForce = regimeInForce(data);
  const regime =
    inForce === null ? null : (regimes.data?.regimes.find((one) => one.id === inForce.regimeId) ?? null);

  return (
    <>
      {texts.data === undefined ||
      (inForce !== null && regimes.data === undefined) ||
      payout?.missing === null ? null : (
        <FileState
          needs={[
            ...(payout?.missing === true ? [PAYOUT_NEED] : []),
            ...fileNeeds(data, regime, texts.data.texts),
          ]}
          self={reader.self}
          name={name}
        />
      )}
      {payout === undefined ? null : <div id="dossier-payout">{payout.card}</div>}
      {data.profile === null && !reader.self ? null : (
        <Panel
          id="dossier-identity"
          className="nv-enter"
          title="Identité"
          actions={
            reader.self && data.profile !== null ? (
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                onClick={() => {
                  setOpened({ kind: 'profile' });
                }}
              >
                Modifier
              </button>
            ) : undefined
          }
        >
          {data.profile === null ? (
            <ProfileMissing
              first={payout?.missing !== true}
              onFill={() => {
                setOpened({ kind: 'profile' });
              }}
            />
          ) : (
            <IdentityFacts file={data} reader={reader} timeZone={timeZone} />
          )}
          {reader.self ? null : <OwnerIdentityTools file={data} name={name} checks={reader.checks} />}
        </Panel>
      )}
      {reader.self ? null : <RegimePanel file={data} regimes={regimes} name={name} checks={reader.checks} />}
      {texts.data === undefined ? (
        <Panel className="nv-enter" title="Contrat et mandat">
          {texts.isError ? (
            <Unreachable
              what="la liste des textes"
              onRetry={() => {
                void texts.refetch();
              }}
            />
          ) : (
            <Loading rows={2} />
          )}
        </Panel>
      ) : (
        <TextsPanel
          file={data}
          texts={texts.data.texts}
          reader={reader}
          timeZone={timeZone}
          onRead={(text, standing) => {
            setOpened({ kind: 'text', text, standing });
          }}
        />
      )}
      {inForce !== null && regimes.data === undefined ? (
        <Panel className="nv-enter" title="Pièces">
          {regimes.isError ? (
            <Unreachable
              what="la liste des régimes"
              onRetry={() => {
                void regimes.refetch();
              }}
            />
          ) : (
            <Loading rows={2} />
          )}
        </Panel>
      ) : inForce === null && !reader.self ? null : (
        <DocumentsPanel
          file={data}
          regime={regime}
          reader={reader}
          name={name}
          onUpload={(document) => {
            setOpened({ kind: 'upload', document });
          }}
          onReview={(document) => {
            setOpened({ kind: 'review', document });
          }}
        />
      )}
      <Dialogs
        opened={opened}
        file={data}
        name={name}
        reader={reader}
        taxIdRequired={regime?.taxIdRequired ?? false}
        onClose={close}
      />
    </>
  );
}

/** His own file, still empty: one sentence, and the way to fill it. */
function ProfileMissing({
  first,
  onFill,
}: {
  /** The next thing to do: the screen's one neon, unless where he is paid comes before it. */
  first: boolean;
  onFill: () => void;
}): JSX.Element {
  return (
    <div className="rp-sec">
      <p className="py-quiet">Ton nom, ton adresse et tes numéros, tels que tes factures les imprimeront.</p>
      <button
        type="button"
        className={cn('nv-btn cf-fill', first ? 'nv-btn--neon' : 'nv-btn--soft')}
        onClick={onFill}
      >
        Remplir mon dossier
      </button>
    </div>
  );
}

function Dialogs({
  opened,
  file,
  name,
  reader,
  taxIdRequired,
  onClose,
}: {
  opened: Opened | null;
  file: ContractorFile;
  name: string;
  reader: FileReader;
  taxIdRequired: boolean;
  onClose: () => void;
}): JSX.Element | null {
  if (opened === null) return null;
  switch (opened.kind) {
    case 'profile':
      return <ProfileDialog file={file} taxIdRequired={taxIdRequired} onClose={onClose} />;
    case 'text':
      return <TextDialog text={opened.text} standing={opened.standing} reader={reader} onClose={onClose} />;
    case 'upload':
      return (
        <UploadDialog memberId={file.memberId} kind={opened.document} today={file.today} onClose={onClose} />
      );
    case 'review':
      return (
        <ReviewDialog memberId={file.memberId} name={name} document={opened.document} onClose={onClose} />
      );
  }
}
