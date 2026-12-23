-- Her memory of each fan (ADR 0198 § 3, avenant du 23/12/2026): a third kind of thread, what only the two of them share
-- (a joke, a nickname), kept for weeks. Widens a CHECK: no row changes.
ALTER TABLE "fan_threads" DROP CONSTRAINT "fan_threads_kind_check";--> statement-breakpoint
ALTER TABLE "fan_threads" ADD CONSTRAINT "fan_threads_kind_check" CHECK ("fan_threads"."kind" in ('his_life', 'her_promise', 'shared'));