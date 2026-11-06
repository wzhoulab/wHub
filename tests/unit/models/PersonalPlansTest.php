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

use function date;
use function sprintf;
use function strlen;

final class PersonalPlansTest extends \PHPUnit\Framework\TestCase
{
    use TestsUtilsTrait;

    private Db $Db;

    private PersonalPlans $PersonalPlans;

    protected function setUp(): void
    {
        $this->Db = Db::getConnection();
        $this->Db->beginTransaction();
        $this->PersonalPlans = new PersonalPlans(new Users(1, 1));
    }

    protected function tearDown(): void
    {
        $this->Db->rollBack();
    }

    public function testCreateWithoutTimes(): void
    {
        $id = $this->PersonalPlans->postAction(Action::Create, array(
            'title' => 'Untimed plan',
            'date' => date('Y-m-d'),
        ));
        $this->assertIsInt($id);
        $this->PersonalPlans->setId($id);
        $plan = $this->PersonalPlans->readOne();
        $this->assertNull($plan['start_time']);
        $this->assertNull($plan['end_time']);
    }

    public function testCreateStartOnlyPlanKeepsNullEnd(): void
    {
        $id = $this->PersonalPlans->postAction(Action::Create, array(
            'title' => 'Start-only plan',
            'date' => date('Y-m-d'),
            'start_time' => '18:00',
        ));
        $this->PersonalPlans->setId($id);
        $plan = $this->PersonalPlans->readOne();
        $this->assertSame('18:00:00', $plan['start_time']);
        $this->assertNull($plan['end_time']);
    }

    public function testCreateAcceptsValidOptionalTimes(): void
    {
        foreach (array('00:00', '09:05', '23:59', '18:00:30', '23:59:59') as $time) {
            $id = $this->PersonalPlans->postAction(Action::Create, array(
                'title' => 'Valid time plan',
                'date' => date('Y-m-d'),
                'start_time' => $time,
            ));
            $this->assertIsInt($id);
            $this->PersonalPlans->setId($id);
            $this->assertSame(strlen($time) === 5 ? $time . ':00' : $time, $this->PersonalPlans->readOne()['start_time']);
        }
    }

    public function testCreateRejectsInvalidOptionalTimes(): void
    {
        foreach (array('25:00', '24:00', '12:60', '9:05', '12:00:60', 'noon', '18:00:00:00') as $time) {
            try {
                $this->PersonalPlans->postAction(Action::Create, array(
                    'title' => 'Invalid time plan',
                    'date' => date('Y-m-d'),
                    'start_time' => $time,
                ));
                $this->fail(sprintf('Invalid time "%s" was accepted.', $time));
            } catch (ImproperActionException) {
                // expected
            }
        }
    }

    public function testCreateRejectsEndWithoutStart(): void
    {
        $this->expectException(ImproperActionException::class);
        $this->PersonalPlans->postAction(Action::Create, array(
            'title' => 'End without start',
            'date' => date('Y-m-d'),
            'end_time' => '10:00',
        ));
    }

    public function testCreateRejectsEndBeforeStart(): void
    {
        $this->expectException(ImproperActionException::class);
        $this->PersonalPlans->postAction(Action::Create, array(
            'title' => 'Inverted range',
            'date' => date('Y-m-d'),
            'start_time' => '10:00',
            'end_time' => '09:00',
        ));
    }

    public function testPatchRejectsInvalidOptionalTime(): void
    {
        $id = $this->PersonalPlans->postAction(Action::Create, array(
            'title' => 'Patch target',
            'date' => date('Y-m-d'),
            'start_time' => '10:00',
        ));
        $this->PersonalPlans->setId($id);
        $this->expectException(ImproperActionException::class);
        $this->PersonalPlans->patch(Action::Update, array('start_time' => '25:00'));
    }
}
