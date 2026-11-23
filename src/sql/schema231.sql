-- schema 231
-- Post Stage 4: immutable Template snapshots for previous Laboratory SOP versions.
CREATE TABLE `experiments_templates_sop_history` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `template_id` int(10) UNSIGNED NOT NULL,
  `upload_id` int(10) UNSIGNED NOT NULL,
  `body` mediumtext,
  `content_type` tinyint(4) NOT NULL DEFAULT '1',
  `frozen_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_experiments_templates_sop_history_template_upload` (`template_id`, `upload_id`),
  KEY `fk_experiments_templates_sop_history_upload` (`upload_id`),
  CONSTRAINT `fk_experiments_templates_sop_history_template` FOREIGN KEY (`template_id`) REFERENCES `experiments_templates` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_experiments_templates_sop_history_upload` FOREIGN KEY (`upload_id`) REFERENCES `uploads` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
