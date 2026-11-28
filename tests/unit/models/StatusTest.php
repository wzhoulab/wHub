<?php

declare(strict_types=1);
/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2012 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

namespace Elabftw\Models;

use Elabftw\Enums\Action;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Models\Users\Users;
use Elabftw\Traits\TestsUtilsTrait;

use function bin2hex;
use function mb_substr;
use function random_bytes;
use function array_unique;

class StatusTest extends \PHPUnit\Framework\TestCase
{
    use TestsUtilsTrait;

    private ExperimentsStatus $Status;

    protected function setUp(): void
    {
        $this->Status = new ExperimentsStatus(new Teams(new Users(1, 1), 1), 1);
    }

    public function testCreate(): void
    {
        $title = 'New status ' . bin2hex(random_bytes(4));
        $color = '#429eb4';
        $new = $this->Status->postAction(Action::Create, array('name' => $title, 'color' => $color));
        $this->assertIsInt($new);
        $this->Status->setId($new);
        $status = $this->Status->readOne();
        $this->assertIsArray($status);
        $this->assertSame($title, $status['title']);
        $this->assertSame(mb_substr($color, 1), $status['color']);
    }

    public function testGetApiPath(): void
    {
        $this->assertIsString($this->Status->getApiPath());
    }

    public function testUpdate(): void
    {
        $id = $this->Status->postAction(Action::Create, array('title' => 'Yop ' . bin2hex(random_bytes(4)), 'color' => '#429eb4'));
        $Status = new ExperimentsStatus(new Teams(new Users(1, 1), 1), $id);
        $updated = 'Updated ' . bin2hex(random_bytes(4));
        $status = $Status->patch(Action::Update, array('title' => $updated, 'color' => '#383838'));
        $this->assertEquals($updated, $status['title']);
        $this->assertEquals('383838', $status['color']);
    }

    public function testDestroy(): void
    {
        $suffix = bin2hex(random_bytes(4));
        $first = $this->Status->postAction(Action::Create, array('title' => 'Destroy test status ' . $suffix, 'color' => '#429eb4'));
        $second = $this->Status->postAction(Action::Create, array('title' => 'Destroy test status 2 ' . $suffix, 'color' => '#429eb4'));
        $this->assertTrue((new ExperimentsStatus(new Teams(new Users(1, 1), 1), $first))->destroy());
        $this->assertTrue((new ExperimentsStatus(new Teams(new Users(1, 1), 1), $second))->destroy());
    }

    public function testOrdinaryMemberCreatesPrivateAndAdminCreatesLab(): void
    {
        $ordinary = new ExperimentsStatus(new Teams(new Users(2, 1), 1));
        $ordinaryId = $ordinary->postAction(Action::Create, array('name' => 'Ordinary private status probe ' . bin2hex(random_bytes(4)), 'color' => '#376ba8', 'visibility' => 'lab'));
        $ordinary->setId($ordinaryId);
        $ordinaryRow = $ordinary->readOne();
        $this->assertSame(2, (int) $ordinaryRow['userid']);
        $this->assertSame(1, (int) $ordinaryRow['visibility']);

        $adminId = $this->Status->postAction(Action::Create, array('name' => 'Admin lab status probe ' . bin2hex(random_bytes(4)), 'color' => '#376ba8'));
        $this->Status->setId($adminId);
        $adminRow = $this->Status->readOne();
        $this->assertSame(0, (int) $adminRow['visibility']);
    }

    public function testPrivateCanBeRenamedWithoutVisibilityChange(): void
    {
        $ordinary = new ExperimentsStatus(new Teams(new Users(2, 1), 1));
        $id = $ordinary->postAction(Action::Create, array(
            'name' => 'Private rename probe ' . bin2hex(random_bytes(6)),
            'color' => '#376ba8',
            'visibility' => 'private',
        ));
        $ordinary->setId($id);
        $updated = $ordinary->patch(Action::Update, array(
            'title' => 'Private renamed ' . bin2hex(random_bytes(4)),
            'visibility' => 'private',
        ));
        $this->assertSame(1, (int) $updated['visibility']);
        $this->expectException(ForbiddenException::class);
        $ordinary->patch(Action::Update, array('visibility' => 'lab'));
    }

    public function testPaletteDefaultsAndRejectsArbitraryColors(): void
    {
        $this->assertCount(40, LabNotebookClassification::PALETTE);
        $this->assertSame(array_unique(LabNotebookClassification::PALETTE), LabNotebookClassification::PALETTE);

        $id = $this->Status->postAction(Action::Create, array('name' => 'Palette default probe ' . bin2hex(random_bytes(4))));
        $this->Status->setId($id);
        $this->assertContains($this->Status->readOne()['color'], LabNotebookClassification::PALETTE);

        $this->expectException(ImproperActionException::class);
        $this->Status->postAction(Action::Create, array(
            'name' => 'Outside palette probe ' . bin2hex(random_bytes(4)),
            'color' => '#abcdef',
        ));
    }

    public function testRunningIsProtected(): void
    {
        $running = new ExperimentsStatus(new Teams(new Users(1, 1), 1), 1);
        $this->assertSame(1, (int) $running->readOne()['is_running']);
        $this->expectException(\Elabftw\Exceptions\ForbiddenException::class);
        $running->destroy();
    }

    public function testCannotReadStatusFromAnotherTeamThroughCurrentTeam(): void
    {
        $id = $this->Status->postAction(Action::Create, array('title' => 'Yop ' . bin2hex(random_bytes(4)), 'color' => '#429eb4'));
        $otherStatus = new ExperimentsStatus(new Teams($this->getRandomUserInTeam(2), 2), $id);
        $this->expectException(ResourceNotFoundException::class);
        $otherStatus->readOne();
    }

    public function testCannotReadOtherTeam(): void
    {
        $this->expectException(ImproperActionException::class);

        $otherTeam = new Teams($this->getRandomUserInTeam(2), 1);
        $otherTeam->readOne();
    }

    public function testUpdateNonAccessibleStatusThroughCurrentTeam(): void
    {
        $id = $this->Status->postAction(Action::Create, array('title' => 'Yop ' . bin2hex(random_bytes(4)), 'color' => '#429eb4'));
        $otherStatus = new ExperimentsStatus(new Teams($this->getRandomUserInTeam(2), 2), $id);
        $this->expectException(ResourceNotFoundException::class);
        $otherStatus->patch(Action::Update, array('title' => 'Coucou'));
    }
}
