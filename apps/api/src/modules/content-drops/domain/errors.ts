import {
  CONTENT_DROP_CARD_NOT_FOUND,
  CONTENT_DROP_EXPORT_UNPROCESSABLE,
  CONTENT_DROP_FILE_NOT_FOUND,
  CONTENT_DROP_FILE_SETTLED_CONFLICT,
  CONTENT_DROP_FORBIDDEN,
  CONTENT_DROP_FORMAT_UNPROCESSABLE,
  CONTENT_DROP_ID_CONFLICT,
  CONTENT_DROP_NOT_FOUND,
  CONTENT_DROP_REQUEST_UNPROCESSABLE,
  CONTENT_DROP_SCRIPT_UNPROCESSABLE,
  CONTENT_DROP_ORDER_UNPROCESSABLE,
  CONTENT_DROP_READY_VIDEO_UNPROCESSABLE,
  CONTENT_DROP_SETTLED_CONFLICT,
  CONTENT_DROP_SLOT_NOT_FOUND,
  CONTENT_DROP_SLOTS_UNPROCESSABLE,
  CONTENT_DROP_STORAGE_UNAVAILABLE,
  CONTENT_DROP_UPLOAD_UNPROCESSABLE,
  CONTENT_REQUEST_CLOSED_CONFLICT,
  CONTENT_REQUEST_ID_CONFLICT,
  CONTENT_REQUEST_NOT_FOUND,
  CONTENT_REQUEST_DUE_UNPROCESSABLE,
  CONTENT_REQUEST_STRUCTURE_UNPROCESSABLE,
  DROP_DESCRIPTION_REVIEW_CONFLICT,
  DomainError,
  SCRIPT_SUMMARY_CORRECTION_UNPROCESSABLE,
  type ScriptExportRefusal,
} from '@impera/contracts';

import type { DropRefusal } from './drops';

/** Her drops' and the agency's requests' refusals (contracts `content-drops.ts`), in her words. */

export class ContentDropNotFound extends DomainError {
  constructor() {
    super(CONTENT_DROP_NOT_FOUND, 'Ce dépôt n’est pas dans ton contenu');
  }
}

/** A drop replayed under its id with another content, or an id another creator's drop holds. */
export class ContentDropIdConflict extends DomainError {
  constructor() {
    super(CONTENT_DROP_ID_CONFLICT, 'Cet identifiant sert déjà à un autre dépôt : recharge ton contenu');
  }
}

/** Files that do not fit the category, each with its sentence (ADR 0055 § 2): nothing is stored. */
export class ContentDropFormatUnprocessable extends DomainError {
  constructor(refusals: readonly DropRefusal[]) {
    super(
      CONTENT_DROP_FORMAT_UNPROCESSABLE,
      refusals[0]?.sentence ?? 'Ce dépôt ne colle pas à sa catégorie',
      {
        details: { refusals },
      },
    );
  }
}

export class ContentDropScriptUnprocessable extends DomainError {
  constructor() {
    super(CONTENT_DROP_SCRIPT_UNPROCESSABLE, 'Un script se dépose depuis la demande de l’agence');
  }
}

/** A video to sell without a type still offered, or a type given to another category (ADR 0163 § 7). */
export class ContentDropReadyVideoUnprocessable extends DomainError {
  constructor(message = 'Choisis le type de cette vidéo') {
    super(CONTENT_DROP_READY_VIDEO_UNPROCESSABLE, message);
  }
}

/** A drop for a fan's order that is not hers to do now, or an order given to another category. */
export class ContentDropOrderUnprocessable extends DomainError {
  constructor(message = 'Cette commande n’attend plus de dépôt') {
    super(CONTENT_DROP_ORDER_UNPROCESSABLE, message);
  }
}

/** The request is not hers, not open, of another category, or already has its drop. */
export class ContentDropRequestUnprocessable extends DomainError {
  constructor(message = 'Cette demande n’attend plus de dépôt') {
    super(CONTENT_DROP_REQUEST_UNPROCESSABLE, message);
  }
}

/** A drop already scheduled or out: withdrawing it is the plan's business (CR-08), not hers here. */
export class ContentDropSettled extends DomainError {
  constructor() {
    super(
      CONTENT_DROP_SETTLED_CONFLICT,
      'Ce dépôt est déjà programmé ou publié : il ne se retire plus d’ici',
    );
  }
}

/** A chatter, or a creator the session does not reach. */
export class ContentDropForbidden extends DomainError {
  constructor() {
    super(CONTENT_DROP_FORBIDDEN, 'Le contenu de la créatrice est réservé au propriétaire et aux managers');
  }
}

export class ContentRequestNotFound extends DomainError {
  constructor() {
    super(CONTENT_REQUEST_NOT_FOUND, 'Cette demande n’existe pas');
  }
}

export class ContentRequestIdConflict extends DomainError {
  constructor() {
    super(CONTENT_REQUEST_ID_CONFLICT, 'Cet identifiant sert déjà à une autre demande');
  }
}

/** Refused, cancelled, or already answered by a drop: nothing more to decide on it. */
export class ContentRequestClosed extends DomainError {
  constructor() {
    super(CONTENT_REQUEST_CLOSED_CONFLICT, 'Cette demande est déjà close');
  }
}

/** A script structure that does not exist, is archived, or is kept for another creator. */
export class ContentRequestStructureUnprocessable extends DomainError {
  constructor() {
    super(
      CONTENT_REQUEST_STRUCTURE_UNPROCESSABLE,
      'Cette structure n’est pas disponible pour cette créatrice',
    );
  }
}

export class ContentDropFileNotFound extends DomainError {
  constructor() {
    super(CONTENT_DROP_FILE_NOT_FOUND, 'Ce fichier n’est pas dans ce dépôt');
  }
}

/** Its drop no longer takes bytes: withdrawn, or every file already received. */
export class ContentDropFileSettled extends DomainError {
  constructor() {
    super(CONTENT_DROP_FILE_SETTLED_CONFLICT, 'Ce dépôt ne prend plus de fichier : recharge ton contenu');
  }
}

/** The parts named are not the file's whole, or the bytes stored are not the size declared. */
export class ContentDropUploadUnprocessable extends DomainError {
  constructor(sentence: string) {
    super(CONTENT_DROP_UPLOAD_UNPROCESSABLE, sentence);
  }
}

/** No storage configured, or it does not answer: the phone tries again later. The log has the cause, never her. */
export class ContentDropStorageUnavailable extends DomainError {
  constructor(reason: string, options?: { readonly cause?: unknown }) {
    super(
      CONTENT_DROP_STORAGE_UNAVAILABLE,
      'L’envoi ne répond pas pour l’instant : réessaie dans un moment',
      {
        cause: options?.cause ?? new Error(reason),
      },
    );
  }
}

/** A file the cleaning cannot follow (a damaged photo, a video ffmpeg cannot read): refused with her sentence. */
export class UnreadableFile extends Error {}

/**
 * Its medium was erased between the receipt's look at her library and its settling, so the bytes it skipped are gone
 * (relecture Bilan de #525): thrown, the job's retry finds the medium erased and writes the bytes again.
 */
export class MediumErasedMeanwhile extends Error {}

/** Every model failed to describe a dropped media (ADR 0083): thrown, so the job is retried. */
export class DropDescriptionFailed extends Error {}

/** Every model failed to tell a sent script, or told other steps than its own (ADR 0083 § 6): the job is retried. */
export class ScriptSummaryFailed extends Error {}

/** A slot her script does not have (SC-02 lot b). */
export class ContentDropSlotNotFound extends DomainError {
  constructor() {
    super(CONTENT_DROP_SLOT_NOT_FOUND, 'Cet emplacement n’est pas dans ton script');
  }
}

/** « Envoyer le script » with a required slot still empty, or holding a refused file (ADR 0056 § 4). */
export class ContentDropSlotsUnprocessable extends DomainError {
  constructor(slotKeys: readonly string[]) {
    super(
      CONTENT_DROP_SLOTS_UNPROCESSABLE,
      'Il reste des emplacements à remplir avant d’envoyer ton script',
      {
        details: { slotKeys },
      },
    );
  }
}

/** A card her script does not have (SC-02 lot b2). */
export class ContentDropCardNotFound extends DomainError {
  constructor() {
    super(CONTENT_DROP_CARD_NOT_FOUND, 'Ce carton n’est pas dans ton script');
  }
}

export const EXPORT_SENTENCES: Readonly<Record<ScriptExportRefusal, string>> = {
  not_a_script: 'Seul un script envoyé s’exporte',
  a_script: 'Un script s’exporte depuis l’onglet Scripts',
  not_ready: 'Ce script n’est pas encore prêt : ses fichiers sont encore en cours de traitement',
  original_erased: 'Un original de ce script a déjà été effacé : l’archive serait incomplète',
  moment_unknown:
    'Cette structure se tourne de jour comme de nuit : le moment de ce script n’est pas encore fixé',
  too_large: 'Ce script pèse plus de 4 Go : il ne tient pas dans une seule archive',
  redo_pending: 'Un média de ce dépôt est à refaire : l’archive attend son remplacement',
  not_described_for_public:
    'Ce dépôt part en public sur Reveal : valide d’abord la description de chacun de ses médias',
  too_explicit_for_public:
    'Ce dépôt part en public sur Reveal, et un de ses médias est plus que suggestif : il ne se publie pas en public, choisis-en un autre',
};

/** A script's archive refused (SC-03 c): `details.reason` says why, the sentence says it to the agency. */
export class ContentDropExportUnprocessable extends DomainError {
  constructor(reason: ScriptExportRefusal) {
    super(CONTENT_DROP_EXPORT_UNPROCESSABLE, EXPORT_SENTENCES[reason], { details: { reason } });
  }
}

/** A request asked for a day already past in her time zone (recette MED-10). */
export class ContentRequestDueUnprocessable extends DomainError {
  constructor() {
    super(
      CONTENT_REQUEST_DUE_UNPROCESSABLE,
      'Ce jour est déjà passé pour elle : choisis aujourd’hui ou plus tard',
    );
  }
}

/** A synthesis corrected by hand that names a price (they come from the grid, ADR 0056 § 6), or other steps. */
export class ScriptSummaryCorrectionUnprocessable extends DomainError {
  constructor(reason: 'price' | 'steps') {
    super(
      SCRIPT_SUMMARY_CORRECTION_UNPROCESSABLE,
      reason === 'price'
        ? 'Pas de prix dans la synthèse : il vient de la grille de l’agence'
        : 'La synthèse garde chaque étape du script, une fois chacune',
      { details: { reason } },
    );
  }
}

/** A row named that is no longer the one shown (a newer came), or a row to see alone sent in a batch. */
export class DropDescriptionReviewConflict extends DomainError {
  constructor(reason: 'not_shown' | 'alone' | 'summary_stale' | 'agency') {
    super(
      DROP_DESCRIPTION_REVIEW_CONFLICT,
      reason === 'agency'
        ? 'L’agence doit d’abord relire cette description'
        : reason === 'alone'
          ? 'Une description à vérifier se valide seule, pas avec « Tout valider »'
          : reason === 'summary_stale'
            ? 'Cette synthèse n’est plus la dernière du script : recharge-le'
            : 'Une description plus récente est arrivée entre-temps : recharge le script',
      { details: { reason } },
    );
  }
}
