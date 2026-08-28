CREATE TABLE `ai_model_routing` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`default_model` text DEFAULT 'gpt-5.6-luna' NOT NULL,
	`reasoning_effort` text DEFAULT 'medium' NOT NULL,
	`overrides_json` text DEFAULT '{}' NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
