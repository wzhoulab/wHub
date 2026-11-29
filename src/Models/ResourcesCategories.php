<?php

/**
 * Categories for items (aka resources).
 * Stage 5A tab-scoped categories are managed by ResourceCategories.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Enums\Action;
use Elabftw\Exceptions\ImproperActionException;
use Override;
use PDO;

final class ResourcesCategories extends AbstractStatus
{
    protected string $table = 'items_categories';

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $this->assertLegacyCategory();
        return parent::patch($action, $params);
    }

    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        $this->assertLegacyCategory();
        return parent::destroy($recursive);
    }

    #[Override]
    protected function getUsersCanwriteName(): string
    {
        return 'resources_categories';
    }

    private function assertLegacyCategory(): void
    {
        if ($this->id === null) {
            return;
        }
        $req = $this->Db->prepare('SELECT resource_tab_id FROM items_categories WHERE id = :id');
        $req->bindValue(':id', $this->id, PDO::PARAM_INT);
        $this->Db->execute($req);
        $tab = $req->fetchColumn();
        if ($tab !== false && $tab !== null) {
            throw new ImproperActionException('This Category belongs to a Resource Tab. Use the Resources workspace.');
        }
    }
}
