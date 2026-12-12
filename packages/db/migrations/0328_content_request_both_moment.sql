-- Scripts polyvalents (Charles, 10/12): a script asked of a « jour et nuit » structure is shot « jour et nuit »
-- (`both`), no more alternance. Only the check widens: no row changes. Provisional number 0328, Bilan gives the real one.
ALTER TABLE "content_requests" DROP CONSTRAINT "content_requests_moment_check";--> statement-breakpoint
ALTER TABLE "content_requests" ADD CONSTRAINT "content_requests_moment_check" CHECK ("content_requests"."moment" in ('day', 'night', 'both'));