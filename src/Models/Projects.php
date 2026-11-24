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
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Interfaces\QueryParamsInterface;
use Elabftw\Models\Users\Users;
use Elabftw\Services\TeamsHelper;
use Elabftw\Traits\SetIdTrait;
use Override;
use PDO;
use Throwable;

use function array_key_exists;
use function array_map;
use function implode;
use function in_array;
use function mb_substr;
use function sprintf;
use function trim;
use function array_column;
use function array_flip;
use function array_intersect_key;
use function array_keys;
use function is_array;
use function is_string;
use function json_decode;
use function strtolower;

/**
 * Projects are collaborator-readable groupings for Experiments. The creator is
 * the Project Owner; membership never changes Experiment ownership or write.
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
        $sql = 'INSERT INTO projects (userid, creator_userid, name, description, state)
            VALUES (:userid, :creator_userid, :name, :description, :state)';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $req->bindParam(':creator_userid', $userid, PDO::PARAM_INT);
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
        $scope = $queryParams?->getQuery()->getString('scope') ?? 'my';
        $userid = $this->Users->getUserid();
        $membership = $scope === 'shared' ? 'pm.userid = :userid' : 'p.userid = :userid';
        return $this->selectAll($membership, (int) ($archived ? State::Archived->value : State::Normal->value), $userid, true);
    }

    /** Active and archived accessible projects for filters. */
    public function readAllStates(): array
    {
        $this->Users->isSelfOrExplode();
        $userid = $this->Users->getUserid();
        return $this->selectAll('(p.userid = :userid OR pm.userid = :userid)', null, $userid, false);
    }

    #[Override]
    public function readOne(): array
    {
        $this->Users->isSelfOrExplode();
        if ($this->id === null) {
            throw new ResourceNotFoundException();
        }
        $userid = $this->Users->getUserid();
        $isAdmin = $this->Users->isAdmin ? 1 : 0;
        $team = $this->Users->getTeam();
        $sql = 'SELECT p.id, p.userid, p.creator_userid, p.name, p.description, p.state, p.created_at, p.modified_at,
                CONCAT(owner.firstname, " ", owner.lastname) AS owner_name,
                CONCAT(creator.firstname, " ", creator.lastname) AS creator_name,
                owner_team.teams_id AS owner_team,
                pm.include_all,
                EXISTS(SELECT 1 FROM project_favorites AS pf2
                    WHERE pf2.project_id = p.id AND pf2.userid = :userid) AS is_favorite,
                (SELECT COUNT(*) FROM experiments AS project_experiment_count
                    WHERE project_experiment_count.project_id = p.id) AS experiment_count,
                CASE
                    WHEN p.userid = :userid THEN "owner"
                    WHEN pm.userid = :userid THEN "collaborator"
                    WHEN :is_admin = 1 AND owner_team.teams_id IS NOT NULL THEN "admin"
                    ELSE "none"
                END AS role,
                CASE
                    WHEN p.userid = :userid OR (:is_admin = 1 AND owner_team.teams_id IS NOT NULL) THEN 1
                    ELSE 0
                END AS can_manage
            FROM projects AS p
            INNER JOIN users AS owner ON (owner.userid = p.userid)
            LEFT JOIN users AS creator ON (creator.userid = p.creator_userid)
            LEFT JOIN users2teams AS owner_team ON (owner_team.users_id = p.userid AND owner_team.teams_id = :team)
            LEFT JOIN project_members AS pm ON (pm.project_id = p.id AND pm.userid = :userid)
            WHERE p.id = :id
                AND (p.userid = :userid OR pm.userid = :userid OR (:is_admin = 1 AND owner_team.teams_id IS NOT NULL))';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':id', $this->id, PDO::PARAM_INT);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $req->bindParam(':is_admin', $isAdmin, PDO::PARAM_INT);
        $req->bindParam(':team', $team, PDO::PARAM_INT);
        $this->Db->execute($req);
        $project = $req->fetch();
        if ($project === false) {
            throw new ResourceNotFoundException();
        }
        $project['can_manage'] = (int) $project['can_manage'] === 1;
        return $project;
    }

    /**
     * Replace members atomically. Each member entry is {userid, include_all}.
     * Only Project Owner or a legitimate same-team Admin may call this.
     */
    public function replaceMembers(array $members): array
    {
        $project = $this->readOne();
        if (!$project['can_manage']) {
            throw new ImproperActionException('Only the Project Owner or an Admin can manage members.');
        }
        if ((int) $project['state'] !== State::Normal->value) {
            throw new ImproperActionException('Restore the archived Project before changing its members.');
        }
        $ownerId = (int) $project['userid'];
        $normalized = array();
        foreach ($members as $member) {
            $memberId = (int) ($member['userid'] ?? 0);
            if ($memberId <= 0 || $memberId === $ownerId) {
                continue;
            }
            $normalized[$memberId] = (int) (bool) ($member['include_all'] ?? false);
        }
        if ($normalized !== array()) {
            $ids = implode(',', array_map('intval', array_keys($normalized)));
            $sql = 'SELECT users_id AS userid FROM users2teams WHERE teams_id = :team AND users_id IN (' . $ids . ')';
            $req = $this->Db->prepare($sql);
            $req->bindParam(':team', $project['owner_team'], PDO::PARAM_INT);
            $this->Db->execute($req);
            $allowed = array_map('intval', array_column($req->fetchAll(), 'userid'));
            $normalized = array_intersect_key($normalized, array_flip($allowed));
        }
        $projectId = (int) $project['id'];
        $ownsTransaction = !$this->Db->inTransaction();
        if ($ownsTransaction) {
            $this->Db->beginTransaction();
        }
        try {
            if ($normalized === array()) {
                $req = $this->Db->prepare('DELETE FROM project_members WHERE project_id = :project_id');
                $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
                $this->Db->execute($req);
            } else {
                $ids = implode(',', array_map('intval', array_keys($normalized)));
                $req = $this->Db->prepare('DELETE FROM project_members WHERE project_id = :project_id AND userid NOT IN (' . $ids . ')');
                $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
                $this->Db->execute($req);
                $req = $this->Db->prepare('INSERT INTO project_members (project_id, userid, include_all, created_by)
                    VALUES (:project_id, :userid, :include_all, :created_by)
                    ON DUPLICATE KEY UPDATE include_all = VALUES(include_all), created_by = VALUES(created_by)');
                foreach ($normalized as $memberId => $includeAll) {
                    $req->bindValue(':project_id', $projectId, PDO::PARAM_INT);
                    $req->bindValue(':userid', $memberId, PDO::PARAM_INT);
                    $req->bindValue(':include_all', $includeAll, PDO::PARAM_INT);
                    $req->bindValue(':created_by', $this->Users->getUserid(), PDO::PARAM_INT);
                    $this->Db->execute($req);
                }
            }
            $this->Db->commit();
        } catch (Throwable $e) {
            $this->Db->rollBack();
            throw $e;
        }
        return $this->readMembers();
    }

    public function readMembers(): array
    {
        $project = $this->readOne();
        $sql = 'SELECT pm.userid, pm.include_all, pm.created_at,
                CONCAT(u.firstname, " ", u.lastname) AS fullname
            FROM project_members AS pm
            INNER JOIN users AS u ON (u.userid = pm.userid)
            WHERE pm.project_id = :project_id
            ORDER BY u.lastname, u.firstname';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':project_id', $project['id'], PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    /** Current user leaves a Project; the Project Owner cannot leave. */
    public function leave(): bool
    {
        $project = $this->readOne();
        if ((int) $project['userid'] === $this->Users->getUserid()) {
            throw new ImproperActionException('The Project Owner cannot leave the Project.');
        }
        $sql = 'DELETE FROM project_members WHERE project_id = :project_id AND userid = :userid';
        $req = $this->Db->prepare($sql);
        $projectId = (int) $project['id'];
        $userId = $this->Users->getUserid();
        $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
        $req->bindParam(':userid', $userId, PDO::PARAM_INT);
        $this->Db->execute($req);
        return true;
    }

    /** Total associated Experiments, independent of current filters/ACL display. */
    public function countExperiments(): int
    {
        $req = $this->Db->prepare('SELECT COUNT(*) FROM experiments WHERE project_id = :project_id');
        $req->bindValue(':project_id', (int) ($this->id ?? 0), PDO::PARAM_INT);
        $this->Db->execute($req);
        return (int) $req->fetchColumn();
    }

    public function hasMembers(int $projectId): bool
    {
        $sql = 'SELECT 1 FROM project_members WHERE project_id = :project_id LIMIT 1';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
        $this->Db->execute($req);
        return (bool) $req->fetchColumn();
    }

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $this->Users->isSelfOrExplode();
        $project = $this->readOne();
        $requestedAction = strtolower((string) ($params['action'] ?? ''));
        if ($requestedAction === 'favorite') {
            return $this->toggleFavorite();
        }
        if ($requestedAction === 'transferowner') {
            $newOwnerId = (int) ($params['userid'] ?? 0);
            if ($newOwnerId <= 0) {
                throw new ImproperActionException('A valid new Project owner is required.');
            }
            return $this->transferOwnership($newOwnerId);
        }
        if ($requestedAction === 'leave') {
            $this->leave();
            return array('left' => true);
        }
        if (!$project['can_manage']) {
            throw new ImproperActionException('Only the Project Owner or an Admin can modify this project.');
        }
        if (array_key_exists('members', $params)) {
            $members = is_string($params['members'])
                ? json_decode($params['members'], true, 4, JSON_THROW_ON_ERROR)
                : $params['members'];
            if (!is_array($members)) {
                throw new ImproperActionException('Invalid project members.');
            }
            return $this->replaceMembers($members);
        }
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
        $projectId = (int) $project['id'];
        $sql = 'UPDATE projects SET ' . implode(', ', $sets) . ' WHERE id = :id';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':id', $projectId, PDO::PARAM_INT);
        foreach ($bindings as $key => $value) {
            $req->bindValue(':' . $key, $value);
        }
        $this->Db->execute($req);
        return $this->readOne();
    }

    /** Current Owner may voluntarily transfer an Active Project; Admins retain administrative transfer. */
    public function canTransferOwnership(): bool
    {
        $project = $this->readOne();
        if ((int) $project['state'] !== State::Normal->value) {
            return false;
        }
        return (int) $project['userid'] === $this->Users->getUserid()
            || $this->isAdminOfProjectTeam($project);
    }

    /** Project Delete is strictly Admin/Sysadmin, never bare ownership/can_manage. */
    public function canDelete(): bool
    {
        $project = $this->readOne();
        return $this->isAdminOfProjectTeam($project);
    }

    private function isAdminOfProjectTeam(array $project): bool
    {
        if ($this->Users->isSysadmin()) {
            return true;
        }
        $teamId = (int) ($project['owner_team'] ?? 0);
        return $teamId > 0 && (new TeamsHelper($teamId))->isAdminInTeam($this->Users->getUserid());
    }

    /** Per-user Project bookmark toggling; readOne enforces Project access. */
    public function toggleFavorite(): array
    {
        $project = $this->readOne();
        $projectId = (int) $project['id'];
        $userId = $this->Users->getUserid();
        $exists = $this->Db->prepare('SELECT 1 FROM project_favorites WHERE userid = :userid AND project_id = :project_id');
        $exists->bindValue(':userid', $userId, PDO::PARAM_INT);
        $exists->bindValue(':project_id', $projectId, PDO::PARAM_INT);
        $this->Db->execute($exists);
        $isFavorite = $exists->fetchColumn() !== false;
        if ($isFavorite) {
            $req = $this->Db->prepare('DELETE FROM project_favorites WHERE userid = :userid AND project_id = :project_id');
        } else {
            $req = $this->Db->prepare('INSERT INTO project_favorites (userid, project_id) VALUES (:userid, :project_id)');
        }
        $req->bindValue(':userid', $userId, PDO::PARAM_INT);
        $req->bindValue(':project_id', $projectId, PDO::PARAM_INT);
        $this->Db->execute($req);
        return array('is_favorite' => !$isFavorite);
    }

    /** Authorized favorites only; readOne per ID prevents revoked access leakage. */
    public function readFavorites(): array
    {
        $req = $this->Db->prepare('SELECT project_id FROM project_favorites WHERE userid = :userid ORDER BY created_at DESC, project_id DESC');
        $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
        $this->Db->execute($req);
        $projects = array();
        foreach ($req->fetchAll() as $row) {
            try {
                $projects[] = (new self($this->Users, (int) $row['project_id']))->readOne();
            } catch (ResourceNotFoundException) {
                // A revoked/inaccessible favorite stays hidden.
            }
        }
        return $projects;
    }

    /**
     * Transfer only the Project Current Owner. Experiments and their owners are
     * untouched. Reset Include All, remove target membership, keep former Owner
     * as a normal collaborator, and record the transfer atomically.
     */
    public function transferOwnership(int $newOwnerId): array
    {
        $project = $this->readOne();
        if (!$this->canTransferOwnership()) {
            throw new ImproperActionException('Only the Current Owner or an administrator of the Project team can transfer ownership.');
        }
        if ((int) $project['state'] !== State::Normal->value) {
            throw new ImproperActionException('Restore the archived Project before transferring ownership.');
        }
        $previousOwnerId = (int) $project['userid'];
        if ($newOwnerId === $previousOwnerId) {
            throw new ImproperActionException('The selected user already owns this Project.');
        }
        $teamId = (int) $project['owner_team'];
        if (!(new TeamsHelper($teamId))->isActiveUserInTeam($newOwnerId)) {
            throw new ImproperActionException('The selected user is not an active member of this Project team.');
        }
        $projectId = (int) $project['id'];
        $actorId = $this->Users->getUserid();
        $this->Db->beginTransaction();
        try {
            $req = $this->Db->prepare('SELECT userid FROM projects WHERE id = :id FOR UPDATE');
            $req->bindParam(':id', $projectId, PDO::PARAM_INT);
            $this->Db->execute($req);
            if ((int) $req->fetchColumn() !== $previousOwnerId) {
                throw new ImproperActionException('The Project owner changed during this transfer.');
            }
            $req = $this->Db->prepare('DELETE FROM project_members WHERE project_id = :project_id AND userid = :userid');
            $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
            $req->bindParam(':userid', $newOwnerId, PDO::PARAM_INT);
            $this->Db->execute($req);
            $req = $this->Db->prepare('INSERT INTO project_members (project_id, userid, include_all, created_by)
                VALUES (:project_id, :userid, 0, :created_by)
                ON DUPLICATE KEY UPDATE include_all = 0, created_by = VALUES(created_by)');
            $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
            $req->bindParam(':userid', $previousOwnerId, PDO::PARAM_INT);
            $req->bindParam(':created_by', $actorId, PDO::PARAM_INT);
            $this->Db->execute($req);
            $req = $this->Db->prepare('UPDATE project_members SET include_all = 0 WHERE project_id = :project_id');
            $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
            $this->Db->execute($req);
            $req = $this->Db->prepare('UPDATE projects SET userid = :userid WHERE id = :id');
            $req->bindParam(':userid', $newOwnerId, PDO::PARAM_INT);
            $req->bindParam(':id', $projectId, PDO::PARAM_INT);
            $this->Db->execute($req);
            $req = $this->Db->prepare('INSERT INTO project_ownership_transfers (project_id, previous_userid, new_userid, actor_userid)
                VALUES (:project_id, :previous_userid, :new_userid, :actor_userid)');
            $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
            $req->bindParam(':previous_userid', $previousOwnerId, PDO::PARAM_INT);
            $req->bindParam(':new_userid', $newOwnerId, PDO::PARAM_INT);
            $req->bindParam(':actor_userid', $actorId, PDO::PARAM_INT);
            $this->Db->execute($req);
            $this->Db->commit();
        } catch (Throwable $e) {
            $this->Db->rollBack();
            throw $e;
        }
        return $this->readOne();
    }

    /** Owner-only check retained for private Project identity redaction. */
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

    /** Accessible Project for filters/assignment, without making ownership true. */
    public function isAccessible(int $projectId): bool
    {
        if ($projectId <= 0) {
            return false;
        }
        try {
            $project = new self($this->Users, $projectId)->readOne();
        } catch (ResourceNotFoundException) {
            return false;
        }
        return in_array($project['role'], array('owner', 'collaborator', 'admin'), true);
    }

    /** Ensure the current user may use this Project for an Experiment. */
    public function assertAssignable(int $projectId): array
    {
        if ($projectId <= 0) {
            throw new ImproperActionException('Invalid project.');
        }
        $project = new self($this->Users, $projectId)->readOne();
        if ((int) $project['state'] !== State::Normal->value) {
            throw new ImproperActionException('Archived projects cannot receive new experiments.');
        }
        if (!in_array($project['role'], array('owner', 'collaborator', 'admin'), true)) {
            throw new ImproperActionException('This project is not accessible.');
        }
        return $project;
    }

    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        $project = $this->readOne();
        if (!$this->isAdminOfProjectTeam($project)) {
            throw new ForbiddenException('Only a Sysadmin or an Admin of the Project team can delete a Project.');
        }
        $projectId = (int) $project['id'];
        $ownsTransaction = !$this->Db->inTransaction();
        if ($ownsTransaction) {
            $this->Db->beginTransaction();
        }
        try {
            // Lock the Project row so concurrent FK associations wait. Then
            // detach Experiments (never delete or mutate them) and remove the
            // Project in one transaction.
            $lock = $this->Db->prepare('SELECT id FROM projects WHERE id = :id FOR UPDATE');
            $lock->bindValue(':id', $projectId, PDO::PARAM_INT);
            $this->Db->execute($lock);
            if ($lock->fetchColumn() === false) {
                throw new ResourceNotFoundException();
            }
            $detach = $this->Db->prepare('UPDATE experiments SET project_id = NULL, project_shared = 0 WHERE project_id = :project_id');
            $detach->bindValue(':project_id', $projectId, PDO::PARAM_INT);
            $this->Db->execute($detach);
            $req = $this->Db->prepare('DELETE FROM projects WHERE id = :id');
            $req->bindValue(':id', $projectId, PDO::PARAM_INT);
            $this->Db->execute($req);
            if ($ownsTransaction) {
                $this->Db->commit();
            }
        } catch (Throwable $e) {
            if ($ownsTransaction) {
                $this->Db->rollBack();
            }
            throw $e;
        }
        return true;
    }

    private function selectAll(string $membership, ?int $state, int $userid, bool $scoped): array
    {
        $sql = 'SELECT p.id, p.userid, p.creator_userid, p.name, p.description, p.state, p.created_at, p.modified_at,
                CONCAT(owner.firstname, " ", owner.lastname) AS owner_name,
                CONCAT(creator.firstname, " ", creator.lastname) AS creator_name,
                pm.include_all,
                EXISTS(SELECT 1 FROM project_favorites AS pf2
                    WHERE pf2.project_id = p.id AND pf2.userid = :userid) AS is_favorite,
                (SELECT COUNT(*) FROM experiments AS project_experiment_count
                    WHERE project_experiment_count.project_id = p.id) AS experiment_count,
                CASE WHEN p.userid = :userid THEN "owner" ELSE "collaborator" END AS role
            FROM projects AS p
            INNER JOIN users AS owner ON (owner.userid = p.userid)
            LEFT JOIN users AS creator ON (creator.userid = p.creator_userid)
            LEFT JOIN project_members AS pm ON (pm.project_id = p.id AND pm.userid = :userid)
            WHERE ' . $membership;
        if ($state !== null) {
            $sql .= ' AND p.state = :state';
        }
        $sql .= ' ORDER BY p.created_at DESC, p.id DESC';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        if ($state !== null) {
            $req->bindValue(':state', $state, PDO::PARAM_INT);
        }
        $this->Db->execute($req);
        return $req->fetchAll();
    }
}
