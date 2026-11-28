<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2012 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Models;

use DateTimeImmutable;
use Elabftw\Enums\BasePermissions;
use Elabftw\Enums\BinaryValue;
use Elabftw\Enums\BodyContentType;
use Elabftw\Enums\EntityType;
use Elabftw\Enums\Action;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Interfaces\ContentParamsInterface;
use Elabftw\Services\Filter;
use Elabftw\Traits\InsertTagsTrait;
use Elabftw\Traits\SortableTrait;
use Override;
use PDO;
use Throwable;

use function _;
use function array_filter;
use function array_map;
use function array_values;
use function is_array;
use function json_decode;
use function json_encode;
use function in_array;
use function array_keys;
use function pathinfo;
use function str_contains;
use function strtolower;
use function rawurlencode;
use function str_replace;

/**
 * All about the templates
 */
final class Templates extends AbstractTemplateEntity
{
    use SortableTrait;
    use InsertTagsTrait;

    public EntityType $entityType = EntityType::Templates;

    // color is here just to be on par with itemstypes
    #[Override]
    public function create(
        ?string $title = null,
        ?string $body = null,
        ?DateTimeImmutable $date = null,
        BasePermissions $canreadBase = BasePermissions::Team,
        BasePermissions $canwriteBase = BasePermissions::User,
        string $canread = self::EMPTY_CAN_JSON,
        string $canwrite = self::EMPTY_CAN_JSON,
        bool $canreadIsImmutable = false,
        bool $canwriteIsImmutable = false,
        array $tags = array(),
        ?int $category = null,
        ?int $status = null,
        ?int $customId = null,
        ?string $metadata = null,
        BinaryValue $hideMainText = BinaryValue::False,
        int $rating = 0,
        BodyContentType $contentType = BodyContentType::Html,
        ?EntityType $createdFromType = null,
        ?int $createdFromId = null,
    ): int {
        $title = Filter::title($title ?? _('Untitled'));
        // Stage 4C C1: only Team/Personal template visibility is valid, and
        // creation can never grant team-wide write through a crafted base.
        if (!in_array($canreadBase, array(BasePermissions::User, BasePermissions::Team), true)) {
            throw new ImproperActionException('Templates must be personal or team-visible.');
        }
        $canwriteBase = BasePermissions::User;
        // Personal templates stay private to creator/admins, and templates
        // never inherit team/teamgroup write grants by default.
        if ($canreadBase === BasePermissions::User) {
            $canread = self::EMPTY_CAN_JSON;
        }
        $canwrite = $this->withoutTeamWriteGrants($canwrite);
        // Stage 4I: a Team Method belongs to the team's actual Owner/Admin,
        // even when an ordinary member starts it. Personal Methods stay owned
        // by their creator.
        $ownerId = $this->Users->userid;
        if ($canreadBase === BasePermissions::Team && !$this->Users->isAdmin) {
            $ownerId = $this->getTeamMethodOwnerId();
        }
        $ownsTransaction = !$this->Db->inTransaction();
        if ($ownsTransaction) {
            $this->Db->beginTransaction();
        }
        try {
            (new ExperimentsCategories(new Teams($this->Users, $this->Users->getTeam())))
                ->assertAssignable($category, null, true);
            (new ExperimentsStatus(new Teams($this->Users, $this->Users->getTeam())))
                ->assertAssignable($status, null, true);
            $body = $contentType === BodyContentType::Markdown
                ? Filter::bodyMarkdown($body)
                : Filter::body($body);
            if (empty($body)) {
                $body = null;
            }

            $sql = 'INSERT INTO experiments_templates(team, title, body, userid, category, status, metadata, canread_base, canwrite_base, canread, canwrite, canread_target, canwrite_target, content_type, rating, canread_is_immutable, canwrite_is_immutable, hide_main_text, created_from_type, created_from_id)
            VALUES(:team, :title, :body, :userid, :category, :status, :metadata, :canread_base, :canwrite_base, :canread, :canwrite, :canread_target, :canwrite_target, :content_type, :rating, :canread_is_immutable, :canwrite_is_immutable, :hide_main_text, :created_from_type, :created_from_id)';
            $req = $this->Db->prepare($sql);
            $req->bindParam(':team', $this->Users->team, PDO::PARAM_INT);
            $req->bindParam(':title', $title);
            $req->bindParam(':body', $body);
            $req->bindParam(':userid', $ownerId, PDO::PARAM_INT);
            $req->bindParam(':category', $category, PDO::PARAM_INT);
            $req->bindParam(':status', $status, PDO::PARAM_INT);
            $req->bindParam(':metadata', $metadata);
            $req->bindValue(':canread_base', $canreadBase->value, PDO::PARAM_INT);
            $req->bindValue(':canwrite_base', $canwriteBase->value, PDO::PARAM_INT);
            $req->bindParam(':canread', $canread);
            $req->bindParam(':canwrite', $canwrite);
            $req->bindParam(':canread_is_immutable', $canreadIsImmutable, PDO::PARAM_INT);
            $req->bindParam(':canwrite_is_immutable', $canwriteIsImmutable, PDO::PARAM_INT);
            $req->bindParam(':canread_target', $canread);
            $req->bindParam(':canwrite_target', $canwrite);
            $req->bindValue(':content_type', $contentType->value, PDO::PARAM_INT);
            $req->bindParam(':rating', $rating, PDO::PARAM_INT);
            $req->bindValue(':hide_main_text', $hideMainText->value, PDO::PARAM_INT);
            $this->Db->bindNullableInt($req, ':created_from_type', $createdFromType?->toInt());
            $this->Db->bindNullableInt($req, ':created_from_id', $createdFromId);
            $this->Db->execute($req);
            $newId = $this->Db->lastInsertId();

            $this->insertTags($tags, $newId);
            $this->addCreationToChangelog($newId, $createdFromType, $createdFromId);
            if ($ownsTransaction) {
                $this->Db->commit();
            }
            return $newId;
        } catch (Throwable $e) {
            if ($ownsTransaction) {
                $this->Db->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Create an independent Personal Method from a readable Team/Lab Method.
     * This deliberately bypasses the generic template-creation permission for
     * this narrow action, but never bypasses source READ authorization.
     */
    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        if ($action !== Action::Copy) {
            return parent::postAction($action, $reqBody);
        }
        $source = $this->readOne();
        if ((int) ($source['canread_base'] ?? 0) !== BasePermissions::Team->value) {
            throw new ImproperActionException('Only Lab Methods can be copied to My Methods.');
        }
        $copyCategory = null;
        if (isset($source['category'])) {
            try {
                (new ExperimentsCategories(new Teams($this->Users, $this->Users->getTeam())))
                    ->assertAssignable((int) $source['category']);
                $copyCategory = (int) $source['category'];
            } catch (Throwable) {
                $copyCategory = null;
            }
        }
        $newId = (new self($this->Users))->create(
            title: (string) $source['title'],
            body: $source['body'],
            category: $copyCategory,
            canreadBase: BasePermissions::User,
            canwriteBase: BasePermissions::User,
            canread: self::EMPTY_CAN_JSON,
            canwrite: self::EMPTY_CAN_JSON,
            contentType: BodyContentType::from((int) $source['content_type']),
        );
        try {
            $fresh = new self($this->Users, $newId);
            $copiedBody = $this->copyEmbeddedImages((string) ($source['body'] ?? ''), $this, $fresh);
            if ($copiedBody !== (string) ($source['body'] ?? '')) {
                $fresh->patch(Action::Update, array('body' => $copiedBody));
            }
            (new MethodSop($fresh))->copyCurrentFrom($this);
        } catch (Throwable $e) {
            try {
                (new self($this->Users, $newId))->destroy(true);
            } catch (Throwable) {
                // Preserve the original copy failure even if best-effort cleanup fails.
            }
            throw $e;
        }
        return $newId;
    }

    /** Stage 4I: a body-only grantee may patch only the procedure body. */
    #[Override]
    public function patch(Action $action, array $params): array
    {
        if ($action === Action::Update) {
            $this->assertContentUnlocked();
        }
        $Grants = new MethodGrants($this);
        if ($action === Action::Update && !$Grants->isManager() && $Grants->canEditBody()) {
            $allowed = array('body', 'bodyappend', 'content_type', 'notifOnSaved', 'action');
            foreach (array_keys($params) as $target) {
                if (!in_array($target, $allowed, true)) {
                    throw new ForbiddenException('Edit template permission only allows the procedure body.');
                }
            }
            $this->bypassWritePermission = true;
            try {
                return parent::patch($action, $params);
            } finally {
                $this->bypassWritePermission = false;
            }
        }
        return parent::patch($action, $params);
    }

    #[Override]
    public function update(ContentParamsInterface $params): bool
    {
        if ($params->getTarget() === 'canwrite_base' && (int) $params->getContent() !== BasePermissions::User->value) {
            throw new ImproperActionException('Template write access remains owner-only.');
        }
        if ($params->getTarget() === 'canread_base'
            && !in_array((int) $params->getContent(), array(BasePermissions::User->value, BasePermissions::Team->value), true)) {
            throw new ImproperActionException('Templates must be personal or team-visible.');
        }
        if ($params->getTarget() === 'canwrite') {
            $decoded = json_decode((string) $params->getContent(), true, 3);
            if (!is_array($decoded) || !empty($decoded['teams']) || !empty($decoded['teamgroups'])) {
                throw new ImproperActionException('Team-wide template write access is not supported.');
            }
        }
        if ($params->getTarget() === 'category' || $params->getTarget() === 'status') {
            $target = $params->getTarget();
            $definition = $target === 'category'
                ? new ExperimentsCategories(new Teams($this->Users, $this->Users->getTeam()))
                : new ExperimentsStatus(new Teams($this->Users, $this->Users->getTeam()));
            $current = isset($this->entityData[$target]) ? (int) $this->entityData[$target] : null;
            $ownsTransaction = !$this->Db->inTransaction();
            if ($ownsTransaction) {
                $this->Db->beginTransaction();
            }
            try {
                $definition->assertAssignable((int) $params->getContent(), $current, true);
                $updated = parent::update($params);
                if ($ownsTransaction) {
                    $this->Db->commit();
                }
                return $updated;
            } catch (Throwable $e) {
                if ($ownsTransaction) {
                    $this->Db->rollBack();
                }
                throw $e;
            }
        }
        return parent::update($params);
    }

    public function isLocked(): bool
    {
        return (int) ($this->entityData['locked'] ?? 0) === 1;
    }

    public function assertContentUnlocked(): void
    {
        if ($this->isLocked()) {
            throw new ImproperActionException('This Method is locked. Unlock it before changing its content.');
        }
    }

    #[Override]
    protected function getCreatePermissionKey(): string
    {
        return 'users_canwrite_experiments_templates';
    }

    /**
     * Copy only image uploads actually referenced by the body, then rewrite
     * their URLs to the new independent uploads. This preserves body formatting
     * without inheriting source upload permissions; unrelated attachments are
     * deliberately not copied.
     */
    private function copyEmbeddedImages(string $body, self $source, self $target): string
    {
        if ($body === '' || !str_contains($body, 'app/download.php')) {
            return $body;
        }
        $byLongName = array();
        foreach (($source->entityData['uploads'] ?? array()) as $upload) {
            $byLongName[(string) $upload['long_name']] = $upload;
        }
        foreach ($byLongName as $longName => $upload) {
            $imageExtensions = array('png', 'jpg', 'jpeg', 'gif', 'webp', 'svg');
            if (!in_array(strtolower((string) pathinfo((string) $upload['real_name'], PATHINFO_EXTENSION)), $imageExtensions, true)) {
                continue;
            }
            $encoded = rawurlencode($longName);
            if (!str_contains($body, $longName) && !str_contains($body, $encoded)) {
                continue;
            }
            $newUploadId = (new Uploads($source, (int) $upload['id']))->copyTo($target, false);
            $newLongName = (string) (new Uploads($target, $newUploadId))->uploadData['long_name'];
            $body = str_replace(array($longName, $encoded), array($newLongName, rawurlencode($newLongName)), $body);
        }
        return $body;
    }

    /** Actual team Owner/Admin identity for a Team Method. */
    private function getTeamMethodOwnerId(): int
    {
        $sql = 'SELECT users_id FROM users2teams
            WHERE teams_id = :team AND is_archived = 0
            ORDER BY is_owner DESC, is_admin DESC, users_id ASC LIMIT 1';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':team', $this->Users->team, PDO::PARAM_INT);
        $this->Db->execute($req);
        $ownerId = $req->fetchColumn();
        return $ownerId === false ? $this->Users->userid : (int) $ownerId;
    }

    /** Keep only explicit individual write grants; teams/teamgroups never write. */
    private function withoutTeamWriteGrants(string $canwrite): string
    {
        $decoded = json_decode($canwrite, true, 3);
        $users = is_array($decoded) && isset($decoded['users']) && is_array($decoded['users'])
            ? array_values(array_filter(array_map('intval', $decoded['users'])))
            : array();
        return json_encode(array('teams' => array(), 'teamgroups' => array(), 'users' => $users), JSON_THROW_ON_ERROR);
    }
}
