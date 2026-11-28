<?php

/**
 * Lab Notebook Experiment Statuses, including the canonical Running identity.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Override;

use function _;

final class ExperimentsStatus extends LabNotebookClassification
{
    protected string $table = 'experiments_status';

    #[Override]
    public function createDefault(): bool
    {
        // New teams receive the same stable Running identity as migrated teams.
        $this->insertSystem(_('Running'), self::nearestPaletteColor('29aeb9'), null, 0, true);
        $this->insertSystem(_('Success'), self::nearestPaletteColor('54aa08'), null, 0, false);
        $this->insertSystem(_('Need to be redone'), self::nearestPaletteColor('c0c0c0'), null, 0, false);
        $this->insertSystem(_('Fail'), self::nearestPaletteColor('c24f3d'), null, 0, false);
        return true;
    }
}
