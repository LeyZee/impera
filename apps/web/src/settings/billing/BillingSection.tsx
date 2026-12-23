import {
  invoiceFooterOf,
  legalFormWords,
  sirenWords,
  type AgencyLogo,
  type BillingSettings,
} from '@impera/contracts';
import { useState, type JSX } from 'react';

import { BillingDialog } from './BillingDialog';
import { LegalCards } from './LegalCards';
import { logoUrl, useBillingSettings } from './api';
import { ALL_STEPS, dueText, closeChoiceText, isReady, logoLine, logoWarning, type StepKey } from './model';
import { Card, Fact } from './parts';

import '@/reports/reports.css';
import '@/scheduling/scheduling.css';
import '@/screens/team/team.css';
import { Answer } from '@/shell/answer/Answer';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';
import { Failure } from '@/shell/states';
import './billing.css';

interface Opened {
  readonly title: string;
  readonly steps: readonly StepKey[];
}

/** The first filling walks every step; each card opens the steps of what it shows, under its own title. */
const SETUP: Opened = { title: 'Réglages de facturation', steps: ALL_STEPS };
const CARDS = {
  agency: { title: 'L’agence', steps: ['agency', 'registration'] },
  service: { title: 'Désignation de la prestation', steps: ['service'] },
  payment: { title: 'Paiement', steps: ['payment'] },
  logo: { title: 'Logo', steps: ['logo'] },
  reminder: { title: 'Rappel des pièces', steps: ['reminder'] },
} as const satisfies Readonly<Record<string, Opened>>;

/**
 * Réglages › Facturation (EQ-06), the owner's alone: what each invoice and credit note says of the agency, which issues
 * them in the name and on behalf of each contractor (self-billing). Until
 * it is saved, no invoice is issued (`agency_missing`): the page then asks for it before anything else. An invoice
 * issued keeps its own copy; a change only reaches the next ones.
 */
export function BillingSection(): JSX.Element {
  const query = useBillingSettings();
  const [open, setOpen] = useState<Opened | null>(null);

  if (query.isError) {
    return (
      <section className="rp-rules bf">
        <Failure
          onRetry={() => {
            void query.refetch();
          }}
        />
      </section>
    );
  }
  if (query.data === undefined) {
    return (
      <section className="rp-rules bf" aria-busy="true" aria-label="Facturation">
        <div className="sc-skeleton" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </section>
    );
  }

  const view = query.data;
  const { settings } = view;
  return (
    <section className="rp-rules bf">
      {settings === null ? (
        <Setup
          onStart={() => {
            setOpen(SETUP);
          }}
        />
      ) : (
        <Cards settings={settings} logo={view.logo} onChange={setOpen} />
      )}
      {open === null ? null : (
        <BillingDialog
          view={view}
          title={open.title}
          steps={open.steps}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}

/** What an invoice asks for, said before it is asked. */
const ASKED = [
  { name: 'L’agence', where: 'Raison sociale, siège, SIREN et TVA. Garde le Kbis sous la main.' },
  { name: 'Désignation de la prestation', where: 'Au-dessus des lignes de chaque facture.' },
  { name: 'Paiement', where: 'L’échéance, et les conditions validées par ton comptable.' },
] as const;

/**
 * Nothing saved yet (recette visuelle 16/11, GES-26): what stops, the screen's one neon, then what the first filling
 * walks through, step by step.
 */
function Setup({ onStart }: { onStart: () => void }): JSX.Element {
  return (
    <>
      <Answer
        label="Facturation"
        value="Aucune facture ne part"
        action={
          <button type="button" className="nv-btn nv-btn--neon" onClick={onStart}>
            Remplir les réglages
          </button>
        }
      >
        Il manque ce que chaque facture dit de l’agence.
      </Answer>
      <SettingCard title="Ce qu’on te demande">
        {ASKED.map((one) => (
          <SettingLine key={one.name} name={one.name} value={one.where} />
        ))}
        <SettingLine name="Logo" value="Facultatif : sans lui, la facture imprime la raison sociale seule." />
      </SettingCard>
    </>
  );
}

function Cards({
  settings,
  logo,
  onChange,
}: {
  settings: BillingSettings;
  logo: AgencyLogo | null;
  onChange: (opened: Opened) => void;
}): JSX.Element {
  const { agency } = settings;
  const form = legalFormWords(agency);
  const warning = logo === null ? null : logoWarning(logo);
  return (
    <>
      {isReady(settings) ? null : (
        <Answer
          label="Facturation"
          value="Aucune facture ne part"
          action={
            <button
              type="button"
              className="nv-btn nv-btn--neon"
              onClick={() => {
                onChange(CARDS.service);
              }}
            >
              Écrire la désignation
            </button>
          }
        >
          Sans la désignation de la prestation, un relevé validé reste sans facture.
        </Answer>
      )}
      <section className="nv-plate nv-plate--pad" aria-labelledby="bf-each">
        <h2 id="bf-each" className="nv-h2">
          Sur chaque facture
        </h2>
        <p className="tm-hint">
          Une facture émise garde sa copie : un changement ne vaut que pour les suivantes.
        </p>
        <Card
          title={CARDS.agency.title}
          sum={form === null || agency.rcsCity === null ? 'À compléter' : agency.legalName}
          warn={form === null || agency.rcsCity === null}
          sub="En tête de chaque facture, et en pied de chaque page"
          onChange={() => {
            onChange(CARDS.agency);
          }}
        >
          <dl className="bf-facts">
            <Fact label="Raison sociale">{agency.legalName}</Fact>
            <Fact label="Forme et capital">{form ?? <span className="bf-missing">À remplir</span>}</Fact>
            <Fact label="Siège">
              <span className="bf-lines">{agency.address}</span>
            </Fact>
            <Fact label="SIREN">
              <span className="nv-num">{sirenWords(agency.siren)}</span>
            </Fact>
            <Fact label="RCS">{agency.rcsCity ?? <span className="bf-missing">À remplir</span>}</Fact>
            <Fact label="TVA intracommunautaire">
              <span className="nv-num">{agency.vatNumber}</span>
            </Fact>
            <Fact label="Clôture de l’exercice">{closeChoiceText(settings.fiscalYearEndMonth)}</Fact>
          </dl>
          <p className="bf-label">Pied de chaque page</p>
          <p className="bf-paper bf-paper--foot">{invoiceFooterOf(agency)}</p>
        </Card>
        <Card
          title={CARDS.service.title}
          sum={settings.serviceDescription === null ? 'À écrire' : 'Écrite'}
          warn={settings.serviceDescription === null}
          sub="Au-dessus des lignes de chaque facture"
          onChange={() => {
            onChange(CARDS.service);
          }}
        >
          {settings.serviceDescription === null ? (
            <p className="bf-missing">À écrire</p>
          ) : (
            <p className="bf-quote">{settings.serviceDescription}</p>
          )}
        </Card>
        <Card
          title={CARDS.payment.title}
          sum={dueText(settings.dueDays)}
          sub="Sous le total de chaque facture"
          onChange={() => {
            onChange(CARDS.payment);
          }}
        >
          <dl className="bf-facts">
            <Fact label="Échéance">{dueText(settings.dueDays)}</Fact>
            <Fact label="Conditions">
              <span className="bf-terms">{settings.paymentTerms}</span>
            </Fact>
          </dl>
        </Card>
        <Card
          title={CARDS.logo.title}
          sum={logo === null ? 'Aucun' : warning === null ? 'En place' : 'À revoir'}
          warn={warning !== null}
          sub="En tête de chaque facture et de chaque avoir"
          onChange={() => {
            onChange(CARDS.logo);
          }}
        >
          {logo === null ? (
            <p className="tm-hint">Aucun logo : la facture imprime la raison sociale seule.</p>
          ) : (
            <>
              <div className="bf-paper bf-paper--logo">
                <img src={logoUrl(logo.sha256)} alt={`Logo de ${agency.legalName}`} />
              </div>
              <p className="tm-hint nv-num">{logoLine(logo)}</p>
            </>
          )}
          {warning === null ? null : <p className="tm-warn">{warning}</p>}
        </Card>
      </section>
      <LegalCards
        settings={settings}
        onReminder={() => {
          onChange(CARDS.reminder);
        }}
      />
    </>
  );
}
