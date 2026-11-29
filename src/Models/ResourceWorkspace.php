<?php

/**
 * Stage 5A Resources workspace: Tab-scoped Items and role-aware basic edits.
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
use DateTimeImmutable;

use function array_map;
use function ctype_digit;
use function trim;

final class ResourceWorkspace
{
    public function __construct(private Users $Users, private int $team) {}

    public function readList(int $tabId, string $search = '', string $categoryFilter = '', bool $includeDeleted = false): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertReader();
        (new ResourceTabs($this->Users, $this->team))->readOne($tabId);
        $sql = 'SELECT i.id, i.title, i.resource_tab_id, i.category, i.state, i.created_at, i.modified_at,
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
            $sql .= ' AND (i.title LIKE :search OR c.title LIKE :search)';
            $binds[':search'] = array('%' . $search . '%', PDO::PARAM_STR);
        }
        if ($categoryFilter === 'uncategorized') {
            $sql .= ' AND i.category IS NULL';
        } elseif ($categoryFilter !== '' && ctype_digit($categoryFilter)) {
            $sql .= ' AND i.category = :category';
            $binds[':category'] = array((int) $categoryFilter, PDO::PARAM_INT);
        }
        $sql .= ' ORDER BY i.modified_at DESC, i.id DESC';
        $req = Db::getConnection()->prepare($sql);
        foreach ($binds as $name => $bind) {
            $req->bindValue($name, $bind[0], $bind[1]);
        }
        Db::getConnection()->execute($req);
        return array_map(static function (array $row): array {
            $row['id'] = (int) $row['id'];
            $row['resource_tab_id'] = (int) $row['resource_tab_id'];
            $row['category'] = $row['category'] === null ? null : (int) $row['category'];
            $row['state'] = (int) $row['state'];
            return $row;
        }, $req->fetchAll());
    }

    public function readOne(int $id): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertReader();
        $sql = 'SELECT i.id, i.team, i.title, i.resource_tab_id, i.category, i.state, i.created_at, i.modified_at,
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
        $row['id'] = (int) $row['id'];
        $row['resource_tab_id'] = (int) $row['resource_tab_id'];
        $row['category'] = $row['category'] === null ? null : (int) $row['category'];
        return $row;
    }

    public function createItem(int $tabId, string $title, ?int $categoryId): int
    {
        (new ResourcesAccess($this->Users, $this->team))->assertEditor();
        $title = $this->normalizeTitle($title);
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockActiveTab($tabId);
            if ($categoryId !== null) {
                (new ResourceCategories($this->Users, $this->team))->assertAssignable($categoryId, $tabId);
            }
            $req = $Db->prepare('INSERT INTO items
                (team, title, date, status, body, userid, category, resource_tab_id, elabid, canread_base, canwrite_base,
                 canbook_base, canread, canwrite, canbook, metadata, content_type, state, is_bookable)
                VALUES (:team, :title, :date, NULL, NULL, :userid, :category, :tab, :elabid, :canread_base, :canwrite_base,
                 :canbook_base, :canread, :canwrite, :canbook, NULL, 1, :state, 0)');
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':title', $title);
            $req->bindValue(':date', (new DateTimeImmutable())->format('Y-m-d'));
            $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
            $req->bindValue(':category', $categoryId, $categoryId === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
            $req->bindValue(':tab', $tabId, PDO::PARAM_INT);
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

    public function updateItem(int $id, string $title, ?int $categoryId): array
    {
        (new ResourcesAccess($this->Users, $this->team))->assertEditor();
        $before = $this->readOne($id);
        if ((int) $before['state'] !== State::Normal->value) {
            throw new ImproperActionException('Only active Resources can be edited.');
        }
        $title = $this->normalizeTitle($title);
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockActiveTab((int) $before['resource_tab_id']);
            if ($categoryId !== null) {
                (new ResourceCategories($this->Users, $this->team))
                    ->assertAssignable($categoryId, (int) $before['resource_tab_id']);
            }
            $req = $Db->prepare('UPDATE items SET title = :title, category = :category
                WHERE id = :id AND team = :team AND resource_tab_id = :tab');
            $req->bindValue(':title', $title);
            $req->bindValue(':category', $categoryId, $categoryId === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
            $req->bindValue(':id', $id, PDO::PARAM_INT);
            $req->bindValue(':team', $this->team, PDO::PARAM_INT);
            $req->bindValue(':tab', (int) $before['resource_tab_id'], PDO::PARAM_INT);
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
        $before = $this->readOne($id);
        if ((int) $before['state'] !== State::Normal->value) {
            throw new ResourceNotFoundException();
        }
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockActiveTab((int) $before['resource_tab_id']);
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
        $before = $this->readOne($id);
        if ((int) $before['state'] !== State::Deleted->value) {
            throw new ImproperActionException('Only deleted Resources can be restored.');
        }
        $Db = Db::getConnection();
        $Db->beginTransaction();
        try {
            $this->lockActiveTab((int) $before['resource_tab_id']);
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
