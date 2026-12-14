CREATE TYPE "public"."forecast_scope" AS ENUM('area', 'unit');--> statement-breakpoint
CREATE TABLE "forecasts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid,
	"based_on_cycle_id" uuid NOT NULL,
	"scope" "forecast_scope" NOT NULL,
	"unit_id" uuid NOT NULL,
	"area_id" uuid,
	"peer_group" varchar(40),
	"five_s_group" "five_s",
	"predicted_score" numeric(5, 2) NOT NULL,
	"ci_low" numeric(5, 2) NOT NULL,
	"ci_high" numeric(5, 2) NOT NULL,
	"predicted_classification" "classification" NOT NULL,
	"method" varchar(20) DEFAULT 'rule_v1' NOT NULL,
	"inputs_json" jsonb NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forecasts_uq" UNIQUE NULLS NOT DISTINCT("based_on_cycle_id","scope","unit_id","area_id","peer_group","five_s_group"),
	CONSTRAINT "forecasts_scope_ck" CHECK (("forecasts"."scope" = 'area') = ("forecasts"."area_id" is not null)),
	CONSTRAINT "forecasts_range_ck" CHECK ("forecasts"."ci_low" between 0 and 100 and "forecasts"."ci_high" between 0 and 100 and "forecasts"."predicted_score" between "forecasts"."ci_low" and "forecasts"."ci_high")
);
--> statement-breakpoint
CREATE TABLE "risk_criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"criterion_code" varchar(10) NOT NULL,
	"consecutive_fail_count" smallint NOT NULL,
	"last_score" smallint NOT NULL,
	"last_media_id" uuid,
	"suggestion" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "risk_criteria_uq" UNIQUE("cycle_id","area_id","criterion_code"),
	CONSTRAINT "risk_criteria_count_ck" CHECK ("risk_criteria"."consecutive_fail_count" >= 2)
);
--> statement-breakpoint
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_cycle_id_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_based_on_cycle_id_cycles_id_fk" FOREIGN KEY ("based_on_cycle_id") REFERENCES "public"."cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_criteria" ADD CONSTRAINT "risk_criteria_cycle_id_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_criteria" ADD CONSTRAINT "risk_criteria_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_criteria" ADD CONSTRAINT "risk_criteria_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_criteria" ADD CONSTRAINT "risk_criteria_criterion_id_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."criteria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_criteria" ADD CONSTRAINT "risk_criteria_last_media_id_media_id_fk" FOREIGN KEY ("last_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "forecasts_unit_idx" ON "forecasts" USING btree ("unit_id","based_on_cycle_id");--> statement-breakpoint
CREATE INDEX "forecasts_area_idx" ON "forecasts" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "risk_criteria_unit_idx" ON "risk_criteria" USING btree ("unit_id","cycle_id");