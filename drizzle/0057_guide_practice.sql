CREATE TABLE `guide_practice_missions` (
	`profile_id` text NOT NULL,
	`tool_id` text NOT NULL,
	`mission_id` text NOT NULL,
	`done_at` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `tool_id`, `mission_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `guide_practice_results` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`tool_id` text NOT NULL,
	`level` text NOT NULL,
	`passed` integer NOT NULL,
	`seconds` real NOT NULL,
	`detail` text NOT NULL,
	`finished_at` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `guide_practice_recent_idx` ON `guide_practice_results` (`profile_id`,`tool_id`,`level`,`finished_at`);