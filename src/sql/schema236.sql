-- schema 236
-- Stage 5A amendment: one system Inventory Tab per Team and its minimal
-- product/availability fields. Inventory has no Categories.

ALTER TABLE `resource_tabs`
  ADD COLUMN `system_key` varchar(32) NULL DEFAULT NULL AFTER `team`,
  ADD UNIQUE KEY `uniq_resource_tabs_team_system` (`team`, `system_key`);

ALTER TABLE `items`
  ADD COLUMN `brand` varchar(255) NULL DEFAULT NULL AFTER `category`,
  ADD COLUMN `catalog_number` varchar(255) NULL DEFAULT NULL AFTER `brand`,
  ADD COLUMN `inventory_status` varchar(24) NULL DEFAULT NULL AFTER `catalog_number`,
  ADD COLUMN `inventory_note` text NULL DEFAULT NULL AFTER `inventory_status`,
  ADD KEY `idx_items_inventory_status` (`team`, `resource_tab_id`, `inventory_status`);

-- Existing Teams receive exactly one empty Inventory Tab. Fresh Teams are
-- initialized by Teams::create(). No Items, Categories or demo products.
INSERT IGNORE INTO `resource_tabs`
  (`team`, `system_key`, `name_en`, `name_zh`, `icon`, `description`, `ordering`, `state`, `created_by`)
SELECT `id`, 'inventory', 'Inventory', '库存', 'package', 'Laboratory supplies and availability', 0, 1, NULL
FROM `teams`;
