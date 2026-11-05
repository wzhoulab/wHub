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
use Elabftw\Enums\State;
use Elabftw\Models\Links\Experiments2ExperimentsLinks;
use Elabftw\Interfaces\ContentParamsInterface;
use Elabftw\Interfaces\QueryParamsInterface;
use Elabftw\Services\Filter;
use Exception;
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

/**
 * All about the experiments
 */
final class Experiments extends AbstractConcreteEntity
{
    use InsertTagsTrait;

    protected const string FORCE_TEMPLATE_KEY = 'force_exp_tpl';

    public EntityType $entityType = EntityType::Experiments;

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
        if ($projectId !== null) {
            (new Projects($this->Users))->assertAssignable($projectId);
        }
        $body = $contentType === BodyContentType::Markdown
            ? Filter::bodyMarkdown($body)
            : Filter::body($body);
        if (empty($body)) {
            $body = null;
        }
        // figure out the custom id
        $customId ??= $this->getNextCustomId($category);

        // SQL for create experiments
        $sql = 'INSERT INTO experiments(team, title, date, body, category, status, project_id, elabid, canread_base, canwrite_base, canread, canwrite, canread_is_immutable, canwrite_is_immutable, metadata, custom_id, userid, content_type, rating, hide_main_text, created_from_type, created_from_id)
            VALUES(:team, :title, :date, :body, :category, :status, :project_id, :elabid, :canread_base, :canwrite_base, :canread, :canwrite, :canread_is_immutable, :canwrite_is_immutable, :metadata, :custom_id, :userid, :content_type, :rating, :hide_main_text, :created_from_type, :created_from_id)';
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
        $req->bindValue(':content_type', $contentType->value, PDO::PARAM_INT);
        $req->bindParam(':rating', $rating, PDO::PARAM_INT);
        $req->bindValue(':hide_main_text', $hideMainText->value, PDO::PARAM_INT);
        $this->Db->bindNullableInt($req, ':created_from_type', $createdFromType?->toInt());
        $this->Db->bindNullableInt($req, ':created_from_id', $createdFromId);
        $this->Db->execute($req);
        $newId = $this->Db->lastInsertId();

        $this->insertTags($tags, $newId);
        $this->addCreationToChangelog($newId, $createdFromType, $createdFromId);

        return $newId;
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
     * Recent views are strictly the user's own experiments, even when a peer's
     * experiment is readable or coeditable.
     */
    #[Override]
    protected function getActivityScopeSql(): string
    {
        return 'AND entity.userid = :userid';
    }

    /** Assign an optional Project after the normal create path, with checks. */
    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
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

    /** Reject assignment to an archived/foreign Project on edit. */
    #[Override]
    public function update(ContentParamsInterface $params): bool
    {
        if ($params->getTarget() === 'project_id') {
            $projectId = $params->getContent();
            if ($projectId !== null) {
                (new Projects($this->Users))->assertAssignable((int) $projectId);
            }
        }
        return parent::update($params);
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

    #[Override]
    protected function getCreatePermissionKey(): string
    {
        return 'users_canwrite_experiments';
    }
}
