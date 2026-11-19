<?php

/**
 * Sharing-only Experiment PDF.
 *
 * This is deliberately not the full archive/export path: it renders only the
 * allowlisted written record (identity, Project, properties and body). Working
 * spreadsheet data, metadata, attachments, comments, links, URLs and QR codes
 * are excluded.
 */

declare(strict_types=1);

namespace Elabftw\Make;

use Elabftw\Elabftw\Env;
use Elabftw\Elabftw\Tools;
use Elabftw\Enums\BodyContentType;
use Elabftw\Interfaces\MpdfProviderInterface;
use Elabftw\Models\AbstractEntity;
use Elabftw\Models\Users\Users;
use Elabftw\Services\Filter;
use Elabftw\Traits\TwigTrait;

use function dirname;
use function preg_replace;
use function preg_replace_callback;
use function sprintf;
use function substr;
use function trim;

final class MakeExperimentSharePdf extends AbstractMakePdf
{
    use TwigTrait;

    private AbstractEntity $Entity;

    public function __construct(
        MpdfProviderInterface $mpdfProvider,
        private Users $requester,
        AbstractEntity $entity,
    ) {
        parent::__construct($mpdfProvider);
        $this->Entity = $entity;
        $this->mpdf->SetTitle($this->getTitle());
        $this->mpdf->SetAuthor($this->getCreatorName());
        $this->mpdf->SetSubject('wHub Laboratory Experiment Record');
        $this->mpdf->SetCreator('wHub');
        $this->mpdf->SetKeywords('wHub, laboratory notebook, experiment record');
        // Headers/footers must be registered before the first page is opened,
        // otherwise a one-page PDF never renders the header.
        $this->mpdf->SetHTMLHeader($this->headerHtml());
        $this->mpdf->SetHTMLFooter($this->footerHtml());
        $this->mpdf->margin_header = 3;
        $this->mpdf->margin_footer = 7;
        // A4 portrait, 20 mm outer margins. Header/footer live inside the top
        // and bottom margins and repeat on every page.
        $this->mpdf->AddPageByArray(array(
            'orientation' => 'P',
            'sheet-size' => 'A4',
            'margin-left' => 20,
            'margin-right' => 20,
            'margin-top' => 20,
            'margin-bottom' => 20,
        ));
        $this->mpdf->SetMargins(20, 20, 20);
        $this->mpdf->setAutoTopMargin = 'stretch';
        $this->mpdf->setAutoBottomMargin = 'stretch';
        $this->mpdf->SetAutoPageBreak(true, 20);
        if (isset($this->mpdf->fontdata['wzhubarial'])) {
            $this->mpdf->SetDefaultFont('wzhubarial');
            $this->mpdf->SetFont('wzhubarial');
        }
        // Arial covers Latin/Greek/scientific symbols; keep CJK fallbacks.
        $this->mpdf->useSubstitutions = true;
        $this->mpdf->backupSubsFont[] = 'sun-exta';
        $this->mpdf->backupSIPFont = 'sun-extb';
    }

    private function headerHtml(): string
    {
        $logo = dirname(__DIR__, 2) . '/web/assets/images/logo_wzhoulab_v2.png';
        return '<table width="100%" style="border-collapse:collapse;font-family:wzhubarial,DejaVu Sans,sans-serif;"><tr>'
            . '<td style="width:16.5mm;vertical-align:top;border:0;"><img src="' . $logo . '" style="height:15.7mm;" alt="wzhoulab" /></td>'
            . '<td style="vertical-align:top;border:0;padding-left:1.2mm;padding-top:3.9mm;">'
            . '<div style="color:#233760;font-size:10pt;font-weight:bold;line-height:1;">wzhoulab</div>'
            . '<div style="font-size:3pt;line-height:1;margin:0;">&nbsp;</div>'
            . '<div style="color:#6b7280;font-size:10pt;font-weight:bold;line-height:1;text-transform:uppercase;">LABORATORY EXPERIMENT RECORD</div>'
            . '</td>'
            . '<td style="width:30%;vertical-align:middle;text-align:right;border:0;color:#3C55A1;font-size:10.6pt;font-weight:bold;letter-spacing:0;">LAB NOTEBOOK</td>'
            . '</tr></table>'
            . '<div style="border-bottom:1.3pt solid #3C55A1;font-size:0;height:0;line-height:0;margin-top:1mm;">&nbsp;</div>';
    }

    private function footerHtml(): string
    {
        return '<div style="border-top:0.25mm solid #d9e0ea;padding-top:2mm;font-family:wzhubarial,DejaVu Sans,sans-serif;">'
            . '<table width="100%" style="border-collapse:collapse;"><tr>'
            . '<td style="width:78%;vertical-align:top;border:0;">'
            . '<div style="color:#233760;font-size:8pt;font-weight:bold;letter-spacing:0.4pt;">CONFIDENTIAL - wzhoulab</div>'
            . '<div style="color:#6b7280;font-size:7.6pt;line-height:1.3;margin-top:1mm;">This document contains laboratory research information intended for authorized recipients only. Redistribution without permission is prohibited.</div>'
            . '</td>'
            . '<td style="width:22%;vertical-align:top;text-align:right;border:0;color:#233760;font-size:8pt;">Page {PAGENO}</td>'
            . '</tr></table></div>';
    }

    public function getFileContent(): string
    {
        $this->mpdf->WriteHTML($this->getTwig(Env::asBool('DEV_MODE'))->render('pdf-experiment-share.html', $this->renderArr()));
        $output = $this->mpdf->OutputBinaryData();
        $this->contentSize = strlen($output);
        return $output;
    }

    public function getFileName(): string
    {
        return sprintf('%s-%s.pdf', substr((string) ($this->Entity->entityData['date'] ?? ''), 0, 10), Filter::forFilesystem($this->getTitle()));
    }

    private function getTitle(): string
    {
        return (string) ($this->Entity->entityData['title'] ?? 'Experiment');
    }

    private function getProjectName(): string
    {
        $projectId = (int) ($this->Entity->entityData['project_id'] ?? 0);
        if ($projectId < 1) {
            return '';
        }
        $req = $this->Db->prepare('SELECT name FROM projects WHERE id = :id');
        $req->bindParam(':id', $projectId, \PDO::PARAM_INT);
        $this->Db->execute($req);
        $name = $req->fetchColumn();
        return $name === false ? '' : (string) $name;
    }

    private function getCreatorName(): string
    {
        $creatorId = (int) ($this->Entity->entityData['creator_userid'] ?? $this->Entity->entityData['userid'] ?? 0);
        if ($creatorId < 1) {
            return (string) ($this->Entity->entityData['fullname'] ?? '');
        }
        $req = $this->Db->prepare("SELECT CONCAT(firstname, ' ', lastname) FROM users WHERE userid = :id");
        $req->bindParam(':id', $creatorId, \PDO::PARAM_INT);
        $this->Db->execute($req);
        $name = $req->fetchColumn();
        return $name === false ? (string) ($this->Entity->entityData['fullname'] ?? '') : (string) $name;
    }

    private function getShareBody(): string
    {
        $body = (string) ($this->Entity->entityData['body'] ?? '');
        if ((int) ($this->Entity->entityData['content_type'] ?? 0) === BodyContentType::Markdown->value) {
            $body = Filter::body(Tools::md2html($body));
        } else {
            $body = Filter::body($body);
        }
        // Inline uploaded images are intentionally omitted from sharing PDFs.
        $body = preg_replace('/<img\b[^>]*>/i', '<div class="omitted-image">[Image omitted from sharing PDF]</div>', $body) ?? '';
        // Keep user-written link text, but never expose internal URL targets.
        $body = preg_replace_callback('/<a\b[^>]*>(.*?)<\/a>/is', static fn(array $m): string => $m[1], $body) ?? '';
        $body = preg_replace('/<(?:iframe|object|embed|video|audio|svg)\b[^>]*>.*?<\/(?:iframe|object|embed|video|audio|svg)>/is', '<div class="omitted-image">[Embedded content omitted from sharing PDF]</div>', $body) ?? '';
        // HTMLPurifier removes thead/tbody. Restore a header row when the first
        // row is a header row so mPDF can repeat it on a page break.
        $body = preg_replace_callback('/<table\b([^>]*)>(.*?)<\/table>/is', static function (array $table): string {
            if (stripos($table[2], '<th') === false || preg_match('/^\s*(<tr\b[^>]*>.*?<\/tr>)(.*)$/is', $table[2], $row) !== 1) {
                return $table[0];
            }
            return '<table' . $table[1] . '><thead>' . $row[1] . '</thead><tbody>' . $row[2] . '</tbody></table>';
        }, $body) ?? '';
        return trim($body);
    }

    private function renderArr(): array
    {
        $entityData = $this->Entity->entityData;
        return array(
            'id' => $this->Entity->id,
            'title' => $this->getTitle(),
            'project' => $this->getProjectName(),
            'date' => substr((string) ($entityData['date'] ?? ''), 0, 10),
            'category' => (string) ($entityData['category_title'] ?? ''),
            'status' => (string) ($entityData['status_title'] ?? ''),
            'creator' => $this->getCreatorName(),
            'source' => sprintf('wHub · Experiment #%d', $this->Entity->id),
            'body' => $this->getShareBody(),
            'logoPath' => dirname(__DIR__, 2) . '/web/assets/images/logo_wzhoulab_v2.png',
        );
    }
}
