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
use Elabftw\Enums\Sort;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Interfaces\ControllerInterface;
use Elabftw\Models\Experiments;
use Elabftw\Models\ExperimentsStatus;
use Elabftw\Models\Projects;
use Elabftw\Params\DisplayParams;
use Override;
use Symfony\Component\HttpFoundation\InputBag;
use Symfony\Component\HttpFoundation\Response;

use function _;
use function count;
use function max;
use function array_column;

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
        $displayParams = new DisplayParams(
            requester: $this->app->Users,
            entityType: EntityType::Experiments,
            query: $this->app->Request->query,
            orderby: Orderby::CreatedAt,
            sort: Sort::Desc,
            limit: $limit,
            offset: ($page - 1) * $limit,
        );
        // DisplayParams has already consumed category/status; add this project.
        $displayParams->appendFilterSql(FilterableColumn::Project, $id);
        $Experiments = new Experiments($this->app->Users);
        $experimentsArr = $Experiments->readShow($displayParams);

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
            $candidateExperimentsArr = $Experiments->readShow($candidateParams);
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
            'hasNext' => count($experimentsArr) >= $limit,
            'mode' => 'project',
        );
    }
}
