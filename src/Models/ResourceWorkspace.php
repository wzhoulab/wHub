<?php

/**
 * Stage 5A Resources workspace: Tab-scoped Items and role-aware basic edits.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use DateTimeImmutable;
use Elabftw\Elabftw\Db;
use Elabftw\Elabftw\Tools;
use Elabftw\Enums\InventoryStatus;
use Elabftw\Enums\State;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Models\Users\Users;
use Elabftw\Services\Filter;
use Elabftw\Services\ResourcesAccess;
use PDO;
use Throwable;

use function array_map;
use function ctype_digit;
use function filter_var;
use function in_array;
use function is_string;
use function mb_strlen;
use function parse_url;
use function strtolower;
use function trim;

final class ResourceWorkspace
{
    private ?InventoryStatuses $Statuses = null;

    public function __construct(private Users $Users, private int $team) {}

    public function readList(
        int $tabId,
        string $search = '',
        string $categoryFilter = '',
        bool $includeDeleted = false,
        string $statusFilter = '',
        string $order = 'lastchange',
        string $sort = 'desc',
    ): array {
        (new ResourcesAccess($this->Users, $this->team))->assertReader();
        $tab = (new ResourceTabs($this->Users, $this->team))->readOne($tabId);
        $isInventory = !empty($tab['is_inventory']);
        $sql = 'SELECT i.id, i.title, i.brand, i.catalog_number, i.inventory_status, i.inventory_note,
                i.resource_tab_id, i.category, i.state, i.created_at, i.modified_at,
                c.title AS category_title, c.color AS category_color
            FROM items i
            LEFT JOIN items_categories c ON c.id = i.category AND c.state = :normal_category
            WHERE i.team = :team AND i.resource_tab_id = :tab';
        if ($includeDeleted) {
            $sql .= ' AND i.state IN (:normal, :deleted)';
        } else {
            $sql .= ' AND i.state = :normal';
        }
        $binds = array(
            ':normal_category' => array(State::Normal->value, PDO::PARAM_INT),
            ':team' => array($this->team, PDO::PARAM_INT),
            ':tab' => array($tabId, PDO::PARAM_INT),
            ':normal' => array(State::Normal->value, PDO::PARAM_INT),
        );
        if ($includeDeleted) {
            $binds[':deleted'] = array(State::Deleted->value, PDO::PARAM_INT);
        }
        $search = trim($search);
        if ($search !== '') {
            if ($isInventory) {
                $sql .= ' AND (i.title LIKE :search OR i.brand LIKE :search OR i.catalog_number LIKE :search)';
            } else {
                $sql .= ' AND (i.title LIKE :search OR c.title LIKE :search)';
            }
            $binds[':search'] = array('%' . $search . '%', PDO::PARAM_STR);
        }
        if ($isInventory) {
            if ($statusFilter !== '' && $this->statuses()->findByKey($statusFilter) !== null) {
                $sql .= ' AND i.inventory_status = :status';
                $binds[':status'] = array($statusFilter, PDO::PARAM_STR);
            }
        } elseif ($categoryFilter === 'uncategorized') {
            $sql .= ' AND i.category IS NULL';
        } elseif ($categoryFilter !== '' && ctype_digit($categoryFilter)) {
            $sql .= ' AND i.category = :category';
            $binds[':category'] = array((int) $categoryFilter, PDO::PARAM_INT);
        }
        $allowedOrders = $isInventory
            ? array('title', 'brand', 'catalog', 'status', 'lastchange')
            : array('title', 'category', 'lastchange');
        if (!in_array($order, $allowedOrders, true)) {
            $order = 'lastchange';
        }
        $orderColumn = match ($order) {
            'title' => 'i.title',
            'brand' => 'i.brand',
            'catalog' => 'i.catalog_number',
            'status' => 'i.inventory_status',
            'category' => 'c.title',
            default => 'i.modified_at',
        };
        $direction = strtolower($sort) === 'asc' ? 'ASC' : 'DESC';
        $sql .= ' ORDER BY ' . $orderColumn . ' ' . $direction . ', i.id ' . $direction;
        $req = Db::getConnection()->prepare($sql);
        foreach ($binds as $name => $bind) {
            $req->bindValue($name, $bind[0], $bind[1]);
        }
        Db::getConnection()->execute($req);
        return array_map(fn(array $row): array => $this->decorateRow($row), $req->fetchAll());
    }

    public function readOne(int $id): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertReader();
        $sql = 'SELECT i.id, i.team, i.title, i.brand, i.catalog_number, i.inventory_status, i.inventory_note,
                i.resource_tab_id, i.category, i.state, i.created_at, i.modified_at,
                c.title AS category_title, c.color AS category_color
            FROM items i
            LEFT JOIN items_categories c ON c.id = i.category AND c.state = :normal_category
            WHERE i.id = :id AND i.team = :team';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':normal_category', State::Normal->value, PDO::PARAM_INT);
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $row = $req->fetch();
        if ($row === false) {
            throw new ResourceNotFoundException();
        }
        return $this->decorateRow($row);
    }

    public function createItem(
        int $tabId,
        string $title,
        ?int $categoryId,
        ?string $brand = null,
        ?string $catalogNumber = null,
        ?string $status = null,
        ?string $note = null,
    ): int {
        (new ResourcesAccess($this->Users, $this->team))->assertEditor();
        $title = $this->normalizeTitle($title);
        $tab = (new ResourceTabs($this->Users, $this->team))->readOne($tabId);
        $isInventory = !empty($tab['is_inventory']);
        [$brand, $catalogNumber, $status, $note] = $this->normalizeInventoryFields(
            $isInventory,
            $categoryId,
            $brand,
            $catalogNumber,
            $status,
            $note,
            true,
        );
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockActiveTab($tabId);
            if ($isInventory) {
                $status = $this->statuses()->assertAssignable($status, true);
            }
            if (!$isInventory && $categoryId !== null) {
                (new ResourceCategories($this->Users, $this->team))->assertAssignable($categoryId, $tabId);
            }
            $req = $Db->prepare('INSERT INTO items
                (team, title, date, status, body, userid, category, resource_tab_id, brand, catalog_number,
                 inventory_status, inventory_note, elabid, canread_base, canwrite_base, canbook_base,
                 canread, canwrite, canbook, metadata, content_type, state, is_bookable)
                VALUES (:team, :title, :date, NULL, NULL, :userid, :category, :tab, :brand, :catalog_number,
                 :inventory_status, :inventory_note, :elabid, :canread_base, :canwrite_base, :canbook_base,
                 :canread, :canwrite, :canbook, NULL, 1, :state, 0)');
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':title', $title);
            $req->bindValue(':date', (new DateTimeImmutable())->format('Y-m-d'));
            $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
            $req->bindValue(':category', $categoryId, $categoryId === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
            $req->bindValue(':tab', $tabId, PDO::PARAM_INT);
            $req->bindValue(':brand', $brand, $brand === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':catalog_number', $catalogNumber, $catalogNumber === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':inventory_status', $status, $status === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':inventory_note', $note, $note === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':elabid', Tools::generateElabid());
            $req->bindValue(':canread_base', 30, PDO::PARAM_INT);
            $req->bindValue(':canwrite_base', 20, PDO::PARAM_INT);
            $req->bindValue(':canbook_base', 30, PDO::PARAM_INT);
            $req->bindValue(':canread', AbstractEntity::EMPTY_CAN_JSON);
            $req->bindValue(':canwrite', AbstractEntity::EMPTY_CAN_JSON);
            $req->bindValue(':canbook', AbstractEntity::EMPTY_CAN_JSON);
            $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
            $Db->execute($req);
            $id = (int) $Db->lastInsertId();
            $after = $this->readOne($id);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('item', $id, 'created', null, $after);
            $Db->commit();
            return $id;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function updateItem(
        int $id,
        string $title,
        ?int $categoryId,
        ?string $brand = null,
        ?string $catalogNumber = null,
        ?string $status = null,
        ?string $note = null,
    ): array {
        (new ResourcesAccess($this->Users, $this->team))->assertEditor();
        $route = $this->readOne($id);
        $tabId = (int) $route['resource_tab_id'];
        $title = $this->normalizeTitle($title);
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockActiveTab($tabId);
            // Re-read the committed state only after the Tab lock is held so
            // history never records a stale pre-lock snapshot.
            $before = $this->readOne($id);
            if ((int) $before['state'] !== State::Normal->value) {
                throw new ImproperActionException('Only active Resources can be edited.');
            }
            $isInventory = ResourceTabs::isInventoryTabId($this->team, $tabId);
            [$brand, $catalogNumber, $status, $note] = $this->normalizeInventoryFields(
                $isInventory,
                $categoryId,
                $brand,
                $catalogNumber,
                $status,
                $note,
                false,
            );
            if ($isInventory) {
                $status = $this->statuses()->assertAssignable($status, false);
            }
            if (!$isInventory && $categoryId !== null) {
                (new ResourceCategories($this->Users, $this->team))
                    ->assertAssignable($categoryId, $tabId);
            }
            $req = $Db->prepare('UPDATE items SET title = :title, category = :category,
                brand = :brand, catalog_number = :catalog_number, inventory_status = :inventory_status,
                inventory_note = :inventory_note
                WHERE id = :id AND team = :team AND resource_tab_id = :tab');
            $req->bindValue(':title', $title);
            $req->bindValue(':category', $categoryId, $categoryId === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
            $req->bindValue(':brand', $brand, $brand === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':catalog_number', $catalogNumber, $catalogNumber === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':inventory_status', $status, $status === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':inventory_note', $note, $note === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':tab', $tabId, PDO::PARAM_INT);
            $Db->execute($req);
            $after = $this->readOne($id);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('item', $id, 'updated', $before, $after);
            $Db->commit();
            return $after;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function deleteItem(int $id): bool
    {
        (new ResourcesAccess($this->Users, $this->team))->assertAdmin();
        $route = $this->readOne($id);
        $tabId = (int) $route['resource_tab_id'];
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockActiveTab($tabId);
            $before = $this->readOne($id);
            if ((int) $before['state'] !== State::Normal->value) {
                throw new ResourceNotFoundException();
            }
            $req = $Db->prepare('UPDATE items SET state = :deleted WHERE id = :id AND team = :team AND resource_tab_id IS NOT NULL');
            $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($req);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('item', $id, 'deleted', $before, null);
            $Db->commit();
            return true;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function restoreItem(int $id): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertAdmin();
        $route = $this->readOne($id);
        $tabId = (int) $route['resource_tab_id'];
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockActiveTab($tabId);
            $before = $this->readOne($id);
            if ((int) $before['state'] !== State::Deleted->value) {
                throw new ImproperActionException('Only deleted Resources can be restored.');
            }
            $req = $Db->prepare('UPDATE items SET state = :normal WHERE id = :id AND team = :team AND resource_tab_id IS NOT NULL');
            $req->bindValue(':normal', State::Normal->value, PDO::PARAM_INT);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($req);
            $after = $this->readOne($id);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('item', $id, 'restored', $before, $after);
            $Db->commit();
            return $after;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    private function statuses(): InventoryStatuses
    {
        return $this->Statuses ??= new InventoryStatuses($this->Users, $this->team);
    }

    private function normalizeInventoryFields(
        bool $isInventory,
        ?int $categoryId,
        ?string $brand,
        ?string $catalogNumber,
        ?string $status,
        ?string $note,
        bool $creating,
    ): array {
        if (!$isInventory) {
            if ($status !== null || $brand !== null || $catalogNumber !== null || $note !== null) {
                throw new ImproperActionException('Inventory fields cannot be used for a custom Resource Tab.');
            }
            return array(null, null, null, null);
        }
        if ($categoryId !== null) {
            throw new ImproperActionException('Inventory Items cannot have a Category.');
        }
        $brand = $this->normalizeOptionalText($brand, 255, 'Brand');
        $catalogNumber = $this->normalizeOptionalText($catalogNumber, 255, 'Catalog Number');
        $note = $this->normalizeOptionalText($note, 4096, 'Note');
        $inventoryStatus = $this->normalizeOptionalText($status, 32, 'Inventory Status');
        if ($creating && $inventoryStatus === null) {
            $inventoryStatus = 'available';
        }
        return array($brand, $catalogNumber, $inventoryStatus, $note);
    }

    private function normalizeOptionalText(?string $value, int $maxLength, string $label): ?string
    {
        $value = trim((string) $value);
        if ($value === '') {
            return null;
        }
        if (mb_strlen($value) > $maxLength) {
            throw new ImproperActionException($label . ' is too long.');
        }
        return $value;
    }

    private function decorateRow(array $row): array
    {
        $row['id'] = (int) $row['id'];
        $row['resource_tab_id'] = (int) $row['resource_tab_id'];
        $row['category'] = $row['category'] === null ? null : (int) $row['category'];
        $row['state'] = (int) $row['state'];
        foreach (array('brand', 'catalog_number', 'inventory_note') as $field) {
            $row[$field] = $row[$field] === null ? null : (string) $row[$field];
        }
        $row['inventory_status'] = $row['inventory_status'] === null ? null : (string) $row['inventory_status'];
        $definition = $row['inventory_status'] === null ? null : $this->statuses()->findByKey((string) $row['inventory_status']);
        $fallback = $row['inventory_status'] === null ? null : InventoryStatus::tryFrom($row['inventory_status']);
        $row['inventory_status_label'] = $definition['display_title'] ?? $fallback?->label();
        $row['inventory_status_color'] = $definition['color'] ?? $fallback?->color();
        $row['note_is_url'] = self::isSafeHttpUrl($row['inventory_note']);
        $row['note_link_label'] = $row['note_is_url'] ? self::compactUrlLabel($row['inventory_note']) : null;
        return $row;
    }

    private static function compactUrlLabel(string $value): string
    {
        $host = parse_url($value, PHP_URL_HOST);
        if (!is_string($host) || $host === '') {
            return $value;
        }
        $path = parse_url($value, PHP_URL_PATH);
        return is_string($path) && $path !== '' && $path !== '/' ? $host . '/…' : $host;
    }

    private static function isSafeHttpUrl(?string $value): bool
    {
        if ($value === null || $value === '') {
            return false;
        }
        $scheme = parse_url($value, PHP_URL_SCHEME);
        if (!is_string($scheme) || !in_array(strtolower($scheme), array('http', 'https'), true)) {
            return false;
        }
        return filter_var($value, FILTER_VALIDATE_URL) !== false;
    }

    private function lockActiveTab(int $tabId): void
    {
        $req = Db::getConnection()->prepare('SELECT id FROM resource_tabs WHERE id = :id AND team = :team
            AND state <> :deleted FOR UPDATE');
        $req->bindValue(':id', $tabId, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        if ($req->fetchColumn() === false) {
            throw new ImproperActionException('The selected Resource Tab is no longer available.');
        }
    }

    private function normalizeTitle(string $title): string
    {
        $title = trim($title);
        if ($title === '') {
            throw new ImproperActionException('A Resource title is required.');
        }
        return trim(Filter::title($title));
    }
}
