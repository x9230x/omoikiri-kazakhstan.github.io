(function () {
  const FAVORITES_KEY = 'omoikiri:favorites';
  const DISCONTINUED_SKUS = new Set([
    '4993469', '4993459', '4993487', '4993744', '4993291',
    '4993935', '4993845', '4993875', '4993917', '4993247',
    '4993508', '4973056', '4994174', '4994139', '4994270',
    '4993342', '4993335', '4993416', '4993886', '4993562',
    '4993567', '4997264', '4973080', '4994365'
  ]);
  const DISCONTINUED_BY_SLUG_COLOR = {
    'tasogare-86': ['bl', 'gr'],
    'tasogare-65': ['gr'],
    'yonaka-65': ['be'],
    'yonaka-78-lb': ['be', 'sa'],
    'tasogare-78': ['be'],
    'maru-86-2': ['ch'],
    'tedori-86-2-lb': ['wh'],
    'yasugata-100': ['be'],
    'yasugata-86': ['pl'],
    'tedori-100': ['be', 'gr'],
    'bosen-38-u': ['ch'],
    'miya-50-r': ['ch'],
    'akisame-41': ['in', 'lg'],
    'sakaime-100': ['sa'],
    'sakaime-100-2': ['gr'],
    'yamakawa-55-integra': ['gr'],
    'tateyama-s': ['ca', 'ev', 'gb'],
    'umi': ['bl']
  };
  const tableBody = document.getElementById('favoritesTableBody');
  const empty = document.getElementById('emptyState');
  const pdfButton = document.getElementById('pdfButton');
  const excelButton = document.getElementById('excelButton');
  const clearButton = document.getElementById('clearButton');
  const copyShareLink = document.getElementById('copyShareLink');
  const shareLinkText = document.getElementById('shareLinkText');
  const printTotal = document.getElementById('printTotal');
  const detailsCache = new Map();
  let priceBySku = null;
  const colorNames = {
    az: 'азур',
    be: 'бежевый',
    bl: 'черный',
    cc: 'кофе',
    ch: 'шоколад',
    cn: 'карбон',
    dc: 'темный шоколад',
    es: 'эверест',
    ev: 'эверест',
    gb: 'графит',
    gm: 'вороненая сталь',
    gr: 'серый',
    ib: 'индиго',
    in: 'нержавеющая сталь',
    lg: 'светлое золото',
    mo: 'мокка',
    ol: 'олива',
    pa: 'пастила',
    pe: 'жемчуг',
    pl: 'платина',
    rg: 'розовое золото',
    sa: 'сахара',
    sb: 'серо-бежевый',
    sl: 'серебристый',
    wh: 'белый',
    wg: 'белое золото',
    wd: 'дерево'
  };

  function localizeHref(value) {
    const href = String(value || '').replace(/^\/assets\/remote\/omoikiri\.ru(?=\/)/i, '');
    try {
      const url = new URL(href, window.location.href);
      if (/^(?:www\.)?omoikiri\.ru$/i.test(url.hostname)) {
        return url.pathname + url.search + url.hash;
      }
    } catch (error) {}
    return href;
  }

  function localizeFavorite(item) {
    return { ...item, href: localizeHref(item.href), image: localizeImage(item.image) };
  }

  function readFavorites() {
    const cookieValue = document.cookie
      .split('; ')
      .find((row) => row.startsWith(encodeURIComponent(FAVORITES_KEY) + '='))
      ?.split('=')
      .slice(1)
      .join('=');

    try {
      return JSON.parse(window.localStorage.getItem(FAVORITES_KEY) || cookieValue && decodeURIComponent(cookieValue) || '[]')
        .filter((item) => !isDiscontinuedFavorite(item)).map(localizeFavorite);
    } catch (error) {
      try {
        return JSON.parse(cookieValue ? decodeURIComponent(cookieValue) : '[]')
          .filter((item) => !isDiscontinuedFavorite(item)).map(localizeFavorite);
      } catch (cookieError) {
        return [];
      }
    }
  }

  function writeFavorites(items) {
    const value = JSON.stringify(items.filter((item) => !isDiscontinuedFavorite(item)).map(localizeFavorite));

    try {
      window.localStorage.setItem(FAVORITES_KEY, value);
    } catch (error) {}

    document.cookie = encodeURIComponent(FAVORITES_KEY) + '=' + encodeURIComponent(value) + '; path=/; max-age=31536000; SameSite=Lax';
  }

  function encodeShareItems(items) {
    const compact = items.map((item) => ({
      id: item.id,
      slug: item.slug,
      title: item.title,
      href: item.href,
      image: item.image,
      price: cleanPrice(item.price),
      sku: item.sku || item.article,
      article: article(item),
      color: item.color,
      colorCode: item.colorCode,
      variationId: item.variationId,
      productId: item.productId
    }));

    try {
      return btoa(unescape(encodeURIComponent(JSON.stringify(compact))))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
    } catch (error) {
      return '';
    }
  }

  function decodeShareItems(value) {
    if (!value) return [];

    try {
      const padded = String(value).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(value).length / 4) * 4, '=');
      const decoded = decodeURIComponent(escape(atob(padded)));
      const items = JSON.parse(decoded);
      return Array.isArray(items) ? items.filter((item) => item && item.title) : [];
    } catch (error) {
      return [];
    }
  }

  function applySharedFavorites() {
    const params = new URLSearchParams(window.location.search);
    const shared = decodeShareItems(params.get('fav'));
    if (!shared.length) return;

    writeFavorites(shared);
    params.delete('fav');
    const cleanUrl = window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash;
    window.history.replaceState(null, document.title, cleanUrl);
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function localizeImage(value) {
    return String(value || '').replace(/^https?:\/\/omoikiri\.ru(?=\/)/i, '/assets/remote/omoikiri.ru');
  }

  function cleanPrice(value) {
    const compact = String(value || '')
      .replace(/\s+/g, ' ')
      .replace(/Original price was:[^.]*\./gi, '')
      .replace(/Current price is:/gi, '')
      .replace(/руб\./gi, '₸')
      .trim();

    const tengeParts = compact.match(/\d[\d\s]*\s*₸/g);
    if (tengeParts?.length) return tengeParts[tengeParts.length - 1].replace(/\s+/g, ' ').trim();

    return compact;
  }

  function roundKzt(value) {
    return Math.ceil((value * 6.1 - 880) / 1000) * 1000 + 880;
  }

  function numericPrice(value) {
    const match = cleanPrice(value).match(/\d[\d\s]*/);
    return match ? Number(match[0].replace(/\s/g, '')) : 0;
  }

  function formatKzt(value) {
    return new Intl.NumberFormat('ru-KZ').format(value) + ' ₸';
  }

  function priceFromRub(value) {
    const rub = Number(String(value || '').replace(/[^\d.]/g, ''));
    return rub ? formatKzt(roundKzt(rub)) : '';
  }

  function priceFromRubText(value) {
    const values = String(value || '')
      .match(/\d[\d\s\u00a0]*/g)
      ?.map((part) => Number(part.replace(/\D/g, '')))
      .filter((part) => part > 0 && part <= 10000000) || [];

    return values.length ? priceFromRub(values[values.length - 1]) : '';
  }

  function article(item) {
    return item.sku || item.article || item.variationId || item.variation_id || item.id || '';
  }

  function cleanColorName(value) {
    const normalized = String(value || '')
      .replace(/^\s*\d+\.\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const colorAliases = {
      'azur blue': 'азурно-голубой',
      'indigo blue': 'индиго',
      'leningrad grey': 'ленинградский серый',
      'royal green / светлое золото': 'королевский зеленый / светлое золото',
      'sicilian lemon': 'сицилийский лимон',
      'toscana': 'тоскана',
      'espresso': 'эспрессо'
    };
    return colorAliases[normalized.toLowerCase()] || normalized;
  }

  function cleanProductTitle(value) {
    return String(value || '')
      .replace(/\s+[a-z0-9-]+-p(\s+\([^)]*\))?\s*$/i, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function titleWithColor(title, color) {
    title = cleanProductTitle(title);
    const cleanColor = cleanColorName(color);
    if (!cleanColor || new RegExp('\\(' + cleanColor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\)', 'i').test(title)) return title;
    return title + ' (' + cleanColor + ')';
  }

  function colorCodeFromHref(href) {
    try {
      return new URL(href, window.location.href).searchParams.get('attribute_pa_color') || '';
    } catch (error) {
      return '';
    }
  }

  function slugFromHref(href) {
    try {
      const match = new URL(href, window.location.href).pathname.match(/\/product\/([^/]+)/);
      return match ? match[1] : '';
    } catch (error) {
      return '';
    }
  }

  function isDiscontinuedSlugColor(slug, colorCode) {
    const colors = DISCONTINUED_BY_SLUG_COLOR[slug] || [];
    return colors.includes(String(colorCode || '').toLowerCase());
  }

  function isDiscontinuedFavorite(item) {
    const sku = String(article(item)).trim();
    const slug = item?.slug || slugFromHref(item?.href) || '';
    const colorCode = String(item?.colorCode || colorCodeFromHref(item?.href) || '').toLowerCase();
    return DISCONTINUED_SKUS.has(sku) || isDiscontinuedSlugColor(slug, colorCode);
  }

  function favoriteKey(slug, value) {
    return (slug || 'product') + '-' + String(value || 'default').toLowerCase().replace(/[^a-z0-9а-яё-]+/gi, '-');
  }

  function parseDetails(html, favorite) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const details = { sku: '', color: '', price: '', image: '' };
    const colorCode = favorite.colorCode || colorCodeFromHref(favorite.href);
    const attributes = {};
    try {
      new URL(favorite.href, window.location.href).searchParams.forEach((value, key) => {
        if (key.startsWith('attribute_') && value) attributes[key] = value;
      });
    } catch (error) {}
    if (colorCode) attributes.attribute_pa_color = colorCode;
    const select = doc.querySelector('select[name="attribute_pa_color"]');

    if (select && colorCode) {
      const option = [...select.options].find((item) => item.value === colorCode);
      details.color = cleanColorName(option?.textContent || '');
    }

    const rawVariations = doc.querySelector('form.variations_form[data-product_variations]')?.getAttribute('data-product_variations');
    if (rawVariations) {
      try {
        const slug = slugFromHref(doc.querySelector('link[rel="canonical"]')?.href || '');
        const variations = JSON.parse(rawVariations).filter((item) => {
          const sku = String(item?.sku || '').trim();
          const itemColor = item?.attributes?.attribute_pa_color || '';
          return !DISCONTINUED_SKUS.has(sku) && !isDiscontinuedSlugColor(slug, itemColor);
        });
        const requested = Object.entries(attributes);
        const variation = (requested.length && variations.find((item) =>
          requested.every(([name, value]) => item.attributes?.[name] === value))) ||
          variations.find((item) => String(item.variation_id) === String(favorite.variationId) && favorite.variationId) ||
          variations.find((item) => String(item.sku) === String(article(favorite))) ||
          (variations.length === 1 ? variations[0] : null);
        details.sku = variation?.sku || '';
        details.price = priceFromRub(variation?.display_price) || priceFromRubText(variation?.price_html);
        details.image = variation?.image?.full_src || variation?.image?.url || variation?.image?.src || variation?.variation_gallery_images?.[0]?.full_src || variation?.variation_gallery_images?.[0]?.url || variation?.variation_gallery_images?.[0]?.src || '';
      } catch (error) {}
    }

    if (!details.image) {
      details.image = doc.querySelector('.prod_image img, .woocommerce-product-gallery img, .product img')?.getAttribute('src') || '';
    }

    if (!details.price) {
      const priceNode = doc.querySelector('.card_actions .rrc, .summary .rrc, .summary .price, .entry-summary .price, .woocommerce-variation-price, .rrc');
      details.price = priceFromRubText(priceNode?.textContent);
    }

    if (!details.sku || !details.price) {
      for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          const data = JSON.parse(script.textContent);
          if (data?.sku) {
            details.sku = data.sku;
          }
          const offers = Array.isArray(data?.offers) ? data.offers : data?.offers ? [data.offers] : [];
          const offerPrice = offers.map((offer) => offer?.price || offer?.lowPrice).find(Boolean);
          details.price = details.price || priceFromRub(offerPrice);
          if (details.sku && details.price) break;
        } catch (error) {}
      }
    }

    return details;
  }

  async function fetchDetails(item) {
    if (!item.href) return { sku: '', color: '' };

    const colorCode = item.colorCode || colorCodeFromHref(item.href);
    const key = item.href + '|' + colorCode;
    if (detailsCache.has(key)) return detailsCache.get(key);

    const promise = fetch(new URL(item.href, window.location.href), { credentials: 'same-origin' })
      .then((response) => response.ok ? response.text() : '')
      .then((html) => html ? parseDetails(html, item) : { sku: '', color: '' })
      .catch(() => ({ sku: '', color: '' }));

    detailsCache.set(key, promise);
    return promise;
  }

  async function repairFavorites(items) {
    const repaired = await Promise.all(items.map(async (item) => {
      const currentArticle = article(item);
      const shortArticle = /^\d{1,5}$/.test(String(currentArticle));
      const missingColor = !item.color && !/\([^)]{2,}\)/.test(item.title || '');
      const missingPrice = !numericPrice(item.price);
      const missingImage = !item.image;
      const slug = slugFromHref(item.href) || item.slug || '';
      const legacyId = slug && currentArticle && item.id !== favoriteKey(slug, currentArticle);
      const messyTitle = cleanProductTitle(item.title) !== String(item.title || '').replace(/\s+/g, ' ').trim();
      const needsVariantRefresh = Boolean(item.href && (item.colorCode || item.href.includes('attribute_')));

      if (!shortArticle && !missingColor && !missingPrice && !missingImage && !legacyId && !messyTitle && !needsVariantRefresh) return item;

      const details = await fetchDetails(item);
      const color = cleanColorName(item.color || details.color || colorNames[colorCodeFromHref(item.href)] || '');
      const sku = details.sku || item.sku || item.article;
      return {
        ...item,
        id: favoriteKey(slug || item.title, sku || item.variationId || item.colorCode || color || item.id),
        article: sku || item.article,
        sku: sku || item.sku,
        color,
        image: localizeImage(item.image || details.image),
        price: priceFromRub(priceBySku?.[sku]) || details.price || cleanPrice(item.price),
        title: titleWithColor(item.title, color)
      };
    }));

    if (JSON.stringify(repaired) !== JSON.stringify(items)) {
      writeFavorites(repaired);
      render();
    }
  }

  function updateFavoritesCount(items) {
    document.querySelectorAll('#favorites-count, [data-favorites-count]').forEach((node) => {
      node.textContent = String(items.length);
      node.toggleAttribute('data-count-zero', items.length === 0);
      node.style.display = '';
    });
  }

  function render() {
    const items = readFavorites();
    tableBody.innerHTML = '';
    empty.classList.toggle('is-visible', items.length === 0);
    clearButton.style.display = items.length ? 'inline-flex' : 'none';
    updateFavoritesCount(items);

    items.forEach((item) => {
      const row = document.createElement('tr');
      const imageAlt = item.title || 'OMOIKIRI';
      row.innerHTML = [
        '<td class="photo-cell"><img src="' + escapeHtml(localizeImage(item.image)) + '" alt="' + escapeHtml(imageAlt) + '"></td>',
        '<td class="name-cell"><a href="' + escapeHtml(item.href) + '">' + escapeHtml(item.title) + '</a></td>',
        '<td class="article-cell">' + escapeHtml(article(item)) + '</td>',
        '<td class="price-cell">' + escapeHtml(cleanPrice(item.price)) + '</td>',
        '<td class="remove-cell"><button class="remove-from-favorites" type="button" aria-label="Убрать из избранного"></button></td>'
      ].join('');

      row.querySelector('.remove-from-favorites').addEventListener('click', () => {
        writeFavorites(readFavorites().filter((favorite) => favorite.id !== item.id));
        render();
      });

      tableBody.appendChild(row);
    });

    const total = items.reduce((sum, item) => sum + numericPrice(item.price), 0);
    printTotal.textContent = total ? 'Итого: ' + formatKzt(total) : '';

    if (shareLinkText) {
      const base = window.location.origin + window.location.pathname;
      const encoded = items.length ? encodeShareItems(items) : '';
      shareLinkText.textContent = encoded ? base + '?fav=' + encoded : base;
      if (copyShareLink) copyShareLink.classList.toggle('has-share', Boolean(encoded));
    }

    repairFavorites(items);
  }

  function exportExcel() {
    const items = readFavorites();
    const total = items.reduce((sum, item) => sum + numericPrice(item.price), 0);
    const rows = [['ссылка на фото', 'наименование', 'артикул', 'цена']].concat(items.map((item) => [
      localizeImage(item.image) || '',
      item.title || '',
      article(item),
      cleanPrice(item.price)
    ]));
    if (total) rows.push(['', 'Итого', '', formatKzt(total)]);

    const csv = rows
      .map((row) => row.map((cell) => '"' + String(cell).replace(/"/g, '""') + '"').join(';'))
      .join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'omoikiri_favorites.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function preparePrint() {
    await repairFavorites(readFavorites());
    render();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }

  pdfButton.addEventListener('click', async () => {
    await preparePrint();
    window.print();
  });
  excelButton.addEventListener('click', exportExcel);
  clearButton.addEventListener('click', () => {
    writeFavorites([]);
    render();
  });

  copyShareLink.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareLinkText.textContent);
    } catch (error) {}
  });

  applySharedFavorites();
  render();
  fetch('/api/prices').then((response) => response.ok ? response.json() : null).then((data) => {
    if (!data?.bySku) return;
    priceBySku = data.bySku;
    const items = readFavorites();
    let changed = false;
    for (const item of items) {
      const rub = Number(data.bySku[article(item)]);
      if (!rub) continue;
      const price = formatKzt(Math.ceil((rub * 6.1 - 880) / 1000) * 1000 + 880);
      if (cleanPrice(item.price) !== price) {
        item.price = price;
        changed = true;
      }
    }
    if (changed) {
      writeFavorites(items);
      render();
    }
  }).catch(() => {});
})();
