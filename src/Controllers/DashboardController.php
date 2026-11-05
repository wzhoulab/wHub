<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2023 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Controllers;

use DateTimeImmutable;
use IntlDateFormatter;
use Elabftw\Elabftw\PermissionsHelper;
use Elabftw\Enums\EntityType;
use Elabftw\Models\Experiments;
use Elabftw\Models\ExperimentsStatus;
use Elabftw\Models\FavTags;
use Elabftw\Models\Items;
use Elabftw\Models\ItemsStatus;
use Elabftw\Models\ItemsTypes;
use Elabftw\Models\Scheduler;
use Elabftw\Models\Templates;
use Elabftw\Models\UserRequestActions;
use Elabftw\Params\DisplayParams;
use Override;
use Symfony\Component\HttpFoundation\InputBag;

use function array_merge;
use function array_unique;
use function array_values;
use function mb_strtolower;
use function trim;
use function _;
use function in_array;
use function sprintf;
use function str_starts_with;

/**
 * For dashboard.php
 */
final class DashboardController extends AbstractHtmlController
{
    private const int SHOWN_NUMBER = 3;

    #[Override]
    protected function getTemplate(): string
    {
        return 'dashboard.html';
    }

    #[Override]
    protected function getPageTitle(): string
    {
        return _('Dashboard');
    }

    #[Override]
    protected function getData(): array
    {
        $Experiments = new Experiments($this->app->Users);
        $Items = new Items($this->app->Users);
        $ItemsTypes = new ItemsTypes($this->app->Users);
        $Templates = new Templates($this->app->Users);
        $now = new DateTimeImmutable();
        $todayStart = $now->setTime(0, 0, 0);
        $todayEnd = $now->setTime(23, 59, 59);
        $Scheduler = new Scheduler(
            $Items,
            start: $todayStart->format('Y-m-d H:i:s'),
            end: $todayEnd->format('Y-m-d H:i:s'),
        );
        $PermissionsHelper = new PermissionsHelper();
        $ExperimentsStatus = new ExperimentsStatus($this->app->Teams);
        $ItemsStatus = new ItemsStatus($this->app->Teams);
        $UserRequestActions = new UserRequestActions($this->app->Users);

        $experimentsStatusArr = $ExperimentsStatus->readAll(
            $ExperimentsStatus->getQueryParams(new InputBag(array('limit' => 9999))),
        );
        $ongoingStatusIds = $this->getOngoingStatusIds($experimentsStatusArr);

        $DisplayParamsTemplates = new DisplayParams($this->app->Users, EntityType::Templates);
        $DisplayParamsItemsTypes = new DisplayParams($this->app->Users, EntityType::ItemsTypes);

        $FavTags = new FavTags($this->app->Users);
        $favTagsArr = $FavTags->readAll();

        // Stage 3C: Home shows the user's actual activity, not last-modified
        // timestamps. Home keeps the newest rows without an age cutoff while
        // View all covers the rolling previous seven days.
        $recentExperimentsArr = $this->withActivityDates(
            $Experiments->readRecentActivity(self::SHOWN_NUMBER),
        );
        $recentItemsArr = $this->withActivityDates(
            $Items->readRecentActivity(self::SHOWN_NUMBER),
        );
        $recentViewsModalArr = $this->withActivityDates(
            $Experiments->readRecentActivity(null, $now->modify('-7 days')),
        );

        return array_merge(
            parent::getData(),
            array(
                'bookingsArr' => $Scheduler->readAll(
                    $Scheduler->getQueryParams(new InputBag(array('eventOwner' => $this->app->Users->getUserid()))),
                ),
                'itemsStatusArr' => $ItemsStatus->readAll(),
                'recentExperimentsArr' => $recentExperimentsArr,
                'recentViewsModalArr' => $recentViewsModalArr,
                'ongoingExperimentsArr' => $Experiments->readOngoingForDashboard($ongoingStatusIds),
                'homeDate' => $this->getHomeDate($now),
                'experimentsStatusArr' => $experimentsStatusArr,
                'favTagsArr' => $favTagsArr,
                'recentItemsArr' => $recentItemsArr,
                'itemsTemplatesArr' => $ItemsTypes->readAllSimple($DisplayParamsItemsTypes),
                'requestActionsArr' => $UserRequestActions->readAllFull(),
                'templatesArr' => $Templates->readAllSimple($DisplayParamsTemplates),
                'usersArr' => $this->app->Users->readAllActiveFromTeam(),
                'visibilityArr' => $PermissionsHelper->getAssociativeArray(),
            ),
        );
    }

    /**
     * Add the display-only localized year/month/day to each activity row.
     *
     * Ordering always uses the stored full timestamp; the card only shows the
     * calendar date, never a time or a relative "x days ago".
     *
     * @param array<int, array<string, mixed>> $rows
     * @return array<int, array<string, mixed>>
     */
    private function withActivityDates(array $rows): array
    {
        foreach ($rows as &$row) {
            $row['activity_date'] = $this->formatActivityDate((string) $row['last_activity_at']);
        }
        return $rows;
    }

    /** Localized calendar date in the same timezone as the rest of Home. */
    private function formatActivityDate(string $timestamp): string
    {
        $date = new DateTimeImmutable($timestamp);
        if (str_starts_with($this->app->getLang(), 'zh')) {
            return sprintf('%s年%s月%s日', $date->format('Y'), $date->format('n'), $date->format('j'));
        }
        $formatter = new IntlDateFormatter(
            $this->app->getLang(),
            IntlDateFormatter::MEDIUM,
            IntlDateFormatter::NONE,
            $date->getTimezone(),
            IntlDateFormatter::GREGORIAN,
        );
        return $formatter->format($date) ?: $date->format('M j, Y');
    }

    /** Full localized date in the same instance timezone as Today's bookings. */
    private function getHomeDate(DateTimeImmutable $now): string
    {
        $locale = $this->app->getLang();
        // The ICU build used by eLabFTW may only ship English locale data;
        // Chinese weekdays are therefore resolved explicitly, keeping the
        // date in the same instance timezone as Today's bookings.
        if (str_starts_with($locale, 'zh')) {
            $weekdays = array('日', '一', '二', '三', '四', '五', '六');
            return sprintf(
                '%s年%s月%s日 · 星期%s',
                $now->format('Y'),
                $now->format('n'),
                $now->format('j'),
                $weekdays[(int) $now->format('w')],
            );
        }
        $formatter = new IntlDateFormatter(
            $locale,
            IntlDateFormatter::FULL,
            IntlDateFormatter::NONE,
            $now->getTimezone(),
            IntlDateFormatter::GREGORIAN,
        );
        $formatter->setPattern('EEEE, MMMM d, yyyy');
        return $formatter->format($now) ?: $now->format('l, F j, Y');
    }

    /**
     * Resolve the configured ongoing status for the current team. The default
     * team status set is created with the translated "Running" label; accept
     * that label both translated and in the source language, case-insensitively.
     *
     * @param array<int, array<string, mixed>> $statuses
     * @return int[]
     */
    private function getOngoingStatusIds(array $statuses): array
    {
        $labels = array_values(array_unique(array('running', mb_strtolower(_('Running')))));
        $ids = array();
        foreach ($statuses as $status) {
            if ((int) ($status['is_current_team'] ?? 0) !== 1) {
                continue;
            }
            if (in_array(mb_strtolower(trim((string) $status['title'])), $labels, true)) {
                $ids[] = (int) $status['id'];
            }
        }
        return array_values(array_unique($ids));
    }
}
