<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2021 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Models\Notifications;

use Elabftw\Enums\Action;
use Elabftw\Enums\BinaryValue;
use Elabftw\Enums\Notifications;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Interfaces\QueryParamsInterface;
use Elabftw\Models\AbstractRest;
use Elabftw\Models\Users\Users;
use Elabftw\Traits\SetIdTrait;
use Override;
use PDO;

use function in_array;
use function json_decode;
use function mb_substr;
use function trim;
use function sprintf;

/**
 * Notifications for a user
 */
final class UserNotifications extends AbstractRest
{
    use SetIdTrait;

    private int $userid;

    public function __construct(private Users $users, public ?int $id = null)
    {
        parent::__construct();
        $this->userid = $this->users->userData['userid'];
        $this->setId($id);
    }

    #[Override]
    public function readAll(?QueryParamsInterface $queryParams = null): array
    {
        $this->users->isSelfOrExplode();
        $limit = $queryParams?->getLimit() ?: 10;
        $offset = $queryParams?->getOffset() ?: 0;
        $sql = 'SELECT id, category, body, is_ack, created_at, userid
            FROM notifications
            WHERE userid = :userid
                AND ((category != :step_deadline AND category NOT IN (:need_validation, :is_validated, :onboarding_email))
                     OR (category = :step_deadline AND DATE_ADD(NOW(), INTERVAL :notif_lead_time MINUTE) >= body->>"$.deadline"))
            ORDER BY created_at DESC
            LIMIT :limit OFFSET :offset';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $this->userid, PDO::PARAM_INT);
        $req->bindValue(':step_deadline', Notifications::StepDeadline->value, PDO::PARAM_INT);
        $req->bindValue(':need_validation', Notifications::SelfNeedValidation->value, PDO::PARAM_INT);
        $req->bindValue(':is_validated', Notifications::SelfIsValidated->value, PDO::PARAM_INT);
        $req->bindValue(':onboarding_email', Notifications::OnboardingEmail->value, PDO::PARAM_INT);
        $req->bindValue(':notif_lead_time', StepDeadline::NOTIFLEADTIME, PDO::PARAM_INT);
        $req->bindValue(':limit', $limit, PDO::PARAM_INT);
        $req->bindValue(':offset', $offset, PDO::PARAM_INT);
        $this->Db->execute($req);

        $notifs = $req->fetchAll();
        foreach ($notifs as $key => &$notif) {
            $notif['body'] = json_decode($notif['body'], true, 512, JSON_THROW_ON_ERROR);
            // remove the step deadline web notif if user doesn't want it shown
            if ($this->users->userData['notif_step_deadline'] === 0 && ($notif['category']) === Notifications::StepDeadline->value) {
                unset($notifs[$key]);
            }
        }
        return $notifs;
    }

    /**
     * Count all unread records the user is allowed to see, independently of
     * the latest-10 list returned by readAll().
     */
    public function countUnread(): int
    {
        $this->users->isSelfOrExplode();
        $sql = 'SELECT COUNT(*) FROM notifications
            WHERE userid = :userid
                AND is_ack = 0
                AND ((category != :step_deadline AND category NOT IN (:need_validation, :is_validated, :onboarding_email))
                     OR (category = :step_deadline
                         AND DATE_ADD(NOW(), INTERVAL :notif_lead_time MINUTE) >= body->>"$.deadline"
                         AND :notif_step_deadline = 1))';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $this->userid, PDO::PARAM_INT);
        $req->bindValue(':step_deadline', Notifications::StepDeadline->value, PDO::PARAM_INT);
        $req->bindValue(':need_validation', Notifications::SelfNeedValidation->value, PDO::PARAM_INT);
        $req->bindValue(':is_validated', Notifications::SelfIsValidated->value, PDO::PARAM_INT);
        $req->bindValue(':onboarding_email', Notifications::OnboardingEmail->value, PDO::PARAM_INT);
        $req->bindValue(':notif_lead_time', StepDeadline::NOTIFLEADTIME, PDO::PARAM_INT);
        $req->bindValue(':notif_step_deadline', (int) $this->users->userData['notif_step_deadline'], PDO::PARAM_INT);
        $this->Db->execute($req);
        return (int) $req->fetchColumn();
    }

    #[Override]
    public function readOne(): array
    {
        $this->users->isSelfOrExplode();
        $sql = 'SELECT * FROM notifications WHERE userid = :userid AND id = :id';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $this->userid, PDO::PARAM_INT);
        $req->bindParam(':id', $this->id, PDO::PARAM_INT);
        $this->Db->execute($req);

        return $this->Db->fetch($req);
    }

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $this->users->isSelfOrExplode();
        $is_ack = BinaryValue::tryFrom((int) ($params['is_ack'] ?? 1)) ?? BinaryValue::True;
        // No id means the whole collection: mark all currently unread
        // notifications of this user as read. Read records are untouched and
        // nothing is ever deleted by this path.
        if ($this->id === null) {
            $sql = 'UPDATE notifications SET is_ack = :is_ack WHERE userid = :userid AND is_ack = 0';
            $req = $this->Db->prepare($sql);
            $req->bindParam(':userid', $this->userid, PDO::PARAM_INT);
            $req->bindValue(':is_ack', $is_ack->value, PDO::PARAM_INT);
            $this->Db->execute($req);
            return $this->readAll();
        }
        $sql = 'UPDATE notifications SET is_ack = :is_ack WHERE id = :id AND userid = :userid';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':id', $this->id, PDO::PARAM_INT);
        $req->bindParam(':userid', $this->userid, PDO::PARAM_INT);
        $req->bindValue(':is_ack', $is_ack->value, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $this->readOne();
    }

    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        $this->users->isSelfOrExplode();
        if ($action !== Action::Create) {
            throw new ImproperActionException('Invalid action for notifications.');
        }
        $message = trim((string) ($reqBody['message'] ?? ''));
        if ($message === '') {
            throw new ImproperActionException('A notification message is required.');
        }
        $message = mb_substr($message, 0, 500);
        $type = (string) ($reqBody['type'] ?? 'warning');
        if (!in_array($type, array('warning', 'error'), true)) {
            $type = 'warning';
        }
        return (new ToastAlert($this->users, $message, $type))->create();
    }

    #[Override]
    public function getApiPath(): string
    {
        return sprintf('api/v2/users/%d/notifications/', $this->userid);
    }

    /**
     * Delete all notifications for that user
     */
    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        $this->users->isSelfOrExplode();
        $sql = 'DELETE FROM notifications WHERE userid = :userid';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $this->userid, PDO::PARAM_INT);
        return $this->Db->execute($req);
    }
}
