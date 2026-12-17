CREATE TABLE "person_answers" (
	"investigation_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"check_id" text NOT NULL,
	"result" text NOT NULL,
	"result_text" text DEFAULT '' NOT NULL,
	"evidence_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_answers_investigation_id_lead_id_check_id_pk" PRIMARY KEY("investigation_id","lead_id","check_id"),
	CONSTRAINT "person_answers_result_ok" CHECK ("person_answers"."result" in ('rules_it_out', 'does_not_rule_it_out'))
);
--> statement-breakpoint
ALTER TABLE "person_answers" ADD CONSTRAINT "person_answers_investigation_id_investigations_id_fk" FOREIGN KEY ("investigation_id") REFERENCES "public"."investigations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_answers" ADD CONSTRAINT "person_answers_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- An answer stored app-wide before this table cannot be traced to the investigation that gave it: the shared row goes back to needs_you.
UPDATE "checks" SET "result" = 'needs_you', "result_text" = split_part("result_text", ' Answered by a person:', 1)
WHERE "check_id" IN ('ow_alias', 'rd_permitted', 'fp_fara', 'pa_merge', 'sl_counsel', 'bp_form') AND "result" IN ('rules_it_out', 'does_not_rule_it_out');
