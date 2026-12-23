-- ADR 0166 section 8. Keep the table closed to the service (0280). Only the hourly
-- check needs these three facts, and only while a departure still needs review.
CREATE SCHEMA departure_check;
--> statement-breakpoint
REVOKE ALL ON SCHEMA departure_check FROM PUBLIC, nirvana_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA departure_check TO impera_service;
--> statement-breakpoint
CREATE FUNCTION departure_check.candidates(cutoff timestamptz)
RETURNS TABLE (id uuid, member_id uuid, applied_at timestamptz)
LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT d.id, d.member_id, d.applied_at
  FROM public.team_member_departures AS d
  WHERE d.applied_at <= LEAST(cutoff, statement_timestamp())
    AND d.cancelled_at IS NULL
    AND d.reveal_removed_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.domain_events AS e
      WHERE e.type = 'departure_reveal_open' AND e.payload->>'departureId' = d.id::text
    )
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION departure_check.candidates(timestamptz) FROM PUBLIC, nirvana_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION departure_check.candidates(timestamptz) TO impera_service;
