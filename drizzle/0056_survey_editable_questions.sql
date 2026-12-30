ALTER TABLE `survey_questions` ADD `option_view` text;--> statement-breakpoint
ALTER TABLE `survey_questions` ADD `removed_at` integer;--> statement-breakpoint
ALTER TABLE `survey_questions` ADD `added_at` integer;--> statement-breakpoint
ALTER TABLE `survey_responses` ADD `acked_at` integer;--> statement-breakpoint
ALTER TABLE `surveys` ADD `deleted_at` integer;