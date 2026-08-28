ALTER TABLE `invitations` ADD `accepted_at` text;--> statement-breakpoint
ALTER TABLE `invitations` ADD `resend_count` integer DEFAULT 0 NOT NULL;