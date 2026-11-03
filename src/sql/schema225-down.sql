-- revert schema 225
ALTER TABLE `experiments`
  DROP FOREIGN KEY `fk_experiments_project`,
  DROP INDEX `idx_experiments_project`,
  DROP COLUMN `project_id`;

DROP TABLE `projects`;

UPDATE config SET conf_value = 224 WHERE conf_name = 'schema';
