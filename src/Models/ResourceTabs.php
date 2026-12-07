<?php

/**
 * Stage 5A Resource Tabs: team-owned resource workspaces.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Elabftw\Db;
use Elabftw\Enums\State;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Models\Users\Users;
use Elabftw\Services\Filter;
use Elabftw\Services\ResourcesAccess;
use PDO;
use Throwable;

use function array_map;
use function array_values;
use function in_array;
use function json_decode;
use function json_encode;
use function trim;
use function array_filter;
use function is_array;
use function is_string;
use function sprintf;
use function str_starts_with;
use function array_merge;
use function mb_strtolower;

final class ResourceTabs
{
    /** Existing Lucide sprite IDs accepted for Resource Tab icons. */
    public const array ICONS = array(
        'boxes', 'flask-conical', 'dna', 'palette', 'database', 'archive', 'archive-restore', 'book-open',
        'clipboard-check', 'folder-open', 'folder-pen', 'tags', 'list-checks', 'paperclip', 'history', 'settings',
        'sliders-horizontal', 'network', 'atom', 'bug', 'handshake', 'id-card', 'users', 'users-round',
        'user-round', 'earth', 'inbox', 'bookmark', 'calendar-days', 'calendar-check', 'upload', 'download',
        'file', 'file-down', 'repeat', 'refresh-cw', 'sparkles', 'puzzle', 'pencil', 'plus', 'trash-2',
        'lock', 'lock-open', 'search', 'info', 'circle-help', 'messages-square', 'monitor-cog',
        'package', 'microscope', 'test-tube', 'test-tubes', 'pipette', 'mouse', 'rabbit', 'fish',
        'syringe', 'snowflake', 'refrigerator', 'thermometer', 'beaker', 'flask-round', 'droplet',
        'magnet', 'scale', 'leaf', 'warehouse',
    );

    public const string SYSTEM_KEY_INVENTORY = 'inventory';

    public const string INVENTORY_NAME_EN = 'Inventory';

    public const string INVENTORY_NAME_ZH = '库存';

    /** @var array<int, bool> Inventory initialization is idempotent per request. */
    private static array $initializedTeams = array();

    public function __construct(private Users $Users, private int $team)
    {
        if (!isset(self::$initializedTeams[$team])) {
            self::ensureSystemInventory($team);
            self::$initializedTeams[$team] = true;
        }
    }

    /**
     * Ensure the permanent Inventory Tab exists for a Team.
     * The unique (team, system_key) index makes concurrent initialization safe.
     */
    public static function ensureSystemInventory(int $teamId): int
    {
        $Db = Db::getConnection();
        $req = $Db->prepare('INSERT INTO resource_tabs
            (team, system_key, name_en, name_zh, icon, description, ordering, state, created_by)
            VALUES (:team, :system_key, :name_en, :name_zh, :icon, :description, 0, :state, NULL)
            ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)');
        $req->bindValue(':team', $teamId, PDO::PARAM_INT);
        $req->bindValue(':system_key', self::SYSTEM_KEY_INVENTORY);
        $req->bindValue(':name_en', self::INVENTORY_NAME_EN);
        $req->bindValue(':name_zh', self::INVENTORY_NAME_ZH);
        $req->bindValue(':icon', 'package');
        $req->bindValue(':description', 'Laboratory supplies and availability');
        $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
        $Db->execute($req);
        $id = (int) $Db->lastInsertId();
        if ($id === 0) {
            $lookup = $Db->prepare('SELECT id FROM resource_tabs WHERE team = :team AND system_key = :system_key');
            $lookup->bindValue(':team', $teamId, PDO::PARAM_INT);
            $lookup->bindValue(':system_key', self::SYSTEM_KEY_INVENTORY);
            $Db->execute($lookup);
            $id = (int) $lookup->fetchColumn();
        }
        if ($id === 0) {
            throw new ImproperActionException('The Inventory Tab could not be initialized.');
        }
        return $id;
    }

    public static function isInventoryTabId(int $teamId, int $tabId): bool
    {
        $req = Db::getConnection()->prepare('SELECT 1 FROM resource_tabs
            WHERE id = :id AND team = :team AND system_key = :system_key AND state <> :deleted');
        $req->bindValue(':id', $tabId, PDO::PARAM_INT);
        $req->bindValue(':team', $teamId, PDO::PARAM_INT);
        $req->bindValue(':system_key', self::SYSTEM_KEY_INVENTORY);
        $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        return $req->fetchColumn() !== false;
    }

    public function readAll(bool $includeDeleted = false): array
    {
        $sql = 'SELECT id, team, system_key, name_en, name_zh, icon, description, ordering, state, created_by, created_at, modified_at
            FROM resource_tabs WHERE team = :team';
        if (!$includeDeleted) {
            $sql .= ' AND state <> :deleted';
        }
        $sql .= ' ORDER BY CASE WHEN system_key = :system_key THEN 0 ELSE 1 END, ordering ASC, id ASC';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':system_key', self::SYSTEM_KEY_INVENTORY);
        if (!$includeDeleted) {
            $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        }
        Db::getConnection()->execute($req);
        return array_map(fn(array $row): array => $this->decorate($row), $req->fetchAll());
    }

    public function readForUser(): array
    {
        $tabs = $this->readAll();
        $system = array();
        $custom = array();
        foreach ($tabs as $tab) {
            if (!empty($tab['system_key'])) {
                $system[] = $tab;
            } else {
                $custom[] = $tab;
            }
        }
        $stored = $this->readUserOrder();
        if ($stored === array()) {
            return array_merge($system, $custom);
        }
        $byId = array();
        foreach ($custom as $tab) {
            $byId[(int) $tab['id']] = $tab;
        }
        $ordered = $system;
        foreach ($stored as $id) {
            if (isset($byId[$id])) {
                $ordered[] = $byId[$id];
                unset($byId[$id]);
            }
        }
        foreach ($custom as $tab) {
            if (isset($byId[(int) $tab['id']])) {
                $ordered[] = $tab;
            }
        }
        return $ordered;
    }

    public function readOne(int $id): array
    {
        $sql = 'SELECT id, team, system_key, name_en, name_zh, icon, description, ordering, state, created_by, created_at, modified_at
            FROM resource_tabs WHERE id = :id AND team = :team';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $row = $req->fetch();
        if ($row === false) {
            throw new ResourceNotFoundException();
        }
        return $this->decorate($row);
    }

    public function create(?string $nameEn, ?string $nameZh, string $icon, ?string $description): int
    {
        (new ResourcesAccess($this->Users, $this->team))->assertAdmin();
        [$nameEn, $nameZh] = $this->normalizeNames($nameEn, $nameZh);
        $icon = $this->normalizeIcon($icon);
        $description = $this->normalizeDescription($description);
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockTeamWorkspace();
            $this->assertNotReservedNames($nameEn, $nameZh);
            $this->assertUniqueNames($nameEn, $nameZh);
            $req = $Db->prepare('SELECT COALESCE(MAX(ordering), 0) + 1 FROM resource_tabs WHERE team = :team AND system_key IS NULL');
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($req);
            $ordering = (int) $req->fetchColumn();
            $req = $Db->prepare('INSERT INTO resource_tabs (team, name_en, name_zh, icon, description, ordering, created_by)
                VALUES (:team, :name_en, :name_zh, :icon, :description, :ordering, :created_by)');
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':name_en', $nameEn, $nameEn === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':name_zh', $nameZh, $nameZh === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':icon', $icon);
            $req->bindValue(':description', $description, $description === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':ordering', $ordering, PDO::PARAM_INT);
            $req->bindValue(':created_by', $this->Users->getUserid(), PDO::PARAM_INT);
            $Db->execute($req);
            $id = (int) $Db->lastInsertId();
            $after = $this->readOne($id);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('resource_tab', $id, 'created', null, $after);
            $Db->commit();
            return $id;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function update(int $id, ?string $nameEn, ?string $nameZh, string $icon, ?string $description): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertAdmin();
        [$nameEn, $nameZh] = $this->normalizeNames($nameEn, $nameZh);
        $icon = $this->normalizeIcon($icon);
        $description = $this->normalizeDescription($description);
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockTeamWorkspace();
            $before = $this->readOneForUpdate($id);
            if (!empty($before['system_key'])) {
                throw new ImproperActionException('The system Inventory Tab cannot be edited.');
            }
            if ((int) $before['state'] === State::Deleted->value) {
                throw new ResourceNotFoundException();
            }
            $this->assertNotReservedNames($nameEn, $nameZh, $id);
            $this->assertUniqueNames($nameEn, $nameZh, $id);
            $req = $Db->prepare('UPDATE resource_tabs SET name_en = :name_en, name_zh = :name_zh, icon = :icon,
                description = :description WHERE id = :id AND team = :team');
            $req->bindValue(':name_en', $nameEn, $nameEn === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':name_zh', $nameZh, $nameZh === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':icon', $icon);
            $req->bindValue(':description', $description, $description === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($req);
            $after = $this->readOne($id);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('resource_tab', $id, 'updated', $before, $after);
            $Db->commit();
            return $after;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function delete(int $id, string $confirmation): bool
    {
        (new ResourcesAccess($this->Users, $this->team))->assertAdmin();
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockTeamWorkspace();
            $before = $this->readOneForUpdate($id);
            if (!empty($before['system_key'])) {
                throw new ImproperActionException('The system Inventory Tab cannot be deleted.');
            }
            if ((int) $before['state'] === State::Deleted->value) {
                throw new ResourceNotFoundException();
            }
            $display = $this->displayName($before, $this->Users->userData['lang'] ?? 'en_GB');
            if (trim($confirmation) !== $display) {
                throw new ImproperActionException('Type the exact Tab name to confirm deletion.');
            }
            $req = $Db->prepare('SELECT 1 FROM items WHERE resource_tab_id = :id LIMIT 1');
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $Db->execute($req);
            if ($req->fetchColumn() !== false) {
                throw new ImproperActionException('Cannot delete a non-empty Tab (items remain).');
            }
            $req = $Db->prepare('SELECT 1 FROM items_categories WHERE resource_tab_id = :id
                AND state <> :deleted LIMIT 1');
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
            $Db->execute($req);
            if ($req->fetchColumn() !== false) {
                throw new ImproperActionException('Cannot delete a non-empty Tab (categories remain).');
            }
            $req = $Db->prepare('UPDATE resource_tabs SET state = :deleted WHERE id = :id AND team = :team');
            $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($req);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('resource_tab', $id, 'deleted', $before, null);
            $Db->commit();
            return true;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function setUserOrder(array $ids): void
    {
        (new ResourcesAccess($this->Users, $this->team))->assertReader();
        $active = array();
        foreach ($this->readAll() as $tab) {
            if (empty($tab['system_key'])) {
                $active[] = (int) $tab['id'];
            }
        }
        $order = array();
        foreach ($ids as $id) {
            $id = (int) $id;
            if ($id > 0 && in_array($id, $active, true) && !in_array($id, $order, true)) {
                $order[] = $id;
            }
        }
        $req = Db::getConnection()->prepare('UPDATE users2teams SET resource_tab_order = :order_json
            WHERE users_id = :userid AND teams_id = :team');
        $req->bindValue(':order_json', json_encode(array_values($order), JSON_THROW_ON_ERROR));
        $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
    }

    public function resetUserOrder(): void
    {
        (new ResourcesAccess($this->Users, $this->team))->assertReader();
        $req = Db::getConnection()->prepare('UPDATE users2teams SET resource_tab_order = NULL
            WHERE users_id = :userid AND teams_id = :team');
        $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
    }

    public function displayName(array $tab, string $lang): string
    {
        if (str_starts_with($lang, 'zh') && !empty($tab['name_zh'])) {
            return (string) $tab['name_zh'];
        }
        return (string) (($tab['name_en'] ?? null) ?: ($tab['name_zh'] ?? ''));
    }

    private function lockTeamWorkspace(): void
    {
        $inventoryId = self::ensureSystemInventory($this->team);
        $req = Db::getConnection()->prepare('SELECT id FROM resource_tabs
            WHERE id = :id AND team = :team AND system_key = :system_key AND state <> :deleted FOR UPDATE');
        $req->bindValue(':id', $inventoryId, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':system_key', self::SYSTEM_KEY_INVENTORY);
        $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        if ($req->fetchColumn() === false) {
            throw new ImproperActionException('The Inventory Tab is no longer available.');
        }
    }

    private function readOneForUpdate(int $id): array
    {
        $sql = 'SELECT id, team, system_key, name_en, name_zh, icon, description, ordering, state, created_by, created_at, modified_at
            FROM resource_tabs WHERE id = :id AND team = :team FOR UPDATE';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $row = $req->fetch();
        if ($row === false) {
            throw new ResourceNotFoundException();
        }
        return $this->decorate($row);
    }

    private function assertNotReservedNames(?string $nameEn, ?string $nameZh, ?int $excludeId = null): void
    {
        $reserved = array(mb_strtolower(self::INVENTORY_NAME_EN), self::INVENTORY_NAME_ZH);
        foreach (array($nameEn, $nameZh) as $name) {
            if ($name === null) {
                continue;
            }
            if (!in_array(mb_strtolower($name), $reserved, true)) {
                continue;
            }
            // Existing custom Tabs must keep their identity, but no new custom
            // duplicate of the permanent Inventory name may be introduced.
            if ($excludeId !== null) {
                $req = Db::getConnection()->prepare('SELECT system_key FROM resource_tabs WHERE id = :id AND team = :team');
                $req->bindValue(':id', $excludeId, PDO::PARAM_INT);
                $req->bindValue(':team', $this->team, PDO::PARAM_INT);
                Db::getConnection()->execute($req);
                if ($req->fetchColumn() === null) {
                    throw new ImproperActionException('This name is reserved for the system Inventory Tab.');
                }
            } else {
                throw new ImproperActionException('This name is reserved for the system Inventory Tab.');
            }
        }
    }

    private function readUserOrder(): array
    {
        $req = Db::getConnection()->prepare('SELECT resource_tab_order FROM users2teams
            WHERE users_id = :userid AND teams_id = :team');
        $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $raw = $req->fetchColumn();
        if (!is_string($raw) || $raw === '') {
            return array();
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? array_values(array_map('intval', array_filter($decoded, 'is_int'))) : array();
    }

    private function normalizeNames(?string $nameEn, ?string $nameZh): array
    {
        $en = trim((string) $nameEn);
        $zh = trim((string) $nameZh);
        if ($en === '' && $zh === '') {
            throw new ImproperActionException('A Tab name is required.');
        }
        return array($en === '' ? null : Filter::title($en), $zh === '' ? null : Filter::title($zh));
    }

    private function normalizeIcon(string $icon): string
    {
        if (!in_array($icon, self::ICONS, true)) {
            throw new ImproperActionException('Choose a valid Resource Tab icon.');
        }
        return $icon;
    }

    private function normalizeDescription(?string $description): ?string
    {
        $description = trim((string) $description);
        return $description === '' ? null : Filter::title($description);
    }

    private function assertUniqueNames(?string $nameEn, ?string $nameZh, ?int $excludeId = null): void
    {
        $Db = Db::getConnection();
        foreach (array('name_en' => $nameEn, 'name_zh' => $nameZh) as $column => $name) {
            if ($name === null) {
                continue;
            }
            $sql = sprintf('SELECT 1 FROM resource_tabs WHERE team = :team AND state <> :deleted AND %s = :name', $column);
            if ($excludeId !== null) {
                $sql .= ' AND id <> :exclude_id';
            }
            $req = $Db->prepare($sql . ' FOR UPDATE');
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
            $req->bindValue(':name', $name);
            if ($excludeId !== null) {
                $req->bindValue(':exclude_id', $excludeId, PDO::PARAM_INT);
            }
            $Db->execute($req);
            if ($req->fetchColumn() !== false) {
                throw new ImproperActionException('A Tab with this name already exists.');
            }
        }
    }

    private function decorate(array $row): array
    {
        $row['id'] = (int) $row['id'];
        $row['team'] = (int) $row['team'];
        $row['ordering'] = (int) $row['ordering'];
        $row['state'] = (int) $row['state'];
        $row['system_key'] ??= null;
        $row['is_system'] = $row['system_key'] !== null;
        $row['is_inventory'] = $row['system_key'] === self::SYSTEM_KEY_INVENTORY;
        return $row;
    }
}
