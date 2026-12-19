CREATE TABLE "committee_board_cache" (
	"committee_code" text NOT NULL,
	"company_slug" text NOT NULL,
	"day" date NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "committee_board_cache_committee_code_company_slug_day_pk" PRIMARY KEY("committee_code","company_slug","day")
);
