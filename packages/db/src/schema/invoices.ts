import {
  AGENCY_LEGAL_FORM_MAX,
  AGENCY_LOGO_MAX_BYTES,
  AGENCY_LOGO_MEDIA_TYPES,
  BUSINESS_ID_PATTERN,
  CONTRACT_TEXT_KINDS,
  CONTRACT_TEXT_MAX,
  CONTEST_DELAY_MAX_DAYS,
  DEFAULT_FISCAL_YEAR_END_MONTH,
  CONTRACTOR_DOCUMENT_DECISIONS,
  CONTRACTOR_DOCUMENT_KINDS,
  DOCUMENT_REFUSAL_REASON_MAX,
  DOCUMENT_REMINDER_MAX_DAYS,
  INVOICE_DOCUMENT_MENTIONS_MAX,
  INVOICE_DUE_MAX_DAYS,
  INVOICE_DUE_MIN_DAYS,
  INVOICE_EVENT_KINDS,
  INVOICE_KINDS,
  INVOICE_LINE_DETAIL_MAX,
  INVOICE_LINE_KINDS,
  INVOICE_LINE_LABEL_MAX,
  INVOICE_MENTIONS_MAX,
  INVOICE_PDF_COPY_PROVIDERS,
  INVOICE_PREFIX_PATTERN,
  INVOICE_REASON_MAX,
  LEGAL_NAME_MAX,
  PAY_AMOUNT_MAX_MINOR,
  PAYOUT_RECEIVE_METHODS,
  PAYMENT_TERMS_MAX,
  POSTAL_ADDRESS_MAX,
  RCS_CITY_MAX,
  REGIME_NAME_MAX,
  SERVICE_DESCRIPTION_MAX,
  STORAGE_KEY_MAX,
  TAX_ID_MAX,
  BILLING_EMAIL_MAX,
  VAT_NUMBER_PATTERN,
  VAT_TREATMENTS,
  WITHHOLDINGS,
} from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  type PgColumn,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { createdAt, enumCheck, id, timestampTz, updatedAt } from './columns';
import { commissionStatements, payPeriods } from './payroll';
import { teamMembers } from './team';

/**
 * Contractors' invoices (EQ-06, ADR 0023 § Factures, ADR 0036). Agency tables, without `creator_id`: read inside
 * `withMember`, by the owner, an active manager within his reach (scope `agency`, avenant du 04/12/2026), and by the
 * member for his own file, documents, acceptances and invoices. Written by the owner or by the jobs (`nirvana_admin`);
 * the contractor writes only his file, his documents, his acceptances and his answer to an invoice. An issued invoice
 * never changes nor goes, nor its lines, its events or its PDF: its state is its events (the migration's triggers
 * refuse any change to every role, and the application has no `UPDATE` on them). Files (documents, PDFs) are a
 * `storage_key` in the object storage with their SHA-256 (ADR 0028, ADR 0030), never bytes here.
 */

const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;
const currentScope: SQL = sql`nullif(current_setting('app.team_scope', true), '')`;
const readsTeam: SQL = sql`${currentScope} in ('owner', 'agency')`;
const isOwner: SQL = sql`${currentScope} = 'owner'`;
const anyMember: SQL = sql`${currentScope} is not null`;

/** The member of the row is the signed-in account. */
const isMine = (memberId: PgColumn | SQL): SQL =>
  sql`exists (select 1 from team_members m where m.id = ${memberId} and m.user_id = ${currentUser})`;

/**
 * An active manager reaches the row of a member who is not a manager and whose account follows a creator of his own
 * list (`payInReach`, avenant du 04/12/2026 à l'ADR 0023): another manager's pay is the owner's alone.
 */
const inManagerReach = (memberId: PgColumn | SQL): SQL =>
  sql`(${currentScope} = 'agency' and exists (select 1 from team_members m join "user" u on u.id = m.user_id where m.id = ${memberId} and m.team_role <> 'manager' and u.creator_ids && (select v.creator_ids from "user" v where v.id = ${currentUser})))`;

/** Who reads a member's row: the owner every one, an active manager those in his reach, a member his own. */
const readsMemberRow = (memberId: PgColumn | SQL): SQL =>
  sql`${isOwner} or ${inManagerReach(memberId)} or ${isMine(memberId)}`;

/** The owner reads every row; an active manager those of the members in his reach; a member his own. */
const memberRead = (memberId: PgColumn): ReturnType<typeof pgPolicy> =>
  pgPolicy('member_read', { for: 'select', using: readsMemberRow(memberId) });

/** The owner writes for a contractor, never on a row of his own if he is a member too. */
const ownerFor = (memberId: PgColumn | SQL): SQL => sql`${isOwner} and not ${isMine(memberId)}`;

const num = (value: number): SQL => sql.raw(String(value));
const textBetween = (column: PgColumn, max: number): SQL =>
  sql`char_length(${column}) between 1 and ${num(max)}`;
const sha256Check = (column: PgColumn): SQL => sql`${column} ~ '^[0-9a-f]{64}$'`;
const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
const kinds = (values: readonly string[]): SQL =>
  sql.raw(`array[${values.map((value) => `'${value}'`).join(', ')}]::text[]`);

/**
 * The agency's logos (EQ-06 lot 4), each kept by its fingerprint, never changed nor removed: an invoice names the one
 * it printed (`invoices.logo_sha256`), so that its PDF renders again byte for byte whatever logo the settings hold
 * since (ADR 0037 § 2). An image of a few hundred kilobytes, set by the owner in Réglages > Facturation; the bytes stay
 * here, unlike the documents and the PDFs, because each render reads them and nothing else does.
 */
export const agencyLogos = pgTable(
  'agency_logos',
  {
    sha256: text('sha256').primaryKey(),
    mediaType: text('media_type').notNull(),
    bytes: bytea('bytes').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    enumCheck('agency_logos', t.mediaType, AGENCY_LOGO_MEDIA_TYPES),
    check(
      'agency_logos_bytes_check',
      sql`${sha256Check(t.sha256)} and octet_length(${t.bytes}) between 1 and ${num(AGENCY_LOGO_MAX_BYTES)} and ${t.sha256} = encode(sha256(${t.bytes}), 'hex')`,
    ),
    pgPolicy('team_read', { for: 'select', using: readsTeam }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser}`,
    }),
  ],
);

/**
 * One row at most (`id = 1`): the agency's identity and payment terms on each invoice, the delays, the journal's
 * accounts.
 */
export const billingSettings = pgTable(
  'billing_settings',
  {
    id: smallint('id').primaryKey(),
    agency: jsonb('agency').notNull(),
    paymentTerms: text('payment_terms').notNull(),
    dueDays: smallint('due_days').notNull(),
    documentReminderDays: smallint('document_reminder_days').notNull(),
    /** The month the fiscal year closes, on its last day: how long each PDF stays locked (ADR 0037 § 4). */
    fiscalYearEndMonth: smallint('fiscal_year_end_month').notNull().default(DEFAULT_FISCAL_YEAR_END_MONTH),
    /** What each invoice designates above its lines; without it nothing is issued (`agency_missing`). */
    serviceDescription: text('service_description'),
    /** The logo each document prints in its head, `null` for none. */
    logoSha256: text('logo_sha256').references(() => agencyLogos.sha256),
    /**
     * The purchase journal's accounts, as the accountant gives them; `null` until then. Only the accounting export
     * reads them (EQ-06 lot 7), which never leaves without them: an invoice is issued without.
     */
    accounts: jsonb('accounts'),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('billing_settings_single_check', sql`${t.id} = 1`),
    check(
      'billing_settings_json_check',
      sql`jsonb_typeof(${t.agency}) = 'object' and (${t.accounts} is null or jsonb_typeof(${t.accounts}) = 'object')`,
    ),
    check('billing_settings_payment_terms_check', textBetween(t.paymentTerms, PAYMENT_TERMS_MAX)),
    check(
      'billing_settings_delays_check',
      sql`${t.dueDays} between ${num(INVOICE_DUE_MIN_DAYS)} and ${num(INVOICE_DUE_MAX_DAYS)} and ${t.documentReminderDays} between 1 and ${num(DOCUMENT_REMINDER_MAX_DAYS)}`,
    ),
    check('billing_settings_fiscal_year_check', sql`${t.fiscalYearEndMonth} between 1 and 12`),
    check(
      'billing_settings_service_check',
      sql`${t.serviceDescription} is null or ${textBetween(t.serviceDescription, SERVICE_DESCRIPTION_MAX)}`,
    ),
    pgPolicy('team_read', { for: 'select', using: readsTeam }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.updatedBy} = ${currentUser}`,
    }),
    pgPolicy('owner_update', {
      for: 'update',
      using: isOwner,
      withCheck: sql`${isOwner} and ${t.updatedBy} = ${currentUser}`,
    }),
  ],
);

/**
 * A billing regime for one or more countries, as the owner sets it. Added only: its text never changes (a new text is
 * a new regime, assigned from a day on), and the accountant's validation is a row of `billing_regime_validations`.
 */
export const billingRegimes = pgTable(
  'billing_regimes',
  {
    id: id(),
    name: text('name').notNull(),
    countries: text('countries').array().notNull(),
    vatTreatment: text('vat_treatment').notNull(),
    vatRateBps: integer('vat_rate_bps'),
    withholding: text('withholding').notNull(),
    mentions: text('mentions').array().notNull(),
    documents: text('documents').array().notNull(),
    taxIdRequired: boolean('tax_id_required').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check('billing_regimes_name_check', textBetween(t.name, REGIME_NAME_MAX)),
    check(
      'billing_regimes_countries_check',
      sql`cardinality(${t.countries}) >= 1 and array_to_string(${t.countries}, ',') ~ '^[A-Z]{2}(,[A-Z]{2})*$'`,
    ),
    enumCheck('billing_regimes', t.vatTreatment, VAT_TREATMENTS),
    check(
      'billing_regimes_vat_check',
      sql`(${t.vatTreatment} = 'exempt') = (${t.vatRateBps} is null) and (${t.vatRateBps} is null or ${t.vatRateBps} between 0 and 10000)`,
    ),
    enumCheck('billing_regimes', t.withholding, WITHHOLDINGS),
    check(
      'billing_regimes_mentions_check',
      sql`cardinality(${t.mentions}) <= ${num(INVOICE_MENTIONS_MAX)} and array_position(${t.mentions}, null) is null`,
    ),
    check('billing_regimes_documents_check', sql`${t.documents} <@ ${kinds(CONTRACTOR_DOCUMENT_KINDS)}`),
    pgPolicy('team_read', { for: 'select', using: anyMember }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser}`,
    }),
  ],
);

/**
 * The accountant validated this regime on this day, as the owner records it: once per regime, added only. A regime
 * without it, or validated after the day of issue, issues nothing (lot 1, `issueDecision`).
 */
export const billingRegimeValidations = pgTable(
  'billing_regime_validations',
  {
    regimeId: uuid('regime_id')
      .primaryKey()
      .references(() => billingRegimes.id),
    validatedOn: date('validated_on').notNull(),
    recordedBy: text('recorded_by')
      .notNull()
      .references(() => user.id),
    recordedAt: timestampTz('recorded_at').notNull().defaultNow(),
  },
  (t) => [
    pgPolicy('team_read', { for: 'select', using: anyMember }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.recordedBy} = ${currentUser}`,
    }),
  ],
);

/** A contractor's regime from a day on, added only, each later than the last: a regime never goes back. */
export const contractorRegimes = pgTable(
  'contractor_regimes',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    regimeId: uuid('regime_id')
      .notNull()
      .references(() => billingRegimes.id),
    effectiveFrom: date('effective_from').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique('contractor_regimes_member_from_unique').on(t.memberId, t.effectiveFrom),
    memberRead(t.memberId),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser}`,
    }),
  ],
);

/**
 * A contractor's file: the identity his invoices print. He fills it himself, the owner may too; only the owner checks
 * it and sets the prefix, and a change of identity clears the check (the migration's trigger). The country is his
 * member record's. Kept ten years with his invoices: never deleted.
 */
export const contractorProfiles = pgTable(
  'contractor_profiles',
  {
    memberId: uuid('member_id')
      .primaryKey()
      .references(() => teamMembers.id),
    legalName: text('legal_name').notNull(),
    address: text('address').notNull(),
    taxId: text('tax_id'),
    /** Established in France: his SIREN or SIRET (lot 4). */
    businessId: text('business_id'),
    /** Charging VAT: his intra-community VAT number (lot 4). */
    vatNumber: text('vat_number'),
    /** An individual entrepreneur, whose invoices print « EI » after his name (lot 4). */
    individualEntrepreneur: boolean('individual_entrepreneur').notNull().default(false),
    /**
     * A company established in France: its legal form, share capital and trade-register town, which its invoices
     * print (art. R123-237 of the Code de commerce, the accountant's answers of 01/11/2026); all three or none, never
     * for an individual entrepreneur.
     */
    legalForm: text('legal_form'),
    shareCapitalMinor: bigint('share_capital_minor', { mode: 'number' }),
    rcsCity: text('rcs_city'),
    email: text('email').notNull(),
    invoicePrefix: text('invoice_prefix').unique('contractor_profiles_prefix_unique'),
    verifiedAt: timestampTz('verified_at'),
    verifiedBy: text('verified_by').references(() => user.id),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'contractor_profiles_texts_check',
      sql`${textBetween(t.legalName, LEGAL_NAME_MAX)} and ${textBetween(t.address, POSTAL_ADDRESS_MAX)} and (${t.taxId} is null or ${textBetween(t.taxId, TAX_ID_MAX)}) and ${textBetween(t.email, BILLING_EMAIL_MAX)}`,
    ),
    check(
      'contractor_profiles_ids_check',
      sql`(${t.businessId} is null or ${t.businessId} ~ ${sql.raw(`'${BUSINESS_ID_PATTERN}'`)}) and (${t.vatNumber} is null or ${t.vatNumber} ~ ${sql.raw(`'${VAT_NUMBER_PATTERN}'`)})`,
    ),
    check(
      'contractor_profiles_prefix_check',
      sql`${t.invoicePrefix} is null or ${t.invoicePrefix} ~ ${sql.raw(`'${INVOICE_PREFIX_PATTERN}'`)}`,
    ),
    check(
      'contractor_profiles_company_check',
      // All three or none: each `is null` is compared first, since a CHECK lets a NULL through.
      sql`(${t.legalForm} is null) = (${t.shareCapitalMinor} is null) and (${t.legalForm} is null) = (${t.rcsCity} is null) and (${t.legalForm} is null or (not ${t.individualEntrepreneur} and ${textBetween(t.legalForm, AGENCY_LEGAL_FORM_MAX)} and ${t.shareCapitalMinor} >= 1 and ${textBetween(t.rcsCity, RCS_CITY_MAX)}))`,
    ),
    check('contractor_profiles_verified_check', sql`(${t.verifiedAt} is null) = (${t.verifiedBy} is null)`),
    memberRead(t.memberId),
    pgPolicy('member_insert', {
      for: 'insert',
      withCheck: sql`(${isMine(t.memberId)} or ${isOwner}) and ${t.updatedBy} = ${currentUser} and ${t.verifiedAt} is null`,
    }),
    pgPolicy('member_update', {
      for: 'update',
      using: sql`${isMine(t.memberId)} or ${isOwner}`,
      withCheck: sql`(${isMine(t.memberId)} or ${isOwner}) and ${t.updatedBy} = ${currentUser}`,
    }),
  ],
);

/** A dated document of the regime, added only: a new one never replaces the old, kept with the invoices it covered. */
export const contractorDocuments = pgTable(
  'contractor_documents',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    kind: text('kind').notNull(),
    issuedOn: date('issued_on').notNull(),
    validUntil: date('valid_until'),
    storageKey: text('storage_key').notNull(),
    sha256: text('sha256').notNull(),
    /**
     * The end of the compliance lock as posed at the upload (lot 5c): the file is kept as long as the invoices it
     * covers, so that a check reads what was posed.
     */
    retainUntil: timestampTz('retain_until').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    enumCheck('contractor_documents', t.kind, CONTRACTOR_DOCUMENT_KINDS),
    check(
      'contractor_documents_dates_check',
      sql`${t.validUntil} is null or ${t.validUntil} > ${t.issuedOn}`,
    ),
    check(
      'contractor_documents_file_check',
      sql`${textBetween(t.storageKey, STORAGE_KEY_MAX)} and ${sha256Check(t.sha256)}`,
    ),
    index('contractor_documents_member_idx').on(t.memberId, t.kind),
    memberRead(t.memberId),
    pgPolicy('member_insert', {
      for: 'insert',
      withCheck: sql`(${isMine(t.memberId)} or ${isOwner}) and ${t.createdBy} = ${currentUser}`,
    }),
  ],
);

/**
 * The owner's check of a document (EQ-06 lot 5c, « ok vérif pièce »): accepted, or refused with its reason, which the
 * contractor reads. Once per document, added only: a refused file stays refused, the contractor files a new one. Only
 * an accepted tax residence certificate lets an invoice under a tax treaty go out. Never on a document of the owner's
 * own member record. An acceptance lengthens the file's lock to that of the invoices it may cover, and keeps its end.
 */
export const contractorDocumentReviews = pgTable(
  'contractor_document_reviews',
  {
    documentId: uuid('document_id')
      .primaryKey()
      .references(() => contractorDocuments.id),
    decision: text('decision').notNull(),
    reason: text('reason'),
    reviewedBy: text('reviewed_by')
      .notNull()
      .references(() => user.id),
    reviewedAt: timestampTz('reviewed_at').notNull().defaultNow(),
    /**
     * The end of the file's lock once accepted, as both buckets were asked to hold it at the check, ten years after it
     * at least; `null` for a refusal. A floor: an invoice issued later lengthens the lock in the buckets, which name it.
     */
    retainUntil: timestampTz('retain_until'),
  },
  (t) => {
    const documentMember = sql`(select d.member_id from contractor_documents d where d.id = ${t.documentId})`;
    return [
      enumCheck('contractor_document_reviews', t.decision, CONTRACTOR_DOCUMENT_DECISIONS),
      check(
        'contractor_document_reviews_reason_check',
        sql`(${t.decision} = 'refused') = (${t.reason} is not null) and (${t.reason} is null or ${textBetween(t.reason, DOCUMENT_REFUSAL_REASON_MAX)})`,
      ),
      check(
        'contractor_document_reviews_retain_check',
        sql`(${t.decision} = 'accepted') = (${t.retainUntil} is not null)`,
      ),
      // An accepted document justifies invoices ten years (ADR 0037 § 4, Bilan on #355): its lock never ends sooner
      // after its check, whatever the code computed. In UTC, so that the bound never moves with the session's zone.
      check(
        'contractor_document_reviews_ten_years_check',
        sql`${t.retainUntil} is null or ${t.retainUntil} >= (${t.reviewedAt} at time zone 'UTC' + interval '10 years') at time zone 'UTC'`,
      ),
      pgPolicy('member_read', { for: 'select', using: readsMemberRow(documentMember) }),
      pgPolicy('owner_insert', {
        for: 'insert',
        withCheck: sql`${ownerFor(documentMember)} and ${t.reviewedBy} = ${currentUser}`,
      }),
    ];
  },
);

/**
 * The erasure of a refused document's file (EQ-06 lot 5c-2, « ok purge a » de Charles, 01/11): once its lock of the
 * upload has ended, `payroll.purge_refused_documents` erases the file from the bucket, and this row says when. The
 * document's row and its check stay (its dates, its reason, its fingerprint): only the bytes go. Written by the jobs
 * alone (no INSERT for the application role), added only, and only for a refused document (the migration's trigger).
 */
export const contractorDocumentPurges = pgTable(
  'contractor_document_purges',
  {
    documentId: uuid('document_id')
      .primaryKey()
      .references(() => contractorDocuments.id),
    purgedAt: timestampTz('purged_at').notNull().defaultNow(),
  },
  (t) => {
    const documentMember = sql`(select d.member_id from contractor_documents d where d.id = ${t.documentId})`;
    return [pgPolicy('member_read', { for: 'select', using: readsMemberRow(documentMember) })];
  },
);

/**
 * A version of the service contract or of the billing mandate: the agency's text as its accountant validated it,
 * never written by a session. Each version is the next of its kind; the mandate fixes the delay to contest. Its
 * SHA-256 is the base's (the migration's trigger), so an acceptance proves the exact text.
 */
export const contractTexts = pgTable(
  'contract_texts',
  {
    id: id(),
    kind: text('kind').notNull(),
    version: integer('version').notNull(),
    body: text('body').notNull(),
    sha256: text('sha256').notNull(),
    contestDelayDays: smallint('contest_delay_days'),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique('contract_texts_kind_version_unique').on(t.kind, t.version),
    enumCheck('contract_texts', t.kind, CONTRACT_TEXT_KINDS),
    check(
      'contract_texts_body_check',
      sql`${t.version} >= 1 and ${textBetween(t.body, CONTRACT_TEXT_MAX)} and ${sha256Check(t.sha256)}`,
    ),
    check(
      'contract_texts_delay_check',
      sql`(${t.kind} = 'billing_mandate') = (${t.contestDelayDays} is not null) and (${t.contestDelayDays} is null or ${t.contestDelayDays} between 1 and ${num(CONTEST_DELAY_MAX_DAYS)})`,
    ),
    pgPolicy('team_read', { for: 'select', using: anyMember }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser}`,
    }),
  ],
);

/** A contractor accepted this version, himself, at this instant; the text's SHA-256 is copied as proof. Added only. */
export const contractAcceptances = pgTable(
  'contract_acceptances',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    textId: uuid('text_id')
      .notNull()
      .references(() => contractTexts.id),
    textSha256: text('text_sha256').notNull(),
    acceptedBy: text('accepted_by')
      .notNull()
      .references(() => user.id),
    acceptedAt: createdAt(),
  },
  (t) => [
    unique('contract_acceptances_member_text_unique').on(t.memberId, t.textId),
    check('contract_acceptances_sha_check', sha256Check(t.textSha256)),
    memberRead(t.memberId),
    pgPolicy('member_accept', {
      for: 'insert',
      withCheck: sql`${isMine(t.memberId)} and ${t.acceptedBy} = ${currentUser}`,
    }),
  ],
);

/**
 * The last number given to a contractor in a year, invoices and credit notes alike: locked `FOR UPDATE` by the
 * transaction that issues, which takes the next one (never a Postgres sequence, which leaves holes).
 */
export const invoiceCounters = pgTable(
  'invoice_counters',
  {
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    year: smallint('year').notNull(),
    lastSequence: integer('last_sequence').notNull(),
  },
  (t) => [
    primaryKey({ name: 'invoice_counters_pkey', columns: [t.memberId, t.year] }),
    check('invoice_counters_values_check', sql`${t.year} between 2000 and 9999 and ${t.lastSequence} >= 1`),
    pgPolicy('team_read', { for: 'select', using: readsTeam }),
    pgPolicy('owner_insert', { for: 'insert', withCheck: ownerFor(t.memberId) }),
    pgPolicy('owner_next', { for: 'update', using: ownerFor(t.memberId), withCheck: ownerFor(t.memberId) }),
  ],
);

const amountMax = num(PAY_AMOUNT_MAX_MINOR);

/**
 * A self-billed invoice or a credit note, frozen at its issue: the parties, the regime, the mentions and the lines are
 * copied in, and its number follows the contractor's counter, without hole nor repeat. An invoice bills one validated
 * statement of its period, at most one per statement, under the contractor's regime of its day of issue and once he
 * has accepted a billing mandate; it is written with its lines and its event `issued`. A credit note cites an invoice of the same contractor, keeps
 * its period (the service it corrects) and its regime, and never takes more than what is left of it; its statement,
 * when it has one, is the later one whose validation owes it (ADR 0036). A corrective invoice (ADR 0040) bills again
 * an invoice its cancel took off whole, in the same transaction: like a credit note, it keeps that invoice's period
 * and regime, and its statement is the later one. The row never changes afterwards: its acceptance is its events
 * (`invoice_events`), its PDF a row of `invoice_pdfs` (lot 4).
 */
export const invoices = pgTable(
  'invoices',
  {
    id: id(),
    kind: text('kind').notNull(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    statementId: uuid('statement_id').references(() => commissionStatements.id),
    creditedInvoiceId: uuid('credited_invoice_id'),
    /**
     * The invoice a cancel and reissue cancels and bills again (ADR 0039 § 3, ADR 0040), on both of its documents: the
     * credit note that takes off all that is left of it, and the corrective invoice that bills it again under its
     * period, its regime and its mentions. Both are written in one transaction, or neither. `null` on any other document.
     */
    reissuedInvoiceId: uuid('reissued_invoice_id'),
    period: date('period')
      .notNull()
      .references(() => payPeriods.period),
    prefix: text('prefix').notNull(),
    year: smallint('year').notNull(),
    sequence: integer('sequence').notNull(),
    number: text('number').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    issuedAt: timestampTz('issued_at').notNull().defaultNow(),
    issuedOn: date('issued_on').notNull(),
    issuedBy: text('issued_by').references(() => user.id),
    dueOn: date('due_on').notNull(),
    contractor: jsonb('contractor').notNull(),
    agency: jsonb('agency').notNull(),
    regimeId: uuid('regime_id')
      .notNull()
      .references(() => billingRegimes.id),
    regime: jsonb('regime').notNull(),
    mentions: text('mentions').array().notNull(),
    exclVatMinor: integer('excl_vat_minor').notNull(),
    vatMinor: integer('vat_minor').notNull(),
    inclVatMinor: integer('incl_vat_minor').notNull(),
    selfAssessedVatMinor: integer('self_assessed_vat_minor').notNull(),
    acceptanceDeadline: timestampTz('acceptance_deadline').notNull(),
    /** An invoice's designation of the service, copied at the issue (lot 4); `null` on a credit note. */
    serviceDescription: text('service_description'),
    /** The agency's logo at the issue, which its PDF prints (lot 4); `null` for none. */
    logoSha256: text('logo_sha256').references(() => agencyLogos.sha256),
    createdAt: createdAt(),
  },
  (t) => [
    unique('invoices_number_unique').on(t.number),
    unique('invoices_sequence_unique').on(t.memberId, t.year, t.sequence),
    unique('invoices_idempotency_unique').on(t.idempotencyKey),
    // A statement bills its own period once; a corrective invoice it issues bills the period of another invoice.
    uniqueIndex('invoices_statement_unique')
      .on(t.statementId)
      .where(sql`${t.kind} = 'invoice' and ${t.reissuedInvoiceId} is null`),
    // An invoice is cancelled and billed again once: one credit note and one corrective invoice name it.
    uniqueIndex('invoices_reissue_unique')
      .on(t.reissuedInvoiceId, t.kind)
      .where(sql`${t.reissuedInvoiceId} is not null`),
    index('invoices_member_period_idx').on(t.memberId, t.period),
    index('invoices_credited_idx').on(t.creditedInvoiceId),
    foreignKey({
      name: 'invoices_credited_invoice_id_invoices_id_fk',
      columns: [t.creditedInvoiceId],
      foreignColumns: [t.id],
    }),
    foreignKey({
      name: 'invoices_reissued_invoice_id_invoices_id_fk',
      columns: [t.reissuedInvoiceId],
      foreignColumns: [t.id],
    }),
    enumCheck('invoices', t.kind, INVOICE_KINDS),
    check(
      'invoices_document_check',
      sql`(${t.kind} = 'invoice' and ${t.statementId} is not null and ${t.creditedInvoiceId} is null and ${t.exclVatMinor} between 1 and ${amountMax}) or (${t.kind} = 'credit_note' and ${t.creditedInvoiceId} is not null and ${t.exclVatMinor} between -${amountMax} and -1)`,
    ),
    check(
      'invoices_number_check',
      sql`${t.prefix} ~ ${sql.raw(`'${INVOICE_PREFIX_PATTERN}'`)} and ${t.year} between 2000 and 9999 and ${t.sequence} >= 1 and ${t.number} = ${t.prefix} || '-' || ${t.year} || '-' || lpad(${t.sequence}::text, greatest(4, char_length(${t.sequence}::text)), '0') and ${t.year} = extract(year from ${t.issuedOn})`,
    ),
    check(
      'invoices_reissue_check',
      sql`${t.reissuedInvoiceId} is null or ${t.kind} = 'invoice' or ${t.reissuedInvoiceId} = ${t.creditedInvoiceId}`,
    ),
    check('invoices_key_check', sql`char_length(${t.idempotencyKey}) between 1 and 200`),
    check(
      'invoices_service_check',
      sql`${t.serviceDescription} is null or (${t.kind} = 'invoice' and ${textBetween(t.serviceDescription, SERVICE_DESCRIPTION_MAX)})`,
    ),
    check(
      'invoices_totals_check',
      sql`${t.inclVatMinor} = ${t.exclVatMinor} + ${t.vatMinor} and abs(${t.vatMinor}) <= abs(${t.exclVatMinor}) and abs(${t.selfAssessedVatMinor}) <= abs(${t.exclVatMinor})`,
    ),
    check(
      'invoices_copies_check',
      sql`jsonb_typeof(${t.contractor}) = 'object' and jsonb_typeof(${t.agency}) = 'object' and jsonb_typeof(${t.regime}) = 'object' and cardinality(${t.mentions}) <= ${num(INVOICE_DOCUMENT_MENTIONS_MAX)} and array_position(${t.mentions}, null) is null`,
    ),
    check(
      'invoices_dates_check',
      sql`${t.dueOn} >= ${t.issuedOn} and ${t.acceptanceDeadline} > ${t.issuedAt}`,
    ),
    memberRead(t.memberId),
    pgPolicy('owner_issue', {
      for: 'insert',
      withCheck: sql`${ownerFor(t.memberId)} and ${t.issuedBy} = ${currentUser}`,
    }),
  ],
);

/** The visible invoice a line or an event belongs to: the policy of `invoices` applies inside the subquery. */
const ofInvoice = (invoiceId: PgColumn, also: SQL): SQL =>
  sql`exists (select 1 from invoices i where i.id = ${invoiceId} and ${also})`;

/** A line of an invoice, written with it in its transaction and never after (the migration's trigger). */
export const invoiceLines = pgTable(
  'invoice_lines',
  {
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id),
    position: smallint('position').notNull(),
    kind: text('kind').notNull(),
    label: text('label').notNull(),
    detail: text('detail'),
    amountMinor: integer('amount_minor').notNull(),
  },
  (t) => [
    primaryKey({ name: 'invoice_lines_pkey', columns: [t.invoiceId, t.position] }),
    enumCheck('invoice_lines', t.kind, INVOICE_LINE_KINDS),
    check(
      'invoice_lines_values_check',
      sql`${t.position} >= 1 and ${textBetween(t.label, INVOICE_LINE_LABEL_MAX)} and (${t.detail} is null or ${textBetween(t.detail, INVOICE_LINE_DETAIL_MAX)}) and ${t.amountMinor} between -${amountMax} and ${amountMax}`,
    ),
    pgPolicy('member_read', { for: 'select', using: ofInvoice(t.invoiceId, sql`true`) }),
    pgPolicy('owner_issue', {
      for: 'insert',
      withCheck: ofInvoice(t.invoiceId, ownerFor(sql`i.member_id`)),
    }),
  ],
);

/**
 * A dated step of an invoice or a credit note, added only: its acceptance is its events (Bilan, lot 2). The contractor
 * accepts or contests his own; the owner upholds or refuses a contest and issues; the jobs issue, settle and
 * record a tacit acceptance (`lapsed`). One answer and one end of a contest at most, one `issued`, one settlement (the migration's trigger checks each step against the ones before it). A contest upheld comes with the
 * adjustments that correct it, in its transaction, and they with it (ADR 0039 § 3, migration 0050). A document is
 * settled once, by the job alone (EQ-06 lot 7a, migration 0058): `paid` (an invoice) or `imputed` (a credit note) by
 * the first paid statement its carry-overs lead to, or `compensated` at the first validated one whose total ends its
 * debt (zero, or below zero for an invoice: ADR 0038), whichever comes first.
 */
export const invoiceEvents = pgTable(
  'invoice_events',
  {
    id: id(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id),
    kind: text('kind').notNull(),
    reason: text('reason'),
    statementId: uuid('statement_id').references(() => commissionStatements.id),
    by: text('by').references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('invoice_events_invoice_idx').on(t.invoiceId),
    uniqueIndex('invoice_events_issued_unique')
      .on(t.invoiceId)
      .where(sql`${t.kind} = 'issued'`),
    uniqueIndex('invoice_events_answer_unique')
      .on(t.invoiceId)
      .where(sql`${t.kind} in ('accepted', 'contested', 'lapsed')`),
    uniqueIndex('invoice_events_contest_end_unique')
      .on(t.invoiceId)
      .where(sql`${t.kind} in ('contest_upheld', 'contest_refused')`),
    // A document is settled once, in full (EQ-06 lot 7a): a carry-over moves a statement's whole total.
    uniqueIndex('invoice_events_settled_unique')
      .on(t.invoiceId)
      .where(sql`${t.kind} in ('paid', 'imputed', 'compensated')`),
    enumCheck('invoice_events', t.kind, INVOICE_EVENT_KINDS),
    check(
      'invoice_events_values_check',
      sql`(${t.kind} in ('paid', 'imputed', 'compensated')) = (${t.statementId} is not null) and (${t.reason} is null or ${textBetween(t.reason, INVOICE_REASON_MAX)}) and (${t.kind} not in ('contested', 'contest_upheld', 'contest_refused') or ${t.reason} is not null)`,
    ),
    pgPolicy('member_read', { for: 'select', using: ofInvoice(t.invoiceId, sql`true`) }),
    pgPolicy('member_answer', {
      for: 'insert',
      withCheck: sql`${t.kind} in ('accepted', 'contested') and ${t.by} = ${currentUser} and ${ofInvoice(t.invoiceId, isMine(sql`i.member_id`))}`,
    }),
    pgPolicy('owner_step', {
      for: 'insert',
      // A settlement is the job's alone (EQ-06 lot 7a), read from the transfers, the totals and the carry-overs.
      withCheck: sql`${t.kind} in ('issued', 'contest_upheld', 'contest_refused') and ${t.by} = ${currentUser} and ${ofInvoice(t.invoiceId, ownerFor(sql`i.member_id`))}`,
    }),
  ],
);

/**
 * The PDF of an invoice, rendered once by the job from the frozen data and served as is afterwards (lot 4, ADR 0037):
 * its `storage_key` in the bucket kept ten years and its SHA-256. Written by the job alone, once; read like its invoice.
 */
export const invoicePdfs = pgTable(
  'invoice_pdfs',
  {
    invoiceId: uuid('invoice_id')
      .primaryKey()
      .references(() => invoices.id),
    storageKey: text('storage_key').notNull(),
    sha256: text('sha256').notNull(),
    /** Until when the bucket's compliance lock holds the object, as posed at the upload (ADR 0037 § 4). */
    retainUntil: timestampTz('retain_until').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'invoice_pdfs_file_check',
      sql`${textBetween(t.storageKey, STORAGE_KEY_MAX)} and ${sha256Check(t.sha256)}`,
    ),
    check('invoice_pdfs_retention_check', sql`${t.retainUntil} > ${t.createdAt}`),
    pgPolicy('member_read', { for: 'select', using: ofInvoice(t.invoiceId, sql`true`) }),
  ],
);

/**
 * A copy of an invoice's PDF at another provider (ADR 0037 § 6): one row per copy, written once by the copy job after
 * it checked the bytes, never after (the migration's trigger). Same key, same bytes and same lock as its PDF: the
 * migration refuses a copy whose SHA-256 or lock differs from its PDF's row.
 */
export const invoicePdfCopies = pgTable(
  'invoice_pdf_copies',
  {
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoicePdfs.invoiceId),
    provider: text('provider').notNull(),
    storageKey: text('storage_key').notNull(),
    sha256: text('sha256').notNull(),
    retainUntil: timestampTz('retain_until').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'invoice_pdf_copies_pkey', columns: [t.invoiceId, t.provider] }),
    enumCheck('invoice_pdf_copies', t.provider, INVOICE_PDF_COPY_PROVIDERS),
    check(
      'invoice_pdf_copies_file_check',
      sql`${textBetween(t.storageKey, STORAGE_KEY_MAX)} and ${sha256Check(t.sha256)}`,
    ),
    pgPolicy('member_read', { for: 'select', using: ofInvoice(t.invoiceId, sql`true`) }),
  ],
);

/**
 * « Où te verser » (ADR 0165): where a member receives his transfers, one row per version, the newest in force. The way
 * he receives is in clear; the beneficiary, the number and the note are one block sealed by the API with
 * CREDENTIALS_ENCRYPTION_KEYS under `payout_destination:<member>:<id>`. The member alone adds a version for himself
 * (never the owner nor a manager for him); he and the owner read; nobody changes nor deletes a row (trigger). A key
 * rotation adds a version marked `resealed`, never an update. The service role has no grant (ADR 0165 § 4).
 */
export const payoutDestinations = pgTable(
  'payout_destinations',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    method: text('method').notNull(),
    detailsCiphertext: bytea('details_ciphertext').notNull(),
    /** A key rotation's copy of the version before it: neither a change said to the owner nor one counted for the day. */
    resealed: boolean('resealed').notNull().default(false),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('payout_destinations_member_idx').on(t.memberId, t.createdAt),
    enumCheck('payout_destinations', t.method, PAYOUT_RECEIVE_METHODS),
    check('payout_destinations_size_check', sql`octet_length(${t.detailsCiphertext}) between 1 and 4096`),
    pgPolicy('owner_or_self_select', { for: 'select', using: sql`${isOwner} or ${isMine(t.memberId)}` }),
    pgPolicy('self_insert', {
      for: 'insert',
      withCheck: sql`${isMine(t.memberId)} and ${t.createdBy} = ${currentUser} and not ${t.resealed} and ${t.createdAt} = now()`,
    }),
  ],
);
