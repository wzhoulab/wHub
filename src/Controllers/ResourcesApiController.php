<?php

/**
 * Stage 5A Resources JSON actions.
 */

declare(strict_types=1);

namespace Elabftw\Controllers;

use Elabftw\Elabftw\App;
use Elabftw\Exceptions\ForbiddenException;
use Elabftw\Exceptions\ImproperActionException;
use Elabftw\Exceptions\ResourceNotFoundException;
use Elabftw\Interfaces\ControllerInterface;
use Elabftw\Models\InventoryStatuses;
use Elabftw\Models\ResourceCategories;
use Elabftw\Models\ResourceTabs;
use Elabftw\Models\ResourceWorkspace;
use Elabftw\Models\Users2Teams;
use Elabftw\Services\ResourcesAccess;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Override;

use function is_array;
use function json_decode;
use function trim;

final class ResourcesApiController implements ControllerInterface
{
    public function __construct(private App $app) {}

    #[Override]
    public function getResponse(): Response
    {
        try {
            if (!$this->app->Request->isMethod(Request::METHOD_POST)) {
                return new JsonResponse(array('error' => 'POST required.'), Response::HTTP_METHOD_NOT_ALLOWED);
            }
            $body = json_decode((string) $this->app->Request->getContent(), true);
            if (!is_array($body)) {
                throw new ImproperActionException('Invalid JSON request.');
            }
            $action = (string) ($body['action'] ?? '');
            $team = (int) $this->app->Users->team;
            $Access = new ResourcesAccess($this->app->Users, $team);
            $Tabs = new ResourceTabs($this->app->Users, $team);
            $result = match ($action) {
                'tab_create' => (function () use ($Tabs, $body): array {
                    $id = $Tabs->create(
                        $this->nullableString($body['name_en'] ?? null),
                        $this->nullableString($body['name_zh'] ?? null),
                        (string) ($body['icon'] ?? 'boxes'),
                        $this->nullableString($body['description'] ?? null),
                    );
                    return $Tabs->readOne($id);
                })(),
                'tab_update' => $Tabs->update(
                    (int) ($body['id'] ?? 0),
                    $this->nullableString($body['name_en'] ?? null),
                    $this->nullableString($body['name_zh'] ?? null),
                    (string) ($body['icon'] ?? 'boxes'),
                    $this->nullableString($body['description'] ?? null),
                ),
                'tab_delete' => array('deleted' => $Tabs->delete(
                    (int) ($body['id'] ?? 0),
                    (string) ($body['confirmation'] ?? ''),
                )),
                'tab_order' => (function () use ($Tabs, $body): array {
                    $Tabs->setUserOrder(is_array($body['ids'] ?? null) ? $body['ids'] : array());
                    return array('tabs' => $Tabs->readForUser());
                })(),
                'tab_reset' => (function () use ($Tabs): array {
                    $Tabs->resetUserOrder();
                    return array('tabs' => $Tabs->readForUser());
                })(),
                'category_create' => (function () use ($team, $body): array {
                    $Categories = new ResourceCategories($this->app->Users, $team);
                    $id = $Categories->create(
                        (int) ($body['tab_id'] ?? 0),
                        (string) ($body['title'] ?? ''),
                        $this->nullableString($body['color'] ?? null),
                    );
                    return $Categories->readOne($id);
                })(),
                'category_update' => (new ResourceCategories($this->app->Users, $team))->update(
                    (int) ($body['id'] ?? 0),
                    (string) ($body['title'] ?? ''),
                    (string) ($body['color'] ?? ''),
                ),
                'category_delete' => array('deleted' => (new ResourceCategories($this->app->Users, $team))->delete((int) ($body['id'] ?? 0))),
                'item_create' => (function () use ($team, $body): array {
                    $Workspace = new ResourceWorkspace($this->app->Users, $team);
                    $id = $Workspace->createItem(
                        (int) ($body['tab_id'] ?? 0),
                        (string) ($body['title'] ?? ''),
                        $this->nullableId($body['category'] ?? null),
                        $this->nullableString($body['brand'] ?? null),
                        $this->nullableString($body['catalog_number'] ?? null),
                        $this->nullableString($body['status'] ?? null),
                        $this->nullableString($body['note'] ?? null),
                    );
                    return $Workspace->readOne($id);
                })(),
                'item_update' => (new ResourceWorkspace($this->app->Users, $team))->updateItem(
                    (int) ($body['id'] ?? 0),
                    (string) ($body['title'] ?? ''),
                    $this->nullableId($body['category'] ?? null),
                    $this->nullableString($body['brand'] ?? null),
                    $this->nullableString($body['catalog_number'] ?? null),
                    $this->nullableString($body['status'] ?? null),
                    $this->nullableString($body['note'] ?? null),
                ),
                'item_delete' => array('deleted' => (new ResourceWorkspace($this->app->Users, $team))->deleteItem((int) ($body['id'] ?? 0))),
                'item_restore' => (new ResourceWorkspace($this->app->Users, $team))->restoreItem((int) ($body['id'] ?? 0)),
                'status_create' => (new InventoryStatuses($this->app->Users, $team))->create(
                    (string) ($body['title'] ?? ''),
                    $this->nullableString($body['color'] ?? null),
                ),
                'status_update' => (new InventoryStatuses($this->app->Users, $team))->update(
                    (int) ($body['id'] ?? 0),
                    (string) ($body['title'] ?? ''),
                    $this->nullableString($body['color'] ?? null),
                ),
                'status_delete' => array('deleted' => (new InventoryStatuses($this->app->Users, $team))->delete((int) ($body['id'] ?? 0))),
                'status_list' => (function () use ($Access, $team): array {
                    $Access->assertAdmin();
                    return (new InventoryStatuses($this->app->Users, $team))->readManagerRows();
                })(),
                'editor_set' => (function () use ($Access, $team, $body): array {
                    $Access->assertAdmin();
                    (new Users2Teams($this->app->Users))->patchUser2Team(array(
                        'target' => 'resources_editor',
                        'team' => $team,
                        'content' => (int) ($body['value'] ?? 0),
                    ), (int) ($body['userid'] ?? 0));
                    return array('ok' => true);
                })(),
                default => throw new ImproperActionException('Unknown Resources action.'),
            };
            return new JsonResponse(array('ok' => true, 'data' => $result), Response::HTTP_OK);
        } catch (ForbiddenException $e) {
            return new JsonResponse(array('ok' => false, 'error' => $e->getMessage()), Response::HTTP_FORBIDDEN);
        } catch (ResourceNotFoundException $e) {
            return new JsonResponse(array('ok' => false, 'error' => $e->getMessage()), Response::HTTP_NOT_FOUND);
        } catch (ImproperActionException $e) {
            return new JsonResponse(array('ok' => false, 'error' => $e->getMessage()), Response::HTTP_BAD_REQUEST);
        } catch (Throwable $e) {
            return new JsonResponse(array('ok' => false, 'error' => 'Unable to complete the Resources request.'), Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    private function nullableString(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }
        $value = trim((string) $value);
        return $value === '' ? null : $value;
    }

    private function nullableId(mixed $value): ?int
    {
        if ($value === null || $value === '' || $value === 0 || $value === '0') {
            return null;
        }
        return (int) $value;
    }
}
