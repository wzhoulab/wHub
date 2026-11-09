<?php

/**
 * @author Nicolas CARPi <nico-git@deltablot.email>
 * @copyright 2026 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
 */

declare(strict_types=1);

namespace Elabftw\Services;

use function array_filter;
use function array_flip;
use function array_intersect_key;
use function http_build_query;
use function in_array;
use function is_array;
use function parse_str;
use function parse_url;
use function trim;

/**
 * Narrowly scoped same-site return targets for the Experiments workspace.
 * Only relative experiments.php list/project URLs with known parameters are
 * accepted; callers must still enforce their own read authorization.
 */
final class WorkspaceReturnPath
{
    public const string DEFAULT = 'experiments.php';

    private const string PROJECTS = 'experiments.php?mode=projects';

    private const array ALLOWED_PARAMS = array(
        'mode',
        'id',
        'q',
        'scope',
        'page',
        'category',
        'status',
        'order',
        'sort',
        'archived',
        'project',
        'owner',
        'tags',
        'date_from',
        'date_to',
    );

    public static function sanitize(?string $return, string $fallback = self::DEFAULT): string
    {
        if ($fallback !== self::DEFAULT && $fallback !== self::PROJECTS) {
            $fallback = self::DEFAULT;
        }
        if ($return === null) {
            return $fallback;
        }
        $return = trim($return);
        if ($return === '') {
            return $fallback;
        }
        $parts = parse_url($return);
        if (!is_array($parts)) {
            return $fallback;
        }
        if (
            isset($parts['scheme'])
            || isset($parts['host'])
            || isset($parts['port'])
            || isset($parts['user'])
            || isset($parts['pass'])
            || ($parts['path'] ?? '') !== self::DEFAULT
        ) {
            return $fallback;
        }
        $query = array();
        if (isset($parts['query'])) {
            parse_str($parts['query'], $query);
            if (!is_array($query)) {
                return $fallback;
            }
        }
        $query = array_intersect_key($query, array_flip(self::ALLOWED_PARAMS));
        $mode = (string) ($query['mode'] ?? '');
        if ($mode !== '' && !in_array($mode, array('projects', 'project'), true)) {
            return $fallback;
        }
        if ($mode === 'project' && (int) ($query['id'] ?? 0) <= 0) {
            return $fallback;
        }
        $query = array_filter(
            $query,
            static fn(mixed $value): bool => $value !== '' && $value !== null,
        );
        $queryString = http_build_query($query);
        return self::DEFAULT . ($queryString === '' ? '' : '?' . $queryString);
    }
}
