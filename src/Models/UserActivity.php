<?php

/**
 * Per-user recent activity.
 *
 * Stage 3C stores the latest effective activity time for one user and one
 * entity (experiment or resource). It is intentionally not a general audit
 * trail: only the current value is kept, and repeated activity refreshes the
 * timestamp instead of appending a row.
 *
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2026 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Elabftw\Db;
use Elabftw\Enums\EntityType;
use Elabftw\Models\Users\Users;
use PDO;

final class UserActivity
{
    private Db $Db;

    public function __construct(private readonly Users $Users)
    {
        $this->Db = Db::getConnection();
    }

    /**
     * Refresh the latest activity time of one entity for the current user.
     *
     * The first genuine event creates the row; later events only move the
     * timestamp forward, so a single entity never appears twice.
     */
    public function record(EntityType $entityType, int $entityId): void
    {
        // Only genuine signed-in web activity is recorded. Synthetic seeding
        // (db:populate) and background CLI commands must not fabricate history.
        if ($entityId < 1 || PHP_SAPI === 'cli') {
            return;
        }
        $sql = 'INSERT INTO users_activity (userid, entity_type, entity_id, last_activity_at)
            VALUES (:userid, :entity_type, :entity_id, CURRENT_TIMESTAMP(6))
            ON DUPLICATE KEY UPDATE last_activity_at = CURRENT_TIMESTAMP(6)';
        $req = $this->Db->prepare($sql);
        $req->bindValue(':userid', $this->Users->getUserid(), PDO::PARAM_INT);
        $req->bindValue(':entity_type', $entityType->value);
        $req->bindValue(':entity_id', $entityId, PDO::PARAM_INT);
        $this->Db->execute($req);
    }
}
