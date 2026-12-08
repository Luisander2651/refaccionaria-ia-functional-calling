CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text NOT NULL,
	`admin_id` text NOT NULL,
	`admin_email` text NOT NULL,
	`kind` text NOT NULL,
	`part_id` text NOT NULL,
	`part_name` text NOT NULL,
	`old_value` text,
	`new_value` text NOT NULL,
	`origin` text NOT NULL,
	`proposal_id` text,
	`origin_text` text,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_log_at` ON `audit_log` (`at`);--> statement-breakpoint
CREATE INDEX `audit_log_kind_at` ON `audit_log` (`kind`,`at`);