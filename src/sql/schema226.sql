-- schema 226
CREATE TABLE `users_activity` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `userid` int(10) UNSIGNED NOT NULL,
  `entity_type` varchar(32) NOT NULL,
  `entity_id` int(10) UNSIGNED NOT NULL,
  `last_activity_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_activity_user_entity` (`userid`, `entity_type`, `entity_id`),
  KEY `idx_users_activity_lookup` (`userid`, `entity_type`, `last_activity_at`),
  CONSTRAINT `fk_users_activity_userid` FOREIGN KEY (`userid`) REFERENCES `users` (`userid`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
