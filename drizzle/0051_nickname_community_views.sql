CREATE TABLE `community_post_views` (
	`post_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`last_viewed_at` integer NOT NULL,
	PRIMARY KEY(`post_id`, `profile_id`),
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `community_post_views_profile_idx` ON `community_post_views` (`profile_id`);--> statement-breakpoint
ALTER TABLE `profiles` ADD `nickname` text;--> statement-breakpoint
-- 이미 읽은 글, 내가 쓴 글, 댓글을 단 글과 관리자가 보던 글은 반영 시점까지 본 것으로 시작한다. 읽지 않은 글만 새 글로 남는다.
INSERT OR IGNORE INTO `community_post_views` (`post_id`, `profile_id`, `last_viewed_at`)
SELECT `post_id`, `student_id`, CAST(strftime('%s','now') AS integer) FROM `post_reads`
UNION SELECT `id`, `author_id`, CAST(strftime('%s','now') AS integer) FROM `posts`
UNION SELECT `post_id`, `author_id`, CAST(strftime('%s','now') AS integer) FROM `comments`
UNION SELECT `posts`.`id`, `profiles`.`id`, CAST(strftime('%s','now') AS integer) FROM `posts` JOIN `profiles` ON `profiles`.`role` = 'admin';
