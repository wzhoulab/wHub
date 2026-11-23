<?php

/**
 * Immutable per-SOP Template snapshots.
 *
 * A row is written only when a genuinely selected Current SOP is replaced by
 * a new upload. The snapshot is the Template body/content type at that
 * transition; the original upload keeps its own created_at timestamp.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Enums\AccessType;
use Elabftw\Enums\Action;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Interfaces\QueryParamsInterface;
use Override;
use PDO;

use function sprintf;

final class MethodSopHistory extends AbstractRest
{
    public function __construct(public Templates $Template)
    {
        parent::__construct();
    }

    /** @return array<int, array<string, mixed>> */
    public function readAll(?QueryParamsInterface $queryParams = null): array
    {
        $this->Template->canOrExplode(AccessType::Read);
        $sql = 'SELECT h.id, h.upload_id, h.body, h.content_type, h.frozen_at,
                u.real_name, u.long_name, u.storage, u.created_at AS upload_created_at
            FROM experiments_templates_sop_history AS h
            INNER JOIN uploads AS u ON (u.id = h.upload_id)
            WHERE h.template_id = :template_id AND u.state <> 3
            ORDER BY h.frozen_at DESC, h.id DESC';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':template_id', $this->Template->id, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    /**
     * Freeze the Template exactly as it is at the A -> B transition.
     * Must run inside the caller's transaction.
     */
    public function freeze(int $uploadId): void
    {
        $current = $this->Db->prepare('SELECT body, content_type FROM experiments_templates WHERE id = :id');
        $current->bindParam(':id', $this->Template->id, PDO::PARAM_INT);
        $this->Db->execute($current);
        $template = $current->fetch();
        if ($template === false) {
            return;
        }
        $sql = 'INSERT IGNORE INTO experiments_templates_sop_history(template_id, upload_id, body, content_type)
            VALUES(:template_id, :upload_id, :body, :content_type)';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':template_id', $this->Template->id, PDO::PARAM_INT);
        $req->bindParam(':upload_id', $uploadId, PDO::PARAM_INT);
        if ($template['body'] === null) {
            $req->bindValue(':body', null, PDO::PARAM_NULL);
        } else {
            $req->bindValue(':body', $template['body']);
        }
        $req->bindParam(':content_type', $template['content_type'], PDO::PARAM_INT);
        $this->Db->execute($req);
    }

    #[Override]
    public function getApiPath(): string
    {
        return sprintf('%s%d/sop-history/', $this->Template->getApiPath(), $this->Template->id ?? 0);
    }

    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        throw new ForbiddenException();
    }

    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        throw new ForbiddenException();
    }

    #[Override]
    public function patch(Action $action, array $params): array
    {
        throw new ForbiddenException();
    }
}
