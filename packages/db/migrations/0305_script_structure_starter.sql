-- Structure de départ (ADR 0064 § 4 as amended): the agency marks which of its own structures are offered to start a
-- new one from, instead of a structure shipped in the public repository (Charles, 04/12). Only a column: nothing deleted.
ALTER TABLE "script_structures" ADD COLUMN "starter" boolean DEFAULT false NOT NULL;
