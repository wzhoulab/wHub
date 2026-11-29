<?php

/**
 * Append-only Stage 5A public resource history.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Elabftw\Db;
use Elabftw\Elabftw\Tools;
use PDO;

use function json_encode;

final class ResourceHistory
{
    public function __construct(
        private int $team,
        private int $actor,
        private ?string $operationId = null,
    ) {}

    public function record(
        string $entityType,
        int $entityId,
        string $action,
        ?array $before,
        ?array $after,
    ): void {
        $sql = 'INSERT INTO resource_history
            (team, operation_id, entity_type, entity_id, action, actor, before_state, after_state)
            VALUES (:team, :operation_id, :entity_type, :entity_id, :action, :actor, :before_state, :after_state)';
        $req = Db::getConnection()->prepare($sql);
        $req->bindValue(':team', $this->team, PDO::PARAM_INT);
        $req->bindValue(':operation_id', $this->operationId ?? Tools::getUuidv4());
        $req->bindValue(':entity_type', $entityType);
        $req->bindValue(':entity_id', $entityId, PDO::PARAM_INT);
        $req->bindValue(':action', $action);
        $req->bindValue(':actor', $this->actor, PDO::PARAM_INT);
        $req->bindValue(':before_state', $before === null ? null : json_encode($before, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
        $req->bindValue(':after_state', $after === null ? null : json_encode($after, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
        Db::getConnection()->execute($req);
    }
}
