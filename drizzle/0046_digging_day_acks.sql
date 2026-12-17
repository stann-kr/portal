CREATE TABLE `digging_day_acks` (
	`student_id` text NOT NULL,
	`dug_on` text NOT NULL,
	`acked_at` integer DEFAULT (strftime('%s', 'now')) NOT NULL,
	PRIMARY KEY(`student_id`, `dug_on`),
	FOREIGN KEY (`student_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "digging_day_acks_dug_on_check" CHECK(length("digging_day_acks"."dug_on") = 10)
);
