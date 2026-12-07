<?php

/**
 * Team-scoped Inventory status definitions. The three legacy statuses keep
 * their stable keys and are protected system rows; teams may add custom labels.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Elabftw\Db;
use Elabftw\Enums\InventoryStatus;
use Elabftw\Enums\State;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Models\Users\Users;
use Elabftw\Services\Filter;
use Elabftw\Services\ResourcesAccess;
use PDO;
use Throwable;

use function bin2hex;
use function in_array;
use function mb_strlen;
use function mb_strtolower;
use function random_bytes;
use function trim;
use function array_map;

final class InventoryStatuses
{
    private const array DEFAULTS = array(
        array('key' => 'available', 'title' => 'Available', 'color' => '528b35', 'ordering' => 0),
        array('key' => 'reorder-needed', 'title' => 'Reorder Needed', 'color' => 'ad8524', 'ordering' => 1),
        array('key' => 'out-of-stock', 'title' => 'Out of Stock', 'color' => 'bf4040', 'ordering' => 2),
    );

    private const array RESERVED_NAMES = array('available', 'reorder needed', 'out of stock', '可用', '需要再订', '已经用完');

    /** @var array<int, true> */
    private static array $initializedTeams = array();

    public function __construct(private Users $Users, private int $team)
    {
        self::ensureDefaultsForTeam($team);
    }

    public static function ensureDefaultsForTeam(int $team): void
    {
        if (isset(self::$initializedTeams[$team])) {
            return;
        }
        $Db = Db::getConnection();
        $req = $Db->prepare('INSERT IGNORE INTO inventory_statuses
            (team, title, color, status_key, is_system, ordering, state)
            VALUES (:team, :title, :color, :status_key, 1, :ordering, :state)');
        foreach (self::DEFAULTS as $default) {
            $req->bindValue(':team', $team, PDO::PARAM_INT);
            $req->bindValue(':title', $default['title']);
            $req->bindValue(':color', $default['color']);
            $req->bindValue(':status_key', $default['key']);
            $req->bindValue(':ordering', $default['ordering'], PDO::PARAM_INT);
            $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
            $Db->execute($req);
        }
        self::$initializedTeams[$team] = true;
    }

    /** @return array<int, array<string, mixed>> */
    public function readAll(): array
    {
        $req = Db::getConnection()->prepare(
            'SELECT id, team, title, color, status_key, is_system, ordering, state
             FROM inventory_statuses
             WHERE team = :team AND state = :state
             ORDER BY is_system DESC, ordering ASC, LOWER(title) ASC, id ASC'
        );
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        return array_map(fn(array $row): array => $this->decorate($row), $req->fetchAll());
    }

    /** @return array<string, array{label: string, color: string}> */
    public function options(): array
    {
        $options = array();
        foreach ($this->readAll() as $row) {
            $options[(string) $row['status_key']] = array(
                'label' => (string) $row['display_title'],
                'color' => (string) $row['color'],
            );
        }
        return $options;
    }

    /** @return array<int, array<string, mixed>> */
    public function readManagerRows(): array
    {
        return array_map(function (array $row): array {
            $row['can_edit'] = true;
            $row['can_delete'] = !(bool) $row['is_system'];
            return $row;
        }, $this->readAll());
    }

    public function findByKey(string $key): ?array
    {
        foreach ($this->readAll() as $row) {
            if ((string) $row['status_key'] === $key) {
                return $row;
            }
        }
        return null;
    }

    public function assertAssignable(?string $key, bool $creating = false): string
    {
        $key = trim((string) $key);
        if ($key === '') {
            if ($creating) {
                return 'available';
            }
            throw new ImproperActionException('Choose a valid Inventory Status.');
        }
        if ($this->findByKey($key) === null) {
            throw new ImproperActionException('Choose a valid Inventory Status.');
        }
        return $key;
    }

    public function create(string $title, ?string $color): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertAdmin();
        $title = $this->normalizeTitle($title);
        $color = LabNotebookClassification::assertPaletteColor($color ?? LabNotebookClassification::DEFAULT_COLOR);
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockInventoryTab();
            $this->assertUniqueTitle($title);
            $statusKey = 'custom-' . bin2hex(random_bytes(6));
            $orderingReq = $Db->prepare(
                'SELECT COALESCE(MAX(ordering), 2) + 1 FROM inventory_statuses WHERE team = :team'
            );
            $orderingReq->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($orderingReq);
            $ordering = (int) $orderingReq->fetchColumn();
            $req = $Db->prepare(
                'INSERT INTO inventory_statuses (team, title, color, status_key, is_system, ordering, state)
                 VALUES (:team, :title, :color, :status_key, 0, :ordering, :state)'
            );
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':title', $title);
            $req->bindValue(':color', $color);
            $req->bindValue(':status_key', $statusKey);
            $req->bindValue(':ordering', $ordering, PDO::PARAM_INT);
            $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
            $Db->execute($req);
            $after = $this->readById((int) $Db->lastInsertId());
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record(
                'inventory_status',
                (int) $after['id'],
                'created',
                null,
                $after,
            );
            $Db->commit();
            return $after;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function update(int $id, string $title, ?string $color): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertAdmin();
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockInventoryTab();
            $row = $this->readById($id);
            if ((bool) $row['is_system']) {
                $requested = trim($title);
                if ($requested !== (string) $row['display_title'] && $requested !== (string) $row['title']) {
                    throw new ImproperActionException('System Inventory Status names are fixed.');
                }
                $color = LabNotebookClassification::assertPaletteColor($color ?? (string) $row['color']);
                $req = $Db->prepare(
                    'UPDATE inventory_statuses SET color = :color WHERE id = :id AND team = :team'
                );
                $req->bindValue(':color', $color);
                $req->bindValue(':id', $id, PDO::PARAM_INT);
                $req->bindValue(':team', $this->team, PDO::PARAM_INT);
                $Db->execute($req);
                $after = $this->readById($id);
                (new ResourceHistory($this->team, $this->Users->getUserid()))->record(
                    'inventory_status',
                    $id,
                    'recolored',
                    $row,
                    $after,
                );
                $Db->commit();
                return $after;
            }
            $title = $this->normalizeTitle($title);
            $this->assertUniqueTitle($title, $id);
            $color = LabNotebookClassification::assertPaletteColor($color ?? (string) $row['color']);
            $req = $Db->prepare(
                'UPDATE inventory_statuses SET title = :title, color = :color WHERE id = :id AND team = :team'
            );
            $req->bindValue(':title', $title);
            $req->bindValue(':color', $color);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($req);
            $after = $this->readById($id);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record(
                'inventory_status',
                $id,
                $title === (string) $row['title'] ? 'recolored' : 'updated',
                $row,
                $after,
            );
            $Db->commit();
            return $after;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function delete(int $id): bool
    {
        (new ResourcesAccess($this->Users, $this->team))->assertAdmin();
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockInventoryTab();
            $row = $this->readById($id);
            if ((bool) $row['is_system']) {
                throw new ImproperActionException('System Inventory Statuses cannot be deleted.');
            }
            $req = $Db->prepare(
                'SELECT COUNT(*) FROM items WHERE team = :team AND inventory_status = :status_key'
            );
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':status_key', (string) $row['status_key']);
            $Db->execute($req);
            if ((int) $req->fetchColumn() > 0) {
                throw new ImproperActionException('This status is in use by Inventory Items and cannot be deleted.');
            }
            $req = $Db->prepare(
                'UPDATE inventory_statuses SET state = :state WHERE id = :id AND team = :team'
            );
            $req->bindValue(':state', State::Deleted->value, PDO::PARAM_INT);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($req);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record(
                'inventory_status',
                $id,
                'deleted',
                $row,
                null,
            );
            $Db->commit();
            return true;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    private function lockInventoryTab(): void
    {
        $tabId = ResourceTabs::ensureSystemInventory($this->team);
        $req = Db::getConnection()->prepare('SELECT id FROM resource_tabs
            WHERE id = :id AND team = :team AND system_key = :system_key AND state <> :deleted FOR UPDATE');
        $req->bindValue(':id', $tabId, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':system_key', ResourceTabs::SYSTEM_KEY_INVENTORY);
        $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        if ($req->fetchColumn() === false) {
            throw new ImproperActionException('The Inventory Tab is no longer available.');
        }
    }

    private function readById(int $id): array
    {
        $req = Db::getConnection()->prepare(
            'SELECT id, team, title, color, status_key, is_system, ordering, state
             FROM inventory_statuses WHERE id = :id AND team = :team AND state = :state'
        );
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $row = $req->fetch();
        if ($row === false) {
            throw new ResourceNotFoundException();
        }
        return $this->decorate($row);
    }

    private function decorate(array $row): array
    {
        $isSystem = (bool) $row['is_system'];
        $status = $isSystem ? InventoryStatus::tryFrom((string) $row['status_key']) : null;
        $row['is_system'] = $isSystem;
        $row['display_title'] = $status?->label() ?? (string) $row['title'];
        return $row;
    }

    private function normalizeTitle(string $title): string
    {
        $title = trim(Filter::title($title));
        if ($title === '') {
            throw new ImproperActionException('An Inventory Status name is required.');
        }
        if (mb_strlen($title) > 255) {
            throw new ImproperActionException('An Inventory Status name is too long.');
        }
        if (in_array(mb_strtolower($title), self::RESERVED_NAMES, true)) {
            throw new ImproperActionException('This name is reserved for a system Inventory Status.');
        }
        return $title;
    }

    private function assertUniqueTitle(string $title, ?int $excludeId = null): void
    {
        $sql = 'SELECT id FROM inventory_statuses
            WHERE team = :team AND state = :state AND LOWER(TRIM(title)) = :title';
        if ($excludeId !== null) {
            $sql .= ' AND id <> :exclude_id';
        }
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
        $req->bindValue(':title', mb_strtolower($title));
        if ($excludeId !== null) {
            $req->bindValue(':exclude_id', $excludeId, PDO::PARAM_INT);
        }
        Db::getConnection()->execute($req);
        if ($req->fetchColumn() !== false) {
            throw new ImproperActionException('An Inventory Status with this name already exists.');
        }
    }
}
