CREATE TABLE `community_mentions` (
	`id` text PRIMARY KEY NOT NULL,
	`mentioned_id` text NOT NULL,
	`author_id` text NOT NULL,
	`post_id` text NOT NULL,
	`comment_id` text,
	`created_at` integer NOT NULL,
	`read_at` integer,
	FOREIGN KEY (`mentioned_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`comment_id`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "community_mentions_self_check" CHECK("community_mentions"."mentioned_id" <> "community_mentions"."author_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `community_mentions_post_unique` ON `community_mentions` (`post_id`,`mentioned_id`) WHERE "community_mentions"."comment_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `community_mentions_comment_unique` ON `community_mentions` (`comment_id`,`mentioned_id`) WHERE "community_mentions"."comment_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `community_mentions_mentioned_idx` ON `community_mentions` (`mentioned_id`,`read_at`);--> statement-breakpoint
CREATE INDEX `community_mentions_post_idx` ON `community_mentions` (`post_id`);--> statement-breakpoint
PRAGMA defer_foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_push_muted_categories` (
	`profile_id` text NOT NULL,
	`category` text NOT NULL,
	`created_at` integer DEFAULT (strftime('%s', 'now')) NOT NULL,
	PRIMARY KEY(`profile_id`, `category`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "push_muted_categories_category_check" CHECK("__new_push_muted_categories"."category" IN ('feedback', 'assignment', 'lesson', 'qna', 'announcement', 'community_post', 'community_comment', 'mention'))
);
--> statement-breakpoint
INSERT INTO `__new_push_muted_categories`("profile_id", "category", "created_at") SELECT "profile_id", "category", "created_at" FROM `push_muted_categories`;--> statement-breakpoint
DROP TABLE `push_muted_categories`;--> statement-breakpoint
ALTER TABLE `__new_push_muted_categories` RENAME TO `push_muted_categories`;--> statement-breakpoint
PRAGMA defer_foreign_keys=OFF;