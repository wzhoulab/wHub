<?php

/**
 * Stage 4I dedicated lab SOP upload/current-version operation.
 */

declare(strict_types=1);

namespace Elabftw\Models;

use Elabftw\Elabftw\CreateUploadFromUploadedFile;
use Elabftw\Enums\Action;
use Elabftw\Enums\State;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Interfaces\QueryParamsInterface;
use Override;
use PDO;
use Symfony\Component\HttpFoundation\File\UploadedFile;

use function pathinfo;
use function strtolower;
use function sprintf;

final class MethodSop extends AbstractRest
{
    public function __construct(public Templates $Template)
    {
        parent::__construct();
    }

    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        $this->requireSopEditor();
        $this->Template->assertContentUnlocked();
        $file = $reqBody['file'] ?? null;
        if (!$file instanceof UploadedFile) {
            throw new ImproperActionException('A PDF file is required.');
        }
        if (strtolower((string) pathinfo($file->getClientOriginalName(), PATHINFO_EXTENSION)) !== 'pdf'
            || $file->getMimeType() !== 'application/pdf') {
            throw new ImproperActionException('Only PDF files can be used as a Laboratory SOP.');
        }
        $currentUploadId = $this->currentUploadId();
        $id = null;
        $transactionOpen = false;
        try {
            $this->Template->bypassWritePermission = true;
            try {
                $Uploads = new Uploads($this->Template);
                $id = $Uploads->create(new CreateUploadFromUploadedFile($file));
            } finally {
                $this->Template->bypassWritePermission = false;
            }
            $this->Db->beginTransaction();
            $transactionOpen = true;
            // Freeze A at the exact successful A -> B transition, then point
            // the Method at B in the same transaction.
            if ($currentUploadId !== null) {
                (new MethodSopHistory($this->Template))->freeze($currentUploadId);
            }
            $this->setCurrent($id);
            $this->Db->commit();
            $transactionOpen = false;
        } catch (\Throwable $e) {
            if ($transactionOpen) {
                $this->Db->rollBack();
            }
            // The upload is created before the DB transaction (file storage is
            // not transactional). Remove it only if the failed replacement
            // did not leave it as the Current SOP.
            if ($id !== null && $this->currentUploadId() !== $id) {
                $this->Template->bypassWritePermission = true;
                try {
                    (new Uploads($this->Template, $id))->purgeOne();
                } catch (\Throwable) {
                    // Preserve the original replacement failure.
                } finally {
                    $this->Template->bypassWritePermission = false;
                }
            }
            throw $e;
        }
        return $id;
    }

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $this->requireSopEditor();
        $this->Template->assertContentUnlocked();
        $uploadId = (int) ($params['upload_id'] ?? 0);
        $this->assertPdfUpload($uploadId);
        // Explicit selection is only for the initial migration case. Once a
        // Current SOP exists, new versions must come through a fresh upload so
        // historical versions and their comments stay frozen.
        if ($this->currentUploadId() !== null) {
            throw new ImproperActionException('The Current SOP is already set. Upload a new SOP to create a new Current version.');
        }
        $sql = 'UPDATE experiments_templates SET sop_upload_id = :upload_id
            WHERE id = :id AND sop_upload_id IS NULL';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':upload_id', $uploadId, PDO::PARAM_INT);
        $req->bindParam(':id', $this->Template->id, PDO::PARAM_INT);
        $this->Db->execute($req);
        if ($req->rowCount() !== 1) {
            throw new ImproperActionException('Could not select an initial Current SOP.');
        }
        return array('sop_upload_id' => $uploadId);
    }

    /**
     * Copy the source's Current SOP bytes to this (new) Template and make the
     * copied upload Current. Historical SOPs are deliberately not copied.
     */
    public function copyCurrentFrom(Templates $source): ?int
    {
        $sourceId = (int) ($source->entityData['sop_upload_id'] ?? 0);
        if ($sourceId === 0) {
            return null;
        }
        $this->requireSopEditor();
        $newUploadId = (new Uploads($source, $sourceId))->copyTo($this->Template, false);
        $this->setCurrent($newUploadId);
        return $newUploadId;
    }

    #[Override]
    public function readAll(?QueryParamsInterface $queryParams = null): array
    {
        $this->Template->canOrExplode(\Elabftw\Enums\AccessType::Read);
        $sql = 'SELECT id, real_name, created_at, state FROM uploads
            WHERE item_id = :id AND type = :type AND LOWER(real_name) LIKE :pdf
            ORDER BY created_at DESC, id DESC';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':id', $this->Template->id, PDO::PARAM_INT);
        $req->bindValue(':type', $this->Template->entityType->value);
        $req->bindValue(':pdf', '%.pdf');
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    #[Override]
    public function getApiPath(): string
    {
        return sprintf('%s%d/sop/', $this->Template->getApiPath(), $this->Template->id ?? 0);
    }

    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        throw new ForbiddenException();
    }

    private function requireSopEditor(): void
    {
        $Grants = new MethodGrants($this->Template);
        if (!$Grants->canUpdateSop()) {
            throw new ForbiddenException('Updating the Laboratory SOP is not allowed for this user.');
        }
    }

    private function assertPdfUpload(int $uploadId): void
    {
        $sql = 'SELECT 1 FROM uploads WHERE id = :id AND item_id = :item_id AND type = :type
            AND LOWER(real_name) LIKE :pdf AND state = :state';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':id', $uploadId, PDO::PARAM_INT);
        $req->bindParam(':item_id', $this->Template->id, PDO::PARAM_INT);
        $req->bindValue(':type', $this->Template->entityType->value);
        $req->bindValue(':pdf', '%.pdf');
        $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
        $this->Db->execute($req);
        if ($req->fetchColumn() === false) {
            throw new ImproperActionException('The selected SOP upload is not a PDF belonging to this Method.');
        }
    }

    private function currentUploadId(): ?int
    {
        $req = $this->Db->prepare('SELECT sop_upload_id FROM experiments_templates WHERE id = :id');
        $req->bindParam(':id', $this->Template->id, PDO::PARAM_INT);
        $this->Db->execute($req);
        $value = $req->fetchColumn();
        return $value === false || $value === null ? null : (int) $value;
    }

    private function setCurrent(int $uploadId): void
    {
        $sql = 'UPDATE experiments_templates SET sop_upload_id = :upload_id WHERE id = :id';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':upload_id', $uploadId, PDO::PARAM_INT);
        $req->bindParam(':id', $this->Template->id, PDO::PARAM_INT);
        $this->Db->execute($req);
    }
}
