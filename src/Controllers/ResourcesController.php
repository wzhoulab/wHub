<?php

/**
 * Stage 5A Resources workspace.
 */

declare(strict_types=1);

namespace Elabftw\Controllers;

use Elabftw\Elabftw\App;
use Elabftw\Models\InventoryStatuses;
use Elabftw\Models\LabNotebookClassification;
use Elabftw\Models\ResourceCategories;
use Elabftw\Models\ResourceTabs;
use Elabftw\Models\ResourceWorkspace;
use Elabftw\Services\ResourcesAccess;
use Override;

use function _;
use function in_array;
use function json_encode;
use function array_column;
use function array_merge;
use function http_build_query;
use function mb_strtolower;
use function trim;
use function strtolower;

final class ResourcesController extends AbstractHtmlController
{
    public function __construct(App $app)
    {
        parent::__construct($app);
    }

    #[Override]
    protected function getTemplate(): string
    {
        return 'resources-workspace.html';
    }

    #[Override]
    protected function getPageTitle(): string
    {
        return _('Resources');
    }

    #[Override]
    protected function getData(): array
    {
        $team = (int) $this->app->Users->team;
        $Access = new ResourcesAccess($this->app->Users, $team);
        $Access->assertReader();
        $Tabs = new ResourceTabs($this->app->Users, $team);
        $tabs = $Tabs->readForUser();
        $requestedTab = $this->app->Request->query->getInt('tab');
        $activeTab = null;
        foreach ($tabs as $tab) {
            if ($requestedTab > 0 && (int) $tab['id'] === $requestedTab) {
                $activeTab = $tab;
                break;
            }
        }
        if ($activeTab === null && $tabs !== array()) {
            $activeTab = $tabs[0];
        }

        $q = $this->app->Request->query->getString('q');
        $selectedCategory = $this->app->Request->query->getString('category');
        $categories = array();
        $items = array();
        $isAdmin = $Access->isAdmin();
        $showDeleted = $isAdmin && $this->app->Request->query->getBoolean('deleted');
        $isEditor = $Access->isEditor();
        $isInventory = $activeTab !== null && !empty($activeTab['is_inventory']);
        $Statuses = $isInventory ? new InventoryStatuses($this->app->Users, $team) : null;
        $statusFilter = $isInventory ? $this->app->Request->query->getString('status') : '';
        if ($Statuses !== null && $statusFilter !== '' && $Statuses->findByKey($statusFilter) === null) {
            $statusFilter = '';
        }
        $allowedOrders = $isInventory
            ? array('title', 'brand', 'catalog', 'status', 'lastchange')
            : array('title', 'category', 'lastchange');
        $currentOrder = $this->app->Request->query->getString('order', 'lastchange');
        if (!in_array($currentOrder, $allowedOrders, true)) {
            $currentOrder = 'lastchange';
        }
        $currentSort = strtolower($this->app->Request->query->getString('sort', 'desc'));
        if (!in_array($currentSort, array('asc', 'desc'), true)) {
            $currentSort = 'desc';
        }
        $sortLinks = array();
        if ($activeTab !== null) {
            $baseParams = array('tab' => (int) $activeTab['id']);
            if ($q !== '') {
                $baseParams['q'] = $q;
            }
            if ($isInventory && $statusFilter !== '') {
                $baseParams['status'] = $statusFilter;
            }
            if (!$isInventory && $selectedCategory !== '') {
                $baseParams['category'] = $selectedCategory;
            }
            foreach ($allowedOrders as $orderField) {
                foreach (array('asc', 'desc') as $direction) {
                    $params = array_merge($baseParams, array('order' => $orderField, 'sort' => $direction));
                    $sortLinks[$orderField][$direction] = 'resources.php?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
                }
            }
        }
        if ($activeTab !== null) {
            if (!$isInventory) {
                $Categories = new ResourceCategories($this->app->Users, $team);
                $categories = $Categories->readForTab((int) $activeTab['id']);
                if ($selectedCategory !== '' && $selectedCategory !== 'uncategorized'
                    && !in_array((int) $selectedCategory, array_column($categories, 'id'), true)) {
                    $selectedCategory = '';
                }
            } else {
                $selectedCategory = '';
            }
            $items = (new ResourceWorkspace($this->app->Users, $team))
                ->readList((int) $activeTab['id'], $q, $selectedCategory, $showDeleted, $statusFilter, $currentOrder, $currentSort);
        }

        $reservedInventoryNames = array(mb_strtolower(ResourceTabs::INVENTORY_NAME_EN), mb_strtolower(ResourceTabs::INVENTORY_NAME_ZH));
        foreach ($tabs as &$tab) {
            $displayName = $Tabs->displayName($tab, (string) $this->app->Users->userData['lang']);
            if (empty($tab['system_key'])) {
                foreach (array($tab['name_en'] ?? null, $tab['name_zh'] ?? null) as $name) {
                    if ($name !== null && in_array(mb_strtolower(trim((string) $name)), $reservedInventoryNames, true)) {
                        $displayName .= ' (' . _('custom') . ')';
                        break;
                    }
                }
            }
            $tab['display_name'] = $displayName;
        }
        unset($tab);
        if ($activeTab !== null) {
            foreach ($tabs as $tab) {
                if ((int) $tab['id'] === (int) $activeTab['id']) {
                    $activeTab = $tab;
                    break;
                }
            }
        }

        $resourceData = array(
            'tabs' => $tabs,
            'categories' => $categories,
            'palette' => LabNotebookClassification::PALETTE,
            'icons' => ResourceTabs::ICONS,
            'activeTabId' => $activeTab['id'] ?? null,
            'locale' => (string) $this->app->Users->userData['lang'],
            'canManageTabs' => $isAdmin,
            'canManageCategories' => $isEditor && !$isInventory,
            'canCreateItems' => $isEditor,
            'canDeleteItems' => $isAdmin,
            'isInventory' => $isInventory,
            'statuses' => $Statuses?->options() ?? array(),
        );
        return array_merge(parent::getData(), array(
            'resourceTeam' => $team,
            'resourceTabs' => $tabs,
            'resourceActiveTab' => $activeTab,
            'resourceCategories' => $categories,
            'resourceItems' => $items,
            'resourceSearch' => $q,
            'resourceSelectedCategory' => $selectedCategory,
            'resourceCanManageTabs' => $isAdmin,
            'resourceCanManageCategories' => $isEditor && !$isInventory,
            'resourceCanCreateItems' => $isEditor,
            'resourceIsInventory' => $isInventory,
            'resourceInventoryStatusFilter' => $statusFilter,
            'resourceInventoryStatuses' => $Statuses?->options() ?? array(),
            'resourceInventoryStatusRows' => $Statuses?->readManagerRows() ?? array(),
            'resourceCanManageStatuses' => $isAdmin && $isInventory,
            'resourceCurrentOrder' => $currentOrder,
            'resourceCurrentSort' => $currentSort,
            'resourceSortLinks' => $sortLinks,
            'resourceCanDeleteItems' => $isAdmin,
            'resourceShowDeleted' => $showDeleted,
            'resourceCanRestoreItems' => $isAdmin,
            'resourceIsReader' => true,
            'resourceIcons' => ResourceTabs::ICONS,
            'resourcePalette' => LabNotebookClassification::PALETTE,
            'resourceLocale' => (string) $this->app->Users->userData['lang'],
            'resourceDataJson' => json_encode($resourceData, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_THROW_ON_ERROR),
        ));
    }
}
