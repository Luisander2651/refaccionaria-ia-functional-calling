CREATE TABLE `price_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`part_id` text NOT NULL,
	`field` text NOT NULL,
	`change_percent_bp` integer,
	`change_value_cents` integer,
	`current_buy_cents` integer NOT NULL,
	`current_margin_bp` integer NOT NULL,
	`current_sell_cents` integer NOT NULL,
	`current_part_updated_at` text NOT NULL,
	`proposed_buy_cents` integer NOT NULL,
	`proposed_margin_bp` integer NOT NULL,
	`proposed_sell_cents` integer NOT NULL,
	`reason` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `proposal_batches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`part_id`) REFERENCES `parts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decided_by`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "price_proposals_field" CHECK("price_proposals"."field" IN ('buy', 'sell')),
	CONSTRAINT "price_proposals_state" CHECK("price_proposals"."state" IN ('pending', 'approved', 'rejected', 'superseded')),
	CONSTRAINT "price_proposals_one_change" CHECK(("price_proposals"."change_percent_bp" IS NULL) <> ("price_proposals"."change_value_cents" IS NULL)),
	CONSTRAINT "price_proposals_buy_positive" CHECK("price_proposals"."proposed_buy_cents" > 0),
	CONSTRAINT "price_proposals_sell_not_below_buy" CHECK("price_proposals"."proposed_sell_cents" >= "price_proposals"."proposed_buy_cents")
);
--> statement-breakpoint
CREATE INDEX `price_proposals_part_state` ON `price_proposals` (`part_id`,`state`);--> statement-breakpoint
CREATE INDEX `price_proposals_batch` ON `price_proposals` (`batch_id`);--> statement-breakpoint
CREATE INDEX `price_proposals_state_created` ON `price_proposals` (`state`,`created_at`);--> statement-breakpoint
CREATE TABLE `proposal_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_id` text NOT NULL,
	`channel` text NOT NULL,
	`origin` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "proposal_batches_channel" CHECK("proposal_batches"."channel" IN ('mcp'))
);
--> statement-breakpoint
CREATE INDEX `proposal_batches_admin_created` ON `proposal_batches` (`admin_id`,`created_at`);