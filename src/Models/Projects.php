<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2025 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Enums\Action;
use Elabftw\Enums\State;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Interfaces\QueryParamsInterface;
use Elabftw\Models\Users\Users;
use Elabftw\Traits\SetIdTrait;
use Override;
use PDO;

use function mb_substr;
use function trim;
use function array_key_exists;
use function implode;
use function in_array;
use function sprintf;

/**
 * Personal Projects: an owner-scoped parent for Experiments.
 * There is deliberately no sharing, membership or hard deletion in Stage 3B.
 */
final class Projects extends AbstractRest
{
    use SetIdTrait;

    private const string API_PATH = 'api/v2/users/%d/projects/';

    public function __construct(private Users $Users, ?int $id = null)
    {
        parent::__construct();
        $this->setId($id);
    }

    #[Override]
    public function getApiPath(): string
    {
        return sprintf(self::API_PATH, $this->Users->getUserid());
    }

    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        $this->Users->isSelfOrExplode();
        if ($action !== Action::Create) {
            throw new ImproperActionException('Invalid action for projects.');
        }
        $name = trim((string) ($reqBody['name'] ?? ''));
        if ($name === '') {
            throw new ImproperActionException('A project name is required.');
        }
        $description = trim((string) ($reqBody['description'] ?? ''));
        $userid = $this->Users->getUserid();
        $sql = 'INSERT INTO projects (userid, name, description, state)
            VALUES (:userid, :name, :description, :state)';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $req->bindValue(':name', mb_substr($name, 0, 255));
        $req->bindValue(':description', $description === '' ? null : mb_substr($description, 0, 5000));
        $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $this->Db->lastInsertId();
    }

    #[Override]
    public function readAll(?QueryParamsInterface $queryParams = null): array
    {
        $this->Users->isSelfOrExplode();
        $archived = $queryParams?->getQuery()->getBoolean('archived');
        $userid = $this->Users->getUserid();
        $sql = 'SELECT id, userid, name, description, state, created_at, modified_at
            FROM projects
            WHERE userid = :userid AND state = :state
            ORDER BY created_at DESC, id DESC';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $req->bindValue(':state', $archived ? State::Archived->value : State::Normal->value, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    /** Active and archived projects, used only for owner-scoped filter menus. */
    public function readAllStates(): array
    {
        $this->Users->isSelfOrExplode();
        $userid = $this->Users->getUserid();
        $sql = 'SELECT id, userid, name, description, state, created_at, modified_at
            FROM projects
            WHERE userid = :userid
            ORDER BY state ASC, created_at DESC, id DESC';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    #[Override]
    public function readOne(): array
    {
        $this->Users->isSelfOrExplode();
        if ($this->id === null) {
            throw new ResourceNotFoundException();
        }
        $userid = $this->Users->getUserid();
        $sql = 'SELECT id, userid, name, description, state, created_at, modified_at
            FROM projects WHERE id = :id AND userid = :userid';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':id', $this->id, PDO::PARAM_INT);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $this->Db->execute($req);
        $project = $req->fetch();
        if ($project === false) {
            throw new ResourceNotFoundException();
        }
        return $project;
    }

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $this->Users->isSelfOrExplode();
        $project = $this->readOne();
        $sets = array();
        $bindings = array();
        if (array_key_exists('name', $params)) {
            $name = trim((string) $params['name']);
            if ($name === '') {
                throw new ImproperActionException('A project name is required.');
            }
            $sets[] = 'name = :name';
            $bindings['name'] = mb_substr($name, 0, 255);
        }
        if (array_key_exists('description', $params)) {
            $description = trim((string) $params['description']);
            $sets[] = 'description = :description';
            $bindings['description'] = $description === '' ? null : mb_substr($description, 0, 5000);
        }
        if (array_key_exists('state', $params)) {
            $state = State::tryFrom((int) $params['state']);
            if ($state === null || !in_array($state, array(State::Normal, State::Archived), true)) {
                throw new ImproperActionException('Invalid project state.');
            }
            $sets[] = 'state = :state';
            $bindings['state'] = $state->value;
        }
        if ($sets === array()) {
            throw new ImproperActionException('No project field to update.');
        }
        $userid = $this->Users->getUserid();
        $projectId = (int) $project['id'];
        $sql = 'UPDATE projects SET ' . implode(', ', $sets) . ' WHERE id = :id AND userid = :userid';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':id', $projectId, PDO::PARAM_INT);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        foreach ($bindings as $key => $value) {
            $req->bindValue(':' . $key, $value);
        }
        $this->Db->execute($req);
        return $this->readOne();
    }

    /** Owner-only check used by Experiment project filters. */
    public function isOwned(int $projectId): bool
    {
        $this->Users->isSelfOrExplode();
        $userid = $this->Users->getUserid();
        $sql = 'SELECT 1 FROM projects WHERE id = :id AND userid = :userid LIMIT 1';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':id', $projectId, PDO::PARAM_INT);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $this->Db->execute($req);
        return (bool) $req->fetchColumn();
    }

    /** Ensure a Project can be selected for a new/existing Experiment. */
    public function assertAssignable(int $projectId): array
    {
        if ($projectId <= 0) {
            throw new ImproperActionException('Invalid project.');
        }
        $project = new self($this->Users, $projectId)->readOne();
        if ((int) $project['state'] !== State::Normal->value) {
            throw new ImproperActionException('Archived projects cannot receive new experiments.');
        }
        return $project;
    }

    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        throw new ImproperActionException('Projects cannot be deleted. Archive them instead.');
    }
}
