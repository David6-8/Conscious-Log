CREATE TABLE `routed_record_attachments` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`routed_record_id` text NOT NULL,
	`media_asset_id` text NOT NULL,
	`destination_field` text DEFAULT 'attachments' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`routed_record_id`) REFERENCES `routed_records`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `routed_record_attachment_unique` ON `routed_record_attachments` (`routed_record_id`,`media_asset_id`);