<?php

/**
 * Stage 5A Resources workspace entry point.
 */

declare(strict_types=1);

namespace Elabftw\Elabftw;

use Elabftw\Controllers\ResourcesController;
use Exception;
use Symfony\Component\HttpFoundation\Response;

require_once 'app/init.inc.php';

$Response = new Response();
try {
    $Response = (new ResourcesController($App))->getResponse();
} catch (Exception $e) {
    $Response = $App->getResponseFromException($e);
} finally {
    $Response->send();
}
