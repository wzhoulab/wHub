<?php

/**
 * Lab Notebook Methodology Categories manager.
 */

declare(strict_types=1);

namespace Elabftw\Controllers;

use Elabftw\Models\ExperimentsCategories;
use Elabftw\Models\LabNotebookClassification;
use Override;

use function _;
use function array_merge;

final class ExperimentsCategoriesController extends AbstractHtmlController
{
    #[Override]
    protected function getTemplate(): string
    {
        return 'experiments-categories.html';
    }

    #[Override]
    protected function getPageTitle(): string
    {
        return _('Methodology Categories');
    }

    #[Override]
    protected function getData(): array
    {
        $Categories = new ExperimentsCategories($this->app->Teams);
        return array_merge(parent::getData(), array(
            'classificationRows' => $Categories->readManagerRows(),
            'classificationKind' => 'category',
            'classificationAdmin' => $Categories->isAdminUser(),
            'teamName' => (string) $this->app->Teams->teamArr['name'],
            'classificationPalette' => LabNotebookClassification::PALETTE,
            'classificationDefaultColor' => LabNotebookClassification::DEFAULT_COLOR,
            'hideTitle' => true,
        ));
    }
}
