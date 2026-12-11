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

/** Put campaign prices into the first HTML response, before product-local.js runs. */
function apply_initial_campaign_prices(string $html, string $slug): string
{
    $path = dirname(__DIR__, 2) . '/assets/data/price-campaign-2026-12-11.json';
    $campaign = json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
    $entries = [];
    foreach ($campaign['prices'] ?? [] as $sku => $entry) {
        if (($entry['slug'] ?? '') === $slug) $entries[(string) $sku] = $entry;
    }
    if (!$entries) return $html;

    $selectedSku = null;
    if (preg_match('/data-product_variations="([^"]+)"/', $html, $match)) {
        $variations = json_decode(html_entity_decode($match[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'), true, 512, JSON_THROW_ON_ERROR);
        $selectedColor = (string) ($_GET['attribute_pa_color'] ?? '');
        if ($selectedColor === '' && preg_match('/<option[^>]*value=["\']([^"\']+)["\'][^>]*selected[^>]*>/i', $html, $option)) {
            $selectedColor = $option[1];
        }
        foreach ($variations as &$variation) {
            $sku = (string) ($variation['sku'] ?? '');
            if (isset($entries[$sku])) {
                $variation['display_price'] = $entries[$sku]['newRub'];
                $variation['display_regular_price'] = $entries[$sku]['newRub'];
            }
            if ($selectedSku === null && ($selectedColor === '' || ($variation['attributes']['attribute_pa_color'] ?? '') === $selectedColor)) {
                $selectedSku = $sku;
            }
        }
        unset($variation);
        $encoded = htmlspecialchars(json_encode($variations, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR), ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
        $html = substr_replace($html, $encoded, strpos($html, $match[1]), strlen($match[1]));
    } else {
        foreach ($entries as $sku => $entry) {
            if ($entry['color'] === 'default') { $selectedSku = $sku; break; }
        }
    }

    $oldPrices = [];
    foreach ($entries as $sku => $entry) $oldPrices[$sku] = $entry['oldDisplayKzt'];
    $script = '<script>window.OMOIKIRI_INITIAL_OLD_PRICE_KZT=' . json_encode($oldPrices, JSON_THROW_ON_ERROR) . ';</script>';
    $html = str_replace('</head>', $script . '</head>', $html);

    if ($selectedSku !== null && isset($entries[$selectedSku])) {
        $entry = $entries[$selectedSku];
        $price = (int) (ceil(($entry['newRub'] * 6.1 - 880) / 1000) * 1000 + 880);
        $amount = static fn (int $value): string => '<span class="woocommerce-Price-amount amount">' . number_format($value, 0, '', ' ') . ' ₸</span>';
        $priceHtml = $entry['oldDisplayKzt'] > $price
            ? '<span class="price dealer-product-price dealer-sale-product-price"><del>' . $amount($entry['oldDisplayKzt']) . '</del> <ins>' . $amount($price) . '</ins></span>'
            : '<span class="price dealer-product-price">' . $amount($price) . '</span>';
        $html = preg_replace('~(<div class="card_actions">\s*)<span class="rrc"[^>]*>.*?(?=<div class="fav_button">)~s', '$1<span class="rrc" data-kzt-done="1">' . $priceHtml . "</span>\n", $html, 1);
    }
    return $html;
}
