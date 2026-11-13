<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @author Marcel Bolten <github@marcelbolten.de>
 * @copyright 2024 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Enums;

use Elabftw\Exceptions\ImproperActionException;

use function array_map;
use function array_merge;

enum ApiSubModels: string
{
    case Branding = 'branding';
    case Comments = 'comments';
    case CompoundsLinks = 'compounds_links';
    case Containers = 'containers';
    case ExperimentsCategories = 'experiments_categories';
    case ExperimentsLinks = 'experiments_links';
    case ExperimentsStatus = 'experiments_status';
    case Grants = 'grants';
    case Events = 'events';
    case ResourcesCategories = 'resources_categories';
    case IdpsCerts = 'certs';
    case IdpsEndpoints = 'endpoints';
    case ItemsLinks = 'items_links';
    case ItemsStatus = 'items_status';
    case Notifications = 'notifications';
    case PersonalPlans = 'personal_plans';
    case ProcurementRequests = 'procurement_requests';
    case Projects = 'projects';
    case RequestActions = 'request_actions';
    case Revisions = 'revisions';
    case Rors = 'rors';
    case SigKeys = 'sig_keys';
    case Sop = 'sop';
    case Status = 'status';
    case Steps = 'steps';
    case Tags = 'tags';
    case Teamgroups = 'teamgroups';
    case Uploads = 'uploads';

    public static function validSubModelsForEndpoint(ApiEndpoint $apiEndpoint): array
    {
        return match ($apiEndpoint) {
            ApiEndpoint::Experiments,
            ApiEndpoint::Items,
            ApiEndpoint::ItemsTypes => self::getAbstractEntityCases(),
            ApiEndpoint::ExperimentsTemplates => array_merge(self::getAbstractEntityCases(), array(self::Grants->value, self::Sop->value)),
            ApiEndpoint::Teams => self::getTeamsCases(),
            ApiEndpoint::Users => self::getUsersCases(),
            ApiEndpoint::Event => self::getSchedulerCases(),
            ApiEndpoint::Idps => self::getIdpsCases(),
            ApiEndpoint::Instance => self::getInstanceCases(),
            default => throw new ImproperActionException('Incorrect endpoint.'),
        };
    }

    private static function getAbstractEntityCases(): array
    {
        return array_map(
            fn(self $case): string => $case->value,
            array(
                self::Comments,
                self::ExperimentsLinks,
                self::CompoundsLinks,
                self::ItemsLinks,
                self::RequestActions,
                self::Revisions,
                self::Steps,
                self::Containers,
                self::Tags,
                self::Uploads,
            ),
        );
    }

    private static function getTeamsCases(): array
    {
        return array_map(
            fn(self $case): string => $case->value,
            array(
                self::ExperimentsCategories,
                self::ExperimentsStatus,
                self::ResourcesCategories,
                self::ItemsStatus,
                self::ProcurementRequests,
                self::Rors,
                self::Status,
                self::Tags,
                self::Teamgroups,
            ),
        );
    }

    private static function getUsersCases(): array
    {
        return array_map(
            fn(self $case): string => $case->value,
            array(
                self::Notifications,
                self::PersonalPlans,
                self::Projects,
                self::RequestActions,
                self::SigKeys,
                self::Rors,
                self::Uploads,
            ),
        );
    }

    private static function getSchedulerCases(): array
    {
        return array_map(
            fn(self $case): string => $case->value,
            array(
                self::Notifications,
            ),
        );
    }

    private static function getIdpsCases(): array
    {
        return array_map(
            fn(self $case): string => $case->value,
            array(
                self::IdpsCerts,
                self::IdpsEndpoints,
            ),
        );
    }

    private static function getInstanceCases(): array
    {
        return array_map(
            fn(self $case): string => $case->value,
            array(
                self::Branding,
                self::Rors,
            ),
        );
    }
}
