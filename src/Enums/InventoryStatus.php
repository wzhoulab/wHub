<?php

/**
 * Fixed Stage 5A Inventory availability values.
 *
 * The stored values are stable and independent from localization. This enum is
 * deliberately not a generic status framework: it only describes the three
 * availability states required by the Inventory contract.
 */

declare(strict_types=1);

namespace Elabftw\Enums;

use Elabftw\Exceptions\ImproperActionException;
use ValueError;

use function _;

enum InventoryStatus: string
{
    case Available = 'available';
    case ReorderNeeded = 'reorder-needed';
    case OutOfStock = 'out-of-stock';

    public function label(): string
    {
        return match ($this) {
            self::Available => _('Available'),
            self::ReorderNeeded => _('Reorder Needed'),
            self::OutOfStock => _('Out of Stock'),
        };
    }

    public function color(): string
    {
        return match ($this) {
            self::Available => '528b35',
            self::ReorderNeeded => 'ad8524',
            self::OutOfStock => 'bf4040',
        };
    }

    public static function normalize(?string $value, bool $defaultAvailable = false): self
    {
        if ($value === null || $value === '') {
            if ($defaultAvailable) {
                return self::Available;
            }
            throw new ImproperActionException('An Inventory Status is required.');
        }
        try {
            return self::from($value);
        } catch (ValueError) {
            throw new ImproperActionException('Choose a valid Inventory Status.');
        }
    }

    /** @return array<string, array{label: string, color: string}> */
    public static function options(): array
    {
        $options = array();
        foreach (self::cases() as $case) {
            $options[$case->value] = array('label' => $case->label(), 'color' => $case->color());
        }
        return $options;
    }
}
