ALTER TABLE `media_assets` ADD `analysis_state` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `media_assets` ADD `analysis_error_code` text;--> statement-breakpoint
ALTER TABLE `media_assets` ADD `analyzed_at` text;