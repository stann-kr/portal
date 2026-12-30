DROP INDEX `survey_responses_survey_student_unique`;--> statement-breakpoint
ALTER TABLE `survey_responses` ADD `entry_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `survey_responses_survey_student_entry_unique` ON `survey_responses` (`survey_id`,`student_id`,`entry_key`);--> statement-breakpoint
ALTER TABLE `surveys` ADD `public_results` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `surveys` ADD `repeatable` integer DEFAULT false NOT NULL;