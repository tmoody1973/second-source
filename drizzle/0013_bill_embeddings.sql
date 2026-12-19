-- pgvector backs bill_embeddings (halfvec, HNSW). Neon ships it (0.8.7 on 2026-12-18); IF NOT EXISTS keeps a re-run safe.
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "bill_embeddings" (
	"congress" integer NOT NULL,
	"type" text NOT NULL,
	"number" integer NOT NULL,
	"embedding" halfvec(512) NOT NULL,
	"text_hash" text NOT NULL,
	"model" text NOT NULL,
	"embedded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bill_embeddings_congress_type_number_pk" PRIMARY KEY("congress","type","number")
);
--> statement-breakpoint
ALTER TABLE "bill_embeddings" ADD CONSTRAINT "bill_embeddings_bill_fk" FOREIGN KEY ("congress","type","number") REFERENCES "public"."bills"("congress","type","number") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_embeddings_hnsw_idx" ON "bill_embeddings" USING hnsw ("embedding" halfvec_cosine_ops);