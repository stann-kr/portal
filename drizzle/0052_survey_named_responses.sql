ALTER TABLE `survey_responses` ADD `named` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `surveys` ADD `show_names` integer DEFAULT false NOT NULL;