CREATE TYPE "public"."alert_level" AS ENUM('remind', 'warning', 'escalated');--> statement-breakpoint
CREATE TYPE "public"."alert_status" AS ENUM('open', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."alert_type" AS ENUM('late_self_assessment', 'overdue_corrective', 'red_tag_backlog', 'score_drop', 'safety_fail', 'untrained_scorer');--> statement-breakpoint
CREATE TYPE "public"."corrective_status" AS ENUM('new', 'in_progress', 'pending_verification', 'rework', 'closed');--> statement-breakpoint
CREATE TYPE "public"."corrective_update_type" AS ENUM('create', 'progress', 'submit', 'approve', 'rework', 'extend', 'recurred', 'due_set', 'assign');--> statement-breakpoint
CREATE SEQUENCE "public"."corrective_code_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "corrective_action_media" (
	"corrective_action_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"kind" "media_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "corrective_action_media_corrective_action_id_media_id_pk" PRIMARY KEY("corrective_action_id","media_id"),
	CONSTRAINT "corrective_media_kind_ck" CHECK ("corrective_action_media"."kind" in ('before','after'))
);
--> statement-breakpoint
CREATE TABLE "corrective_action_updates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"corrective_action_id" uuid NOT NULL,
	"user_id" uuid,
	"type" "corrective_update_type" NOT NULL,
	"content" text,
	"new_due_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "corrective_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(60) NOT NULL,
	"assessment_item_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"cycle_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"severity" "severity" NOT NULL,
	"due_on" date,
	"due_approved_by" uuid,
	"due_approved_at" timestamp with time zone,
	"responsible_user_id" uuid,
	"verifier_user_id" uuid,
	"status" "corrective_status" DEFAULT 'new' NOT NULL,
	"return_count" integer DEFAULT 0 NOT NULL,
	"submitted_for_review_at" timestamp with time zone,
	"reported_completed_on" date,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"actual_completed_on" date,
	"description" text NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "corrective_actions_code_unique" UNIQUE("code"),
	CONSTRAINT "corrective_closed_ck" CHECK ("corrective_actions"."status" <> 'closed' or ("corrective_actions"."closed_by" is not null and "corrective_actions"."closed_at" is not null and "corrective_actions"."actual_completed_on" is not null)),
	CONSTRAINT "corrective_closer_ck" CHECK ("corrective_actions"."closed_by" is null or "corrective_actions"."closed_by" is distinct from "corrective_actions"."responsible_user_id"),
	CONSTRAINT "corrective_due_ck" CHECK ("corrective_actions"."severity" = 'procurement' or "corrective_actions"."due_on" is not null)
);
--> statement-breakpoint
CREATE TABLE "alert_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"alert_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"read_at" timestamp with time zone,
	"notified_channels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_recipients_uq" UNIQUE("alert_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "alert_type" NOT NULL,
	"level" "alert_level" NOT NULL,
	"status" "alert_status" DEFAULT 'open' NOT NULL,
	"subject_type" varchar(60) NOT NULL,
	"subject_id" uuid NOT NULL,
	"unit_id" uuid,
	"area_id" uuid,
	"message" text NOT NULL,
	"due_reference_on" date,
	"escalated_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"dedupe_key" varchar(200) NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alerts_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "assessment_items" ADD COLUMN "severity" "severity";--> statement-breakpoint
ALTER TABLE "corrective_action_media" ADD CONSTRAINT "corrective_action_media_corrective_action_id_corrective_actions_id_fk" FOREIGN KEY ("corrective_action_id") REFERENCES "public"."corrective_actions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_action_media" ADD CONSTRAINT "corrective_action_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_action_updates" ADD CONSTRAINT "corrective_action_updates_corrective_action_id_corrective_actions_id_fk" FOREIGN KEY ("corrective_action_id") REFERENCES "public"."corrective_actions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_action_updates" ADD CONSTRAINT "corrective_action_updates_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_assessment_item_id_assessment_items_id_fk" FOREIGN KEY ("assessment_item_id") REFERENCES "public"."assessment_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_cycle_id_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_criterion_id_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."criteria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_due_approved_by_user_id_fk" FOREIGN KEY ("due_approved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_responsible_user_id_user_id_fk" FOREIGN KEY ("responsible_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_verifier_user_id_user_id_fk" FOREIGN KEY ("verifier_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_closed_by_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "corrective_updates_ca_idx" ON "corrective_action_updates" USING btree ("corrective_action_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "corrective_open_uq" ON "corrective_actions" USING btree ("area_id","criterion_id","cycle_id") WHERE "corrective_actions"."status" <> 'closed';--> statement-breakpoint
CREATE INDEX "corrective_unit_status_idx" ON "corrective_actions" USING btree ("unit_id","status");--> statement-breakpoint
CREATE INDEX "corrective_cycle_idx" ON "corrective_actions" USING btree ("cycle_id","status");--> statement-breakpoint
CREATE INDEX "corrective_due_idx" ON "corrective_actions" USING btree ("status","due_on");--> statement-breakpoint
CREATE INDEX "alert_recipients_user_idx" ON "alert_recipients" USING btree ("user_id","read_at");--> statement-breakpoint
CREATE INDEX "alerts_subject_idx" ON "alerts" USING btree ("subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "alerts_status_idx" ON "alerts" USING btree ("status","level");--> statement-breakpoint
CREATE INDEX "alerts_unit_idx" ON "alerts" USING btree ("unit_id","status");