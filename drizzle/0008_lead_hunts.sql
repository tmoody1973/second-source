CREATE TABLE "lead_hunts" (
	"lead_id" uuid NOT NULL,
	"investigation_id" uuid NOT NULL,
	"filing_uuids" jsonb NOT NULL,
	"raised_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_hunts_lead_id_investigation_id_pk" PRIMARY KEY("lead_id","investigation_id")
);
--> statement-breakpoint
ALTER TABLE "lead_hunts" ADD CONSTRAINT "lead_hunts_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_hunts" ADD CONSTRAINT "lead_hunts_investigation_id_investigations_id_fk" FOREIGN KEY ("investigation_id") REFERENCES "public"."investigations"("id") ON DELETE cascade ON UPDATE no action;