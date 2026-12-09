-- Spec 024 (decision 040): the public catalog's version reads max(updated_at) of parts and brands
-- from these indexes (one entry each). Backward compatible: only adds indexes.
CREATE INDEX `brands_updated_at` ON `brands` (`updated_at`);--> statement-breakpoint
CREATE INDEX `parts_updated_at` ON `parts` (`updated_at`);