<?php

declare(strict_types=1);

/**
 * @author Nicolas CARPi / Deltablot
 * @copyright 2012 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

namespace Elabftw\Models;

use Elabftw\Enums\Action;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Models\Users\Users;
use Elabftw\Traits\TestsUtilsTrait;
use PDO;

use function bin2hex;
use function random_bytes;

class AbstractCategoryTest extends \PHPUnit\Framework\TestCase
{
    use TestsUtilsTrait;

    private ExperimentsStatus $Category;

    protected function setUp(): void
    {
        $this->Category = new ExperimentsStatus(new Teams(new Users(1, 1), 1));
    }

    public function testGetIdempotentIdFromTitleCreatesCategory(): void
    {
        $title = 'Idempotent category ' . bin2hex(random_bytes(8));

        $id = $this->Category->getIdempotentIdFromTitle($title, '#429eb4');

        $this->assertIsInt($id);

        $Category = new ExperimentsStatus(new Teams(new Users(1, 1), 1), $id);
        $category = $Category->readOne();

        $this->assertEquals($title, $category['title']);
        $this->assertEquals('429eb4', $category['color']);
    }

    public function testGetIdempotentIdFromTitleReturnsExistingCategory(): void
    {
        $title = 'Existing idempotent category ' . bin2hex(random_bytes(8));

        $firstId = $this->Category->getIdempotentIdFromTitle($title, '#429eb4');
        $secondId = $this->Category->getIdempotentIdFromTitle($title, '#383838');

        $this->assertSame($firstId, $secondId);

        $Category = new ExperimentsStatus(new Teams(new Users(1, 1), 1), $firstId);
        $category = $Category->readOne();

        $this->assertEquals($title, $category['title']);
        $this->assertEquals('429eb4', $category['color']);
    }

    public function testOrdinaryMemberAlwaysCreatesPrivateCategory(): void
    {
        $user = $this->getUserInTeam(1);
        $Teams = new Teams($user, 1);
        $Category = new ExperimentsCategories($Teams);

        $id = $Category->postAction(Action::Create, array(
            'name' => 'Private category probe ' . bin2hex(random_bytes(6)),
            'color' => '#429eb4',
            'visibility' => 'lab',
        ));
        $Category->setId($id);
        $created = $Category->readOne();
        $this->assertSame(1, (int) $created['visibility']);
        $this->assertSame((int) $user->getUserid(), (int) $created['userid']);
    }

    public function testLegacyIsPrivateFlagCannotConvertVisibility(): void
    {
        $user = $this->getUserInTeam(1);
        $Teams = new Teams($user, 1);
        $Category = new ExperimentsCategories($Teams);
        $id = $Category->postAction(Action::Create, array('name' => 'Private flag probe ' . bin2hex(random_bytes(6)), 'color' => '#429eb4'));
        $Category->setId($id);

        $this->expectException(ImproperActionException::class);
        $Category->patch(Action::Update, array('is_private' => 0));
    }

    public function testAdminCannotEditAnotherCreatorsLabCategory(): void
    {
        $Db = \Elabftw\Elabftw\Db::getConnection();
        $title = 'Other creator lab probe ' . bin2hex(random_bytes(6));
        $req = $Db->prepare('INSERT INTO experiments_categories (team, userid, visibility, title, color, state) VALUES (1, 2, 0, :title, :color, 1)');
        $req->bindValue(':title', $title);
        $req->bindValue(':color', '429eb4');
        $Db->execute($req);
        $otherId = (int) $Db->lastInsertId();
        try {
            $adminCategory = new ExperimentsCategories(new Teams(new Users(1, 1), 1), $otherId);
            $this->expectException(ForbiddenException::class);
            $adminCategory->patch(Action::Update, array('title' => 'Changed by admin'));
        } finally {
            $cleanup = $Db->prepare('UPDATE experiments_categories SET state = 3 WHERE id = :id');
            $cleanup->bindValue(':id', $otherId, PDO::PARAM_INT);
            $Db->execute($cleanup);
        }
    }
}
