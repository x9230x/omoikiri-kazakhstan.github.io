<?php
declare(strict_types=1);

function content_root(): string { return dirname(__DIR__, 2); }
function content_table(PDO $db): void {
    $db->exec('CREATE TABLE IF NOT EXISTS product_content_overrides (slug VARCHAR(160) PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1)');
}
function content_dom(string $html): array {
    $doc = new DOMDocument('1.0', 'UTF-8');
    $previous = libxml_use_internal_errors(true);
    $doc->loadHTML('<?xml encoding="UTF-8">' . $html, LIBXML_NONET);
    libxml_clear_errors(); libxml_use_internal_errors($previous);
    foreach (iterator_to_array($doc->childNodes) as $node) if ($node->nodeType === XML_PI_NODE) $doc->removeChild($node);
    return [$doc, new DOMXPath($doc)];
}
function content_class(string $name): string { return 'contains(concat(" ", normalize-space(@class), " "), " ' . $name . ' ")'; }
function content_nodes(DOMXPath $xp, string $query): array { return iterator_to_array($xp->query($query)); }
function content_base(string $slug): array {
    if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', $slug)) throw new InvalidArgumentException('Некорректный адрес товара.');
    $file = content_root() . '/product/' . $slug . '/index.html';
    if (!is_file($file)) throw new InvalidArgumentException('Карточка не найдена.');
    [$doc, $xp] = content_dom((string) file_get_contents($file));
    $result = ['slug'=>$slug, 'description'=>'', 'specifications'=>[], 'main'=>[], 'gallery'=>[], 'secondary'=>[]];
    $desc = $xp->query('//*[' . content_class('prod_description') . ']')->item(0);
    if ($desc) $result['description'] = trim($desc->textContent);
    foreach (content_nodes($xp, '//*[' . content_class('add_info_att') . ']/p[strong]') as $p) {
        $strong = $p->getElementsByTagName('strong')->item(0);
        $label = trim($strong->textContent);
        if (mb_strtolower(rtrim($label, ': ')) === 'цвет') continue;
        $copy = $p->cloneNode(true);
        $copyStrong = $copy->getElementsByTagName('strong')->item(0);
        $copyStrong->parentNode->removeChild($copyStrong);
        $value = trim($copy->textContent);
        $result['specifications'][] = ['label'=>$label, 'value'=>$value];
    }
    $form = $xp->query('//form[@data-product_variations]')->item(0);
    $variants = $form ? json_decode($form->getAttribute('data-product_variations'), true) : [];
    foreach ($variants ?: [] as $v) {
        $key = (string) ($v['attributes']['attribute_pa_color'] ?? $v['sku'] ?? 'default');
        $url = $v['image']['full_src'] ?? $v['image']['src'] ?? '';
        if ($url) $result['main'][] = ['key'=>$key, 'sku'=>(string)($v['sku'] ?? ''), 'url'=>$url];
    }
    if (!$result['main']) {
        $img = $xp->query('//*[' . content_class('prod_image') . ']//img')->item(0);
        if ($img) $result['main'][] = ['key'=>'default','sku'=>'','url'=>$img->getAttribute('src')];
    }
    foreach (['gallery'=>'//*[@id="animated-thumbnails"]//img', 'secondary'=>'//*['.content_class('second_image').']//img'] as $group=>$query) {
        foreach (content_nodes($xp, $query) as $img) $result[$group][] = ['url'=>$img->getAttribute('src'), 'alt'=>$img->getAttribute('alt'), 'visible'=>true];
    }
    return $result;
}
function content_image(string $url): string {
    $url = trim($url);
    if (str_starts_with($url, 'https://omoikiri.kz/')) $url = substr($url, strlen('https://omoikiri.kz'));
    $parts = parse_url($url);
    $path = $parts['path'] ?? '';
    if (isset($parts['host']) || !str_starts_with($path, '/assets/') || str_contains($path, '..') || str_contains($path, '\\') || !preg_match('/\.(png|jpe?g|webp|gif)$/iD', $path)) throw new InvalidArgumentException('Используйте изображение из файлов сайта или загрузите новое.');
    $real = realpath(content_root() . rawurldecode($path));
    $assets = realpath(content_root().'/assets');
    if (!$real || !$assets || !str_starts_with(str_replace('\\','/',$real), str_replace('\\','/',$assets).'/') || !is_file($real)) throw new InvalidArgumentException('Файл изображения не найден.');
    return $path;
}
function content_validate(array $input, array $base): array {
    $out = $base;
    if (!is_string($input['description'] ?? null) || mb_strlen($input['description']) > 16000) throw new InvalidArgumentException('Описание: максимум 16000 символов.');
    $out['description'] = trim($input['description']);
    foreach (['main','gallery','secondary','specifications'] as $field) if (!is_array($input[$field] ?? null)) throw new InvalidArgumentException('Некорректные данные карточки.');
    if (count($input['main']) !== count($base['main']) || count($input['specifications']) !== count($base['specifications'])) throw new InvalidArgumentException('Структура карточки изменилась. Откройте её заново.');
    foreach ($out['main'] as $i=>&$row) {
        if (($input['main'][$i]['key'] ?? '') !== $row['key']) throw new InvalidArgumentException('Некорректный вариант товара.');
        $row['url'] = content_image((string)($input['main'][$i]['url'] ?? ''));
    } unset($row);
    foreach ($out['specifications'] as $i=>&$row) {
        $value = $input['specifications'][$i]['value'] ?? null;
        if (!is_string($value) || mb_strlen($value)>2000) throw new InvalidArgumentException('Характеристика слишком длинная.');
        $row['value'] = trim($value);
    } unset($row);
    foreach (['gallery','secondary'] as $group) {
        $limit = max(30, count($base[$group]) + 10);
        if (count($input[$group]) > $limit) throw new InvalidArgumentException('Слишком много фотографий в разделе.');
        $out[$group] = [];
        foreach ($input[$group] as $row) {
            if (!is_array($row) || !is_bool($row['visible'] ?? null) || !is_string($row['alt'] ?? null) || mb_strlen($row['alt'])>200) throw new InvalidArgumentException('Некорректная фотография.');
            $out[$group][] = ['url'=>content_image((string)($row['url'] ?? '')), 'alt'=>trim($row['alt']), 'visible'=>$row['visible']];
        }
    }
    return $out;
}
function admin_product_content(PDO $db, string $method): void {
    if (!require_admin()) return;
    $slug = is_string($_GET['slug'] ?? null) ? $_GET['slug'] : '';
    try { $base = content_base($slug); } catch (InvalidArgumentException $e) { send_json(['error'=>$e->getMessage()],404); return; }
    content_table($db);
    $saved = db_one($db,'SELECT content, version FROM product_content_overrides WHERE slug = ?',[$slug]);
    if ($method === 'GET') {
        send_json(['base'=>$base, 'content'=>$saved ? json_decode($saved['content'],true) : $base, 'version'=>(int)($saved['version'] ?? 0), 'customized'=>(bool)$saved]); return;
    }
    $origin = parse_url($_SERVER['HTTP_ORIGIN'] ?? '',PHP_URL_HOST);
    if (!$origin || $origin !== explode(':',$_SERVER['HTTP_HOST'] ?? '')[0]) { send_json(['error'=>'Недопустимый источник запроса.'],403); return; }
    if ($method === 'POST') {
        $file = $_FILES['image'] ?? null;
        if (!$file || $file['error'] !== UPLOAD_ERR_OK || $file['size']>8*1024*1024 || !is_uploaded_file($file['tmp_name'])) { send_json(['error'=>'Загрузите JPG, PNG или WebP до 8 МБ.'],400); return; }
        $info = getimagesize($file['tmp_name']);
        $ext = ['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$info['mime'] ?? ''] ?? null;
        if (!$ext || $info[0]>12000 || $info[1]>12000 || $info[0]*$info[1]>40000000) { send_json(['error'=>'Недопустимый формат или размер изображения.'],400); return; }
        $dir = content_root().'/assets/uploads/products/'.$slug;
        if (!is_dir($dir) && !mkdir($dir,0755,true)) throw new RuntimeException('Upload directory unavailable');
        $name = hash_file('sha256',$file['tmp_name']).'.'.$ext;
        if (!is_file($dir.'/'.$name) && !move_uploaded_file($file['tmp_name'],$dir.'/'.$name)) throw new RuntimeException('Upload failed');
        send_json(['url'=>'/assets/uploads/products/'.$slug.'/'.$name]); return;
    }
    if (!str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''),'application/json')) { send_json(['error'=>'Требуется JSON.'],400); return; }
    try {
        $body = input_json();
        $version = $body['version'] ?? null;
        if (!is_int($version) || $version !== (int)($saved['version'] ?? 0)) { send_json(['error'=>'Карточка изменена в другом окне. Откройте её заново.'],409); return; }
        if (!empty($body['reset'])) {
            if ($saved && !db_run($db,'DELETE FROM product_content_overrides WHERE slug = ? AND version = ?',[$slug,$version])) { send_json(['error'=>'Конфликт сохранения. Откройте карточку заново.'],409); return; }
            send_json(['ok'=>true,'version'=>0]); return;
        }
        $content = content_validate($body['content'] ?? [],$base);
        $json = json_encode($content,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
        if (strlen($json)>60000) throw new InvalidArgumentException('Карточка превышает допустимый размер.');
    } catch (InvalidArgumentException|JsonException|TypeError $e) { send_json(['error'=>$e->getMessage()],400); return; }
    if ($saved) {
        $count = db_run($db,'UPDATE product_content_overrides SET content = ?, version = ? WHERE slug = ? AND version = ?',[$json,$version+1,$slug,$version]);
        if (!$count) { send_json(['error'=>'Конфликт сохранения. Откройте карточку заново.'],409); return; }
    } else {
        try { db_run($db,'INSERT INTO product_content_overrides (slug, content, version) VALUES (?, ?, 1)',[$slug,$json]); }
        catch (PDOException $e) { if (str_starts_with((string)$e->getCode(),'23')) { send_json(['error'=>'Конфликт сохранения. Откройте карточку заново.'],409); return; } throw $e; }
    }
    send_json(['ok'=>true,'version'=>$version+1]);
}

function apply_product_content(string $html, string $slug): string {
    $db = database();
    content_table($db);
    $saved = db_one($db,'SELECT content FROM product_content_overrides WHERE slug = ?',[$slug]);
    if (!$saved) return $html;
    $data = json_decode($saved['content'],true,512,JSON_THROW_ON_ERROR);
    [$doc,$xp] = content_dom($html);
    $info = $xp->query('//*['.content_class('add_info_att').']')->item(0);
    if ($info) {
        $desc = $xp->query('//*['.content_class('prod_description').']')->item(0);
        if (!$desc) { $desc=$doc->createElement('div');$desc->setAttribute('class','prod_description');$info->appendChild($desc); }
        while ($desc->firstChild) $desc->removeChild($desc->firstChild);
        foreach (preg_split('/\R\s*\R|\R/u',$data['description']) as $line) { if (trim($line)==='') continue; $p=$doc->createElement('p');$p->appendChild($doc->createTextNode($line));$desc->appendChild($p); }
        foreach (content_nodes($xp,'//*['.content_class('add_info_att').']/p[strong]') as $p) {
            $strong=$p->getElementsByTagName('strong')->item(0);
            foreach ($data['specifications'] as $s) if (trim($strong->textContent)===$s['label']) {
                while($p->firstChild)$p->removeChild($p->firstChild);
                $p->appendChild($strong);$p->appendChild($doc->createTextNode(' '.$s['value']));break;
            }
        }
    }
    $form=$xp->query('//form[@data-product_variations]')->item(0);
    if ($form) {
        $variants=json_decode($form->getAttribute('data-product_variations'),true);
        foreach ($variants as &$v) foreach ($data['main'] as $image) if (($v['attributes']['attribute_pa_color'] ?? $v['sku'] ?? 'default')===$image['key']) {
            foreach(['url','src','full_src','thumb_src','gallery_thumbnail_src'] as $k)$v['image'][$k]=$image['url'];$v['image']['srcset']=false;
        } unset($v);
        $form->setAttribute('data-product_variations',json_encode($variants,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));
    }
    if ($data['main']) foreach(content_nodes($xp,'//*['.content_class('prod_image').']//img') as $img){$img->setAttribute('src',$data['main'][0]['url']);$img->removeAttribute('srcset');}
    foreach (['gallery'=>'//*[@id="animated-thumbnails"]','secondary'=>'//*['.content_class('second_image').']'] as $group=>$query) {
        $container=$xp->query($query)->item(0);
        $visible=array_values(array_filter($data[$group],fn($r)=>$r['visible']));
        if (!$container && $group==='gallery' && $visible) {
            $parent=$xp->query('//*['.content_class('desc_info').']')->item(0);
            if($parent){$section=$doc->createElement('div');$section->setAttribute('class','gallery_cont');$heading=$doc->createElement('h2');$heading->appendChild($doc->createTextNode('Фото в интерьере'));$section->appendChild($heading);$container=$doc->createElement('div');$container->setAttribute('class','swiper-wrapper');$container->setAttribute('id','animated-thumbnails');$section->appendChild($container);$parent->insertBefore($section,$parent->firstChild);}
        }
        if(!$container)continue;
        while($container->firstChild)$container->removeChild($container->firstChild);
        foreach($visible as $i=>$image){
            $img=$doc->createElement('img');$img->setAttribute('src',$image['url']);$img->setAttribute('alt',$image['alt']);
            if($group==='secondary'){$img->setAttribute('class',$i===0?'active':'');$container->appendChild($img);}
            else{$slide=$doc->createElement('div');$slide->setAttribute('class','swiper-slide');$a=$doc->createElement('a');$a->setAttribute('href',$image['url']);$a->appendChild($img);$slide->appendChild($a);$container->appendChild($slide);}
        }
        if(!$visible){$container->setAttribute('hidden','hidden');if($group==='gallery'){foreach(content_nodes($xp,'//*['.content_class('gallery_cont').']') as $section)$section->parentNode->removeChild($section);}}
    }
    foreach(content_nodes($xp,'//meta[@name="description"]') as $meta)$meta->setAttribute('content',mb_substr($data['description'],0,300));
    foreach(content_nodes($xp,'//script[@type="application/ld+json"]') as $script){
        $schema=json_decode($script->textContent,true);
        if(is_array($schema)&&($schema['@type']??'')==='Product'){
            $schema['description']=$data['description'];
            if($data['main'])$schema['image']='https://omoikiri.kz'.$data['main'][0]['url'];
            while($script->firstChild)$script->removeChild($script->firstChild);
            $script->appendChild($doc->createTextNode(json_encode($schema,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_HEX_TAG|JSON_HEX_AMP)));
        }
    }
    return $doc->saveHTML();
}
