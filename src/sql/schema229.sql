-- schema 229
ALTER TABLE `experiments`
  ADD COLUMN `creator_userid` int(10) UNSIGNED NULL DEFAULT NULL AFTER `userid`,
  ADD KEY `idx_experiments_creator` (`creator_userid`),
  ADD CONSTRAINT `fk_experiments_creator` FOREIGN KEY (`creator_userid`) REFERENCES `users` (`userid`) ON DELETE SET NULL;

ALTER TABLE `projects`
  ADD COLUMN `creator_userid` int(10) UNSIGNED NULL DEFAULT NULL AFTER `userid`,
  ADD KEY `idx_projects_creator` (`creator_userid`),
  ADD CONSTRAINT `fk_projects_creator` FOREIGN KEY (`creator_userid`) REFERENCES `users` (`userid`) ON DELETE SET NULL;

-- Projects had no supported owner-transfer path before 4E: userid is the creator.
UPDATE `projects` SET `creator_userid` = `userid` WHERE `creator_userid` IS NULL;

-- Experiments have an authoritative creation changelog entry when genuinely present.
UPDATE `experiments` AS e
INNER JOIN (
  SELECT `entity_id`,
         CAST(SUBSTRING_INDEX(GROUP_CONCAT(`users_id` ORDER BY `created_at` ASC, `id` ASC), ',', 1) AS UNSIGNED) AS `creator_userid`
  FROM `experiments_changelog`
  WHERE `target` = 'created'
  GROUP BY `entity_id`
) AS c ON c.`entity_id` = e.`id`
SET e.`creator_userid` = c.`creator_userid`
WHERE e.`creator_userid` IS NULL;

CREATE TABLE `project_ownership_transfers` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `project_id` int(10) UNSIGNED NOT NULL,
  `previous_userid` int(10) UNSIGNED NULL DEFAULT NULL,
  `new_userid` int(10) UNSIGNED NULL DEFAULT NULL,
  `actor_userid` int(10) UNSIGNED NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_project_transfers_project` (`project_id`),
  CONSTRAINT `fk_project_transfers_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_project_transfers_previous` FOREIGN KEY (`previous_userid`) REFERENCES `users` (`userid`) ON DELETE SET NULL,
  CONSTRAINT `fk_project_transfers_new` FOREIGN KEY (`new_userid`) REFERENCES `users` (`userid`) ON DELETE SET NULL,
  CONSTRAINT `fk_project_transfers_actor` FOREIGN KEY (`actor_userid`) REFERENCES `users` (`userid`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
