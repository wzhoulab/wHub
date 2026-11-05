<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2024 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Models\Links;

use Elabftw\Enums\EntityType;
use Elabftw\Models\Experiments;
use Elabftw\Models\UserActivity;
use Override;

/**
 * All about Experiments Links in Items
 */
final class Items2ExperimentsLinks extends AbstractExperimentsLinks
{
    #[Override]
    protected function getTable(): string
    {
        return 'items2experiments';
    }

    #[Override]
    protected function getOtherImportTypeTable(): string
    {
        return 'items2items';
    }

    /**
     * The reverse UI links an experiment to a resource. It counts as a genuine
     * "recently used resource" event only when the experiment belongs to the
     * user performing the action.
     */
    #[Override]
    protected function recordActivity(): void
    {
        $experiment = new Experiments($this->Entity->Users, (int) $this->id);
        if ((int) ($experiment->entityData['userid'] ?? 0) !== $this->Entity->Users->getUserid()) {
            return;
        }
        (new UserActivity($this->Entity->Users))->record(EntityType::Items, (int) $this->Entity->id);
    }
}
