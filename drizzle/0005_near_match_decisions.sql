CREATE TABLE "near_match_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"investigation_id" uuid NOT NULL,
	"node_a" text NOT NULL,
	"node_b" text NOT NULL,
	"decision" text NOT NULL,
	"evidence_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "near_match_decisions_pair_unique" UNIQUE("investigation_id","node_a","node_b"),
	CONSTRAINT "near_match_decisions_decision_ok" CHECK ("near_match_decisions"."decision" in ('confirm', 'reject', 'open'))
);
--> statement-breakpoint
ALTER TABLE "near_match_decisions" ADD CONSTRAINT "near_match_decisions_investigation_id_investigations_id_fk" FOREIGN KEY ("investigation_id") REFERENCES "public"."investigations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "near_match_decisions" ADD CONSTRAINT "near_match_decisions_node_a_nodes_id_fk" FOREIGN KEY ("node_a") REFERENCES "public"."nodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "near_match_decisions" ADD CONSTRAINT "near_match_decisions_node_b_nodes_id_fk" FOREIGN KEY ("node_b") REFERENCES "public"."nodes"("id") ON DELETE no action ON UPDATE no action;