-- schema 230 down
DROP TABLE IF EXISTS `experiments_templates_grants`;
ALTER TABLE `experiments_templates_comments`
  DROP FOREIGN KEY `fk_experiments_templates_comments_sop`,
  DROP KEY `idx_experiments_templates_comments_sop`,
  DROP COLUMN `sop_upload_id`;
ALTER TABLE `experiments_templates`
  DROP FOREIGN KEY `fk_experiments_templates_sop_upload`,
  DROP KEY `idx_experiments_templates_sop_upload`,
  DROP COLUMN `sop_upload_id`;
