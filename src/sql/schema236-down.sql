-- schema 236 down
DELETE rt FROM `resource_tabs` rt
LEFT JOIN `items` i ON i.`resource_tab_id` = rt.`id`
LEFT JOIN `items_categories` c ON c.`resource_tab_id` = rt.`id`
WHERE rt.`system_key` = 'inventory' AND i.`id` IS NULL AND c.`id` IS NULL;
CALL DropColumn('resource_tabs', 'system_key');
CALL DropColumn('items', 'brand');
CALL DropColumn('items', 'catalog_number');
CALL DropColumn('items', 'inventory_status');
CALL DropColumn('items', 'inventory_note');
