<?php

declare(strict_types=1);

namespace Elabftw\Controllers;

use Elabftw\Models\AbstractEntity;
use ReflectionMethod;

class ReadOnlySpreadsheetTest extends \PHPUnit\Framework\TestCase
{
    public function testTrailingNullRowAndTypedCellsArePreserved(): void
    {
        $controller = new ReadOnlySpreadsheetTestController();
        $entity = $this->createMock(AbstractEntity::class);
        $entity->entityData = array('metadata' => json_encode(array(
            'wzhoulab_working_spreadsheet' => array(
                array(
                    'name' => 'Types',
                    'data' => array(
                        array(false, true, 0, '0094', '', '=1+1'),
                        array(null),
                    ),
                ),
            ),
        )));
        $controller->setEntity($entity);

        $result = $controller->parse();

        $this->assertSame('ready', $result['state']);
        $rows = $result['sheets'][0]['rows'];
        $this->assertCount(2, $rows);
        $this->assertSame(array(
            array('text' => 'FALSE', 'kind' => 'boolean'),
            array('text' => 'TRUE', 'kind' => 'boolean'),
            array('text' => '0', 'kind' => 'value'),
            array('text' => '0094', 'kind' => 'value'),
            array('text' => '', 'kind' => 'value'),
            array('text' => '=1+1', 'kind' => 'formula'),
        ), $rows[0]);
        $this->assertSame(array(array('text' => '∅', 'kind' => 'null')), $rows[1]);
    }
}

final class ReadOnlySpreadsheetTestController extends AbstractEntityController
{
    public function __construct()
    {
    }

    public function setEntity(AbstractEntity $entity): void
    {
        $this->Entity = $entity;
    }

    public function parse(): array
    {
        $method = new ReflectionMethod(AbstractEntityController::class, 'getReadOnlySpreadsheet');
        return $method->invoke($this);
    }

    protected function getPageTitle(): string
    {
        return 'Read-only spreadsheet test';
    }
}
