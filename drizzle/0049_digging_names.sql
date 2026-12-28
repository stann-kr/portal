CREATE TABLE `digging_names` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`url` text,
	`note` text,
	`dug_on` text DEFAULT (strftime('%Y-%m-%d', 'now', '+9 hours')) NOT NULL,
	`created_at` integer DEFAULT (strftime('%s', 'now')) NOT NULL,
	`updated_at` integer DEFAULT (strftime('%s', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "digging_names_payload_check" CHECK("digging_names"."kind" IN ('artist', 'label')
      AND length(trim("digging_names"."name")) BETWEEN 1 AND 200
      AND length(trim("digging_names"."name_key")) BETWEEN 1 AND 400
      AND ("digging_names"."url" IS NULL OR (length("digging_names"."url") BETWEEN 9 AND 2048 AND "digging_names"."url" LIKE 'https://%'))
      AND ("digging_names"."note" IS NULL OR length("digging_names"."note") BETWEEN 1 AND 2000)
      AND "digging_names"."created_at" <= "digging_names"."updated_at"),
	CONSTRAINT "digging_names_dug_on_check" CHECK(length("digging_names"."dug_on") = 10)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `digging_names_user_kind_name_unique` ON `digging_names` (`user_id`,`kind`,`name_key`);