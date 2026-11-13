-- schema 230
-- Stage 4I: Method SOP version pointer, version-linked comments and scoped grants.
ALTER TABLE `experiments_templates`
  ADD COLUMN `sop_upload_id` int(10) UNSIGNED NULL DEFAULT NULL AFTER `state`,
  ADD KEY `idx_experiments_templates_sop_upload` (`sop_upload_id`),
  ADD CONSTRAINT `fk_experiments_templates_sop_upload` FOREIGN KEY (`sop_upload_id`) REFERENCES `uploads` (`id`) ON DELETE SET NULL;

ALTER TABLE `experiments_templates_comments`
  ADD COLUMN `sop_upload_id` int(10) UNSIGNED NULL DEFAULT NULL AFTER `immutable`,
  ADD KEY `idx_experiments_templates_comments_sop` (`sop_upload_id`),
  ADD CONSTRAINT `fk_experiments_templates_comments_sop` FOREIGN KEY (`sop_upload_id`) REFERENCES `uploads` (`id`) ON DELETE SET NULL;

CREATE TABLE `experiments_templates_grants` (
  `template_id` int(10) UNSIGNED NOT NULL,
  `userid` int(10) UNSIGNED NOT NULL,
  `can_edit_body` tinyint(1) UNSIGNED NOT NULL DEFAULT '0',
  `can_update_sop` tinyint(1) UNSIGNED NOT NULL DEFAULT '0',
  PRIMARY KEY (`template_id`, `userid`),
  KEY `fk_experiments_templates_grants_users` (`userid`),
  CONSTRAINT `fk_experiments_templates_grants_template` FOREIGN KEY (`template_id`) REFERENCES `experiments_templates` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_experiments_templates_grants_users` FOREIGN KEY (`userid`) REFERENCES `users` (`userid`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
