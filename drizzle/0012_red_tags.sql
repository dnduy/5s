CREATE TYPE "public"."red_tag_decision" AS ENUM('keep', 'relocate', 'dispose');--> statement-breakpoint
CREATE TYPE "public"."red_tag_status" AS ENUM('tagged', 'pending_decision', 'keep', 'relocate', 'disposed');--> statement-breakpoint
CREATE SEQUENCE "public"."red_tag_code_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "red_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(40) NOT NULL,
	"area_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"item_name" varchar(200) NOT NULL,
	"reason" text NOT NULL,
	"tagged_on" date NOT NULL,
	"tagged_by" uuid NOT NULL,
	"decision" "red_tag_decision",
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"processed_on" date,
	"status" "red_tag_status" DEFAULT 'tagged' NOT NULL,
	"media_id" uuid NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "red_tags_code_unique" UNIQUE("code"),
	CONSTRAINT "red_tags_decided_ck" CHECK (("red_tags"."status" in ('tagged','pending_decision') and "red_tags"."decision" is null) or ("red_tags"."status" not in ('tagged','pending_decision') and "red_tags"."decision" is not null and "red_tags"."decided_by" is not null and "red_tags"."processed_on" is not null)),
	CONSTRAINT "red_tags_processed_ck" CHECK ("red_tags"."processed_on" is null or "red_tags"."processed_on" >= "red_tags"."tagged_on")
);
--> statement-breakpoint
ALTER TABLE "red_tags" ADD CONSTRAINT "red_tags_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "red_tags" ADD CONSTRAINT "red_tags_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "red_tags" ADD CONSTRAINT "red_tags_tagged_by_user_id_fk" FOREIGN KEY ("tagged_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "red_tags" ADD CONSTRAINT "red_tags_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "red_tags" ADD CONSTRAINT "red_tags_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "red_tags_unit_status_idx" ON "red_tags" USING btree ("unit_id","status");--> statement-breakpoint
CREATE INDEX "red_tags_area_idx" ON "red_tags" USING btree ("area_id");