-- schema 233
-- Lab Notebook classification ownership, visibility and canonical Running identity.
ALTER TABLE `experiments_categories`
  ADD COLUMN `userid` int(10) UNSIGNED NULL DEFAULT NULL AFTER `team`,
  ADD COLUMN `visibility` tinyint(1) UNSIGNED NOT NULL DEFAULT '0' AFTER `is_private`,
  ADD KEY `idx_experiments_categories_userid` (`userid`),
  ADD KEY `idx_experiments_categories_visible` (`team`, `visibility`, `userid`),
  ADD CONSTRAINT `fk_experiments_categories_userid` FOREIGN KEY (`userid`) REFERENCES `users` (`userid`) ON DELETE SET NULL;

ALTER TABLE `experiments_status`
  ADD COLUMN `userid` int(10) UNSIGNED NULL DEFAULT NULL AFTER `team`,
  ADD COLUMN `visibility` tinyint(1) UNSIGNED NOT NULL DEFAULT '0' AFTER `is_private`,
  ADD COLUMN `is_running` tinyint(1) UNSIGNED NOT NULL DEFAULT '0' AFTER `visibility`,
  ADD KEY `idx_experiments_status_userid` (`userid`),
  ADD KEY `idx_experiments_status_visible` (`team`, `visibility`, `userid`),
  ADD KEY `idx_experiments_status_running` (`team`, `is_running`),
  ADD CONSTRAINT `fk_experiments_status_userid` FOREIGN KEY (`userid`) REFERENCES `users` (`userid`) ON DELETE SET NULL;

-- Existing rows predate creator ownership and are team-managed Lab definitions.
UPDATE `experiments_categories` SET `visibility` = 0;
UPDATE `experiments_status` SET `visibility` = 0;

-- Resolve one canonical legacy Running per team deterministically.
UPDATE `experiments_status` AS status
INNER JOIN (
  SELECT `team`, MIN(`id`) AS `id`
  FROM `experiments_status`
  WHERE `state` <> 3 AND LOWER(TRIM(`title`)) = 'running'
  GROUP BY `team`
) AS running ON (running.id = status.id)
SET status.is_running = 1;
