<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2023 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Controllers;

use Elabftw\Models\ExperimentsStatus;
use Elabftw\Models\LabNotebookClassification;
use Override;

use function _;
use function array_merge;

/**
 * For experiments-status.php
 */
final class ExperimentsStatusController extends AbstractStatusController
{
    #[Override]
    protected function getTemplate(): string
    {
        return 'experiments-status.html';
    }

    #[Override]
    protected function getPageTitle(): string
    {
        return _('Experiment Statuses');
    }

    #[Override]
    protected function getModel(): ExperimentsStatus
    {
        return new ExperimentsStatus($this->app->Teams);
    }

    #[Override]
    protected function getData(): array
    {
        $Status = $this->getModel();
        return array_merge(parent::getData(), array(
            'classificationRows' => $Status->readManagerRows(),
            'classificationKind' => 'status',
            'classificationAdmin' => $Status->isAdminUser(),
            'teamName' => (string) $this->app->Teams->teamArr['name'],
            'classificationPalette' => LabNotebookClassification::PALETTE,
            'classificationDefaultColor' => LabNotebookClassification::DEFAULT_COLOR,
            'hideTitle' => true,
        ));
    }
}
