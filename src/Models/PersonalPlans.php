<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2026 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Models;

use DateTimeImmutable;
use Elabftw\Enums\Action;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Interfaces\QueryParamsInterface;
use Elabftw\Models\Users\Users;
use Elabftw\Traits\SetIdTrait;
use Override;
use PDO;

use function array_key_exists;
use function implode;
use function mb_substr;
use function sprintf;
use function trim;
use function filter_var;
use function preg_match;
use function strlen;

/**
 * Owner-only personal daily plans. A plan belongs to one user and one calendar
 * day; it is intentionally independent from Experiments and resource bookings.
 */
final class PersonalPlans extends AbstractRest
{
    use SetIdTrait;

    private const string API_PATH = 'api/v2/users/%d/personal_plans/';

    public function __construct(private Users $Users, ?int $id = null)
    {
        parent::__construct();
        $this->setId($id);
    }

    #[Override]
    public function getApiPath(): string
    {
        return sprintf(self::API_PATH, $this->Users->getUserid());
    }

    #[Override]
    public function postAction(Action $action, array $reqBody): int
    {
        $this->Users->isSelfOrExplode();
        if ($action !== Action::Create) {
            throw new ImproperActionException('Invalid action for personal plans.');
        }
        $title = $this->validateTitle((string) ($reqBody['title'] ?? ''));
        $date = $this->validateDate((string) ($reqBody['date'] ?? ''));
        $start = $this->validateTime($reqBody['start_time'] ?? null);
        $end = $this->validateTime($reqBody['end_time'] ?? null);
        $this->validateTimeRange($start, $end);

        $userid = $this->Users->getUserid();
        $sql = 'INSERT INTO personal_plans (userid, title, date, start_time, end_time, completed)
            VALUES (:userid, :title, :date, :start_time, :end_time, 0)';
        $req = $this->Db->prepare($sql);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $req->bindValue(':title', $title);
        $req->bindValue(':date', $date);
        $req->bindValue(':start_time', $start, $start === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
        $req->bindValue(':end_time', $end, $end === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
        $this->Db->execute($req);
        return $this->Db->lastInsertId();
    }

    #[Override]
    public function readAll(?QueryParamsInterface $queryParams = null): array
    {
        $this->Users->isSelfOrExplode();
        $sql = 'SELECT id, userid, title, date, start_time, end_time, completed, created_at, modified_at
            FROM personal_plans WHERE userid = :userid';
        $bindings = array();
        $start = (string) ($queryParams?->getQuery()->getString('start') ?? '');
        $end = (string) ($queryParams?->getQuery()->getString('end') ?? '');
        if ($start !== '' && preg_match('/^\d{4}-\d{2}-\d{2}/', $start) === 1) {
            $sql .= ' AND date >= :start';
            $bindings['start'] = mb_substr($start, 0, 10);
        }
        if ($end !== '' && preg_match('/^\d{4}-\d{2}-\d{2}/', $end) === 1) {
            $sql .= ' AND date <= :end';
            $bindings['end'] = mb_substr($end, 0, 10);
        }
        $sql .= ' ORDER BY date ASC, start_time IS NULL DESC, start_time ASC, id ASC';
        $req = $this->Db->prepare($sql);
        $userid = $this->Users->getUserid();
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        foreach ($bindings as $key => $value) {
            $req->bindValue(':' . $key, $value);
        }
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    public function readForDate(string $date): array
    {
        $this->Users->isSelfOrExplode();
        $sql = 'SELECT id, userid, title, date, start_time, end_time, completed, created_at, modified_at
            FROM personal_plans
            WHERE userid = :userid AND date = :date
            ORDER BY start_time IS NULL DESC, start_time ASC, created_at ASC, id ASC';
        $req = $this->Db->prepare($sql);
        $userid = $this->Users->getUserid();
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $req->bindValue(':date', $this->validateDate($date));
        $this->Db->execute($req);
        return $req->fetchAll();
    }

    #[Override]
    public function readOne(): array
    {
        $this->Users->isSelfOrExplode();
        if ($this->id === null) {
            throw new ResourceNotFoundException();
        }
        $sql = 'SELECT id, userid, title, date, start_time, end_time, completed, created_at, modified_at
            FROM personal_plans WHERE id = :id AND userid = :userid';
        $req = $this->Db->prepare($sql);
        $userid = $this->Users->getUserid();
        $req->bindParam(':id', $this->id, PDO::PARAM_INT);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $this->Db->execute($req);
        $plan = $req->fetch();
        if ($plan === false) {
            throw new ResourceNotFoundException();
        }
        return $plan;
    }

    #[Override]
    public function patch(Action $action, array $params): array
    {
        $this->Users->isSelfOrExplode();
        $plan = $this->readOne();
        $title = array_key_exists('title', $params)
            ? $this->validateTitle((string) $params['title'])
            : (string) $plan['title'];
        $date = array_key_exists('date', $params)
            ? $this->validateDate((string) $params['date'])
            : (string) $plan['date'];
        $start = array_key_exists('start_time', $params)
            ? $this->validateTime($params['start_time'])
            : $plan['start_time'];
        $end = array_key_exists('end_time', $params)
            ? $this->validateTime($params['end_time'])
            : $plan['end_time'];
        $this->validateTimeRange($start, $end);

        $sets = array('title = :title', 'date = :date', 'start_time = :start_time', 'end_time = :end_time');
        $req = $this->Db->prepare(
            'UPDATE personal_plans SET ' . implode(', ', $sets) . ', completed = :completed WHERE id = :id AND userid = :userid',
        );
        $req->bindValue(':title', $title);
        $req->bindValue(':date', $date);
        $req->bindValue(':start_time', $start, $start === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
        $req->bindValue(':end_time', $end, $end === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
        $completed = array_key_exists('completed', $params)
            ? (int) filter_var($params['completed'], FILTER_VALIDATE_BOOLEAN)
            : (int) $plan['completed'];
        $planId = (int) $plan['id'];
        $userid = $this->Users->getUserid();
        $req->bindParam(':completed', $completed, PDO::PARAM_INT);
        $req->bindParam(':id', $planId, PDO::PARAM_INT);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $this->Db->execute($req);
        return $this->readOne();
    }

    #[Override]
    public function destroy(bool $recursive = false): bool
    {
        $this->Users->isSelfOrExplode();
        if ($this->id === null) {
            throw new ResourceNotFoundException();
        }
        $sql = 'DELETE FROM personal_plans WHERE id = :id AND userid = :userid';
        $req = $this->Db->prepare($sql);
        $userid = $this->Users->getUserid();
        $req->bindParam(':id', $this->id, PDO::PARAM_INT);
        $req->bindParam(':userid', $userid, PDO::PARAM_INT);
        $this->Db->execute($req);
        if ($req->rowCount() === 0) {
            throw new ResourceNotFoundException();
        }
        return true;
    }

    private function validateTitle(string $title): string
    {
        $title = trim($title);
        if ($title === '') {
            throw new ImproperActionException('A plan title is required.');
        }
        return mb_substr($title, 0, 255);
    }

    private function validateDate(string $date): string
    {
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', trim($date));
        if ($parsed === false || $parsed->format('Y-m-d') !== trim($date)) {
            throw new ImproperActionException('A valid plan date is required.');
        }
        return $parsed->format('Y-m-d');
    }

    private function validateTime(mixed $time): ?string
    {
        if ($time === null) {
            return null;
        }
        $time = trim((string) $time);
        if ($time === '') {
            return null;
        }
        // Accept only a real 24-hour clock time. DateTimeImmutable alone would
        // silently roll values such as 25:00 over to 01:00, which the API must
        // reject rather than persist with a different meaning.
        if (preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/', $time) !== 1) {
            throw new ImproperActionException('A valid plan time is required.');
        }
        return strlen($time) === 5 ? $time . ':00' : $time;
    }

    private function validateTimeRange(?string $start, ?string $end): void
    {
        if ($end !== null && $start === null) {
            throw new ImproperActionException('An end time requires a start time.');
        }
        if ($start !== null && $end !== null && $end < $start) {
            throw new ImproperActionException('The end time cannot be before the start time.');
        }
    }
}
