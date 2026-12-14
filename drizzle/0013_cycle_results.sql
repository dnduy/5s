CREATE TABLE "cycle_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"area_id" uuid,
	"peer_group" varchar(40) NOT NULL,
	"score" numeric(5, 2),
	"classification" "classification",
	"rank" smallint,
	"rank_of" smallint,
	"group_scores" jsonb NOT NULL,
	"overdue_count" integer DEFAULT 0 NOT NULL,
	"red_tag_backlog_count" integer DEFAULT 0 NOT NULL,
	"official_assessment_id" uuid,
	"needs_improvement" boolean DEFAULT false NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cycle_results_uq" UNIQUE NULLS NOT DISTINCT("cycle_id","unit_id","area_id","peer_group"),
	CONSTRAINT "cycle_results_rank_ck" CHECK (("cycle_results"."area_id" is null) or ("cycle_results"."rank" is null)),
	CONSTRAINT "cycle_results_score_ck" CHECK ("cycle_results"."score" is null or "cycle_results"."score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "cycle_results" ADD CONSTRAINT "cycle_results_cycle_id_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycle_results" ADD CONSTRAINT "cycle_results_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycle_results" ADD CONSTRAINT "cycle_results_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycle_results" ADD CONSTRAINT "cycle_results_official_assessment_id_assessments_id_fk" FOREIGN KEY ("official_assessment_id") REFERENCES "public"."assessments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cycle_results_cycle_idx" ON "cycle_results" USING btree ("cycle_id","peer_group");--> statement-breakpoint
CREATE INDEX "cycle_results_unit_idx" ON "cycle_results" USING btree ("unit_id","cycle_id");