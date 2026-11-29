<?php

/**
 * Stage 5A Resources JSON API entry point.
 */

declare(strict_types=1);

namespace Elabftw\Elabftw;

use Elabftw\Controllers\ResourcesApiController;
use Exception;
use Symfony\Component\HttpFoundation\Response;

require_once 'app/init.inc.php';

$Response = new Response();
try {
    $Response = (new ResourcesApiController($App))->getResponse();
} catch (Exception $e) {
    $Response = $App->getResponseFromException($e);
} finally {
    $Response->send();
}
