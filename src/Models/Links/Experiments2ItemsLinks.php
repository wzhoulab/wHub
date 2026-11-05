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
use Elabftw\Models\UserActivity;
use Override;

/**
 * All about Items Links in Experiments
 */
final class Experiments2ItemsLinks extends AbstractItemsLinks
{
    #[Override]
    protected function getTable(): string
    {
        return 'experiments2items';
    }

    #[Override]
    protected function getOtherImportTypeTable(): string
    {
        return 'experiments2experiments';
    }

    /**
     * A resource newly linked from one of the user's own experiments counts as
     * a genuine "recently used resource" event.
     */
    #[Override]
    protected function recordActivity(): void
    {
        if ((int) ($this->Entity->entityData['userid'] ?? 0) !== $this->Entity->Users->getUserid()) {
            return;
        }
        (new UserActivity($this->Entity->Users))->record(EntityType::Items, (int) $this->id);
    }
}
