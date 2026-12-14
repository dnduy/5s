CREATE TYPE "public"."guide_category" AS ENUM('regulation', 'guide', 'sample_image', 'video', 'faq');--> statement-breakpoint
CREATE TABLE "guides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"category" "guide_category" NOT NULL,
	"summary" varchar(500),
	"body" text DEFAULT '' NOT NULL,
	"media_id" uuid,
	"url" text,
	"version" integer DEFAULT 1 NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"needs_review" boolean DEFAULT false NOT NULL,
	"sort_order" smallint DEFAULT 100 NOT NULL,
	"seed_key" varchar(60),
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guides_seed_key_unique" UNIQUE("seed_key"),
	CONSTRAINT "guides_url_ck" CHECK ("guides"."url" is null or "guides"."url" ~ '^https://'),
	CONSTRAINT "guides_version_ck" CHECK ("guides"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "cycles" ADD COLUMN "plan_due_on" date;--> statement-breakpoint
ALTER TABLE "guides" ADD CONSTRAINT "guides_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guides" ADD CONSTRAINT "guides_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guides" ADD CONSTRAINT "guides_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guides_list_idx" ON "guides" USING btree ("is_published","category","sort_order");