-- Spec 009 (decision 037): search key of each part for the public search.
-- Backward compatible: adds a column with a default; the previous Worker ignores it.
ALTER TABLE `parts` ADD `search_key` text DEFAULT '' NOT NULL;
--> statement-breakpoint
-- Backfill for parts that already exist (names are stored tidied: trimmed, single spaces).
-- SQLite's lower() only folds ASCII, so the Spanish accented letters are replaced first; the
-- Worker writes every new key with shared/catalog.ts searchKey(), which strips every accent.
UPDATE `parts` SET `search_key` = lower(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(`name`, 'Á', 'a'), 'á', 'a'), 'É', 'e'), 'é', 'e'), 'Í', 'i'), 'í', 'i'), 'Ó', 'o'), 'ó', 'o'), 'Ú', 'u'), 'ú', 'u'), 'Ü', 'u'), 'ü', 'u'), 'Ñ', 'n'), 'ñ', 'n'));
