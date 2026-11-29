-- schema 235
-- Stage 5A Resources Foundation: resource tabs, tab-scoped categories,
-- lightweight shared-access roles, personal tab order, and append-only history.

CREATE TABLE `resource_tabs` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `team` int(10) UNSIGNED NOT NULL,
  `name_en` varchar(255) NULL DEFAULT NULL,
  `name_zh` varchar(255) NULL DEFAULT NULL,
  `icon` varchar(64) NOT NULL DEFAULT 'boxes',
  `description` text NULL,
  `ordering` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `state` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `created_by` int(10) UNSIGNED NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `modified_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_resource_tabs_team_state_order` (`team`, `state`, `ordering`, `id`),
  CONSTRAINT `fk_resource_tabs_team` FOREIGN KEY (`team`) REFERENCES `teams` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_resource_tabs_name` CHECK (`name_en` IS NOT NULL OR `name_zh` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `items_categories`
  ADD COLUMN `resource_tab_id` int(10) UNSIGNED NULL DEFAULT NULL AFTER `team`,
  ADD KEY `idx_items_categories_tab_state` (`resource_tab_id`, `state`, `title`),
  ADD CONSTRAINT `fk_items_categories_resource_tab` FOREIGN KEY (`resource_tab_id`) REFERENCES `resource_tabs` (`id`) ON DELETE RESTRICT;

ALTER TABLE `items`
  ADD COLUMN `resource_tab_id` int(10) UNSIGNED NULL DEFAULT NULL AFTER `category`,
  ADD KEY `idx_items_resource_tab_state` (`team`, `resource_tab_id`, `state`, `modified_at`, `id`),
  ADD CONSTRAINT `fk_items_resource_tab` FOREIGN KEY (`resource_tab_id`) REFERENCES `resource_tabs` (`id`) ON DELETE RESTRICT;

ALTER TABLE `users2teams`
  ADD COLUMN `resources_editor` tinyint(1) UNSIGNED NOT NULL DEFAULT 0 AFTER `is_admin`,
  ADD COLUMN `resource_tab_order` json NULL DEFAULT NULL AFTER `resources_editor`;

CREATE TABLE `resource_history` (
  `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `team` int(10) UNSIGNED NOT NULL,
  `operation_id` char(36) NOT NULL,
  `entity_type` varchar(32) NOT NULL,
  `entity_id` int(10) UNSIGNED NOT NULL,
  `action` varchar(32) NOT NULL,
  `actor` int(10) UNSIGNED NOT NULL,
  `before_state` json NULL DEFAULT NULL,
  `after_state` json NULL DEFAULT NULL,
  `created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_resource_history_team_created` (`team`, `created_at`, `id`),
  KEY `idx_resource_history_entity` (`entity_type`, `entity_id`, `created_at`, `id`),
  KEY `idx_resource_history_operation` (`operation_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
