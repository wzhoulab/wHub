ALTER TABLE `experiments_status`
  DROP FOREIGN KEY `fk_experiments_status_userid`,
  DROP KEY `idx_experiments_status_running`,
  DROP KEY `idx_experiments_status_visible`,
  DROP KEY `idx_experiments_status_userid`,
  DROP COLUMN `is_running`,
  DROP COLUMN `visibility`,
  DROP COLUMN `userid`;

ALTER TABLE `experiments_categories`
  DROP FOREIGN KEY `fk_experiments_categories_userid`,
  DROP KEY `idx_experiments_categories_visible`,
  DROP KEY `idx_experiments_categories_userid`,
  DROP COLUMN `visibility`,
  DROP COLUMN `userid`;
