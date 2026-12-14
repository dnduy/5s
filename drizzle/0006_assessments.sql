CREATE TYPE "public"."assessment_kind" AS ENUM('self', 'inspection');--> statement-breakpoint
CREATE TYPE "public"."inspection_type" AS ENUM('periodic', 'surprise', 'cross');--> statement-breakpoint
CREATE TABLE "assessment_item_media" (
	"assessment_item_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_item_media_assessment_item_id_media_id_pk" PRIMARY KEY("assessment_item_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "assessment_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"score" smallint,
	"is_not_applicable" boolean DEFAULT false NOT NULL,
	"na_auto" boolean DEFAULT false NOT NULL,
	"note" text,
	"root_cause" text,
	"proposed_action" text,
	"large_gap_flag" boolean DEFAULT false NOT NULL,
	"scored_by" uuid,
	"scored_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_items_uq" UNIQUE("assessment_id","criterion_id"),
	CONSTRAINT "assessment_items_score_ck" CHECK ("assessment_items"."score" is null or "assessment_items"."score" between 1 and 4),
	CONSTRAINT "assessment_items_na_ck" CHECK (not "assessment_items"."is_not_applicable" or "assessment_items"."score" is null),
	CONSTRAINT "assessment_items_na_auto_ck" CHECK (not "assessment_items"."na_auto" or "assessment_items"."is_not_applicable")
);
--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "assessment_kind" NOT NULL,
	"inspection_type" "inspection_type",
	"inspection_round_id" uuid,
	"cycle_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"criteria_set_id" uuid NOT NULL,
	"assessor_id" uuid NOT NULL,
	"status" varchar(20) NOT NULL,
	"score" numeric(5, 2),
	"classification" "classification",
	"submitted_at" timestamp with time zone,
	"submitted_by" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"return_reason" text,
	"return_deadline" date,
	"unit_head_confirmed_by" uuid,
	"unit_head_confirmed_at" timestamp with time zone,
	"strengths" text,
	"improvements" text,
	"is_official" boolean DEFAULT false NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessments_status_ck" CHECK (("assessments"."kind" = 'self' and "assessments"."status" in ('draft','submitted','pending_review','approved','returned'))
        or ("assessments"."kind" = 'inspection' and "assessments"."status" in ('not_started','in_progress','published','has_feedback'))),
	CONSTRAINT "assessments_type_ck" CHECK (("assessments"."kind" = 'inspection') = ("assessments"."inspection_type" is not null)),
	CONSTRAINT "assessments_score_ck" CHECK ("assessments"."score" is null or "assessments"."score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "assessment_item_media" ADD CONSTRAINT "assessment_item_media_assessment_item_id_assessment_items_id_fk" FOREIGN KEY ("assessment_item_id") REFERENCES "public"."assessment_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_item_media" ADD CONSTRAINT "assessment_item_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_items" ADD CONSTRAINT "assessment_items_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_items" ADD CONSTRAINT "assessment_items_criterion_id_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."criteria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_items" ADD CONSTRAINT "assessment_items_scored_by_user_id_fk" FOREIGN KEY ("scored_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_cycle_id_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_criteria_set_id_criteria_sets_id_fk" FOREIGN KEY ("criteria_set_id") REFERENCES "public"."criteria_sets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_assessor_id_user_id_fk" FOREIGN KEY ("assessor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_submitted_by_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_unit_head_confirmed_by_user_id_fk" FOREIGN KEY ("unit_head_confirmed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessments_self_uq" ON "assessments" USING btree ("cycle_id","area_id") WHERE "assessments"."kind" = 'self';--> statement-breakpoint
CREATE INDEX "assessments_cycle_idx" ON "assessments" USING btree ("cycle_id","kind","status");