CREATE TABLE `deactivation_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`part_id` text NOT NULL,
	`current_part_updated_at` text NOT NULL,
	`reason` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `proposal_batches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`part_id`) REFERENCES `parts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decided_by`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "deactivation_proposals_state" CHECK("deactivation_proposals"."state" IN ('pending', 'approved', 'rejected', 'superseded'))
);
--> statement-breakpoint
CREATE INDEX `deactivation_proposals_part_state` ON `deactivation_proposals` (`part_id`,`state`);--> statement-breakpoint
CREATE INDEX `deactivation_proposals_batch` ON `deactivation_proposals` (`batch_id`);--> statement-breakpoint
CREATE INDEX `deactivation_proposals_state_created` ON `deactivation_proposals` (`state`,`created_at`);--> statement-breakpoint
CREATE TABLE `new_product_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`buy_cents` integer NOT NULL,
	`brand_text` text NOT NULL,
	`brand_id` text,
	`duplicate_part_id` text,
	`reason` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`created_part_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `proposal_batches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`duplicate_part_id`) REFERENCES `parts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decided_by`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_part_id`) REFERENCES `parts`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "new_product_proposals_buy_positive" CHECK("new_product_proposals"."buy_cents" > 0),
	CONSTRAINT "new_product_proposals_state" CHECK("new_product_proposals"."state" IN ('pending', 'approved', 'rejected', 'superseded'))
);
--> statement-breakpoint
CREATE INDEX `new_product_proposals_name_state` ON `new_product_proposals` (`name_key`,`state`);--> statement-breakpoint
CREATE INDEX `new_product_proposals_batch` ON `new_product_proposals` (`batch_id`);--> statement-breakpoint
CREATE INDEX `new_product_proposals_state_created` ON `new_product_proposals` (`state`,`created_at`);