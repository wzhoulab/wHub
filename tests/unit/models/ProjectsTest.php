<?php

declare(strict_types=1);

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2026 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

namespace Elabftw\Models;

use Elabftw\Elabftw\Db;
use Elabftw\Enums\Action;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Models\Users\Users;
use Elabftw\Models\Experiments;
use Elabftw\Traits\TestsUtilsTrait;
use PDO;

final class ProjectsTest extends \PHPUnit\Framework\TestCase
{
    use TestsUtilsTrait;

    private Db $Db;

    private Projects $Projects;

    protected function setUp(): void
    {
        $this->Db = Db::getConnection();
        $this->Db->beginTransaction();
        $this->Projects = new Projects(new Users(1, 1));
    }

    protected function tearDown(): void
    {
        $this->Db->rollBack();
    }


    public function testFavoriteToggleAndReadFavorites(): void
    {
        $id = $this->Projects->postAction(Action::Create, array('name' => 'Favorite test project'));
        $this->Projects->setId($id);
        $this->assertTrue($this->Projects->toggleFavorite()['is_favorite']);
        $this->assertTrue((bool) $this->Projects->readOne()['is_favorite']);
        $this->assertContains($id, array_column($this->Projects->readFavorites(), 'id'));
        $this->assertFalse($this->Projects->toggleFavorite()['is_favorite']);
        $this->assertNotContains($id, array_column($this->Projects->readFavorites(), 'id'));
    }

    public function testDeleteRequiresAdminAndDetachesExperiments(): void
    {
        $owner = new Users(2, 1);
        $ownerProjects = new Projects($owner);
        $id = $ownerProjects->postAction(Action::Create, array('name' => 'Delete nonempty test'));
        $ownerProjects->setId($id);
        $experiment = new Experiments($owner);
        $experimentId = $experiment->create(
            title: 'Preserved through Project delete',
            body: '<p>SCIENTIFIC-BODY</p>',
        );
        $experiment->setId($experimentId);
        $experiment->patch(Action::Update, array('project_id' => $id));
        $this->assertSame(1, $ownerProjects->countExperiments());
        $this->assertFalse($ownerProjects->canDelete());
        try {
            $ownerProjects->destroy();
            $this->fail('Ordinary Project Owner was allowed to delete.');
        } catch (ForbiddenException) {
            // expected
        }
        $adminProjects = new Projects(new Users(1, 1), $id);
        $this->assertTrue($adminProjects->canDelete());
        $this->assertTrue($adminProjects->destroy());
        $req = $this->Db->prepare('SELECT COUNT(*) FROM projects WHERE id = :id');
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $this->Db->execute($req);
        $this->assertSame(0, (int) $req->fetchColumn());
        $req = $this->Db->prepare('SELECT project_id, project_shared, body FROM experiments WHERE id = :id');
        $req->bindValue(':id', $experimentId, PDO::PARAM_INT);
        $this->Db->execute($req);
        $preserved = $req->fetch();
        $this->assertNull($preserved['project_id']);
        $this->assertSame(0, (int) $preserved['project_shared']);
        $this->assertSame('<p>SCIENTIFIC-BODY</p>', $preserved['body']);
    }

    public function testCurrentOwnerMayTransferAndFormerOwnerCannot(): void
    {
        $owner = new Users(2, 1);
        $ownerProjects = new Projects($owner);
        $id = $ownerProjects->postAction(Action::Create, array('name' => 'Owner transfer test'));
        $ownerProjects->setId($id);
        $this->assertTrue($ownerProjects->canTransferOwnership());
        // The test suite runs inside an outer transaction, so emulate the
        // owner transition and verify the former Owner's permission instead
        // of opening the nested transfer transaction.
        $req = $this->Db->prepare('UPDATE projects SET userid = 1 WHERE id = :id');
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $this->Db->execute($req);
        $req = $this->Db->prepare('INSERT INTO project_members (project_id, userid, include_all, created_by) VALUES (:id, 2, 0, 1)');
        $req->bindValue(':id', $id, PDO::PARAM_INT);
        $this->Db->execute($req);
        $formerOwnerProjects = new Projects(new Users(2, 1), $id);
        $this->assertFalse($formerOwnerProjects->canTransferOwnership());
        try {
            $formerOwnerProjects->transferOwnership(2);
            $this->fail('Former Project Owner was allowed to transfer again.');
        } catch (ImproperActionException) {
            // expected
        }
    }

    public function testTransferOwnershipRejectsArchivedTargetWithoutMutation(): void
    {
        $id = $this->Projects->postAction(Action::Create, array('name' => 'Transfer test project'));
        $this->Projects->setId($id);
        $targetUserid = 2;

        $req = $this->Db->prepare(
            'UPDATE users2teams SET is_archived = 1 WHERE users_id = :userid AND teams_id = 1',
        );
        $req->bindParam(':userid', $targetUserid, PDO::PARAM_INT);
        $this->Db->execute($req);

        try {
            $this->Projects->transferOwnership($targetUserid);
            $this->fail('Archived target was accepted for Project ownership transfer.');
        } catch (ImproperActionException) {
            // expected
        }

        $this->assertSame(1, (int) $this->Projects->readOne()['userid']);

        try {
            $this->Projects->transferOwnership(999999);
            $this->fail('Invalid recipient id was accepted for Project ownership transfer.');
        } catch (ImproperActionException) {
            // expected
        }
        $this->assertSame(1, (int) $this->Projects->readOne()['userid']);
    }
}
