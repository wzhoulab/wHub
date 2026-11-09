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
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Interfaces\ContentParamsInterface;
use Elabftw\Services\Filter;
use Elabftw\Traits\InsertTagsTrait;
use Elabftw\Traits\SortableTrait;
use Override;
use PDO;

use function _;
use function array_filter;
use function array_map;
use function array_values;
use function is_array;
use function json_decode;
use function json_encode;
use function in_array;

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
        $req->bindParam(':userid', $this->Users->userid, PDO::PARAM_INT);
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

        return $newId;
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
        return parent::update($params);
    }

    #[Override]
    protected function getCreatePermissionKey(): string
    {
        return 'users_canwrite_experiments_templates';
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
