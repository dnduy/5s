CREATE TABLE "assessment_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"content" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cross_check_pairs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inspection_round_id" uuid NOT NULL,
	"inspector_unit_id" uuid NOT NULL,
	"inspected_unit_id" uuid NOT NULL,
	"inspector_user_id" uuid NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cross_check_pairs_inspected_uq" UNIQUE("inspection_round_id","inspected_unit_id"),
	CONSTRAINT "cross_check_pairs_self_ck" CHECK ("cross_check_pairs"."inspector_unit_id" <> "cross_check_pairs"."inspected_unit_id")
);
--> statement-breakpoint
CREATE TABLE "inspection_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"type" "inspection_type" NOT NULL,
	"name" varchar(200) NOT NULL,
	"planned_on" date NOT NULL,
	"created_by" uuid NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "published_by" uuid;--> statement-breakpoint
ALTER TABLE "assessment_feedback" ADD CONSTRAINT "assessment_feedback_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_feedback" ADD CONSTRAINT "assessment_feedback_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cross_check_pairs" ADD CONSTRAINT "cross_check_pairs_inspection_round_id_inspection_rounds_id_fk" FOREIGN KEY ("inspection_round_id") REFERENCES "public"."inspection_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cross_check_pairs" ADD CONSTRAINT "cross_check_pairs_inspector_unit_id_units_id_fk" FOREIGN KEY ("inspector_unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cross_check_pairs" ADD CONSTRAINT "cross_check_pairs_inspected_unit_id_units_id_fk" FOREIGN KEY ("inspected_unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cross_check_pairs" ADD CONSTRAINT "cross_check_pairs_inspector_user_id_user_id_fk" FOREIGN KEY ("inspector_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspection_rounds" ADD CONSTRAINT "inspection_rounds_cycle_id_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspection_rounds" ADD CONSTRAINT "inspection_rounds_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_feedback_assessment_idx" ON "assessment_feedback" USING btree ("assessment_id");--> statement-breakpoint
CREATE INDEX "inspection_rounds_cycle_idx" ON "inspection_rounds" USING btree ("cycle_id");--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_inspection_round_id_inspection_rounds_id_fk" FOREIGN KEY ("inspection_round_id") REFERENCES "public"."inspection_rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessments_round_idx" ON "assessments" USING btree ("inspection_round_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessments_round_area_uq" ON "assessments" USING btree ("inspection_round_id","area_id") WHERE "assessments"."kind" = 'inspection';--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_round_ck" CHECK ("assessments"."kind" = 'inspection' or "assessments"."inspection_round_id" is null);