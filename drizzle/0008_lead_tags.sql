ALTER TABLE "requests" ADD COLUMN "first_call" text;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "interest" integer;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "next_step" text;--> statement-breakpoint
-- Leads whose calls already went unanswered start with the "Telefonu açmadı" tag.
UPDATE "requests" SET "first_call" = 'no_answer' WHERE "unreachable_count" > 0;
