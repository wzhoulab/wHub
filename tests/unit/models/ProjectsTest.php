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
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Models\Users\Users;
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
