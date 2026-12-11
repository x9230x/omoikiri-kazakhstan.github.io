<?php
declare(strict_types=1);

function manual_old_prices(PDO $db): array
{
    $db->exec('CREATE TABLE IF NOT EXISTS manual_old_prices (sku VARCHAR(40) PRIMARY KEY, old_price INTEGER NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');
    $prices = ['4995061' => 186880, '4998004' => 222880];
    foreach (rows($db, 'SELECT sku, old_price FROM manual_old_prices') as $row) {
        $prices[(string) $row['sku']] = $row['old_price'] === null ? null : (int) $row['old_price'];
    }
    return $prices;
}

function old_price_catalog(PDO $db): array
{
    $products = catalog_file();
    $slugs = array_flip(array_column($products, 'slug'));
    $row = $db->query('SELECT payload FROM ru_price_snapshot WHERE id = 1')->fetch();
    $snapshot = $row ? json_decode($row['payload'], true, 512, JSON_THROW_ON_ERROR) : [];
    foreach (($snapshot['singles'] ?? []) as $slug => $item) {
        if (empty($item['sku'])) continue;
        if (isset($slugs[$slug])) {
            $index = $slugs[$slug];
            if (empty($products[$index]['sku']) && empty($products[$index]['variations'])) {
                $products[$index]['sku'] = (string) $item['sku'];
            }
            continue;
        }
        $products[] = ['slug' => $slug, 'sku' => (string) $item['sku'],
            'name' => $item['name'] ?? ucwords(str_replace('-', ' ', $slug)),
            'category' => str_contains($slug, 'complex') || str_contains($slug, 'pure-drop') ? 'filters' : 'acs',
            'variations' => [], 'colors' => []];
    }
    return $products;
}

function admin_old_prices(PDO $db, string $method): void
{
    if (!require_admin()) return;
    $products = old_price_catalog($db);
    $prices = live_prices($db);
    if ($method === 'GET') {
        send_json(['products' => $products, 'prices' => $prices]); return;
    }
    // Same-origin JSON mutations only; the session cookie is also SameSite=Strict.
    $origin = parse_url($_SERVER['HTTP_ORIGIN'] ?? '', PHP_URL_HOST);
    $host = explode(':', $_SERVER['HTTP_HOST'] ?? '')[0];
    if (!$origin || $origin !== $host || !str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json')) {
        send_json(['error' => 'Недопустимый источник запроса.'], 403); return;
    }
    try { $body = input_json(); } catch (Throwable) { send_json(['error' => 'Некорректный запрос.'], 400); return; }
    $sku = $body['sku'] ?? null;
    if (!is_string($sku) || !array_key_exists('oldPrice', $body)) {
        send_json(['error' => 'Укажите артикул и прежнюю цену.'], 400); return;
    }
    $known = false;
    foreach ($products as $product) {
        foreach (($product['variations'] ?: [['sku' => $product['sku'] ?? '']]) as $variant) {
            if ((string) ($variant['sku'] ?? '') === $sku) $known = true;
        }
    }
    if (!$known) { send_json(['error' => 'Артикул не найден в каталоге.'], 404); return; }
    $value = $body['oldPrice'];
    if ($value !== null && (!is_int($value) || $value < 1 || $value > 100000000)) {
        send_json(['error' => 'Введите целую положительную цену в тенге.'], 400); return;
    }
    $rub = ((array) $prices['bySku'])[$sku] ?? null;
    $current = $rub ? (int) (ceil(($rub * 6.1 - 880) / 1000) * 1000 + 880) : null;
    if ($value !== null && ($current === null || $value <= $current)) {
        send_json(['error' => $current === null ? 'Текущая цена недоступна. Повторите после обновления цен.' : 'Прежняя цена должна быть выше текущей.'], 400); return;
    }
    $db->beginTransaction();
    try {
        db_run($db, 'DELETE FROM manual_old_prices WHERE sku = ?', [$sku]);
        db_run($db, 'INSERT INTO manual_old_prices (sku, old_price) VALUES (?, ?)', [$sku, $value]);
        $db->commit();
    } catch (Throwable $error) { $db->rollBack(); throw $error; }
    send_json(['ok' => true, 'sku' => $sku, 'oldPrice' => $value]);
}
