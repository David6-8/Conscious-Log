CREATE TABLE `tenant_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`color` text DEFAULT 'teal' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenant_category_unique` ON `tenant_categories` (`tenant_id`,`name`);
--> statement-breakpoint
INSERT OR IGNORE INTO `tenant_categories` (`id`, `tenant_id`, `name`, `color`, `created_at`, `updated_at`)
SELECT lower(hex(randomblob(16))), `tenant_id`, `name`, 'teal', min(`created_at`), min(`created_at`)
FROM `capture_labels`
GROUP BY `tenant_id`, `name`;
