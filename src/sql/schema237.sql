-- schema 237: Team-scoped Inventory status definitions
CREATE TABLE IF NOT EXISTS `inventory_statuses` (
  `id` int UNSIGNED NOT NULL AUTO_INCREMENT,
  `team` int UNSIGNED NOT NULL,
  `title` varchar(255) NOT NULL,
  `color` varchar(6) NOT NULL,
  `status_key` varchar(32) NOT NULL,
  `is_system` tinyint(1) NOT NULL DEFAULT 0,
  `ordering` int NOT NULL DEFAULT 0,
  `state` tinyint NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `modified_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_inventory_statuses_team_key` (`team`, `status_key`),
  KEY `idx_inventory_statuses_team_state` (`team`, `state`, `ordering`),
  CONSTRAINT `fk_inventory_statuses_team` FOREIGN KEY (`team`) REFERENCES `teams` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `inventory_statuses` (`team`, `title`, `color`, `status_key`, `is_system`, `ordering`, `state`)
SELECT `id`, 'Available', '528b35', 'available', 1, 0, 1 FROM `teams`
UNION ALL
SELECT `id`, 'Reorder Needed', 'ad8524', 'reorder-needed', 1, 1, 1 FROM `teams`
UNION ALL
SELECT `id`, 'Out of Stock', 'bf4040', 'out-of-stock', 1, 2, 1 FROM `teams`;
