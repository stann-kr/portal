CREATE TABLE `student_home_arrival_reads` (
	`student_id` text NOT NULL,
	`kind` text NOT NULL,
	`item_id` text NOT NULL,
	`seen_at` integer DEFAULT (strftime('%s', 'now')) NOT NULL,
	PRIMARY KEY(`student_id`, `kind`, `item_id`),
	FOREIGN KEY (`student_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "student_home_arrival_reads_payload_check" CHECK("student_home_arrival_reads"."kind" IN ('assignmentFeedback', 'diggingFeedback', 'qnaAnswer') AND length("student_home_arrival_reads"."item_id") BETWEEN 1 AND 200)
);
