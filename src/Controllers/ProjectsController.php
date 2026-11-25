<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2025 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Controllers;

use Elabftw\Elabftw\App;
use Elabftw\Enums\EntityType;
use Elabftw\Enums\FilterableColumn;
use Elabftw\Enums\Orderby;
use Elabftw\Enums\Scope;
use Elabftw\Enums\Sort;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Interfaces\ControllerInterface;
use Elabftw\Models\Experiments;
use Elabftw\Models\Projects;
use Elabftw\Params\DisplayParams;
use Elabftw\Services\WorkspaceReturnPath;
use Override;
use Symfony\Component\HttpFoundation\InputBag;
use Symfony\Component\HttpFoundation\Response;

use function _;
use function array_slice;
use function count;
use function http_build_query;
use function max;
use function trim;
use function array_key_exists;
use function asort;

/**
 * Owner-scoped Projects list and Project details, reached from Experiments
 * browsing (experiments.php?mode=projects / mode=project).
 */
final class ProjectsController implements ControllerInterface
{
    public function __construct(private App $app) {}

    #[Override]
    public function getResponse(): Response
    {
        $mode = $this->app->Request->query->getAlpha('mode');
        $Response = new Response();
        $Response->prepare($this->app->Request);
        if ($mode === 'project') {
            $Response->setContent($this->app->render('project.html', $this->projectData()));
            return $Response;
        }
        $Response->setContent($this->app->render('projects.html', $this->listData()));
        return $Response;
    }

    private function listData(): array
    {
        $archived = $this->app->Request->query->getBoolean('archived');
        $scope = $this->app->Request->query->getString('scope') === 'shared' ? 'shared' : 'my';
        $Projects = new Projects($this->app->Users);
        return array(
            'pageTitle' => _('Projects'),
            'archived' => $archived,
            'scope' => $scope,
            'projectsArr' => $Projects->readAll($Projects->getQueryParams(new InputBag(array('archived' => $archived ? 1 : 0, 'scope' => $scope)))),
            'favoriteProjectsArr' => $Projects->readFavorites(),
            'projectsReturnUrl' => $this->projectsListUrl(),
        );
    }

    private function projectData(): array
    {
        $id = (int) $this->app->Request->query->getInt('id');
        if ($id <= 0) {
            throw new ResourceNotFoundException();
        }
        $Projects = new Projects($this->app->Users, $id);
        $project = $Projects->readOne();
        $membersArr = $Projects->readMembers();
        $canManage = (bool) $project['can_manage'];
        $editMode = $canManage && $this->app->Request->query->getBoolean('edit');

        $page = max(1, $this->app->Request->query->getInt('page'));
        $limit = max(1, (int) $this->app->Users->userData['limit_nb']);
        $fetchLimit = $limit + 1;
        $q = trim($this->app->Request->query->getString('q'));
        $selectedCategory = $this->app->Request->query->getString('category');
        $selectedOwner = $this->app->Request->query->getString('owner');

        $sortMap = array(
            'title' => Orderby::Title,
            'status' => Orderby::Status,
            'cat' => Orderby::Category,
            'user' => Orderby::User,
            'lastchange' => Orderby::Lastchange,
        );
        $orderParam = $this->app->Request->query->getAlpha('order');
        $isDefaultOrder = !array_key_exists($orderParam, $sortMap);
        if ($isDefaultOrder) {
            $orderParam = Orderby::Lastchange->value;
        }
        $sortParam = $this->app->Request->query->getAlpha('sort') === Sort::Asc->value ? Sort::Asc->value : Sort::Desc->value;

        $paramsQuery = $this->app->Request->query->all();
        $paramsQuery['scope'] = Scope::Everything->value;
        $paramsQuery['limit'] = $fetchLimit;
        $paramsQuery['offset'] = ($page - 1) * $limit;
        if (!$isDefaultOrder) {
            $paramsQuery['order'] = $orderParam;
            $paramsQuery['sort'] = $sortParam;
        } else {
            unset($paramsQuery['order'], $paramsQuery['sort']);
        }
        unset($paramsQuery['status'], $paramsQuery['edit'], $paramsQuery['add']);
        $displayParams = new DisplayParams(
            requester: $this->app->Users,
            entityType: EntityType::Experiments,
            query: new InputBag($paramsQuery),
            orderby: $sortMap[$orderParam],
            sort: Sort::from($sortParam),
            limit: $fetchLimit,
            offset: ($page - 1) * $limit,
            skipOrderPinned: true,
        );
        $displayParams->runningFirst = $isDefaultOrder;
        $displayParams->appendFilterSql(FilterableColumn::Project, $id);
        $Experiments = new Experiments($this->app->Users);
        $experimentsArr = $Experiments->readShow($displayParams);
        $hasNext = count($experimentsArr) > $limit;
        $experimentsArr = array_slice($experimentsArr, 0, $limit);

        // Owner filter choices come only from Experiments visible to this
        // requester in this Project, not from every team member.
        $ownerParams = new DisplayParams(
            requester: $this->app->Users,
            entityType: EntityType::Experiments,
            query: new InputBag(array('scope' => Scope::Everything->value)),
            orderby: Orderby::Lastchange,
            sort: Sort::Desc,
            limit: 0,
            states: array(\Elabftw\Enums\State::Normal),
            skipOrderPinned: true,
        );
        $ownerParams->appendFilterSql(FilterableColumn::Project, $id);
        $visibleExperiments = (new Experiments($this->app->Users))->readShow($ownerParams);
        $visibleOwnersArr = array();
        foreach ($visibleExperiments as $visibleExperiment) {
            $visibleOwnersArr[(int) $visibleExperiment['userid']] = $visibleExperiment['fullname'] ?? '';
        }
        asort($visibleOwnersArr);

        $projectUrlWith = fn(array $overrides): string => $this->projectUrlWith($id, $overrides);
        $sortLinks = array();
        foreach ($sortMap as $field => $unused) {
            $sortLinks[$field] = array(
                'asc' => $projectUrlWith(array('order' => $field, 'sort' => Sort::Asc->value, 'page' => null)),
                'desc' => $projectUrlWith(array('order' => $field, 'sort' => Sort::Desc->value, 'page' => null)),
            );
        }

        $defaultQuery = $this->app->Request->query->all();
        unset($defaultQuery['order'], $defaultQuery['sort'], $defaultQuery['page']);
        $defaultSortUrl = 'experiments.php?' . http_build_query($defaultQuery);
        return array(
            'pageTitle' => (string) $project['name'],
            'project' => $project,
            'membersArr' => $membersArr,
            'usersArr' => $this->app->Users->readAllActiveFromTeam(),
            'canManage' => $canManage,
            'canTransfer' => $Projects->canTransferOwnership(),
            'canDeleteProject' => $Projects->canDelete(),
            'experimentCount' => $Projects->countExperiments(),
            'isFavorite' => (bool) ($project['is_favorite'] ?? false),
            'editMode' => $editMode,
            'experimentsArr' => $experimentsArr,
            'categoryArr' => $this->app->experimentsCategoryArr,
            'visibleOwnersArr' => $visibleOwnersArr,
            'page' => $page,
            'limit' => $limit,
            'q' => $q,
            'selectedCategory' => $selectedCategory,
            'selectedOwner' => $selectedOwner,
            'currentOrder' => $isDefaultOrder ? '' : $orderParam,
            'currentSort' => $sortParam,
            'isDefaultOrder' => $isDefaultOrder,
            'defaultSortUrl' => $defaultSortUrl,
            'sortLinks' => $sortLinks,
            'hasNext' => $hasNext,
            'backUrl' => WorkspaceReturnPath::sanitize(
                $this->app->Request->query->getString('return'),
                'experiments.php?mode=projects',
            ),
            'returnUrl' => $projectUrlWith(array()),
            'clearFiltersUrl' => $projectUrlWith(array('q' => null, 'category' => null, 'owner' => null, 'page' => null)),
            'prevUrl' => $page > 1 ? $projectUrlWith(array('page' => $page - 1)) : null,
            'nextUrl' => $hasNext ? $projectUrlWith(array('page' => $page + 1)) : null,
            'editUrl' => $projectUrlWith(array('edit' => 1)),
            'cancelEditUrl' => $projectUrlWith(array()),
            'mode' => 'project',
        );
    }

    private function projectUrlWith(int $projectId, array $overrides): string
    {
        $query = $this->app->Request->query->all();
        $query['mode'] = 'project';
        $query['id'] = $projectId;
        unset($query['edit'], $query['add'], $query['status']);
        foreach ($overrides as $key => $value) {
            if ($value === null || $value === '') {
                unset($query[$key]);
            } else {
                $query[$key] = $value;
            }
        }
        if (isset($query['page']) && (int) $query['page'] <= 1) {
            unset($query['page']);
        }
        return 'experiments.php?' . http_build_query($query);
    }

    private function projectsListUrl(): string
    {
        $query = $this->app->Request->query->all();
        $query['mode'] = 'projects';
        unset($query['id'], $query['return']);
        return 'experiments.php?' . http_build_query($query);
    }
}
