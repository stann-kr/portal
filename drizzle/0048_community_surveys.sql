CREATE TABLE `survey_answers` (
	`response_id` text NOT NULL,
	`question_id` text NOT NULL,
	`value` text NOT NULL,
	PRIMARY KEY(`response_id`, `question_id`),
	FOREIGN KEY (`response_id`) REFERENCES `survey_responses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`question_id`) REFERENCES `survey_questions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "survey_answers_value_check" CHECK(length("survey_answers"."value") BETWEEN 1 AND 4000)
);
--> statement-breakpoint
CREATE INDEX `survey_answers_question_idx` ON `survey_answers` (`question_id`);--> statement-breakpoint
CREATE TABLE `survey_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`survey_id` text NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`prompt` text NOT NULL,
	`required` integer DEFAULT false NOT NULL,
	`options` text,
	`scale_min_label` text,
	`scale_max_label` text,
	FOREIGN KEY (`survey_id`) REFERENCES `surveys`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "survey_questions_kind_check" CHECK("survey_questions"."kind" IN ('SINGLE', 'MULTI', 'TEXT', 'SCALE')),
	CONSTRAINT "survey_questions_prompt_check" CHECK(length(trim("survey_questions"."prompt")) BETWEEN 1 AND 300)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `survey_questions_position_unique` ON `survey_questions` (`survey_id`,`position`);--> statement-breakpoint
CREATE TABLE `survey_responses` (
	`id` text PRIMARY KEY NOT NULL,
	`survey_id` text NOT NULL,
	`student_id` text NOT NULL,
	`submitted_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`survey_id`) REFERENCES `surveys`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`student_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `survey_responses_survey_student_unique` ON `survey_responses` (`survey_id`,`student_id`);--> statement-breakpoint
CREATE INDEX `survey_responses_student_idx` ON `survey_responses` (`student_id`);--> statement-breakpoint
CREATE TABLE `surveys` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`closes_at` integer,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`opened_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "surveys_status_check" CHECK("surveys"."status" IN ('DRAFT', 'OPEN', 'CLOSED')),
	CONSTRAINT "surveys_title_check" CHECK(length(trim("surveys"."title")) BETWEEN 1 AND 120),
	CONSTRAINT "surveys_description_check" CHECK(length("surveys"."description") <= 2000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `surveys_request_unique` ON `surveys` (`request_id`);--> statement-breakpoint
CREATE INDEX `surveys_status_created_idx` ON `surveys` (`status`,`created_at`);