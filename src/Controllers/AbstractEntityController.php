<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2012 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Controllers;

use Elabftw\Elabftw\App;
use Elabftw\Elabftw\Metadata;
use Elabftw\Elabftw\PermissionsHelper;
use Elabftw\Elabftw\Tools;
use Elabftw\Enums\AccessType;
use Elabftw\Enums\BodyContentType;
use Elabftw\Enums\Classification;
use Elabftw\Enums\Currency;
use Elabftw\Enums\EntityType;
use Elabftw\Enums\Meaning;
use Elabftw\Enums\Orderby;
use Elabftw\Enums\RequestableAction;
use Elabftw\Enums\Sort;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Interfaces\ControllerInterface;
use Elabftw\Models\AbstractEntity;
use Elabftw\Models\Config;
use Elabftw\Models\ExperimentsStatus;
use Elabftw\Models\FavTags;
use Elabftw\Models\ItemsStatus;
use Elabftw\Models\ItemsTypes;
use Elabftw\Models\MethodGrants;
use Elabftw\Models\MethodSopHistory;
use Elabftw\Models\Pins;
use Elabftw\Models\Projects;
use Exception;
use Elabftw\Models\RequestActions;
use Elabftw\Models\StorageUnits;
use Elabftw\Models\TeamGroups;
use Elabftw\Models\TeamTags;
use Elabftw\Models\Templates;
use Elabftw\Models\UserActivity;
use Elabftw\Models\UserRequestActions;
use Elabftw\Params\DisplayParams;
use Elabftw\Params\BaseQueryParams;
use Elabftw\Services\WorkspaceReturnPath;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Response;
use Override;
use Symfony\Component\HttpFoundation\InputBag;

use function sprintf;
use function _;
use function array_filter;
use function pathinfo;
use function strtolower;
use function http_build_query;
use function trim;
use function array_key_exists;
use function array_values;
use function ctype_digit;

/**
 * For displaying an entity in show, view or edit mode
 * Preloads shared data like templates (experiments/items), statuses, team info.
 */
abstract class AbstractEntityController implements ControllerInterface
{
    // is the main category of current entity type, can be experimentsCategoryArr or itemsCategoryArr
    protected array $categoryArr = array();

    protected array $experimentsStatusArr = array();

    protected array $itemsStatusArr = array();

    protected array $statusArr = array();

    protected array $visibilityArr = array();

    protected array $classificationArr = array();

    protected array $meaningArr = array();

    protected array $requestableActionArr = array();

    protected array $currencyArr = array();

    protected array $scopedTeamgroupsArr = array();

    public function __construct(protected App $App, protected AbstractEntity $Entity)
    {
        $TeamGroups = new TeamGroups($this->Entity->Users);
        $PermissionsHelper = new PermissionsHelper();
        $this->visibilityArr = $PermissionsHelper->getAssociativeArray();
        $this->classificationArr = Classification::getAssociativeArray();
        $this->meaningArr = Meaning::getAssociativeArray();
        $this->requestableActionArr = RequestableAction::getAssociativeArray();
        $this->currencyArr = Currency::getAssociativeArray();
        $this->scopedTeamgroupsArr = $TeamGroups->readScopedTeamgroups();
        $ExperimentsStatus = new ExperimentsStatus($App->Teams);
        $this->experimentsStatusArr = $ExperimentsStatus->readAll($ExperimentsStatus->getQueryParams(new InputBag(array('limit' => 9999))));
        $ItemsStatus = new ItemsStatus($this->App->Teams);
        $this->itemsStatusArr = $ItemsStatus->readAll($ItemsStatus->getQueryParams(new InputBag(array('limit' => 9999))));
    }

    #[Override]
    public function getResponse(): Response
    {
        return match ($this->App->Request->query->getAlpha('mode')) {
            'view' => $this->view(),
            'edit' => $this->edit(),
            'changelog' => $this->changelog(),
            default => $this->show(),
        };
    }

    /**
     * Show mode (several items displayed). Default view.
     */
    public function show(): Response
    {
        if ($this->Entity->entityType === EntityType::Templates) {
            return $this->showTemplates();
        }
        // used to get all tags for top page tag filter
        $TeamTags = new TeamTags($this->App->Users, $this->App->Users->userData['team']);
        // read all based on query parameters or user defaults
        $orderBy = Orderby::tryFrom($this->App->Users->userData['orderby']) ?? Orderby::Lastchange;
        $skipOrderPinned = $this->App->Request->query->getBoolean('skip_pinned');
        $DisplayParams = new DisplayParams(
            requester: $this->App->Users,
            entityType: $this->Entity->entityType,
            query: $this->App->Request->query,
            orderby: $orderBy,
            sort: Sort::tryFrom($this->App->Users->userData['sort']) ?? Sort::Desc,
            limit: $this->App->Users->userData['limit_nb'],
            skipOrderPinned: $skipOrderPinned,
        );

        // store the query parameters in the Session
        $this->App->Session->set('lastquery', $this->App->Request->getQueryString());

        // FAVTAGS
        $FavTags = new FavTags($this->App->Users);
        $favTagsArr = $FavTags->readAll();

        $template = 'show.html';
        $UserRequestActions = new UserRequestActions($this->App->Users);

        $renderArr = array(
            'DisplayParams' => $DisplayParams,
            'Entity' => $this->Entity,
            'categoryArr' => $this->categoryArr,
            'statusArr' => $this->statusArr,
            'favTagsArr' => $favTagsArr,
            'pageTitle' => $this->getPageTitle(),
            'requestActionsArr' => $UserRequestActions->readAllFull(),
            'scopedTeamgroupsArr' => $this->scopedTeamgroupsArr,
            'teamsArr' => $this->App->Teams->readAllVisible(),
            // get all the tags for the top search bar
            'tagsArrForSelect' => $TeamTags->readAll(),
            'usersArr' => $this->App->Users->readAllFromTeam(),
            'visibilityArr' => $this->visibilityArr,
        );
        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render($template, $renderArr));

        return $Response;
    }

    abstract protected function getPageTitle(): string;

    /** Current Project association, if it is still readable by this user. */
    protected function getCurrentProject(): ?array
    {
        $projectId = $this->Entity->entityData['project_id'] ?? null;
        if (empty($projectId)) {
            return null;
        }
        try {
            return (new Projects($this->App->Users, (int) $projectId))->readOne();
        } catch (Exception) {
            return null;
        }
    }

    // empty by default because only for items
    protected function getEntityProcurementRequestsArr(): array
    {
        return array();
    }

    /**
     * Read-only representation of the persisted working spreadsheet for view.html.
     * Returns state=none when no workbook exists, invalid for unreadable data,
     * and ready with trimmed sheets/rows/cells otherwise.
     */
    private function getReadOnlySpreadsheet(): array
    {
        $raw = $this->Entity->entityData['metadata'] ?? null;
        if (!is_string($raw) || trim($raw) === '') {
            return array('state' => 'none');
        }
        $decodedObject = json_decode($raw);
        if (!is_object($decodedObject)) {
            return array('state' => 'invalid');
        }
        $metadata = json_decode($raw, true);
        if (!is_array($metadata)) {
            return array('state' => 'invalid');
        }
        if (!array_key_exists('wzhoulab_working_spreadsheet', $metadata)) {
            return array('state' => 'none');
        }
        $workbook = $metadata['wzhoulab_working_spreadsheet'];
        if (!is_array($workbook)) {
            return array('state' => 'invalid');
        }
        $sheets = array();
        $totalCells = 0;
        foreach ($workbook as $worksheet) {
            if (!is_array($worksheet)
                || !is_string($worksheet['name'] ?? null)
                || !is_array($worksheet['data'] ?? null)) {
                return array('state' => 'invalid');
            }
            $rows = array();
            $maxWidth = 0;
            $lastNonEmptyRow = -1;
            $hasFormulas = false;
            foreach ($worksheet['data'] as $row) {
                if (!is_array($row)) {
                    return array('state' => 'invalid');
                }
                $hasValue = false;
                $cells = array();
                foreach ($row as $cell) {
                    if (!is_scalar($cell) && $cell !== null) {
                        return array('state' => 'invalid');
                    }
                    if ($cell === null) {
                        $display = array('text' => '∅', 'kind' => 'null');
                        // An explicitly stored null is meaningful; do not trim
                        // the row as if it were unused empty-string filler.
                        $hasValue = true;
                    } elseif (is_bool($cell)) {
                        $display = array('text' => $cell ? 'TRUE' : 'FALSE', 'kind' => 'boolean');
                        $hasValue = true;
                    } elseif (is_string($cell) && str_starts_with($cell, '=')) {
                        $display = array('text' => $cell, 'kind' => 'formula');
                        $hasFormulas = true;
                        $hasValue = true;
                    } else {
                        $display = array('text' => (string) $cell, 'kind' => 'value');
                        if ($cell !== '') {
                            $hasValue = true;
                        }
                    }
                    $cells[] = $display;
                }
                if ($hasValue) {
                    $lastNonEmptyRow = count($rows);
                }
                $maxWidth = max($maxWidth, count($cells));
                $rows[] = $cells;
                $totalCells += count($cells);
                if ($totalCells > 1_000_000) {
                    return array('state' => 'invalid');
                }
            }
            $rows = array_slice($rows, 0, $lastNonEmptyRow + 1);
            $columns = array();
            for ($index = 0; $index < $maxWidth; $index += 1) {
                $value = $index + 1;
                $name = '';
                while ($value > 0) {
                    $remainder = ($value - 1) % 26;
                    $name = chr(65 + $remainder) . $name;
                    $value = intdiv($value - 1, 26);
                }
                $columns[] = $name;
            }
            $sheets[] = array(
                'name' => $worksheet['name'],
                'rows' => $rows,
                'columns' => $columns,
                'hasFormulas' => $hasFormulas,
            );
            if (count($sheets) > 100) {
                return array('state' => 'invalid');
            }
        }
        return array('state' => 'ready', 'sheets' => $sheets);
    }

    /**
     * View mode (one item displayed)
     */
    protected function view(): Response
    {
        // Stage 4I: every Method reader gets the read-first Overview.
        if ($this->Entity->entityType === EntityType::Templates) {
            return $this->methodOverview();
        }
        // Stage 4B/4K: Normal Experiments always use the unified document.
        // Authorized writers get the active editor; locked and other
        // authorized read-only users get the same layout without controls.
        if ($this->Entity->entityType === EntityType::Experiments
            && (int) $this->Entity->entityData['state'] === \Elabftw\Enums\State::Normal->value) {
            $this->recordViewActivity();
            if (!$this->Entity->isReadOnly) {
                return $this->edit();
            }
            return $this->experimentReadOnly();
        }
        $this->recordViewActivity();
        $RequestActions = new RequestActions($this->App->Users, $this->Entity);
        // the mode parameter is for the uploads tpl
        $renderArr = array(
            'categoryArr' => $this->categoryArr,
            'classificationArr' => $this->classificationArr,
            'currencyArr' => $this->currencyArr,
            'Entity' => $this->Entity,
            'entityProcurementRequestsArr' => $this->getEntityProcurementRequestsArr(),
            'entityRequestActionsArr' => $RequestActions->readAllFull(),
            'pageTitle' => $this->getPageTitle(),
            'mode' => 'view',
            'hideTitle' => true,
            'backUrl' => WorkspaceReturnPath::sanitize($this->App->Request->query->getString('return')),
            'experimentDocument' => $this->Entity->entityType === EntityType::Experiments,
            'readOnlySpreadsheet' => $this->getReadOnlySpreadsheet(),
            'templateDocument' => $this->Entity->entityType === EntityType::Templates,
            'documentReadOnly' => $this->Entity->entityType === EntityType::Experiments
                && (int) $this->Entity->entityData['userid'] !== $this->App->Users->userid,
            'canShareExperiment' => false,
            'currentProject' => $this->getCurrentProject(),
            'teamsArr' => $this->App->Teams->readAllVisible(),
            'scopedTeamgroupsArr' => $this->scopedTeamgroupsArr,
            'meaningArr' => $this->meaningArr,
            'requestableActionArr' => $this->requestableActionArr,
            'storageUnitsArr' => new StorageUnits($this->App->Users, Config::getConfig()->configArr['inventory_require_edit_rights'] === '1')->readAllRecursive(),
            'usersArr' => $this->App->Users->readAllActiveFromTeam(),
            'visibilityArr' => $this->visibilityArr,
        );

        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render('view.html', $renderArr));

        return $Response;
    }

    /** Unified Experiment document for locked or other authorized read-only readers. */
    private function experimentReadOnly(): Response
    {
        $renderArr = array(
            'Entity' => $this->Entity,
            'pageTitle' => $this->getPageTitle(),
            'mode' => 'view',
            'hideTitle' => true,
            'backUrl' => WorkspaceReturnPath::sanitize($this->App->Request->query->getString('return')),
            'experimentDocument' => true,
            'documentReadOnly' => true,
            'showDocumentTitle' => true,
            'readOnlySpreadsheet' => $this->getReadOnlySpreadsheet(),
            'canShareExperiment' => false,
            'currentProject' => $this->getCurrentProject(),
            'usersArr' => $this->App->Users->readAllActiveFromTeam(),
            'teamTagsArr' => array(),
            'visibilityArr' => $this->visibilityArr,
            'requestableActionArr' => $this->requestableActionArr,
        );

        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render('experiment-readonly.html', $renderArr));

        return $Response;
    }

    /**
     * Edit mode
     */
    protected function edit(): Response
    {
        if ($this->Entity->entityType === EntityType::Templates) {
            return $this->methodEdit();
        }
        // redirect to view mode if we don't have edit access
        if ($this->Entity->isReadOnly) {
            if (!isset($this->Entity->id)) {
                throw new ResourceNotFoundException();
            }
            $redirectQuery = array(
                'mode' => 'view',
                'id' => $this->Entity->id,
            );
            $return = trim($this->App->Request->query->getString('return'));
            if ($return !== '') {
                $redirectQuery['return'] = $return;
            }
            return new RedirectResponse(sprintf(
                '%s?%s',
                $this->Entity->entityType->toPage(),
                http_build_query($redirectQuery),
            ), Response::HTTP_SEE_OTHER); // 303
        }
        // all entities are in exclusive edit mode as of march 2025. See #5568
        $this->Entity->ExclusiveEditMode->activate();

        $TeamTags = new TeamTags($this->App->Users);
        $RequestActions = new RequestActions($this->App->Users, $this->Entity);

        $Metadata = new Metadata($this->Entity->entityData['metadata']);
        $baseQueryParams = new BaseQueryParams($this->App->Request->query);
        // used in field builder modal, TODO we might want to make it dynamic loading later
        $Templates = new Templates($this->App->Users);
        $ItemsTypes = new ItemsTypes($this->App->Users);
        $DisplayParamsTemplates = new DisplayParams($this->App->Users, EntityType::Templates);
        $DisplayParamsItemsTypes = new DisplayParams($this->App->Users, EntityType::ItemsTypes);
        $renderArr = array(
            'categoryArr' => $this->categoryArr,
            'classificationArr' => $this->classificationArr,
            'currencyArr' => $this->currencyArr,
            'Entity' => $this->Entity,
            'entityProcurementRequestsArr' => $this->getEntityProcurementRequestsArr(),
            'entityRequestActionsArr' => $RequestActions->readAllFull(),
            'hideTitle' => true,
            'backUrl' => WorkspaceReturnPath::sanitize($this->App->Request->query->getString('return')),
            'metadataGroups' => $Metadata->getGroups(),
            'mode' => 'edit',
            'experimentDocument' => $this->Entity->entityType === EntityType::Experiments,
            'templateDocument' => $this->Entity->entityType === EntityType::Templates,
            'documentReadOnly' => false,
            'canShareExperiment' => (int) $this->Entity->entityData['userid'] === $this->App->Users->userid || $this->App->Users->isAdmin,
            'currentProject' => $this->getCurrentProject(),
            'pageTitle' => $this->getPageTitle(),
            'statusArr' => $this->statusArr,
            'teamsArr' => $this->App->Teams->readAllVisible(),
            'teamTagsArr' => $TeamTags->readAll($baseQueryParams),
            'scopedTeamgroupsArr' => $this->scopedTeamgroupsArr,
            'meaningArr' => $this->meaningArr,
            'requestableActionArr' => $this->requestableActionArr,
            'storageUnitsArr' => new StorageUnits($this->App->Users, Config::getConfig()->configArr['inventory_require_edit_rights'] === '1')->readAllRecursive(),
            'templatesArr' => $Templates->readAllSimple($DisplayParamsTemplates),
            'itemsTemplatesArr' => $ItemsTypes->readAllSimple($DisplayParamsItemsTypes),
            'usersArr' => $this->App->Users->readAllActiveFromTeam(),
            'visibilityArr' => $this->visibilityArr,
        );

        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render('edit.html', $renderArr));
        return $Response;
    }

    protected function changelog(): Response
    {
        // check permissions
        $this->Entity->canOrExplode(AccessType::Read);

        $renderArr = array(
            'changes' => $this->Entity->entityData['changelog'],
            'Entity' => $this->Entity,
        );

        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render('changelog.html', $renderArr));
        return $Response;
    }

    /** Stage 4I read-first Method Overview. */
    private function methodOverview(): Response
    {
        $this->recordViewActivity();
        if ($this->App->Request->query->getBoolean('history')) {
            return $this->methodHistory();
        }
        $Grants = new MethodGrants($this->Entity);
        $manager = $Grants->isManager();
        $locked = $this->Entity->isLocked();
        $uploads = $this->Entity->entityData['uploads'] ?? array();
        $pdfs = array_values(array_filter($uploads, static function (array $upload): bool {
            return strtolower((string) pathinfo((string) $upload['real_name'], PATHINFO_EXTENSION)) === 'pdf'
                && (int) $upload['state'] !== 3;
        }));
        $currentSopId = (int) ($this->Entity->entityData['sop_upload_id'] ?? 0);
        $currentSop = null;
        foreach ($pdfs as $pdf) {
            if ((int) $pdf['id'] === $currentSopId) {
                $currentSop = $pdf;
                break;
            }
        }
        $selectedSopId = $currentSop === null ? null : (int) $currentSop['id'];
        $comments = array_values(array_filter($this->Entity->entityData['comments'] ?? array(), static function (array $comment) use ($selectedSopId): bool {
            $commentSop = $comment['sop_upload_id'] ?? null;
            return ($commentSop === null ? null : (int) $commentSop) === $selectedSopId;
        }));
        $scope = (int) $this->Entity->entityData['canread_base'] === 20 ? 'personal' : 'team';
        $backUrl = 'templates.php?scope=' . $scope;
        $discussionLabel = $currentSop === null
            ? _('Pre-SOP discussion')
            : _('Current SOP discussion');

        $renderArr = array(
            'Entity' => $this->Entity,
            'hideTitle' => true,
            'mode' => 'view',
            'pageTitle' => _('Methods and Templates'),
            'backUrl' => $backUrl,
            'scope' => $scope,
            'editUrl' => sprintf('templates.php?mode=edit&id=%d', $this->Entity->id),
            'isTeamMethod' => (int) $this->Entity->entityData['canread_base'] === 30,
            'categoryTitle' => $this->Entity->entityData['category_title'] ?? _('Uncategorized'),
            'canManageMethod' => $manager,
            'canEditTemplate' => !$locked && $Grants->canEditBody(),
            'canUpdateSop' => !$locked && $Grants->canUpdateSop(),
            'canComment' => !$locked,
            'isLocked' => $locked,
            'isPinned' => (new Pins($this->Entity))->isPinned(),
            'grants' => $manager ? $Grants->readAll() : array(),
            'usersArr' => $this->App->Users->readAllActiveFromTeam(),
            'pdfs' => $pdfs,
            'currentSop' => $currentSop,
            'selectedSop' => $currentSop,
            'comments' => $comments,
            'discussionLabel' => $discussionLabel,
        );
        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render('method-overview.html', $renderArr));
        return $Response;
    }

    /** Read-only History for previously replaced SOP versions. */
    private function methodHistory(): Response
    {
        $history = (new MethodSopHistory($this->Entity))->readAll();
        $requested = $this->App->Request->query->getInt('history_sop');
        $selected = null;
        foreach ($history as $item) {
            if ((int) $item['upload_id'] === $requested) {
                $selected = $item;
                break;
            }
        }
        if ($selected === null && count($history) > 0) {
            $selected = $history[0];
        }
        $comments = array();
        $bodyHtml = '';
        if ($selected !== null) {
            $uploadId = (int) $selected['upload_id'];
            $comments = array_values(array_filter($this->Entity->entityData['comments'] ?? array(), static function (array $comment) use ($uploadId): bool {
                return ($comment['sop_upload_id'] ?? null) !== null
                    && (int) $comment['sop_upload_id'] === $uploadId;
            }));
            $body = (string) ($selected['body'] ?? '');
            $bodyHtml = (int) $selected['content_type'] === BodyContentType::Markdown->value
                ? Tools::md2html($body)
                : $body;
        }
        $scope = (int) $this->Entity->entityData['canread_base'] === 20 ? 'personal' : 'team';
        $renderArr = array(
            'Entity' => $this->Entity,
            'hideTitle' => true,
            'mode' => 'view',
            'pageTitle' => _('Method history'),
            'backUrl' => sprintf('templates.php?mode=view&id=%d', $this->Entity->id),
            'scope' => $scope,
            'isTeamMethod' => (int) $this->Entity->entityData['canread_base'] === 30,
            'categoryTitle' => $this->Entity->entityData['category_title'] ?? _('Uncategorized'),
            'history' => $history,
            'selectedHistory' => $selected,
            'bodyHtml' => $bodyHtml,
            'comments' => $comments,
        );
        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render('method-history.html', $renderArr));
        return $Response;
    }

    /** Stage 4I minimal body-only Edit Template. */
    private function methodEdit(): Response
    {
        if ($this->Entity->isLocked()) {
            return new RedirectResponse(sprintf('templates.php?mode=view&id=%d', $this->Entity->id), Response::HTTP_SEE_OTHER);
        }
        $Grants = new MethodGrants($this->Entity);
        if (!$Grants->canEditBody()) {
            return new RedirectResponse(sprintf('templates.php?mode=view&id=%d', $this->Entity->id), Response::HTTP_SEE_OTHER);
        }
        $manager = $Grants->isManager();
        // A delegated body editor does not have entity-wide canwrite, but must
        // still take the normal exclusive edit lock while editing.
        $this->Entity->bypassWritePermission = !$manager;
        try {
            $this->Entity->ExclusiveEditMode->activate();
        } finally {
            $this->Entity->bypassWritePermission = false;
        }
        $scope = (int) $this->Entity->entityData['canread_base'] === 20 ? 'personal' : 'team';
        $methodUrl = sprintf('templates.php?mode=view&id=%d', $this->Entity->id);
        $renderArr = array(
            'Entity' => $this->Entity,
            'hideTitle' => true,
            'mode' => 'edit',
            'pageTitle' => _('Edit template'),
            'backUrl' => $methodUrl,
            'categoryArr' => $this->categoryArr,
            'isTeamMethod' => (int) $this->Entity->entityData['canread_base'] === 30,
            'canManageMethod' => $manager,
            'grants' => $Grants->readAll(),
            'usersArr' => $this->App->Users->readAllActiveFromTeam(),
        );
        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render('method-edit.html', $renderArr));
        return $Response;
    }

    /** Stage 4C/4G Methods & Templates list with Team/Personal scopes and sorting. */
    private function showTemplates(): Response
    {
        $scopeParam = $this->App->Request->query->getString('scope');
        $personal = $scopeParam === 'personal' || $scopeParam === '1';
        $scope = $personal ? 1 : 2;
        $q = $this->App->Request->query->getString('q');
        $category = $this->App->Request->query->getString('category');
        $sortMap = array(
            'title' => Orderby::Title,
            'cat' => Orderby::Category,
            'user' => Orderby::User,
            'lastchange' => Orderby::Lastchange,
        );
        $orderParam = $this->App->Request->query->getAlpha('order');
        if (!array_key_exists($orderParam, $sortMap)) {
            $orderParam = Orderby::Lastchange->value;
        }
        $sortParam = $this->App->Request->query->getAlpha('sort') === Sort::Asc->value ? Sort::Asc->value : Sort::Desc->value;
        $paramsQuery = $this->App->Request->query->all();
        $paramsQuery['scope'] = $scope;
        $paramsQuery['limit'] = 200;
        $paramsQuery['order'] = $orderParam;
        $paramsQuery['sort'] = $sortParam;
        unset($paramsQuery['page']);
        $params = new DisplayParams(
            requester: $this->App->Users,
            entityType: EntityType::Templates,
            query: new InputBag($paramsQuery),
            orderby: $sortMap[$orderParam],
            sort: Sort::from($sortParam),
            limit: 200,
            states: array(\Elabftw\Enums\State::Normal),
            skipOrderPinned: false,
        );
        // Enforce the Team/Personal visibility boundary before the 200-row
        // limit, so sorting and visible order apply to the authorized set.
        $params->filterSql .= sprintf(' AND entity.canread_base = %d', $personal ? 20 : 30);
        $templatesArr = (new Templates($this->App->Users))->readShow($params);

        $buildUrl = function (string $targetScope, string $targetOrder, string $targetSort) use ($q, $category): string {
            $query = array('scope' => $targetScope);
            if ($q !== '') {
                $query['q'] = $q;
            }
            if ($category !== '') {
                $query['category'] = $category;
            }
            $query['order'] = $targetOrder;
            $query['sort'] = $targetSort;
            return 'templates.php?' . http_build_query($query);
        };
        $sortLinks = array();
        foreach ($sortMap as $field => $unused) {
            $sortLinks[$field] = array(
                'asc' => $buildUrl($personal ? 'personal' : 'team', $field, Sort::Asc->value),
                'desc' => $buildUrl($personal ? 'personal' : 'team', $field, Sort::Desc->value),
            );
        }

        $Response = new Response();
        $Response->prepare($this->App->Request);
        $Response->setContent($this->App->render('templates-list.html', array(
            'Entity' => $this->Entity,
            'categoryArr' => $this->categoryArr,
            'templatesArr' => $templatesArr,
            'scope' => $personal ? 'personal' : 'team',
            'q' => $q,
            'selectedCategory' => $category,
            'currentOrder' => $orderParam,
            'currentSort' => $sortParam,
            'sortLinks' => $sortLinks,
            'teamUrl' => $buildUrl('team', $orderParam, $sortParam),
            'personalUrl' => $buildUrl('personal', $orderParam, $sortParam),
        )));
        return $Response;
    }

    /**
     * Record a genuine detail-page view for the signed-in user.
     *
     * view() is only reached after the entity was read with a successful
     * permission check, so a denied or missing object never records anything.
     * Experiments only enter the personal history when the user created them;
     * resources may be personal or team/shared.
     */
    private function recordViewActivity(): void
    {
        $entityId = $this->Entity->id ?? 0;
        if ($entityId < 1) {
            return;
        }
        $UserActivity = new UserActivity($this->App->Users);
        if ($this->Entity->entityType === EntityType::Experiments) {
            if ((int) ($this->Entity->entityData['userid'] ?? 0) !== $this->App->Users->getUserid()) {
                return;
            }
            $UserActivity->record(EntityType::Experiments, $entityId);
            return;
        }
        if ($this->Entity->entityType === EntityType::Items) {
            $UserActivity->record(EntityType::Items, $entityId);
        }
    }
}
