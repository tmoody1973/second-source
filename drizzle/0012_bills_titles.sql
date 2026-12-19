-- pg_trgm (trigram matching) backs bill_titles_trgm_idx. Neon ships it; IF NOT EXISTS keeps a re-run safe.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TABLE "bill_titles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "bill_titles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"congress" integer NOT NULL,
	"type" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"title_type" text NOT NULL,
	"is_popular" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bills" (
	"congress" integer NOT NULL,
	"type" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"policy_area" text,
	"subjects" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"latest_action_date" date,
	"latest_action_text" text,
	"law_number" text,
	"law_type" text,
	"sponsor" text,
	"related" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"update_date" timestamp with time zone,
	CONSTRAINT "bills_congress_type_number_pk" PRIMARY KEY("congress","type","number")
);
--> statement-breakpoint
ALTER TABLE "bill_titles" ADD CONSTRAINT "bill_titles_bill_fk" FOREIGN KEY ("congress","type","number") REFERENCES "public"."bills"("congress","type","number") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_titles_bill_idx" ON "bill_titles" USING btree ("congress","type","number");--> statement-breakpoint
CREATE INDEX "bill_titles_fts_idx" ON "bill_titles" USING gin (to_tsvector('english', "title"));--> statement-breakpoint
CREATE INDEX "bill_titles_trgm_idx" ON "bill_titles" USING gin ("title" gin_trgm_ops);