<?php

/**
 * Lab Notebook Category/Status authority: creator ownership, Lab/Private scope,
 * canonical Running protection and atomic reference cleanup.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Enums\Action;
use Elabftw\Enums\State;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Interfaces\QueryParamsInterface;
use Elabftw\Services\Check;
use Elabftw\Services\Filter;
use Elabftw\Services\TeamsHelper;
use Override;
use PDO;
use Throwable;

use function array_key_exists;
use function mb_strtolower;
use function sprintf;
use function trim;
use function hexdec;
use function in_array;
use function strcasecmp;
use function substr;
use function usort;

abstract class LabNotebookClassification extends AbstractStatus
{
    /** wHub Color Palette v1, exact row-major order (Soft..Deep rows, Gray..Pink columns). */
    public const array PALETTE = array(
        'a3a3a3', 'e28383', 'e5a070', 'dbbd68', '91bc72', '6eb49b', '70b6c6', '83a9d6', 'ab94cd', 'ce91b3',
        '808080', 'd65b5b', 'db8247', 'c9a03b', '6eaa49', '449e80', '429eb4', '5689c3', '9174b7', 'bf6b9d',
        '606060', 'bf4040', 'c4692d', 'ad8524', '528b35', '298267', '277f96', '376ba8', '75569b', 'a94c82',
        '383838', '923030', '914a20', '82631b', '386428', '1c5e4b', '1b5c70', '294e7c', '563b76', '79355e',
    );

    public const string DEFAULT_COLOR = '5689c3';

    public static function assertPaletteColor(string $color): string
    {
        $normalized = Check::color($color);
        if (!in_array($normalized, self::PALETTE, true)) {
            throw new ImproperActionException('Choose a color from the wHub palette.');
        }
        return $normalized;
    }

    public static function nearestPaletteColor(string $color): string
    {
        $normalized = Check::color($color);
        if (in_array($normalized, self::PALETTE, true)) {
            return $normalized;
        }
        [$lr, $lg, $lb] = self::srgbToLab($normalized);
        $best = self::PALETTE[0];
        $bestDistance = PHP_FLOAT_MAX;
        foreach (self::PALETTE as $candidate) {
            [$cr, $cg, $cb] = self::srgbToLab($candidate);
            $distance = (($lr - $cr) ** 2) + (($lg - $cg) ** 2) + (($lb - $cb) ** 2);
            if ($distance < $bestDistance) {
                $bestDistance = $distance;
                $best = $candidate;
            }
        }
        return $best;
    }

    #[Override]
    public function readOne(): array
    {
        if ($this->id === null) {
            throw new ImproperActionException('No id was set!');
        }
        return $this->fetchRow($this->id);
    }

    #[Override]
    public function readAll(?QueryParamsInterface $queryParams = null): array
    {
        $queryParams ??= $this->getQueryParams();
        $sql = sprintf(
            'SELECT entity.id, entity.title, entity.color, entity.ordering, entity.state,
                entity.team, entity.is_private, entity.userid, entity.visibility,
                teams.name AS team_name, 1 AS is_current_team%s
                FROM %s AS entity
                INNER JOIN teams ON teams.id = entity.team
                WHERE entity.team = :team AND (entity.visibility = 0 OR entity.userid = :userid)',
            $this->runningSelect(),
            $this->table,
        );
        $sql .= $queryParams->getStatesSql('entity');
        $sql .= sprintf(
            ' ORDER BY %sLOWER(entity.title) ASC, entity.id ASC',
            $this->isRunningStatus() ? 'is_running DESC, ' : '',
        );
        if ($queryParams->getLimit() > 0) {
            $sql .= sprintf(' LIMIT %d OFFSET %d', $queryParams->getLimit(), $queryParams->getOffset());
        }
        $req = $this->Db->prepare($sql);
        $req->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
        $req->bindValue(':userid', $this->userId(), PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    #[Override]
    public function readAllIgnoreState(): array
    {
        $sql = sprintf(
            'SELECT entity.id, entity.title, entity.color, entity.ordering, entity.state,
                entity.team, entity.is_private, entity.userid, entity.visibility,
                teams.name AS team_name, 1 AS is_current_team%s
                FROM %s AS entity
                INNER JOIN teams ON teams.id = entity.team
                WHERE entity.team = :team AND (entity.visibility = 0 OR entity.userid = :userid)
                ORDER BY %sLOWER(entity.title) ASC, entity.id ASC',
            $this->runningSelect(),
            $this->table,
            $this->isRunningStatus() ? 'is_running DESC, ' : '',
        );
        $req = $this->Db->prepare($sql);
        $req->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
        $req->bindValue(':userid', $this->userId(), PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        if (array_key_exists('is_private', $reqBody)) {
            throw new ImproperActionException('Use visibility for Lab Notebook classification scope.');
        }
        $title = trim((string) ($reqBody['name'] ?? $reqBody['title'] ?? ''));
        if ($title === '') {
            throw new ImproperActionException('A classification name is required.');
        }
        $color = isset($reqBody['color']) ? (string) $reqBody['color'] : null;
        $requested = (string) ($reqBody['visibility'] ?? '');
        $admin = $this->isAdmin();
        $visibility = $admin && $requested === 'private' ? 1 : 0;
        if (!$admin) {
            // Ordinary active members may only create their own Private labels.
            $visibility = 1;
        }
        return $this->createScoped($title, $color, $visibility);
    }

    #[Override]
    public function create(string $title = '', ?string $color = null): int
    {
        $title = trim(Filter::title($title));
        if ($title === '') {
            throw new ImproperActionException('A classification name is required.');
        }
        return $this->createScoped($title, $color, $this->isAdmin() ? 0 : 1);
    }

    public function isAdminUser(): bool
    {
        return $this->isAdmin();
    }

    public function canEditRow(array $row): bool
    {
        $admin = $this->isAdmin();
        $isOwner = (int) ($row['userid'] ?? 0) === $this->userId();
        $isLegacy = ($row['userid'] ?? null) === null;
        $isPrivate = $this->currentVisibility($row) === 1;
        if ((bool) ($row['is_running'] ?? false)) {
            return $admin;
        }
        return $isLegacy ? $admin : ($isOwner && ($admin || $isPrivate));
    }

    public function canDeleteRow(array $row): bool
    {
        return !(bool) ($row['is_running'] ?? false) && $this->canEditRow($row);
    }

    public function canPublishRow(array $row): bool
    {
        return $this->isAdmin()
            && (int) ($row['userid'] ?? 0) === $this->userId()
            && $this->currentVisibility($row) === 1;
    }

    /** Prepared rows for the inline Lab Notebook manager. */
    public function readManagerRows(): array
    {
        $rows = $this->readAll($this->getQueryParams(new \Symfony\Component\HttpFoundation\InputBag(array('limit' => 9999))));
        foreach ($rows as &$row) {
            $row['is_running'] = (int) ($row['is_running'] ?? 0);
            $row['is_legacy'] = ($row['userid'] ?? null) === null;
            $row['can_edit'] = $this->canEditRow($row);
            $row['can_delete'] = $this->canDeleteRow($row);
            $row['can_publish'] = $this->canPublishRow($row);
        }
        unset($row);
        usort($rows, static function (array $a, array $b): int {
            $scope = (int) $a['visibility'] <=> (int) $b['visibility'];
            if ($scope !== 0) {
                return $scope;
            }
            $running = (int) $b['is_running'] <=> (int) $a['is_running'];
            if ($running !== 0) {
                return $running;
            }
            return strcasecmp((string) $a['title'], (string) $b['title']) ?: ((int) $a['id'] <=> (int) $b['id']);
        });
        return $rows;
    }

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $row = $this->readOne();
        $admin = $this->isAdmin();
        $isOwner = (int) ($row['userid'] ?? 0) === $this->userId();
        $isLegacy = ($row['userid'] ?? null) === null;
        $isRunning = (bool) ($row['is_running'] ?? false);
        $isPrivate = $this->currentVisibility($row) === 1;
        $allowed = $isLegacy ? $admin : ($isOwner && ($admin || $isPrivate));
        if ($isRunning) {
            $allowed = $admin;
        }
        if (!$allowed) {
            throw new ForbiddenException('You cannot edit this classification.');
        }
        if (array_key_exists('is_private', $params)) {
            throw new ImproperActionException('Lab/shared classifications cannot be converted to Private. Use visibility publish only.');
        }
        $title = isset($params['title']) ? trim(Filter::title((string) $params['title'])) : (string) $row['title'];
        if ($title === '') {
            throw new ImproperActionException('A classification name is required.');
        }
        if ($isRunning && $title !== $row['title']) {
            throw new ForbiddenException('Running is a protected system status and cannot be renamed.');
        }
        $visibility = $this->currentVisibility($row);
        if (array_key_exists('visibility', $params)) {
            $requested = (string) $params['visibility'];
            if ($requested === 'lab' || $requested === '0') {
                if ($visibility === 1 && $admin && $isOwner) {
                    $visibility = 0; // one-way publish by the creator/Admin
                } elseif ($visibility === 0) {
                    $visibility = 0;
                } else {
                    throw new ForbiddenException('Only the creator/Admin can publish a Private classification.');
                }
            } elseif ($requested === 'private' || $requested === '1') {
                // An existing Private definition may be edited/kept Private.
                // Only the Lab -> Private transition is prohibited.
                if ($visibility !== 1) {
                    throw new ForbiddenException('Lab/shared classifications cannot be converted to Private.');
                }
            }
        }
        if ($isRunning && $visibility !== 0) {
            throw new ForbiddenException('Running must remain a Lab/shared status.');
        }
        $color = self::assertPaletteColor(isset($params['color']) ? (string) $params['color'] : (string) $row['color']);
        if ($title !== $row['title'] || $visibility !== $this->currentVisibility($row)) {
            $this->assertUnique($title, $visibility, $visibility === 1 ? (int) $row['userid'] : $this->userId(), (int) $row['id']);
        }
        $sql = sprintf('UPDATE %s SET title = :title, color = :color, visibility = :visibility WHERE id = :id AND team = :team', $this->table);
        $req = $this->Db->prepare($sql);
        $req->bindValue(':title', $title);
        $req->bindValue(':color', $color);
        $req->bindValue(':visibility', $visibility, PDO::PARAM_INT);
        $req->bindValue(':id', (int) $row['id'], PDO::PARAM_INT);
        $req->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
        $this->Db->execute($req);
        return $this->readOne();
    }

    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        $row = $this->readOne();
        if ((bool) ($row['is_running'] ?? false)) {
            throw new ForbiddenException('Running is a protected system status and cannot be deleted.');
        }
        $admin = $this->isAdmin();
        $isOwner = (int) ($row['userid'] ?? 0) === $this->userId();
        $isLegacy = ($row['userid'] ?? null) === null;
        $isPrivate = $this->currentVisibility($row) === 1;
        if (!($isLegacy ? $admin : ($isOwner && ($admin || $isPrivate)))) {
            throw new ForbiddenException('You cannot delete this classification.');
        }
        $this->Db->beginTransaction();
        try {
            $lock = $this->Db->prepare(sprintf('SELECT id FROM %s WHERE id = :id AND team = :team FOR UPDATE', $this->table));
            $lock->bindValue(':id', (int) $row['id'], PDO::PARAM_INT);
            $lock->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
            $this->Db->execute($lock);
            if ($lock->fetchColumn() === false) {
                throw new ResourceNotFoundException();
            }
            $column = $this->table === 'experiments_status' ? 'status' : 'category';
            foreach (array('experiments', 'experiments_templates') as $entityTable) {
                $clear = $this->Db->prepare(sprintf('UPDATE %s SET %s = NULL WHERE %s = :id', $entityTable, $column, $column));
                $clear->bindValue(':id', (int) $row['id'], PDO::PARAM_INT);
                $this->Db->execute($clear);
            }
            $delete = $this->Db->prepare(sprintf('UPDATE %s SET state = :state WHERE id = :id AND team = :team', $this->table));
            $delete->bindValue(':state', State::Deleted->value, PDO::PARAM_INT);
            $delete->bindValue(':id', (int) $row['id'], PDO::PARAM_INT);
            $delete->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
            $this->Db->execute($delete);
            $this->Db->commit();
        } catch (Throwable $e) {
            $this->Db->rollBack();
            throw $e;
        }
        return true;
    }

    /** Active definition that the current user may newly assign. */
    public function assertAssignable(?int $id, ?int $currentId = null, bool $lock = false): void
    {
        if ($id === null || $id === 0 || $id === -1) {
            return;
        }
        $sql = sprintf('SELECT id, state, userid, visibility FROM %s WHERE id = :id AND team = :team', $this->table);
        if ($lock) {
            $sql .= ' FOR UPDATE';
        }
        $req = $this->Db->prepare($sql);
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $req->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
        $this->Db->execute($req);
        $row = $req->fetch();
        if ($row === false || (int) $row['state'] !== State::Normal->value) {
            throw new ImproperActionException('The selected classification is not available.');
        }
        if ($this->currentVisibility($row) === 1 && (int) ($row['userid'] ?? 0) !== $this->userId()) {
            throw new ForbiddenException('This Private classification cannot be assigned.');
        }
        // An unchanged current value is fine only after confirming the row is
        // still normal/eligible; it must not resurrect a deleted reference.
        if ($id === $currentId) {
            return;
        }
    }

    #[Override]
    public function getIdempotentIdFromTitle(string $title, ?string $color = null): int
    {
        $title = trim(Filter::title($title));
        $sql = sprintf('SELECT id FROM %s WHERE team = :team AND visibility = 0
            AND LOWER(TRIM(title)) = :title AND state <> :deleted LIMIT 1', $this->table);
        $req = $this->Db->prepare($sql);
        $req->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
        $req->bindValue(':title', mb_strtolower($title));
        $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        $this->Db->execute($req);
        $id = $req->fetchColumn();
        if ($id !== false) {
            return (int) $id;
        }
        return $this->create($title, $color);
    }

    protected function isRunningStatus(): bool
    {
        return $this->table === 'experiments_status';
    }

    protected function createScoped(string $title, ?string $color, int $visibility): int
    {
        $title = trim(Filter::title($title));
        if ($title === '') {
            throw new ImproperActionException('A classification name is required.');
        }
        $color = $color === null ? self::DEFAULT_COLOR : self::assertPaletteColor($color);
        $owner = $this->userId();
        $this->assertUnique($title, $visibility, $owner);
        return $this->insertSystem($title, $color, $owner, $visibility, false);
    }

    protected function insertSystem(string $title, string $color, ?int $owner, int $visibility, bool $isRunning): int
    {
        $sql = sprintf(
            'INSERT INTO %s (title, color, team, userid, visibility%s)
            VALUES (:title, :color, :team, :userid, :visibility%s)',
            $this->table,
            $this->isRunningStatus() ? ', is_running' : '',
            $this->isRunningStatus() ? ', :is_running' : '',
        );
        $req = $this->Db->prepare($sql);
        $req->bindValue(':title', $title);
        $req->bindValue(':color', self::assertPaletteColor($color));
        $req->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
        if ($owner === null) {
            $req->bindValue(':userid', null, PDO::PARAM_NULL);
        } else {
            $req->bindValue(':userid', $owner, PDO::PARAM_INT);
        }
        $req->bindValue(':visibility', $visibility, PDO::PARAM_INT);
        if ($this->isRunningStatus()) {
            $req->bindValue(':is_running', $isRunning ? 1 : 0, PDO::PARAM_INT);
        }
        $this->Db->execute($req);
        return $this->Db->lastInsertId();
    }

    protected function assertUnique(string $title, int $visibility, int $owner, ?int $excludeId = null): void
    {
        $sql = sprintf(
            'SELECT id FROM %s WHERE team = :team AND visibility = :visibility
            AND LOWER(TRIM(title)) = :title AND state <> :deleted',
            $this->table
        );
        if ($visibility === 1) {
            $sql .= ' AND userid = :userid';
        }
        if ($excludeId !== null) {
            $sql .= ' AND id <> :exclude_id';
        }
        $req = $this->Db->prepare($sql);
        $req->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
        $req->bindValue(':visibility', $visibility, PDO::PARAM_INT);
        $req->bindValue(':title', mb_strtolower($title));
        $req->bindValue(':deleted', State::Deleted->value, PDO::PARAM_INT);
        if ($visibility === 1) {
            $req->bindValue(':userid', $owner, PDO::PARAM_INT);
        }
        if ($excludeId !== null) {
            $req->bindValue(':exclude_id', $excludeId, PDO::PARAM_INT);
        }
        $this->Db->execute($req);
        if ($req->fetchColumn() !== false) {
            throw new ImproperActionException('A classification with this name already exists in this scope.');
        }
    }

    /** @return array{0: float, 1: float, 2: float} CIE L*a*b* (D65) */
    private static function srgbToLab(string $hex): array
    {
        $channels = array();
        foreach (array(0, 2, 4) as $offset) {
            $value = hexdec(substr($hex, $offset, 2)) / 255;
            $channels[] = $value > 0.04045
                ? (($value + 0.055) / 1.055) ** 2.4
                : $value / 12.92;
        }
        [$r, $g, $b] = $channels;
        $x = (($r * 0.4124564) + ($g * 0.3575761) + ($b * 0.1804375)) / 0.95047;
        $y = ($r * 0.2126729) + ($g * 0.7151522) + ($b * 0.0721750);
        $z = (($r * 0.0193339) + ($g * 0.1191920) + ($b * 0.9503041)) / 1.08883;
        $f = static fn(float $value): float => $value > 0.008856
            ? $value ** (1 / 3)
            : (7.787 * $value) + (16 / 116);
        $fx = $f($x);
        $fy = $f($y);
        $fz = $f($z);
        return array((116 * $fy) - 16, 500 * ($fx - $fy), 200 * ($fy - $fz));
    }

    private function teamId(): int
    {
        return (int) ($this->Teams->id ?? $this->Teams->Users->getTeam());
    }

    private function userId(): int
    {
        return $this->Teams->Users->getUserid();
    }

    private function isAdmin(): bool
    {
        return $this->Teams->Users->isSysadmin()
            || (new TeamsHelper($this->teamId()))->isAdminInTeam($this->userId());
    }

    private function currentVisibility(array $row): int
    {
        return (int) ($row['visibility'] ?? 0);
    }

    private function runningSelect(): string
    {
        return $this->isRunningStatus() ? ', is_running' : ', 0 AS is_running';
    }

    private function fetchRow(int $id): array
    {
        $sql = sprintf('SELECT entity.id, entity.title, entity.color, entity.ordering, entity.state,
                entity.team, entity.is_private, entity.userid, entity.visibility,
                teams.name AS team_name, 1 AS is_current_team%s
            FROM %s AS entity
            INNER JOIN teams ON teams.id = entity.team
            WHERE entity.id = :id AND entity.team = :team', $this->runningSelect(), $this->table);
        $req = $this->Db->prepare($sql);
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $req->bindValue(':team', $this->teamId(), PDO::PARAM_INT);
        $this->Db->execute($req);
        $row = $req->fetch();
        if ($row === false) {
            throw new ResourceNotFoundException();
        }
        // Another user's Private definition is never exposed through this path.
        if ($this->currentVisibility($row) === 1 && (int) ($row['userid'] ?? 0) !== $this->userId()) {
            throw new ResourceNotFoundException();
        }
        return $row;
    }
}
