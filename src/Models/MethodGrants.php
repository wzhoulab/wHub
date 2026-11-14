<?php

/**
 * Stage 4I Method-scoped collaborator grants.
 *
 * This is deliberately separate from entity-wide canwrite: an Edit template
 * grant only allows the procedure body, and Update SOP is its child.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Enums\Action;
use Elabftw\Enums\BasePermissions;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Interfaces\QueryParamsInterface;
use Elabftw\Services\TeamsHelper;
use Override;
use PDO;
use Throwable;

use function array_keys;
use function is_array;
use function is_string;
use function json_decode;
use function json_encode;
use function sprintf;

final class MethodGrants extends AbstractRest
{
    public function __construct(public Templates $Template)
    {
        parent::__construct();
    }

    public function isManager(): bool
    {
        $userid = $this->Template->Users->getUserid();
        if ((int) ($this->Template->entityData['userid'] ?? 0) === $userid) {
            return true;
        }
        return $this->Template->Users->isAdmin
            && (new TeamsHelper((int) $this->Template->entityData['team']))->isAdminInTeam($userid);
    }

    public function forUser(int $userid): array
    {
        $sql = 'SELECT can_edit_body, can_update_sop FROM experiments_templates_grants
            WHERE template_id = :template_id AND userid = :userid';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':template_id', $this->Template->id, PDO::PARAM_INT);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $this->Db->execute($req);
        $grant = $req->fetch();
        if ($grant === false) {
            return array('can_edit_body' => false, 'can_update_sop' => false);
        }
        return array(
            'can_edit_body' => (int) $grant['can_edit_body'] === 1,
            'can_update_sop' => (int) $grant['can_update_sop'] === 1,
        );
    }

    public function canEditBody(): bool
    {
        return $this->isManager() || $this->forUser($this->Template->Users->getUserid())['can_edit_body'];
    }

    public function canUpdateSop(): bool
    {
        return $this->isManager() || $this->forUser($this->Template->Users->getUserid())['can_update_sop'];
    }

    #[Override]
    public function readAll(?QueryParamsInterface $queryParams = null): array
    {
        if (!$this->isManager() && !$this->forUser($this->Template->Users->getUserid())['can_edit_body']) {
            throw new ForbiddenException('Method collaborator list is not available.');
        }
        $sql = 'SELECT g.userid, g.can_edit_body, g.can_update_sop,
                CONCAT(u.firstname, " ", u.lastname) AS fullname, u.email
            FROM experiments_templates_grants AS g
            INNER JOIN users AS u ON (u.userid = g.userid)
            WHERE g.template_id = :template_id
            ORDER BY u.firstname, u.lastname';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':template_id', $this->Template->id, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        $this->replace($this->membersFromBody($reqBody));
        return 1;
    }

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $this->replace($this->membersFromBody($params));
        return $this->readAll();
    }

    public function replace(array $members): void
    {
        $this->requireManager();
        $ownerId = (int) $this->Template->entityData['userid'];
        $teamId = (int) $this->Template->entityData['team'];
        $normalized = array();
        foreach ($members as $member) {
            if (!is_array($member)) {
                throw new ImproperActionException('Invalid Method grants.');
            }
            $userid = (int) ($member['userid'] ?? 0);
            $edit = (int) ($member['can_edit_body'] ?? 0) === 1;
            $sop = (int) ($member['can_update_sop'] ?? 0) === 1;
            if ($userid <= 0 || $userid === $ownerId) {
                continue;
            }
            // Update SOP alone is not a valid state.
            if ($sop && !$edit) {
                throw new ImproperActionException('Update SOP requires Edit template permission.');
            }
            if (!$edit && !$sop) {
                continue;
            }
            if (!$this->isActiveTeamMember($userid, $teamId)) {
                throw new ImproperActionException('Only active members of this team can receive Method grants.');
            }
            $normalized[$userid] = array('userid' => $userid, 'can_edit_body' => 1, 'can_update_sop' => $sop ? 1 : 0);
        }

        $this->Db->beginTransaction();
        try {
            $del = $this->Db->prepare('DELETE FROM experiments_templates_grants WHERE template_id = :template_id');
            $del->bindParam(':template_id', $this->Template->id, PDO::PARAM_INT);
            $this->Db->execute($del);
            $insert = $this->Db->prepare('INSERT INTO experiments_templates_grants(template_id, userid, can_edit_body, can_update_sop)
                VALUES(:template_id, :userid, :can_edit_body, :can_update_sop)');
            foreach ($normalized as $member) {
                $insert->bindParam(':template_id', $this->Template->id, PDO::PARAM_INT);
                $insert->bindParam(':userid', $member['userid'], PDO::PARAM_INT);
                $insert->bindParam(':can_edit_body', $member['can_edit_body'], PDO::PARAM_INT);
                $insert->bindParam(':can_update_sop', $member['can_update_sop'], PDO::PARAM_INT);
                $this->Db->execute($insert);
            }
            // Personal Methods have no team-wide READ. A collaborator must be
            // added to the source Method's explicit READ users or they cannot
            // open the Overview/editor despite holding a valid grant.
            if ((int) $this->Template->entityData['canread_base'] === BasePermissions::User->value) {
                $read = $this->Template->entityData['canread'] ?? '{}';
                $permissions = is_string($read) ? json_decode($read, true) : array();
                if (!is_array($permissions)) {
                    $permissions = array();
                }
                $permissions['teams'] = is_array($permissions['teams'] ?? null) ? $permissions['teams'] : array();
                $permissions['teamgroups'] = is_array($permissions['teamgroups'] ?? null) ? $permissions['teamgroups'] : array();
                $permissions['users'] = array_keys($normalized);
                $updateRead = $this->Db->prepare('UPDATE experiments_templates SET canread = :canread WHERE id = :id');
                $updateRead->bindValue(':canread', json_encode($permissions));
                $updateRead->bindParam(':id', $this->Template->id, PDO::PARAM_INT);
                $this->Db->execute($updateRead);
            }
            $this->Db->commit();
        } catch (Throwable $e) {
            $this->Db->rollBack();
            throw $e;
        }
    }

    #[Override]
    public function getApiPath(): string
    {
        return sprintf('%s%d/grants/', $this->Template->getApiPath(), $this->Template->id ?? 0);
    }

    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        throw new ForbiddenException();
    }

    private function requireManager(): void
    {
        if (!$this->isManager()) {
            throw new ForbiddenException('Only the Method Owner or an Admin can manage collaborators.');
        }
    }

    private function membersFromBody(array $body): array
    {
        $members = $body['members'] ?? array();
        if (is_string($members)) {
            $members = json_decode($members, true, 4, JSON_THROW_ON_ERROR);
        }
        if (!is_array($members)) {
            throw new ImproperActionException('Invalid Method grants.');
        }
        return $members;
    }

    private function isActiveTeamMember(int $userid, int $teamId): bool
    {
        $sql = 'SELECT 1 FROM users2teams WHERE users_id = :userid AND teams_id = :team AND is_archived = 0';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $req->bindParam(':team', $teamId, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchColumn() !== false;
    }
}
