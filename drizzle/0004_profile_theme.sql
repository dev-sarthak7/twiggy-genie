CREATE TYPE "public"."theme" AS ENUM('light', 'dark', 'system');--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "theme" "theme" DEFAULT 'light' NOT NULL;