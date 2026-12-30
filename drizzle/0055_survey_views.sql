CREATE TABLE `survey_views` (
	`survey_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`first_viewed_at` integer NOT NULL,
	PRIMARY KEY(`survey_id`, `profile_id`),
	FOREIGN KEY (`survey_id`) REFERENCES `surveys`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `survey_views_profile_idx` ON `survey_views` (`profile_id`);
--> statement-breakpoint
INSERT INTO survey_views (survey_id, profile_id, first_viewed_at)
SELECT survey_id, student_id, min(submitted_at)
FROM survey_responses
WHERE named = 1
GROUP BY survey_id, student_id;
