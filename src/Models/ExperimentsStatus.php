<?php

/**
 * Lab Notebook Experiment Statuses, including the canonical Running identity.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Override;

final class ExperimentsStatus extends LabNotebookClassification
{
    protected string $table = 'experiments_status';

    #[Override]
    public function createDefault(): bool
    {
        // New teams receive the same stable Running identity as migrated teams.
        $this->insertSystem(_('Running'), '#' . self::DEFAULT_BLUE, null, 0, true);
        $this->insertSystem(_('Success'), '#' . self::DEFAULT_GREEN, null, 0, false);
        $this->insertSystem(_('Need to be redone'), '#' . self::DEFAULT_GRAY, null, 0, false);
        $this->insertSystem(_('Fail'), '#' . self::DEFAULT_RED, null, 0, false);
        return true;
    }
}
