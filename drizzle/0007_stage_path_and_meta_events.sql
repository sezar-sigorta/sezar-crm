CREATE TABLE "meta_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid,
	"lead_id" text NOT NULL,
	"stage" text NOT NULL,
	"event_name" text NOT NULL,
	"event_time" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "unreachable_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "quoted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "meta_lead_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "meta_events" ADD CONSTRAINT "meta_events_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "meta_events_lead_stage_uq" ON "meta_events" USING btree ("lead_id","stage");--> statement-breakpoint
CREATE INDEX "meta_events_status_idx" ON "meta_events" USING btree ("status");--> statement-breakpoint
ALTER TABLE "meta_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Pipeline: Yeni Lead → Ulaşıldı → Teklif Verildi → Satış / Red. The old "Arandı" column splits by whether a quote was entered.
UPDATE "requests" SET "stage" = CASE WHEN "quote_amount" IS NOT NULL THEN 'quoted' ELSE 'contacted' END,
  "quoted_at" = CASE WHEN "quote_amount" IS NOT NULL THEN "stage_changed_at" END, "call_status" = NULL
WHERE "stage" = 'followup';--> statement-breakpoint
UPDATE "requests" SET "meta_lead_ids" = ARRAY[substr("external_id", 6)] WHERE "external_id" ~ '^meta:[0-9]{10,20}$';--> statement-breakpoint
-- Failed calls already logged on leads that are still new start the "Ulaşılamadı" badge.
UPDATE "requests" r SET "unreachable_count" = (
  SELECT count(*) FROM "activities" a
  WHERE a."request_id" = r."id" AND a."type" = 'call' AND a."meta"->>'outcome' IN ('no_answer', 'busy', 'wrong_number')
) WHERE r."stage" = 'new';
