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
use Elabftw\Models\ExperimentsStatus;
use Elabftw\Models\Projects;
use Elabftw\Params\DisplayParams;
use Elabftw\Services\WorkspaceReturnPath;
use Override;
use Symfony\Component\HttpFoundation\InputBag;
use Symfony\Component\HttpFoundation\Response;

use function _;
use function array_column;
use function array_slice;
use function count;
use function http_build_query;
use function max;
use function trim;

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
        $projectsAllArr = $Projects->readAllStates();
        $membersArr = $Projects->readMembers();

        $page = max(1, $this->app->Request->query->getInt('page'));
        $limit = max(1, (int) $this->app->Users->userData['limit_nb']);
        $q = trim($this->app->Request->query->getString('q'));
        $fetchLimit = $limit + 1;
        $paramsQuery = $this->app->Request->query->all();
        // Project-derived READ must not be narrowed by the user's saved
        // My/Shared scope preference; the Project id, SQL READ predicate and
        // Project access check remain authoritative.
        $paramsQuery['scope'] = Scope::Everything->value;
        $paramsQuery['limit'] = $fetchLimit;
        $paramsQuery['offset'] = ($page - 1) * $limit;
        $displayParams = new DisplayParams(
            requester: $this->app->Users,
            entityType: EntityType::Experiments,
            query: new InputBag($paramsQuery),
            orderby: Orderby::CreatedAt,
            sort: Sort::Desc,
            limit: $fetchLimit,
            offset: ($page - 1) * $limit,
        );
        // DisplayParams has already consumed category/status/q; add this project.
        $displayParams->appendFilterSql(FilterableColumn::Project, $id);
        $Experiments = new Experiments($this->app->Users);
        $experimentsArr = $Experiments->readShow($displayParams);
        $hasNext = count($experimentsArr) > $limit;
        $experimentsArr = array_slice($experimentsArr, 0, $limit);

        // Minimal single-selection candidates: the current user's own entries.
        // Existing list/permission query is reused, not a parallel query.
        $candidateExperimentsArr = array();
        if ($this->app->Users->isAdmin || (int) ($this->app->Teams->teamArr['users_canwrite_experiments'] ?? 0) === 1) {
            $candidateParams = new DisplayParams(
                requester: $this->app->Users,
                entityType: EntityType::Experiments,
                query: new InputBag(array('owner' => $this->app->Users->getUserid(), 'limit' => 200)),
                orderby: Orderby::CreatedAt,
                sort: Sort::Desc,
                limit: 200,
            );
            // Use a separate instance: the directory query above may have
            // registered search bind values that must not leak into this
            // unfiltered candidate query.
            $candidateExperimentsArr = (new Experiments($this->app->Users))->readShow($candidateParams);
        }
        $projectNames = array_column($projectsAllArr, 'name', 'id');
        foreach ($candidateExperimentsArr as &$candidate) {
            $candidate['project_name'] = $projectNames[$candidate['project_id'] ?? 0] ?? null;
        }
        unset($candidate);

        $ExperimentsStatus = new ExperimentsStatus($this->app->Teams);
        return array(
            'pageTitle' => (string) $project['name'],
            'project' => $project,
            'membersArr' => $membersArr,
            'usersArr' => $this->app->Users->readAllActiveFromTeam(),
            'canManage' => (bool) $project['can_manage'],
            'canTransfer' => $Projects->canTransferOwnership(),
            'projectsAllArr' => $projectsAllArr,
            'experimentsArr' => $experimentsArr,
            'candidateExperimentsArr' => $candidateExperimentsArr,
            'categoryArr' => $this->app->experimentsCategoryArr,
            'statusArr' => $ExperimentsStatus->readAll($ExperimentsStatus->getQueryParams(new InputBag(array('limit' => 9999)))),
            'page' => $page,
            'limit' => $limit,
            'q' => $q,
            'hasNext' => $hasNext,
            'backUrl' => WorkspaceReturnPath::sanitize(
                $this->app->Request->query->getString('return'),
                'experiments.php?mode=projects',
            ),
            'returnUrl' => $this->projectUrlWith($id, array()),
            'clearSearchUrl' => $this->projectUrlWith($id, array('q' => null, 'page' => null)),
            'prevUrl' => $page > 1 ? $this->projectUrlWith($id, array('page' => $page - 1)) : null,
            'nextUrl' => $hasNext ? $this->projectUrlWith($id, array('page' => $page + 1)) : null,
            'mode' => 'project',
        );
    }

    private function projectUrlWith(int $projectId, array $overrides): string
    {
        $query = $this->app->Request->query->all();
        $query['mode'] = 'project';
        $query['id'] = $projectId;
        unset($query['return']);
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
