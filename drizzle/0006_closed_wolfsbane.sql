ALTER TABLE `captures` ADD `pinned_at` text;--> statement-breakpoint
ALTER TABLE `captures` ADD `background_key` text DEFAULT 'plain' NOT NULL;--> statement-breakpoint
ALTER TABLE `captures` ADD `reminder_at` text;