<?php

/**
 * Stage 5A tab-scoped Resource Categories.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Elabftw\Db;
use Elabftw\Elabftw\Tools;
use Elabftw\Enums\State;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Models\Users\Users;
use Elabftw\Services\Filter;
use Elabftw\Services\ResourcesAccess;
use PDO;
use Throwable;

use function array_map;
use function mb_strtolower;
use function trim;

final class ResourceCategories
{
    public function __construct(private Users $Users, private int $team) {}

    public function readForTab(int $tabId): array
    {
        $this->assertTab($tabId);
        $sql = 'SELECT c.id, c.team, c.resource_tab_id, c.title, c.color, c.ordering, c.state, c.created_at, c.modified_at,
                COUNT(i.id) AS item_count
            FROM items_categories c
            LEFT JOIN items i ON i.category = c.id AND i.resource_tab_id = c.resource_tab_id AND i.state = :normal
            WHERE c.team = :team AND c.resource_tab_id = :tab AND c.state <> :deleted
            GROUP BY c.id
            ORDER BY c.ordering ASC, c.id ASC';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':normal', State::Normal->value, PDO::PARAM_INT);
        $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':tab', $tabId, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        return array_map(static function (array $row): array {
            $row['id'] = (int) $row['id'];
            $row['resource_tab_id'] = (int) $row['resource_tab_id'];
            $row['item_count'] = (int) $row['item_count'];
            return $row;
        }, $req->fetchAll());
    }

    public function readOne(int $id): array
    {
        $sql = 'SELECT id, team, resource_tab_id, title, color, ordering, state, created_at, modified_at
            FROM items_categories WHERE id = :id AND team = :team';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $row = $req->fetch();
        if ($row === false) {
            throw new ResourceNotFoundException();
        }
        $row['id'] = (int) $row['id'];
        $row['resource_tab_id'] = (int) $row['resource_tab_id'];
        return $row;
    }

    public function create(int $tabId, string $title, ?string $color): int
    {
        (new ResourcesAccess($this->Users, $this->team))->assertEditor();
        if (ResourceTabs::isInventoryTabId($this->team, $tabId)) {
            throw new ImproperActionException('Inventory does not use Categories.');
        }
        $title = $this->normalizeTitle($title);
        $color = LabNotebookClassification::assertPaletteColor($color ?? LabNotebookClassification::DEFAULT_COLOR);
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockTab($tabId);
            $this->assertUniqueTitle($title, $tabId);
            $req = $Db->prepare('SELECT COALESCE(MAX(ordering), 0) + 1 FROM items_categories WHERE team = :team AND resource_tab_id = :tab');
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':tab', $tabId, PDO::PARAM_INT);
            $Db->execute($req);
            $ordering = (int) $req->fetchColumn();
            $req = $Db->prepare('INSERT INTO items_categories (team, resource_tab_id, title, color, is_private, ordering, state)
                VALUES (:team, :tab, :title, :color, 0, :ordering, :state)');
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':tab', $tabId, PDO::PARAM_INT);
            $req->bindValue(':title', $title);
            $req->bindValue(':color', $color);
            $req->bindValue(':ordering', $ordering, PDO::PARAM_INT);
            $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
            $Db->execute($req);
            $id = (int) $Db->lastInsertId();
            $after = $this->readOne($id);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('resource_category', $id, 'created', null, $after);
            $Db->commit();
            return $id;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function update(int $id, string $title, string $color): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertEditor();
        $route = $this->readOne($id);
        $tabId = (int) $route['resource_tab_id'];
        $title = $this->normalizeTitle($title);
        $color = LabNotebookClassification::assertPaletteColor($color);
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockTab($tabId);
            $before = $this->readOneForUpdate($id);
            if ((int) $before['resource_tab_id'] !== $tabId
                || ResourceTabs::isInventoryTabId($this->team, $tabId)) {
                throw new ImproperActionException('The Category does not belong to this Tab.');
            }
            if ((int) $before['state'] === State::Deleted->value) {
                throw new ResourceNotFoundException();
            }
            $this->assertUniqueTitle($title, $tabId, $id);
            $req = $Db->prepare('UPDATE items_categories SET title = :title, color = :color, is_private = 0
                WHERE id = :id AND team = :team AND resource_tab_id = :tab');
            $req->bindValue(':title', $title);
            $req->bindValue(':color', $color);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':tab', $tabId, PDO::PARAM_INT);
            $Db->execute($req);
            $after = $this->readOne($id);
            (new ResourceHistory($this->team, $this->Users->getUserid()))->record('resource_category', $id, 'updated', $before, $after);
            $Db->commit();
            return $after;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function delete(int $id): bool
    {
        (new ResourcesAccess($this->Users, $this->team))->assertEditor();
        $route = $this->readOne($id);
        $tabId = (int) $route['resource_tab_id'];
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockTab($tabId);
            $before = $this->readOneForUpdate($id);
            if ((int) $before['resource_tab_id'] !== $tabId
                || ResourceTabs::isInventoryTabId($this->team, $tabId)) {
                throw new ImproperActionException('The Category does not belong to this Tab.');
            }
            if ((int) $before['state'] === State::Deleted->value) {
                throw new ResourceNotFoundException();
            }
            $req = $Db->prepare('SELECT 1 FROM items_types WHERE category = :id LIMIT 1');
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $Db->execute($req);
            if ($req->fetchColumn() !== false) {
                throw new ImproperActionException('This Category is still used by a legacy Resource Template and cannot be deleted.');
            }
            $req = $Db->prepare('SELECT id, title, category, resource_tab_id, state FROM items WHERE category = :id FOR UPDATE');
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $Db->execute($req);
            $affected = $req->fetchAll();
            $statement = $Db->prepare('UPDATE items SET category = NULL WHERE category = :id');
            $statement->bindValue(':id', $id, PDO::PARAM_INT);
            $Db->execute($statement);
            $req = $Db->prepare('UPDATE items_categories SET state = :deleted WHERE id = :id AND team = :team');
            $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $Db->execute($req);
            $operationId = Tools::getUuidv4();
            $History = new ResourceHistory($this->team, $this->Users->getUserid(), $operationId);
            $History->record('resource_category', $id, 'deleted', $before, null);
            foreach ($affected as $item) {
                $History->record('item', (int) $item['id'], 'category_detached', $item, array('category' => null));
            }
            $Db->commit();
            return true;
        } catch (Throwable $e) {
            $Db->rollBack();
            throw $e;
        }
    }

    public function assertAssignable(int $categoryId, int $tabId): array
    {
        if (ResourceTabs::isInventoryTabId($this->team, $tabId)) {
            throw new ImproperActionException('Inventory does not use Categories.');
        }
        $sql = 'SELECT id, resource_tab_id, title, color, state FROM items_categories
            WHERE id = :id AND team = :team AND state = :normal';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':id', $categoryId, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':normal', State::Normal->value, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $row = $req->fetch();
        if ($row === false || (int) $row['resource_tab_id'] !== $tabId) {
            throw new ImproperActionException('The selected Category does not belong to this Tab.');
        }
        return $row;
    }

    private function readOneForUpdate(int $id): array
    {
        $sql = 'SELECT id, team, resource_tab_id, title, color, ordering, state, created_at, modified_at
            FROM items_categories WHERE id = :id AND team = :team FOR UPDATE';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $row = $req->fetch();
        if ($row === false) {
            throw new ResourceNotFoundException();
        }
        $row['id'] = (int) $row['id'];
        $row['resource_tab_id'] = (int) $row['resource_tab_id'];
        $row['state'] = (int) $row['state'];
        return $row;
    }

    private function lockTab(int $tabId): void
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

    private function assertTab(int $tabId): void
    {
        $req = Db::getConnection()->prepare('SELECT 1 FROM resource_tabs WHERE id = :id AND team = :team AND state <> :deleted');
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
            throw new ImproperActionException('A Category name is required.');
        }
        return trim(Filter::title($title));
    }

    private function assertUniqueTitle(string $title, int $tabId, ?int $excludeId = null): void
    {
        $sql = 'SELECT 1 FROM items_categories WHERE team = :team AND resource_tab_id = :tab
            AND state <> :deleted AND LOWER(TRIM(title)) = :title';
        if ($excludeId !== null) {
            $sql .= ' AND id <> :exclude_id';
        }
        $req = Db::getConnection()->prepare($sql . ' FOR UPDATE');
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':tab', $tabId, PDO::PARAM_INT);
        $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        $req->bindValue(':title', mb_strtolower($title));
        if ($excludeId !== null) {
            $req->bindValue(':exclude_id', $excludeId, PDO::PARAM_INT);
        }
        Db::getConnection()->execute($req);
        if ($req->fetchColumn() !== false) {
            throw new ImproperActionException('A Category with this name already exists in this Tab.');
        }
    }
}
