<?php
declare(strict_types=1);

/** Apply the approved 11 December price list after the supplier snapshot is read. */
function apply_price_campaign(array $live): array
{
    $path = dirname(__DIR__, 2) . '/assets/data/price-campaign-2026-12-11.json';
    if (!is_file($path)) return $live;

    $campaign = json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
    $prices = $campaign['prices'] ?? null;
    if (!is_array($prices)) throw new RuntimeException('Invalid price campaign');

    $bySku = (array) ($live['bySku'] ?? []);
    $regularBySku = (array) ($live['regularBySku'] ?? []);
    $bySlug = (array) ($live['bySlug'] ?? []);
    $oldPriceKztBySku = (array) ($live['oldPriceKztBySku'] ?? []);

    foreach ($prices as $sku => $entry) {
        $sku = (string) $sku;
        $slug = $entry['slug'] ?? null;
        $color = $entry['color'] ?? null;
        $rub = $entry['newRub'] ?? null;
        $oldKzt = $entry['oldDisplayKzt'] ?? null;
        if (!preg_match('/^[A-Za-z0-9.]+$/', $sku) ||
            !is_string($slug) || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug) ||
            !is_string($color) || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $color) ||
            !is_int($rub) || $rub < 100 || $rub > 5000000 ||
            !is_int($oldKzt) || $oldKzt < 100 || $oldKzt > 100000000) {
            throw new RuntimeException('Invalid campaign price for ' . $sku);
        }
        $bySku[$sku] = $rub;
        // The fixed KZT crossed price below decides whether this item is a sale.
        $regularBySku[$sku] = $rub;
        $oldPriceKztBySku[$sku] = $oldKzt;
        $variants = (array) ($bySlug[$slug] ?? []);
        $variants[$color] = ['sku' => $sku, 'rub' => $rub, 'regular' => $rub];
        $bySlug[$slug] = (object) $variants;
    }

    $live['bySku'] = (object) $bySku;
    $live['regularBySku'] = (object) $regularBySku;
    $live['bySlug'] = (object) $bySlug;
    $live['oldPriceKztBySku'] = (object) $oldPriceKztBySku;
    $live['campaignDate'] = $campaign['effectiveDate'] ?? null;
    return $live;
}
