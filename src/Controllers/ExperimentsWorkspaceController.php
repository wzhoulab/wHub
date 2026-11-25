<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2026 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Controllers;

use Elabftw\Elabftw\App;
use Elabftw\Elabftw\Permissions;
use Elabftw\Enums\EntityType;
use Elabftw\Enums\FilterableColumn;
use Elabftw\Enums\Orderby;
use Elabftw\Enums\Sort;
use Elabftw\Enums\State;
use Elabftw\Models\Experiments;
use Elabftw\Models\ExperimentsStatus;
use Elabftw\Models\Projects;
use Elabftw\Params\DisplayParams;
use Override;
use Symfony\Component\HttpFoundation\InputBag;

use function _;
use function array_column;
use function count;
use function http_build_query;
use function max;
use function sprintf;
use function trim;
use function preg_match;
use function array_slice;

/**
 * Stage 4A compact Experiments workspace. Browse scope is separate from
 * search: My/Shared applies only while the query is empty; any query searches
 * all experiments the requester is already authorized to read.
 */
final class ExperimentsWorkspaceController extends AbstractHtmlController
{
    private const int PER_PAGE = 20;

    public function __construct(App $app)
    {
        parent::__construct($app);
    }

    #[Override]
    protected function getTemplate(): string
    {
        return 'experiments-workspace.html';
    }

    #[Override]
    protected function getPageTitle(): string
    {
        return _('Lab Notebook');
    }

    #[Override]
    protected function getData(): array
    {
        $query = $this->app->Request->query;
        $q = trim($query->getString('q'));
        $isSearch = $q !== '';
        $scope = $query->getString('scope') === 'shared' ? 'shared' : 'my';
        $page = max(1, $query->getInt('page'));
        $archived = $query->getBoolean('archived');

        $sortMap = array(
            'title' => Orderby::Title,
            'status' => Orderby::Status,
            'cat' => Orderby::Category,
            'project' => Orderby::Project,
            'lastchange' => Orderby::Lastchange,
        );
        $orderParam = $query->getAlpha('order');
        $isDefaultOrder = !array_key_exists($orderParam, $sortMap);
        if ($isDefaultOrder) {
            $orderParam = Orderby::Lastchange->value;
        }
        $sort = $query->getString('sort') === 'asc' ? Sort::Asc : Sort::Desc;
        $orderby = $sortMap[$orderParam];

        $paramsQuery = $query->all();
        // Force Everything at the DisplayParams level; this workspace applies
        // its own My/Shared/search rules and never inherits a saved Team scope.
        $paramsQuery['scope'] = 3;
        $paramsQuery['limit'] = self::PER_PAGE + 1;
        $paramsQuery['offset'] = ($page - 1) * self::PER_PAGE;
        if (!$isDefaultOrder) {
            $paramsQuery['order'] = $orderParam;
            $paramsQuery['sort'] = $sort->value;
        } else {
            unset($paramsQuery['order'], $paramsQuery['sort']);
        }
        unset($paramsQuery['status'], $paramsQuery['owner'], $paramsQuery['tags'], $paramsQuery['date_from'], $paramsQuery['date_to']);
        $params = new DisplayParams(
            requester: $this->app->Users,
            entityType: EntityType::Experiments,
            query: new InputBag($paramsQuery),
            orderby: $orderby,
            sort: $sort,
            limit: self::PER_PAGE + 1,
            offset: ($page - 1) * self::PER_PAGE,
            states: $archived ? array(State::Normal, State::Archived) : array(State::Normal),
            skipOrderPinned: true,
        );
        $params->runningFirst = $isDefaultOrder;

        if (!$isSearch) {
            if ($scope === 'shared') {
                $params->filterSql .= sprintf(' AND entity.userid <> %d', $this->app->Users->getUserid());
            } else {
                $params->appendFilterSql(FilterableColumn::Owner, $this->app->Users->getUserid());
            }
        }

        $Experiments = new Experiments($this->app->Users);
        $experimentsArr = $Experiments->readShow($params);
        $hasMore = count($experimentsArr) > self::PER_PAGE;
        $experimentsArr = array_slice($experimentsArr, 0, self::PER_PAGE);
        $projectNames = array_column((new Projects($this->app->Users))->readAllStates(), 'name', 'id');
        $users = array_column($this->app->Users->readAllActiveFromTeam(), 'fullname', 'userid');
        foreach ($experimentsArr as &$experiment) {
            $experiment['project_name'] = $projectNames[$experiment['project_id'] ?? 0] ?? null;
            $experiment['owner_name'] = $experiment['fullname'] ?? $users[$experiment['userid']] ?? '';
            $experiment['view_only'] = !(new Permissions($this->app->Users, $experiment))->forEntity()->write;
        }
        unset($experiment);

        $ExperimentsStatus = new ExperimentsStatus($this->app->Teams);
        $sortLinks = array();
        foreach ($sortMap as $field => $unused) {
            $sortLinks[$field] = array(
                'asc' => $this->urlWith(array('order' => $field, 'sort' => 'asc', 'page' => null)),
                'desc' => $this->urlWith(array('order' => $field, 'sort' => 'desc', 'page' => null)),
            );
        }
        return array(
            'pageTitle' => $this->getPageTitle(),
            'q' => $q,
            'isSearch' => $isSearch,
            'scope' => $scope,
            'page' => $page,
            'hasMore' => $hasMore,
            'returnUrl' => $this->urlWith(array()),
            'experimentsArr' => $experimentsArr,
            'statusArr' => $ExperimentsStatus->readAll($ExperimentsStatus->getQueryParams(new InputBag(array('limit' => 9999)))),
            'categoryArr' => $this->app->experimentsCategoryArr,
            'projectsAllArr' => (new Projects($this->app->Users))->readAllStates(),
            'usersArr' => $this->app->Users->readAllActiveFromTeam(),
            'archived' => $archived,
            'currentOrder' => $isDefaultOrder ? '' : $orderParam,
            'currentSort' => $sort->value,
            'isDefaultOrder' => $isDefaultOrder,
            'defaultSortUrl' => $this->urlWith(array('order' => null, 'sort' => null, 'page' => null)),
            'sortLinks' => $sortLinks,
            'selectedCategory' => $query->getString('category'),
            'selectedProject' => $query->getString('project'),
            'canManageTypes' => true,
            'canManageStatuses' => true,
            'hideWorkspaceManage' => true,
            'myUrl' => $this->urlWith(array('scope' => 'my', 'page' => null)),
            'sharedUrl' => $this->urlWith(array('scope' => 'shared', 'page' => null)),
            'clearSearchUrl' => $this->urlWith(array('q' => null, 'page' => null)),
            'prevUrl' => $this->urlWith(array('page' => $page - 1)),
            'nextUrl' => $this->urlWith(array('page' => $page + 1)),
        );
    }

    private function appendDateFilter(DisplayParams $params, string $key, string $operator): void
    {
        $value = $this->app->Request->query->getString($key);
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) === 1) {
            $params->filterSql .= sprintf(" AND entity.date %s '%s'", $operator, $value);
        }
    }

    private function urlWith(array $overrides): string
    {
        $query = $this->app->Request->query->all();
        foreach ($overrides as $key => $value) {
            if ($value === null || $value === '') {
                unset($query[$key]);
            } else {
                $query[$key] = $value;
            }
        }
        $queryString = http_build_query($query);
        return 'experiments.php' . ($queryString === '' ? '' : '?' . $queryString);
    }
}
