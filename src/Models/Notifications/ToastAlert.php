<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2025 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Models\Notifications;

use Elabftw\Enums\Notifications;
use Elabftw\Models\Users\Users;

/**
 * Web-only record for an ordinary warning/error that is also shown as a toast.
 * The message is already user-facing text, so it is stored as-is and escaped
 * when rendered in the notification flyout.
 */
final class ToastAlert extends WebOnlyNotifications
{
    protected Notifications $category = Notifications::ToastAlert;

    public function __construct(Users $targetUser, private string $message, private string $type)
    {
        parent::__construct($targetUser);
    }

    protected function getBody(): array
    {
        return array(
            'message' => $this->message,
            'type' => $this->type,
        );
    }
}
