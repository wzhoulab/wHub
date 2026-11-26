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
use Elabftw\Elabftw\Tools;
use Elabftw\Enums\Action;
use Elabftw\Enums\BasePermissions;
use Elabftw\Enums\BinaryValue;
use Elabftw\Enums\BodyContentType;
use Elabftw\Enums\EntityType;
use Elabftw\Enums\AccessType;
use Elabftw\Elabftw\AccessPermissions;
use Elabftw\Enums\State;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Models\Links\Experiments2ExperimentsLinks;
use Elabftw\Interfaces\ContentParamsInterface;
use Elabftw\Interfaces\QueryParamsInterface;
use Elabftw\Services\Filter;
use Exception;
use Throwable;
use Elabftw\Traits\InsertTagsTrait;
use PDO;
use Override;

use function _;
use function array_map;
use function array_unique;
use function array_values;
use function implode;
use function sprintf;
use function array_column;
use function in_array;
use function array_filter;
use function is_array;
use function json_decode;
use function json_encode;
use function array_key_exists;
use function preg_replace;

/**
 * All about the experiments
 */
final class Experiments extends AbstractConcreteEntity
{
    use InsertTagsTrait;

    protected const string FORCE_TEMPLATE_KEY = 'force_exp_tpl';

    public EntityType $entityType = EntityType::Experiments;

    private bool $allowLockedAction = false;

    private bool $preserveUserGrants = false;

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
        ?int $projectId = null,
    ): int {
        // defaults
        $title = Filter::title($title ?? _('Untitled'));
        $date ??= new DateTimeImmutable();
        $status ??= $this->getRunningStatusId();
        if ($projectId !== null) {
            (new Projects($this->Users))->assertAssignable($projectId);
        }
        // Stage 4A: every Experiment is personal. Ignore legacy user defaults,
        // crafted Team requests and template target bases; retain only explicit
        // individual read grants.
        $canreadBase = BasePermissions::User;
        $canwriteBase = BasePermissions::User;
        $preserveUserGrants = $this->preserveUserGrants;
        $this->preserveUserGrants = false;
        $canread = $preserveUserGrants ? $this->personalReadPermissions($canread) : self::EMPTY_CAN_JSON;
        $canwrite = self::EMPTY_CAN_JSON;
        $body = $contentType === BodyContentType::Markdown
            ? Filter::bodyMarkdown($body)
            : Filter::body($body);
        if (empty($body)) {
            $body = null;
        }
        $ownsTransaction = !$this->Db->inTransaction();
        if ($ownsTransaction) {
            $this->Db->beginTransaction();
        }
        try {
            // Keep the definition row locked until the referencing Experiment
            // is inserted, so a concurrent delete cannot win after validation.
            (new ExperimentsCategories(new Teams($this->Users, $this->Users->getTeam())))
                ->assertAssignable($category, null, true);
            (new ExperimentsStatus(new Teams($this->Users, $this->Users->getTeam())))
                ->assertAssignable($status, null, true);
            // figure out the custom id
            $customId ??= $this->getNextCustomId($category);

        // SQL for create experiments
        $sql = 'INSERT INTO experiments(team, title, date, body, category, status, project_id, elabid, canread_base, canwrite_base, canread, canwrite, canread_is_immutable, canwrite_is_immutable, metadata, custom_id, userid, creator_userid, content_type, rating, hide_main_text, created_from_type, created_from_id)
            VALUES(:team, :title, :date, :body, :category, :status, :project_id, :elabid, :canread_base, :canwrite_base, :canread, :canwrite, :canread_is_immutable, :canwrite_is_immutable, :metadata, :custom_id, :userid, :creator_userid, :content_type, :rating, :hide_main_text, :created_from_type, :created_from_id)';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':team', $this->Users->team, PDO::PARAM_INT);
        $req->bindParam(':title', $title);
        $req->bindValue(':date', $date->format('Y-m-d'));
        $req->bindParam(':body', $body);
        $req->bindValue(':category', $category);
        $req->bindValue(':status', $status);
        $req->bindValue(':project_id', $projectId, $projectId === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
        $req->bindValue(':elabid', Tools::generateElabid());
        $req->bindValue(':canread_base', $canreadBase->value, PDO::PARAM_INT);
        $req->bindValue(':canwrite_base', $canwriteBase->value, PDO::PARAM_INT);
        $req->bindValue(':canread', $canread);
        $req->bindValue(':canwrite', $canwrite);
        $req->bindParam(':canread_is_immutable', $canreadIsImmutable, PDO::PARAM_INT);
        $req->bindParam(':canwrite_is_immutable', $canwriteIsImmutable, PDO::PARAM_INT);
        $req->bindParam(':metadata', $metadata);
        $req->bindParam(':custom_id', $customId, PDO::PARAM_INT);
        $req->bindParam(':userid', $this->Users->userData['userid'], PDO::PARAM_INT);
        $req->bindParam(':creator_userid', $this->Users->userData['userid'], PDO::PARAM_INT);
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

    private function getRunningStatusId(): ?int
    {
        $req = $this->Db->prepare('SELECT id FROM experiments_status
            WHERE team = :team AND state = 1 AND is_running = 1
            ORDER BY ordering ASC, id ASC LIMIT 1');
        $req->bindParam(':team', $this->Users->team, PDO::PARAM_INT);
        $this->Db->execute($req);
        $id = $req->fetchColumn();
        if ($id !== false) {
            return (int) $id;
        }
        // Compatibility for a legacy team where the migration could not
        // establish is_running; do not rewrite stored status assignments.
        $req = $this->Db->prepare('SELECT id FROM experiments_status
            WHERE team = :team AND (LOWER(title) = :running OR LOWER(title) = LOWER(:translated))
            ORDER BY ordering, id LIMIT 1');
        $req->bindParam(':team', $this->Users->team, PDO::PARAM_INT);
        $running = 'running';
        $translated = _('Running');
        $req->bindParam(':running', $running);
        $req->bindParam(':translated', $translated);
        $this->Db->execute($req);
        $id = $req->fetchColumn();
        return $id === false ? null : (int) $id;
    }

    /**
     * Normally active experiments created by the current user with one of the
     * configured ongoing statuses, newest creation first.
     *
     * @param int[] $statusIds
     */
    public function readOngoingForDashboard(array $statusIds): array
    {
        $ids = array_values(array_unique(array_map('intval', $statusIds)));
        if ($ids === array()) {
            return array();
        }
        $sql = sprintf(
            'SELECT entity.id, entity.title, entity.status, entity.created_at,
                statust.title AS status_title, statust.color AS status_color
            FROM experiments AS entity
            LEFT JOIN experiments_status AS statust ON (statust.id = entity.status)
            WHERE entity.userid = :userid
                AND entity.team = :team
                AND entity.state = :state
                AND entity.status IN (%s)
            ORDER BY entity.created_at DESC, entity.id DESC',
            implode(',', $ids),
        );
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $this->Users->userData['userid'], PDO::PARAM_INT);
        $req->bindParam(':team', $this->Users->team, PDO::PARAM_INT);
        $req->bindValue(':state', State::Normal->value, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    /**
     * Stage 4C: create the actual Experiment from a readable Template with only
     * its body text/format copied. Attachments, steps, tags, links, metadata
     * and template-target permissions are intentionally not inherited.
     */
    public function createFromTemplate(AbstractTemplateEntity $template, ?string $title, ?int $category, ?int $status, bool $categorySpecified = false): int
    {
        $template->canOrExplode(AccessType::Read);
        $source = $template->readOne();
        $contentType = BodyContentType::from((int) ($source['content_type'] ?? BodyContentType::Html->value));
        $body = $this->stripTemplateAttachmentReferences((string) ($source['body'] ?? ''), $contentType);
        // A source Method's Category is only preselected when the creating user
        // can assign that active definition; otherwise it becomes Uncategorized.
        if (!$categorySpecified && $category === null && isset($source['category'])) {
            try {
                (new ExperimentsCategories(new Teams($this->Users, $this->Users->getTeam())))
                    ->assertAssignable((int) $source['category']);
                $category = (int) $source['category'];
            } catch (\Throwable) {
                $category = null;
            }
        }
        return $this->create(
            title: $title ?? (string) ($source['title'] ?? ''),
            body: $body,
            category: $category,
            status: $status,
            contentType: $contentType,
            createdFromType: EntityType::Templates,
            createdFromId: (int) $template->id,
        );
    }

    /** Assign an optional Project after the normal create path, with checks. */
    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        // AbstractEntity treats an absent template or template=-1 as direct
        // creation; any other value takes the template-copy path.
        $isTemplateCopy = isset($reqBody['template']) && (int) $reqBody['template'] !== -1;
        // Only an explicit canread grant on a direct create is intentional;
        // defaults and template target permissions are not.
        $this->preserveUserGrants = $action === Action::Create
            && array_key_exists('canread', $reqBody)
            && !$isTemplateCopy;
        $projectId = 0;
        if ($action === Action::Create && !empty($reqBody['project_id'])) {
            $projectId = (int) $reqBody['project_id'];
            (new Projects($this->Users))->assertAssignable($projectId);
        }
        $newId = parent::postAction($action, $reqBody);
        if ($projectId > 0) {
            (new self($this->Users, $newId))->patch(Action::Update, array('project_id' => $projectId));
        }
        return $newId;
    }

    /**
     * Record Lock freezes scientific content, but not comments/favorites or
     * the authenticated Lock/Unlock action itself.
     */
    #[Override]
    public function canOrExplode(AccessType $rw): void
    {
        parent::canOrExplode($rw);
        if ($rw === AccessType::Write
            && !$this->allowLockedAction
            && (int) ($this->entityData['locked'] ?? 0) === 1
            && (int) ($this->entityData['state'] ?? State::Normal->value) === State::Normal->value) {
            throw new ImproperActionException('This Experiment is locked. Unlock it before changing its content.');
        }
    }

    /** Reject assignment to an archived/foreign Project on edit. */
    #[Override]
    public function update(ContentParamsInterface $params): bool
    {
        if ($params->getTarget() === 'creator_userid') {
            throw new ImproperActionException('Original Creator is immutable.');
        }
        if (!$this->allowLockedAction
            && (int) ($this->entityData['locked'] ?? 0) === 1
            && (int) ($this->entityData['state'] ?? State::Normal->value) === State::Normal->value) {
            throw new ImproperActionException('This Experiment is locked. Unlock it before changing its content.');
        }
        $target = $params->getTarget();
        $isOwnerOrAdmin = (int) $this->entityData['userid'] === $this->Users->getUserid() || $this->Users->isAdmin;
        if (!$isOwnerOrAdmin && in_array($target, array('project_id', 'canread', 'canwrite', 'userid', 'canread_base', 'canwrite_base', 'state', 'locked', 'lockedby', 'canread_is_immutable', 'canwrite_is_immutable'), true)) {
            throw new ForbiddenException('Only the Experiment Owner or an Admin can change ownership, Project association or sharing.');
        }
        $this->ensurePersonalBasePermission($target, $params->getContent());
        if ($target === 'category' || $target === 'status') {
            $definition = $target === 'category'
                ? new ExperimentsCategories(new Teams($this->Users, $this->Users->getTeam()))
                : new ExperimentsStatus(new Teams($this->Users, $this->Users->getTeam()));
            $currentId = isset($this->entityData[$target]) ? (int) $this->entityData[$target] : null;
            $ownsTransaction = !$this->Db->inTransaction();
            if ($ownsTransaction) {
                $this->Db->beginTransaction();
            }
            try {
                $definition->assertAssignable((int) $params->getContent(), $currentId, true);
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
        if ($target === 'project_id') {
            $projectId = $params->getContent();
            $shared = 0;
            if ($projectId !== null && (int) $projectId > 0) {
                $Projects = new Projects($this->Users);
                $Projects->assertAssignable((int) $projectId);
            }
            $ownsTransaction = !$this->Db->inTransaction();
            if ($ownsTransaction) {
                $this->Db->beginTransaction();
            }
            try {
                if ($projectId !== null && (int) $projectId > 0) {
                    // Serialize association against Project deletion. Without
                    // this lock project_id and project_shared can be written on
                    // opposite sides of a concurrent Project delete.
                    $lock = $this->Db->prepare('SELECT id FROM projects WHERE id = :id FOR UPDATE');
                    $lock->bindValue(':id', (int) $projectId, PDO::PARAM_INT);
                    $this->Db->execute($lock);
                    if ($lock->fetchColumn() === false) {
                        throw new ImproperActionException('This Project is no longer available.');
                    }
                    $shared = (new Projects($this->Users, (int) $projectId))->hasMembers((int) $projectId) ? 1 : 0;
                }
                $updated = parent::update($params);
                if ($updated && $this->id !== null) {
                    $req = $this->Db->prepare('UPDATE experiments SET project_shared = :shared WHERE id = :id');
                    $req->bindValue(':shared', $shared, PDO::PARAM_INT);
                    $req->bindParam(':id', $this->id, PDO::PARAM_INT);
                    $this->Db->execute($req);
                }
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

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $entity = $this->entityData ?: $this->readOne();
        $isOwnerOrAdmin = (int) $entity['userid'] === $this->Users->getUserid() || $this->Users->isAdmin;
        $adminOnlyActions = array(
            Action::Archive,
            Action::Destroy,
            Action::ForceLock,
            Action::ForceUnlock,
            Action::Lock,
            Action::Restore,
            Action::SetCanRead,
            Action::SetCanWrite,
            Action::Unarchive,
            Action::UpdateOwner,
        );
        if (!$isOwnerOrAdmin && in_array($action, $adminOnlyActions, true)) {
            throw new ForbiddenException('Only the Experiment Owner or an Admin can perform this administrative action.');
        }
        if (in_array($action, array(Action::Lock, Action::ForceLock, Action::ForceUnlock), true)) {
            // A locked record reports write=false to everyone except the
            // locker/admin. The explicit owner/locker/admin checks in
            // checkToggleLockPermissions() authorize this one operation.
            $previousBypass = $this->bypassWritePermission;
            $this->allowLockedAction = true;
            $this->bypassWritePermission = true;
            try {
                return parent::patch($action, $params);
            } finally {
                $this->allowLockedAction = false;
                $this->bypassWritePermission = $previousBypass;
            }
        }
        return parent::patch($action, $params);
    }

    /** The Owner, an Admin or the user who applied the lock may unlock. */
    #[Override]
    protected function checkToggleLockPermissions(): void
    {
        $this->getPermissions();
        if ($this->Users->isAdmin) {
            return;
        }
        $isOwner = (int) $this->entityData['userid'] === $this->Users->userid;
        $isLocker = (int) ($this->entityData['lockedby'] ?? 0) === $this->Users->userid;
        if (!$isOwner && !$isLocker) {
            throw new ImproperActionException(_("You don't have the rights to lock/unlock this."));
        }
    }

    #[Override]
    protected function checkUnlockPermissions(): void
    {
        if ($this->Users->isAdmin
            || (int) $this->entityData['userid'] === $this->Users->userid
            || (int) ($this->entityData['lockedby'] ?? 0) === $this->Users->userid) {
            return;
        }
        parent::checkUnlockPermissions();
    }

    /** Redact a private Project association from a shared Experiment. */
    #[Override]
    public function readOne(): array
    {
        $data = parent::readOne();
        if (!empty($data['project_id'])) {
            try {
                (new Projects($this->Users, (int) $data['project_id']))->readOne();
            } catch (Exception) {
                $data['project_id'] = null;
            }
        }
        $this->entityData = $data;
        return $data;
    }

    /** Also cover full-select list/API rows, which bypass the safe projection. */
    #[Override]
    public function readShow(QueryParamsInterface $displayParams, bool $extended = false, string $can = 'canread'): array
    {
        $rows = parent::readShow($displayParams, $extended, $can);
        if ($rows === array()) {
            return $rows;
        }
        try {
            $owned = array_map('intval', array_column((new Projects($this->Users))->readAllStates(), 'id'));
        } catch (Exception) {
            $owned = array();
        }
        foreach ($rows as &$row) {
            if (!empty($row['project_id']) && !in_array((int) $row['project_id'], $owned, true)) {
                $row['project_id'] = null;
            }
        }
        unset($row);
        return $rows;
    }

    #[Override]
    public function duplicate(bool $copyFiles = false, bool $linkToOriginal = false): int
    {
        $this->canOrExplode(AccessType::Read);

        $newId = $this->copyEntityFrom(
            sourceEntity: $this,
            title: $this->entityData['title'] . ' I',
            copyFiles: $copyFiles,
        );

        if ($linkToOriginal) {
            $fresh = new self($this->Users, $newId);
            $ExperimentsLinks = new Experiments2ExperimentsLinks($fresh);
            $ExperimentsLinks->setId($this->id);
            $ExperimentsLinks->postAction(Action::Create, array());
        }

        return $newId;
    }

    /** Union Project-derived read with ownership/direct sharing; never adds write. */
    #[Override]
    protected function getPermissions(): AccessPermissions
    {
        $permissions = parent::getPermissions();
        if ($permissions->read || !$this->hasProjectDerivedRead()) {
            return $permissions;
        }
        return new AccessPermissions(read: true, write: $permissions->write);
    }

    /**
     * Recent views are strictly the user's own experiments, even when a peer's
     * experiment is readable or coeditable.
     */
    #[Override]
    protected function getActivityScopeSql(): string
    {
        return 'AND entity.userid = :userid';
    }

    #[Override]
    protected function getCreatePermissionKey(): string
    {
        return 'users_canwrite_experiments';
    }

    private function hasProjectDerivedRead(): bool
    {
        $projectId = (int) ($this->entityData['project_id'] ?? 0);
        if ($projectId <= 0) {
            return false;
        }
        $sql = 'SELECT p.userid, pm.include_all
            FROM projects AS p
            LEFT JOIN project_members AS pm ON (pm.project_id = p.id AND pm.userid = :userid)
            WHERE p.id = :project_id AND (p.userid = :userid OR pm.userid = :userid)';
        $req = $this->Db->prepare($sql);
        $userId = $this->Users->getUserid();
        $req->bindParam(':project_id', $projectId, PDO::PARAM_INT);
        $req->bindParam(':userid', $userId, PDO::PARAM_INT);
        $this->Db->execute($req);
        $project = $req->fetch();
        if ($project === false) {
            return false;
        }
        $isProjectOwner = (int) $project['userid'] === $this->Users->getUserid();
        $isMember = $project['include_all'] !== null;
        if ((int) ($this->entityData['project_shared'] ?? 0) === 1 && ($isProjectOwner || $isMember)) {
            return true;
        }
        return $isMember
            && (int) $project['include_all'] === 1
            && (int) $this->entityData['userid'] === (int) $project['userid'];
    }

    /** Remove only direct template attachment references from copied body text. */
    private function stripTemplateAttachmentReferences(string $body, BodyContentType $contentType): string
    {
        if ($body === '') {
            return '';
        }
        if ($contentType === BodyContentType::Markdown) {
            $body = preg_replace('/!\[[^\]]*\]\([^)]*app\/download\.php[^)]*\)/i', '', $body) ?? $body;
            return preg_replace('/\[[^\]]*\]\([^)]*app\/download\.php[^)]*\)/i', '', $body) ?? $body;
        }
        $body = preg_replace('/<img\b[^>]*(?:src|href)=[\"\'][^\"\']*app\/download\.php[^\"\']*[\"\'][^>]*>/i', '', $body) ?? $body;
        return preg_replace('/<a\b[^>]*href=[\"\'][^\"\']*app\/download\.php[^\"\']*[\"\'][^>]*>.*?<\/a>/is', '', $body) ?? $body;
    }

    /** Experiments are personal: keep only explicit individual read grants. */
    private function personalReadPermissions(string $canread): string
    {
        $decoded = json_decode($canread, true, 3);
        $users = array();
        if (is_array($decoded) && isset($decoded['users']) && is_array($decoded['users'])) {
            $users = array_values(array_filter(array_map('intval', $decoded['users'])));
        }
        return json_encode(array('teams' => array(), 'teamgroups' => array(), 'users' => $users), JSON_THROW_ON_ERROR);
    }

    private function ensurePersonalBasePermission(string $target, mixed $content): void
    {
        if ($target === 'canread_base' || $target === 'canwrite_base') {
            $value = (int) $content;
            if ($value !== BasePermissions::User->value) {
                throw new ImproperActionException('Experiments must use personal permissions.');
            }
            return;
        }
        if ($target === 'canread') {
            $decoded = json_decode((string) $content, true, 3);
            if (!is_array($decoded)) {
                throw new ImproperActionException('Invalid experiment permissions.');
            }
            if (!empty($decoded['teams']) || !empty($decoded['teamgroups'])) {
                throw new ImproperActionException('Team-wide experiment read access is not supported.');
            }
            return;
        }
        if ($target === 'canwrite') {
            $decoded = json_decode((string) $content, true, 3);
            if (!is_array($decoded)) {
                throw new ImproperActionException('Invalid experiment permissions.');
            }
            if (!empty($decoded['teams']) || !empty($decoded['teamgroups'])) {
                throw new ImproperActionException('Experiment write access can only be granted to named people.');
            }
        }
    }
}
