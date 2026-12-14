CREATE TYPE "public"."criteria_set_status" AS ENUM('draft', 'locked');--> statement-breakpoint
CREATE TYPE "public"."five_s" AS ENUM('S1', 'S2', 'S3', 'S4', 'S5');--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('safety', 'housekeeping', 'procurement');--> statement-breakpoint
CREATE TABLE "criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"criteria_set_id" uuid NOT NULL,
	"code" varchar(10) NOT NULL,
	"group" "five_s" NOT NULL,
	"content" text NOT NULL,
	"max_score" smallint DEFAULT 4 NOT NULL,
	"weight" numeric(5, 2) DEFAULT 1 NOT NULL,
	"evidence_note" text,
	"default_severity" "severity" DEFAULT 'housekeeping' NOT NULL,
	"compares_previous" boolean DEFAULT false NOT NULL,
	"requires_cross_unit_confirmation" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"sample_pass_media_id" uuid,
	"sample_fail_media_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "criteria_set_code_uq" UNIQUE("criteria_set_id","code"),
	CONSTRAINT "criteria_max_score_ck" CHECK ("criteria"."max_score" between 1 and 4),
	CONSTRAINT "criteria_weight_ck" CHECK ("criteria"."weight" > 0)
);
--> statement-breakpoint
CREATE TABLE "criteria_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"area_type_id" uuid NOT NULL,
	"version_label" varchar(40) NOT NULL,
	"status" "criteria_set_status" DEFAULT 'draft' NOT NULL,
	"locked_by" uuid,
	"locked_at" timestamp with time zone,
	"cloned_from_id" uuid,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "criteria_sets_type_version_uq" UNIQUE("area_type_id","version_label"),
	CONSTRAINT "criteria_sets_locked_ck" CHECK (("criteria_sets"."status" = 'draft') or ("criteria_sets"."locked_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_criteria_set_id_criteria_sets_id_fk" FOREIGN KEY ("criteria_set_id") REFERENCES "public"."criteria_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_sample_pass_media_id_media_id_fk" FOREIGN KEY ("sample_pass_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_sample_fail_media_id_media_id_fk" FOREIGN KEY ("sample_fail_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criteria_sets" ADD CONSTRAINT "criteria_sets_area_type_id_area_types_id_fk" FOREIGN KEY ("area_type_id") REFERENCES "public"."area_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criteria_sets" ADD CONSTRAINT "criteria_sets_locked_by_user_id_fk" FOREIGN KEY ("locked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criteria_sets" ADD CONSTRAINT "criteria_sets_cloned_from_id_criteria_sets_id_fk" FOREIGN KEY ("cloned_from_id") REFERENCES "public"."criteria_sets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criteria_sets" ADD CONSTRAINT "criteria_sets_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "criteria_set_order_idx" ON "criteria" USING btree ("criteria_set_id","group","sort_order");--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_criterion_id_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."criteria"("id") ON DELETE set null ON UPDATE no action;