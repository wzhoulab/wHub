-- schema 235 down
CALL drop_fk_if_exists('items', 'resource_tab_id');
CALL DropColumn('items', 'resource_tab_id');
CALL drop_fk_if_exists('items_categories', 'resource_tab_id');
CALL DropColumn('items_categories', 'resource_tab_id');
CALL DropColumn('users2teams', 'resources_editor');
CALL DropColumn('users2teams', 'resource_tab_order');
DROP TABLE IF EXISTS `resource_history`;
DROP TABLE IF EXISTS `resource_tabs`;
