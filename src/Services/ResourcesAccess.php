<?php

/**
 * Stage 5A shared Resources access rules.
 */

declare(strict_types=1);

namespace Elabftw\Services;

use Elabftw\Elabftw\Db;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Models\Users\Users;
use PDO;

final class ResourcesAccess
{
    public function __construct(private Users $Users, private int $team) {}

    public function isActiveMember(): bool
    {
        if ($this->Users->isSysadmin()) {
            return true;
        }
        $sql = 'SELECT 1 FROM users2teams WHERE users_id = :userid AND teams_id = :team AND is_archived = 0';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        return $req->fetchColumn() !== false;
    }

    public function isAdmin(): bool
    {
        if ($this->Users->isSysadmin()) {
            return true;
        }
        if (!$this->isActiveMember()) {
            return false;
        }
        $sql = 'SELECT is_admin, is_owner FROM users2teams WHERE users_id = :userid AND teams_id = :team AND is_archived = 0';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        $row = $req->fetch();
        return $row !== false && ((int) $row['is_admin'] === 1 || (int) $row['is_owner'] === 1);
    }

    public function isEditor(): bool
    {
        if ($this->isAdmin()) {
            return true;
        }
        if (!$this->isActiveMember()) {
            return false;
        }
        $sql = 'SELECT resources_editor FROM users2teams WHERE users_id = :userid AND teams_id = :team AND is_archived = 0';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        Db::getConnection()->execute($req);
        return (int) $req->fetchColumn() === 1;
    }

    public function assertReader(): void
    {
        if (!$this->isActiveMember()) {
            throw new ForbiddenException('You are not an active member of this team.');
        }
    }

    public function assertEditor(): void
    {
        if (!$this->isEditor()) {
            throw new ForbiddenException('Resources Editor or Admin permission is required.');
        }
    }

    public function assertAdmin(): void
    {
        if (!$this->isAdmin()) {
            throw new ForbiddenException('Team Admin permission is required.');
        }
    }

    public function getTeam(): int
    {
        return $this->team;
    }

    public function getUserId(): int
    {
        return $this->Users->getUserid();
    }
}
