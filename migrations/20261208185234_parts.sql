CREATE TABLE `parts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`brand_id` text NOT NULL,
	`buy_cents` integer NOT NULL,
	`margin_bp` integer NOT NULL,
	`sell_cents` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "parts_buy_positive" CHECK("parts"."buy_cents" > 0),
	CONSTRAINT "parts_margin_not_negative" CHECK("parts"."margin_bp" >= 0),
	CONSTRAINT "parts_sell_not_below_buy" CHECK("parts"."sell_cents" >= "parts"."buy_cents")
);
--> statement-breakpoint
CREATE INDEX `parts_brand` ON `parts` (`brand_id`);