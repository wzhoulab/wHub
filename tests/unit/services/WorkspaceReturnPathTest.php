<?php

declare(strict_types=1);

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2026 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

namespace Elabftw\Services;

final class WorkspaceReturnPathTest extends \PHPUnit\Framework\TestCase
{
    public function testDefault(): void
    {
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize(null));
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize(''));
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize('   '));
    }

    public function testWorkspaceQueryIsPreserved(): void
    {
        $this->assertSame(
            'experiments.php?q=ATOX1&scope=shared&status=2&page=2',
            WorkspaceReturnPath::sanitize('experiments.php?q=ATOX1&scope=shared&status=2&page=2'),
        );
    }

    public function testProjectQueryIsPreserved(): void
    {
        $this->assertSame(
            'experiments.php?mode=project&id=12&q=ROS&category=4&page=3',
            WorkspaceReturnPath::sanitize('experiments.php?mode=project&id=12&q=ROS&category=4&page=3'),
        );
    }

    public function testProjectsListFallbackAndQuery(): void
    {
        $this->assertSame(
            'experiments.php?mode=projects',
            WorkspaceReturnPath::sanitize(null, 'experiments.php?mode=projects'),
        );
        $this->assertSame(
            'experiments.php?mode=projects&scope=shared&archived=1',
            WorkspaceReturnPath::sanitize('experiments.php?mode=projects&scope=shared&archived=1'),
        );
    }

    public function testExternalTargetsAreRejected(): void
    {
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize('https://evil.example/experiments.php'));
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize('//evil.example/experiments.php'));
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize('/experiments.php?q=x'));
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize('database.php?q=x'));
    }

    public function testUnsupportedModesAndUnknownParamsAreRejected(): void
    {
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize('experiments.php?mode=view&id=1'));
        $this->assertSame('experiments.php', WorkspaceReturnPath::sanitize('experiments.php?mode=project'));
        $this->assertSame(
            'experiments.php?q=kept&page=2',
            WorkspaceReturnPath::sanitize('experiments.php?q=kept&page=2&return=https%3A%2F%2Fevil.example%2F&limit=999'),
        );
    }

    public function testInvalidFallbackIsNotTrusted(): void
    {
        $this->assertSame(
            'experiments.php',
            WorkspaceReturnPath::sanitize(null, 'https://evil.example'),
        );
    }
}
