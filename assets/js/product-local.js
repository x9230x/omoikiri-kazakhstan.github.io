(function () {
  const CART_KEY = 'omoikiriCart';
  const FAVORITES_KEY = 'omoikiri:favorites';
  const CATALOG_RETURN_PREFIX = 'omoikiri:catalog-return:';
  const PRODUCT_CATALOGS = ['sinks', 'bathsinks', 'taps', 'filters', 'disposers', 'dispenser', 'acs', 'omoikiri-home'];
  const DISCONTINUED_SKUS = new Set([
    '4993469', '4993459', '4993487', '4993744', '4993291',
    '4993935', '4993845', '4993875', '4993917', '4993247',
    '4993508', '4973056', '4994174', '4994139', '4994270',
    '4993342', '4993335', '4993416', '4993886', '4993562',
    '4993567', '4997264', '4973080', '4994365',
    '4993968', '4993918', '4993885', '4993874', '4993750', '4993746',
    '4993026', '4993049', '4911263', '4911264', '4911265', '4993134',
    '4911262', '4911261', '4993169', '4993041', '4911258', '4911259',
    '4911257', '4994221', '4995010', '4995013',
    '4997011', '4997151', '4993913', '4993198', '4994526', '4998039'
  ]);
  const DISCONTINUED_BY_SLUG_COLOR = {
    'tasogare-86': ['bl', 'gr'],
    'tasogare-65': ['gr'],
    'yonaka-65': ['be'],
    'yonaka-78-lb': ['be', 'sa'],
    'tasogare-78': ['be', 'bl', 'pa'],
    'maru-86-2': ['ch'],
    'tedori-86-2-lb': ['wh'],
    'yasugata-100': ['be'],
    'yasugata-86': ['pl'],
    'tedori-100': ['be', 'gr', 'sa'],
    'bosen-38-u': ['ch'],
    'miya-50-r': ['ch'],
    'akisame-41': ['in', 'lg'],
    'sakaime-100': ['sa', 'be'],
    'sakaime-100-2': ['gr'],
    'yamakawa-55-integra': ['gr'],
    'tateyama-s': ['ca', 'ev', 'gb'],
    'umi': ['bl'],
    'tedori-68': ['dc'],
    'kitagawa-86-lb': ['az'],
    'okinoshima-61-u-i': ['ib', 'rg-glossy', 'sl', 'to-glossy', 'ib-glossy'],
    'okinoshima-76-u-i': ['g-matt', 'g-glossy'],
    'mikura-61': ['to', 'to-glossy'],
    'tonami': ['ca'],
    'om-01': ['be', 'sa']
  };
  const CURRENT_PRICE_OVERRIDES = {};
  // Local promotional list prices: sale prices remain synced from the supplier.
  const REGULAR_PRICE_KZT_OVERRIDES = { '4995061': 186880, '4998004': 222880 };
  Object.assign(REGULAR_PRICE_KZT_OVERRIDES, window.OMOIKIRI_INITIAL_OLD_PRICE_KZT || {});
  let applyingRequestedColor = false;
  let userChangedColor = false;
  const lastSelectedAttributes = {};

  function roundKzt(value, rate = 6.1) {
    return Math.ceil((value * rate - 880) / 1000) * 1000 + 880;
  }

  function roundOldKzt(value) {
    return roundKzt(value, 6.8);
  }

  function currentPriceOverride(slug = productSlug()) {
    return CURRENT_PRICE_OVERRIDES[slug] || 0;
  }

  function regularPriceKzt(variation) {
    const override = REGULAR_PRICE_KZT_OVERRIDES[String(variation?.sku || '')];
    return override || roundOldKzt(Number(variation?.display_regular_price || variation?.display_price || 0));
  }

  async function loadLivePrices() {
    try {
      const response = await fetch('/api/prices');
      if (!response.ok) return;
      const { bySku = {}, regularBySku = {}, bySlug = {}, oldPriceKztBySku = {} } = await response.json();
      Object.assign(REGULAR_PRICE_KZT_OVERRIDES, oldPriceKztBySku);
      const form = document.querySelector('form.variations_form[data-product_variations]');
      if (form) {
        const variations = JSON.parse(form.getAttribute('data-product_variations') || '[]');
        let changed = false;
        for (const variation of variations) {
          const rub = Number(bySku[variation.sku]);
          if (!rub) continue;
          variation.display_price = rub;
          variation.display_regular_price = Number(regularBySku[variation.sku]) || rub;
          changed = true;
        }
        if (changed) {
          form.setAttribute('data-product_variations', JSON.stringify(variations));
          updateVariationPriceDisplay();
        }
      } else {
        const single = bySlug[productSlug()]?.default;
        const sku = productSku() || String(single?.sku || '');
        const rub = Number(bySku[sku] || single?.rub);
        if (rub) {
          const price = roundKzt(rub);
          CURRENT_PRICE_OVERRIDES[productSlug()] = price;
          document.querySelectorAll('.card_actions .rrc, .summary .rrc, .summary .price').forEach((node) => {
            const oldPrice = REGULAR_PRICE_KZT_OVERRIDES[sku];
            node.innerHTML = oldPrice > price
              ? salePriceHtml(formatKzt(oldPrice), formatKzt(price))
              : singlePriceHtml(formatKzt(price));
            markKztDone(node);
          });
        }
      }
    } catch (error) {
      // Keep the deployed price when the feed is temporarily unavailable.
    }
  }

  function isRegularPriceNode(node) {
    return Boolean(node?.closest?.('del, .regular-price'));
  }

  function formatKzt(value) {
    return new Intl.NumberFormat('ru-KZ').format(value) + ' \u20b8';
  }

  function markKztDone(node) {
    if (!node) return;
    node.dataset.kztDone = '1';
    node.querySelectorAll?.('.woocommerce-Price-amount.amount').forEach((amount) => {
      amount.dataset.kztDone = '1';
    });
  }

  function localizeOmoikiriUrl(value) {
    return String(value || '').replace(/^https?:\/\/omoikiri\.ru(?=\/)/i, '/assets/remote/omoikiri.ru');
  }

  const CP1251_EXTRA_BYTES = {
    0x0402: 0x80, 0x0403: 0x81, 0x201A: 0x82, 0x0453: 0x83,
    0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
    0x20AC: 0x88, 0x2030: 0x89, 0x0409: 0x8A, 0x2039: 0x8B,
    0x040A: 0x8C, 0x040C: 0x8D, 0x040B: 0x8E, 0x040F: 0x8F,
    0x0452: 0x90, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93,
    0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x2122: 0x99, 0x0459: 0x9A, 0x203A: 0x9B, 0x045A: 0x9C,
    0x045C: 0x9D, 0x045B: 0x9E, 0x045F: 0x9F, 0x00A0: 0xA0,
    0x040E: 0xA1, 0x045E: 0xA2, 0x0408: 0xA3, 0x00A4: 0xA4,
    0x0490: 0xA5, 0x00A6: 0xA6, 0x00A7: 0xA7, 0x0401: 0xA8,
    0x00A9: 0xA9, 0x0404: 0xAA, 0x00AB: 0xAB, 0x00AC: 0xAC,
    0x00AD: 0xAD, 0x00AE: 0xAE, 0x0407: 0xAF, 0x00B0: 0xB0,
    0x00B1: 0xB1, 0x0406: 0xB2, 0x0456: 0xB3, 0x0491: 0xB4,
    0x00B5: 0xB5, 0x00B6: 0xB6, 0x00B7: 0xB7, 0x0451: 0xB8,
    0x2116: 0xB9, 0x0454: 0xBA, 0x00BB: 0xBB, 0x0458: 0xBC,
    0x0405: 0xBD, 0x0455: 0xBE, 0x0457: 0xBF
  };
  // U+0406 (І) is a normal Kazakh letter: РІ/СІ in words must not be decoded.
  const MOJIBAKE_RE = /(?:[\u0420\u0421][\u0080-\u00BF\u039C\u0400-\u0405\u0407-\u040F\u0450-\u045F\u2018-\u203A\u20AC\u2122]|\u0432\u0402|\u0412[\u00A9\u00AB\u00BB\u00B0])/;
  const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  const REPLACEMENT_CHAR_RE = /\uFFFD/;

  function normalizeMojibakeCase(text) {
    return String(text || '')
      .replace(/\u0420\u040F/g, '\u0420\u045F')
      .replace(/\u0420\u040B/g, '\u0420\u045B')
      .replace(/\u0420\u039C/g, '\u0420\u00B5')
      .replace(/\u0420\u0401/g, '\u0420\u0451');
  }

  function cleanupTextArtifacts(text) {
    return String(text || '')
      .replace(/(\d)\uFFFD\s*(\u043c\u043c|\u0441\u043c)\b/gi, '$1 $2')
      .replace(/\uFFFD\s*(\u043c\u043c|\u0441\u043c)\b/gi, ' $1')
      .replace(/\uFFFD/g, '');
  }

  function mojibakeScore(text) {
    return (String(text || '').match(MOJIBAKE_RE) || []).length;
  }

  function cp1251Byte(code) {
    if (code <= 0x7F) return code;
    if (code >= 0x0410 && code <= 0x044F) return code - 0x0410 + 0xC0;
    if (Object.prototype.hasOwnProperty.call(CP1251_EXTRA_BYTES, code)) return CP1251_EXTRA_BYTES[code];
    if (code <= 0xFF) return code;
    return null;
  }

  function decodeMojibakeText(text) {
    const value = cleanupTextArtifacts(normalizeMojibakeCase(text));
    if (!decoder || !MOJIBAKE_RE.test(value)) return value;

    const bytes = [];
    for (const char of value) {
      const byte = cp1251Byte(char.codePointAt(0));
      if (byte === null) return value;
      bytes.push(byte);
    }

    const decoded = decoder.decode(new Uint8Array(bytes));
    if (!/[\u0410-\u042F\u0430-\u044F\u0401\u0451]/.test(decoded)) return value;
    return cleanupTextArtifacts(mojibakeScore(decoded) < mojibakeScore(value) ? decoded : value);
  }

  function fixMojibake(root) {
    const scope = root || document;
    const walker = document.createTreeWalker(
      scope,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE)$/i.test(parent.tagName)) {
            return NodeFilter.FILTER_REJECT;
          }
          return (MOJIBAKE_RE.test(node.nodeValue || '') || REPLACEMENT_CHAR_RE.test(node.nodeValue || ''))
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_REJECT;
        }
      }
    );

    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    textNodes.forEach((node) => {
      const decoded = decodeMojibakeText(node.nodeValue);
      if (decoded !== node.nodeValue) node.nodeValue = decoded;
    });

    ['placeholder', 'title', 'alt', 'aria-label', 'value'].forEach((attr) => {
      scope.querySelectorAll?.(`[${attr}]`).forEach((node) => {
        const current = node.getAttribute(attr);
        const decoded = decodeMojibakeText(current);
        if (decoded !== current) node.setAttribute(attr, decoded);
      });
    });
  }

  function numeric(text) {
    return Number(String(text || '').replace(/\D/g, ''));
  }

  function kztAmounts(text) {
    return [...String(text || '').matchAll(/(\d[\d\s\u00a0]*)(?=\s*\u20b8)/g)]
      .map((match) => numeric(match[1]))
      .filter(Boolean);
  }

  function lastKztAmount(text) {
    const amounts = kztAmounts(text);
    return amounts.length ? amounts[amounts.length - 1] : 0;
  }

  function productSlug() {
    const canonical = document.querySelector('link[rel="canonical"]')?.href || window.location.href;
    try {
      const parts = new URL(canonical, window.location.href).pathname.split('/').filter(Boolean);
      const index = parts.indexOf('product');
      return index >= 0 ? parts[index + 1] : parts.pop();
    } catch (error) {
      return window.location.pathname.split('/').filter(Boolean).slice(-2, -1)[0] || 'product';
    }
  }

  function productCatalogKey() {
    const classText = [
      document.body.className || '',
      document.querySelector('.entry.product, .product')?.className || '',
      document.querySelector('.desc_info')?.className || ''
    ].join(' ');

    if (/\bproduct_cat-sinks\b|\bbread_sinks\b|\bdesc_info\s+sinks\b/i.test(classText)) return 'sinks';
    if (/\bproduct_cat-bathsinks\b/i.test(classText)) return 'bathsinks';
    if (/\bproduct_cat-taps\b/i.test(classText)) return 'taps';
    if (/\bproduct_cat-filters\b/i.test(classText)) return 'filters';
    if (/\bproduct_cat-disposers\b|\bdesc_info\s+disposers\b/i.test(classText)) return 'disposers';
    if (/\bproduct_cat-dispenser\b/i.test(classText)) return 'dispenser';
    if (/\bproduct_cat-acs\b|\bproduct_cat-accessories\b/i.test(classText)) return 'acs';
    if (/\bproduct_cat-omoikiri-home\b/i.test(classText)) return 'omoikiri-home';

    const categoryLink = document.querySelector('.bread a[href*="/sinks"], .bread a[href*="/taps"], .bread a[href*="/bathsinks"], .bread a[href*="/filters"], .bread a[href*="/disposers"], .bread a[href*="/dispenser"], .bread a[href*="/acs"], .bread a[href*="/omoikiri-home"]');
    if (categoryLink) {
      const path = categoryLink.getAttribute('href') || '';
      return PRODUCT_CATALOGS.find((key) => path.includes('/' + key)) || '';
    }

    return '';
  }

  function cleanCatalogReturnHref(key, value) {
    if (!key || !value) return '';

    try {
      const url = new URL(value, window.location.origin);
      if (!url.pathname.includes('/' + key)) return '';
      return url.pathname + url.search;
    } catch (error) {
      return '';
    }
  }

  function storedCatalogReturnHref(key) {
    try {
      const referrer = new URL(document.referrer || '', window.location.href);
      if (referrer.origin === window.location.origin && referrer.pathname.includes('/' + key) && referrer.search) {
        return referrer.pathname + referrer.search;
      }
    } catch (error) {}

    for (const storage of [window.sessionStorage, window.localStorage]) {
      try {
        const href = cleanCatalogReturnHref(key, storage?.getItem(CATALOG_RETURN_PREFIX + key));
        if (href) return href;
      } catch (error) {}
    }

    return '';
  }

  function restoreCatalogBreadcrumbLinks() {
    const key = productCatalogKey();
    const href = storedCatalogReturnHref(key);
    if (!key || !href) return;

    document.querySelectorAll(`a[href="/${key}"], a[href="/${key}/"], a[href="/${key}/index.html"]`).forEach((link) => {
      link.setAttribute('href', href);
    });
  }

  function normalizeDealerChrome() {
    document.querySelectorAll('a[href^="tel:88007000432"], a[href^="tel:+78122778888"]').forEach((link) => {
      link.setAttribute('href', 'tel:87077832888');
      link.textContent = '8 (707) 783-28-88';
    });

    const footer = document.querySelector('.footer');
    if (footer && /Р|С‚РµР|САНКТ|МОСКВА|Фонтанки|Бережковск/i.test(footer.textContent || '')) {
      footer.innerHTML = `
        <div class="footer_cont">
          <div class="footer_col">
            <a href="/"><div class="footer_logo"> </div></a>
            <p class="copyright">© 2026 OMOIKIRI. Все права защищены.</p>
          </div>
          <div class="footer_col">
            <div class="footer_city">
              <h2>АСТАНА</h2>
              <p>Улица Акмешит, 19/1, НП: 1</p>
              <p>тел.: <a href="tel:87010688828">8 (701) 068-88-28</a></p>
            </div>
            <div class="footer_city">
              <h2>АЛМАТЫ</h2>
              <p>ТЦ Жибек Жолы, проспект Жибек Жолы, 135</p>
              <p>тел.: <a href="tel:87076206888">8 (707) 620-68-88</a></p>
            </div>
            <div class="footer_city">
              <h2>АЛМАТЫ</h2>
              <p>Улица Турар Рыскулов, 3</p>
              <p>тел.: <a href="tel:87077832888">8 (707) 783-28-88</a></p>
            </div>
            <div class="footer_city">
              <h2>КАРАГАНДА</h2>
              <p>Букетова 3/2, ЖК Атамура</p>
              <p>тел.: <a href="tel:87004685588">8 (700) 468-55-88</a></p>
            </div>
          </div>
          <div class="footer_col">
            <h2>ПРОДУКЦИЯ</h2>
            <a href="/sinks/index.html"><p>мойки</p></a>
            <a href="/bathsinks/index.html"><p>раковины для ванной</p></a>
            <a href="/taps/index.html"><p>смесители</p></a>
            <a href="/filters/index.html"><p>фильтры</p></a>
            <a href="/disposers/index.html"><p>измельчители</p></a>
            <a href="/dispenser/index.html"><p>дозаторы</p></a>
            <a href="/acs/index.html"><p>аксессуары</p></a>
            <a href="/omoikiri-home/index.html"><p>OMOIKIRI Home</p></a>
          </div>
          <div class="footer_col">
            <h2>КАРТА САЙТА</h2>
            <a href="/about/index.html"><p>о компании</p></a>
            <a href="/service/index.html"><p>сервис</p></a>
            <a href="/dealers/index.html"><p>где купить</p></a>
            <a href="/contact/index.html"><p>контакты</p></a>
          </div>
        </div>
      `;
    }
  }

  function normalizePhoneCountry() {
    document.querySelectorAll('.forminator-field--phone, input[type="tel"], input[name*="phone" i]').forEach((input) => {
      input.setAttribute('data-country', 'kz');
      if (/^(?:С‚РµР»РµС„РѕРЅ|РўРµР»РµС„РѕРЅ|phone)$/i.test(input.getAttribute('placeholder') || '')) {
        input.setAttribute('placeholder', 'телефон');
      }
    });

    document.querySelectorAll('.iti__selected-flag .iti__flag, .iti__flag.iti__ru').forEach((flag) => {
      if (flag.classList.contains('iti__ru') || !flag.classList.contains('iti__kz')) {
        flag.classList.remove('iti__ru');
        flag.classList.add('iti__kz');
      }
    });
  }

  function replaceLegacyInquiryForm() {
    const legacy = document.querySelector('form#forminator-module-21310');
    if (!legacy || document.querySelector('.dealer-inquiry-form')) return;

    const form = document.createElement('form');
    form.className = 'dealer-inquiry-form';
    form.noValidate = true;
    form.innerHTML = `
      <label><span data-inquiry-text="name"></span><input name="name" autocomplete="name" maxlength="100" required></label>
      <label><span data-inquiry-text="phone"></span><input name="phone" type="tel" autocomplete="tel" maxlength="32"></label>
      <label><span data-inquiry-text="email"></span><input name="email" type="email" autocomplete="email" maxlength="150"></label>
      <label class="dealer-inquiry-message"><span data-inquiry-text="message"></span><textarea name="message" maxlength="1200" rows="5" required></textarea></label>
      <label class="dealer-inquiry-consent"><input name="consent" type="checkbox" required><span data-inquiry-text="consent"></span></label>
      <div class="dealer-inquiry-turnstile"></div>
      <button type="submit" data-inquiry-text="submit"></button>
      <p class="dealer-inquiry-status" role="status" aria-live="polite"></p>`;
    legacy.replaceWith(form);

    if (!document.getElementById('dealer-inquiry-style')) {
      const style = document.createElement('style');
      style.id = 'dealer-inquiry-style';
      style.textContent = `.dealer-inquiry-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;max-width:850px;margin:28px auto 60px}.dealer-inquiry-form>label{display:grid;gap:7px;font-size:14px}.dealer-inquiry-form input:not([type=checkbox]),.dealer-inquiry-form textarea{width:100%;box-sizing:border-box;padding:12px;border:1px solid #bbb;border-radius:4px;font:inherit}.dealer-inquiry-message,.dealer-inquiry-consent,.dealer-inquiry-turnstile,.dealer-inquiry-status{grid-column:1/-1}.dealer-inquiry-consent{display:flex!important;align-items:start;gap:8px}.dealer-inquiry-form button{background:#222;color:#fff;border:0;border-radius:4px;padding:13px 22px;cursor:pointer}.dealer-inquiry-form button:disabled{opacity:.55;cursor:wait}.dealer-inquiry-status{min-height:20px;margin:0}@media(max-width:600px){.dealer-inquiry-form{grid-template-columns:1fr;padding:0 18px}}`;
      document.head.appendChild(style);
    }

    const copy = {
      ru: { name: 'Имя', phone: 'Телефон или e-mail', email: 'E-mail (если нужен ответ по почте)', message: 'Ваш вопрос', consent: 'Согласен на обработку контактных данных для ответа на вопрос', submit: 'Отправить вопрос', sending: 'Отправляем…', success: 'Вопрос отправлен. Мы свяжемся с вами.', missing: 'Укажите имя, вопрос и телефон или e-mail.', captcha: 'Подтвердите, что вы человек.', failed: 'Не удалось отправить вопрос. Попробуйте ещё раз или позвоните нам.' },
      kz: { name: 'Атыңыз', phone: 'Телефон немесе e-mail', email: 'E-mail (жауапты поштаға алғыңыз келсе)', message: 'Сұрағыңыз', consent: 'Сұраққа жауап алу үшін байланыс деректерімді өңдеуге келісемін', submit: 'Сұрақ жіберу', sending: 'Жіберілуде…', success: 'Сұрақ жіберілді. Біз сізбен хабарласамыз.', missing: 'Атыңызды, сұрағыңызды және телефонды немесе e-mail мекенжайын көрсетіңіз.', captcha: 'Адам екеніңізді растаңыз.', failed: 'Сұрақ жіберілмеді. Қайта көріңіз немесе бізге қоңырау шалыңыз.' }
    };
    const language = () => document.documentElement.lang.toLowerCase().startsWith('kk') ? 'kz' : 'ru';
    const renderCopy = () => {
      const words = copy[language()];
      form.querySelectorAll('[data-inquiry-text]').forEach((node) => { node.textContent = words[node.dataset.inquiryText]; });
    };
    renderCopy();
    new MutationObserver(renderCopy).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

    let widgetId = null;
    function renderTurnstile() {
      if (widgetId !== null || !window.turnstile) return;
      widgetId = window.turnstile.render(form.querySelector('.dealer-inquiry-turnstile'), {
        sitekey: '0x4AAAAAAFR_mTc93kitTTkd'
      });
    }
    function loadTurnstile() {
      if (window.turnstile) return renderTurnstile();
      if (document.getElementById('dealer-inquiry-turnstile-script')) return;
      const script = document.createElement('script');
      script.id = 'dealer-inquiry-turnstile-script';
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onload = renderTurnstile;
      document.head.appendChild(script);
    }
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) { loadTurnstile(); observer.disconnect(); }
      }, { rootMargin: '300px' });
      observer.observe(form);
    } else {
      loadTurnstile();
    }
    form.addEventListener('focusin', loadTurnstile, { once: true });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const fields = new FormData(form);
      const words = copy[language()];
      const status = form.querySelector('.dealer-inquiry-status');
      const button = form.querySelector('button[type="submit"]');
      const name = String(fields.get('name') || '').trim();
      const phone = String(fields.get('phone') || '').trim();
      const email = String(fields.get('email') || '').trim();
      const message = String(fields.get('message') || '').trim();
      if (name.length < 2 || message.length < 8 || (!phone && !email) || fields.get('consent') !== 'on') {
        status.textContent = words.missing;
        return;
      }
      const turnstileToken = widgetId === null ? '' : window.turnstile?.getResponse(widgetId) || '';
      if (!turnstileToken) { loadTurnstile(); status.textContent = words.captcha; return; }
      button.disabled = true;
      status.textContent = words.sending;
      try {
        const response = await fetch('/api/inquiries', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, phone, email, message, consent: true, productPath: window.location.pathname.replace(/\/index\.html$/, '/'), turnstileToken })
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error || words.failed);
        form.reset();
        status.textContent = words.success;
      } catch (error) {
        status.textContent = error.message || words.failed;
      } finally {
        button.disabled = false;
        if (widgetId !== null) window.turnstile?.reset(widgetId);
      }
    });
  }

  function addStyle() {
    if (document.getElementById('dealer-local-product-style')) return;

    const assetRoot = new URL('/assets/', window.location.origin).href;
    const style = document.createElement('style');
    style.id = 'dealer-local-product-style';
    style.textContent = `
      body.single-product .second_image_cont {
        display: none !important;
      }

      @media (min-width: 1301px) {
        body.single-product.dealer-sink-gallery .second_image_cont {
          display: flex !important;
        }
      }

      @font-face {
        font-family: "GothamProRegular";
        src: url("${assetRoot}fonts/GothamProRegular.woff") format("woff");
        font-weight: 400;
        font-style: normal;
        font-display: swap;
      }

      @font-face {
        font-family: "GothamProMedium";
        src: url("${assetRoot}fonts/GothamProMedium.woff") format("woff");
        font-weight: 500;
        font-style: normal;
        font-display: swap;
      }

      @font-face {
        font-family: "GothamProBold";
        src: url("${assetRoot}fonts/GothamProBold.woff") format("woff");
        font-weight: 700;
        font-style: normal;
        font-display: swap;
      }

      body.single-product,
      body.single-product .card_info,
      body.single-product .add_info,
      body.single-product .summary {
        font-family: "GothamProRegular", Arial, Helvetica, sans-serif !important;
        letter-spacing: 0 !important;
      }

      body.single-product .woocommerce-breadcrumb,
      body.single-product .breadcrumbs,
      body.single-product .card_breadcrumbs,
      body.single-product .breadcrumb,
      body.single-product .bread,
      body.single-product .bread span,
      body.single-product .breadcrumb_last,
      body.single-product .product_meta,
      body.single-product .product_meta a {
        font-family: "GothamProMedium", Arial, Helvetica, sans-serif !important;
        font-size: 14px !important;
        font-weight: 500 !important;
        line-height: 1.35 !important;
        letter-spacing: 0 !important;
      }

      body.single-product .woocommerce-breadcrumb a,
      body.single-product .breadcrumbs a,
      body.single-product .card_breadcrumbs a,
      body.single-product .breadcrumb a,
      body.single-product .bread a {
        font-family: "GothamProBold", Arial, Helvetica, sans-serif !important;
        font-weight: 700 !important;
        text-decoration: none !important;
        border-bottom: none !important;
      }

      body.single-product :is(.woocommerce-breadcrumb, .breadcrumbs, .card_breadcrumbs, .breadcrumb, .bread) a:focus-visible {
        outline: 2px solid currentColor;
        outline-offset: 2px;
      }

      body.single-product .sku,
      body.single-product .dealer-product-sku {
        display: block !important;
        margin: 0 !important;
        color: #202020 !important;
        font-family: "GothamProLight", "GothamProRegular", Arial, Helvetica, sans-serif !important;
        font-size: 20px !important;
        font-weight: 400 !important;
        line-height: normal !important;
        letter-spacing: 0 !important;
        text-transform: none !important;
      }

      body.single-product .card_actions .pin,
      body.single-product .card_actions .pin a,
      body.single-product .card_actions .pin span {
        font-family: "GothamProRegular", Arial, Helvetica, sans-serif !important;
        font-size: 14px !important;
        font-weight: 400 !important;
        line-height: normal !important;
        letter-spacing: 0 !important;
        color: #111 !important;
      }

      body.single-product .card_actions .pin a span {
        border-bottom: 1px solid currentColor !important;
        text-decoration: none !important;
      }

      body.single-product .add_info .dimensions h3 {
        font-family: "GothamProBold", Arial, Helvetica, sans-serif !important;
        font-size: 18px !important;
        line-height: 1.25 !important;
        font-weight: 700 !important;
        letter-spacing: 0 !important;
        text-transform: uppercase !important;
      }

      body.single-product .add_info .dimensions_text,
      body.single-product .add_info .dimensions_text span {
        font-family: "GothamProMedium", Arial, Helvetica, sans-serif !important;
        font-size: 16px !important;
        line-height: 1.45 !important;
        font-weight: 500 !important;
        letter-spacing: 0 !important;
      }

      body.single-product .add_info .dimensions_text span span:first-child,
      body.single-product .add_info .dimensions_text > span:first-child,
      body.single-product .add_info .dimensions_text .bowl {
        font-family: "GothamProMedium", Arial, Helvetica, sans-serif !important;
      }

      body.single-product .add_info .dimensions_text .bowl_size {
        font-family: "GothamProBold", Arial, Helvetica, sans-serif !important;
        font-size: 30px !important;
        line-height: 1 !important;
        font-style: normal !important;
        font-weight: 700 !important;
      }

      .dealer-local-cart-tab {
        position: fixed;
        z-index: 100000;
        right: 177px;
        top: 14px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        border: 0;
        border-radius: 0;
        background: transparent;
        color: #111;
        box-shadow: none;
        backdrop-filter: none;
      }

      .dealer-local-cart-tab svg {
        width: 30px;
        height: 30px;
        display: block;
        stroke-width: 2.05;
        transform: translateY(0);
      }

      .dealer-local-cart-count {
        position: absolute;
        right: -1px;
        bottom: 0;
        min-width: 15px;
        height: 15px;
        padding: 0 4px;
        border-radius: 999px;
        background: #111;
        color: #fff;
        font: 700 10px/15px Arial, Helvetica, sans-serif;
        text-align: center;
      }

      .dealer-local-cart-count[data-count-zero] {
        display: none;
      }

      @media (max-width: 900px) {
        .dealer-local-cart-tab {
          display: inline-flex !important;
          top: auto !important;
          right: 16px !important;
          bottom: 18px !important;
          width: 48px !important;
          height: 48px !important;
          border: 1px solid rgba(0, 0, 0, .14) !important;
          border-radius: 999px !important;
          background: rgba(255, 255, 255, .94) !important;
          box-shadow: 0 12px 30px rgba(0, 0, 0, .16) !important;
          backdrop-filter: blur(10px) !important;
        }

        .dealer-local-cart-tab svg {
          width: 24px !important;
          height: 24px !important;
        }
      }

      .dealer-local-toast {
        position: fixed;
        z-index: 100000;
        left: 50%;
        bottom: 24px;
        transform: translateX(-50%);
        padding: 12px 18px;
        border-radius: 999px;
        background: #111;
        color: #fff;
        font: 700 13px/1.2 Arial, sans-serif;
        opacity: 0;
        pointer-events: none;
        transition: opacity .2s ease;
      }

      .dealer-local-toast.is-visible {
        opacity: 1;
      }

      #add-to-favorites {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        flex: 0 0 24px !important;
        width: 24px !important;
        height: 24px !important;
        border: 0 !important;
        padding: 0 !important;
        background: transparent !important;
        color: var(--hover-link, #fe5000) !important;
        cursor: pointer !important;
        font-size: 0 !important;
        line-height: 0 !important;
        overflow: hidden !important;
        vertical-align: middle !important;
      }

      #add-to-favorites svg {
        width: 24px !important;
        height: 24px !important;
        display: block !important;
        stroke: currentColor !important;
        stroke-width: 1.7 !important;
        fill: transparent !important;
      }

      #add-to-favorites.dealer-favorite-active svg {
        fill: currentColor !important;
        color: var(--hover-link, #fe5000) !important;
      }

      .card_actions {
        display: block !important;
        white-space: nowrap !important;
      }

      .card_actions .rrc {
        display: inline !important;
        flex: 0 0 auto !important;
        width: auto !important;
        height: auto !important;
        min-width: 0 !important;
        min-height: 0 !important;
        padding: 0 !important;
        border-radius: 0 !important;
        background: transparent !important;
        overflow: visible !important;
        white-space: nowrap !important;
        font-family: "Lato", Arial, Helvetica, sans-serif !important;
        line-height: 42px !important;
        user-select: text !important;
        -webkit-user-select: text !important;
        -moz-user-select: text !important;
        -ms-user-select: text !important;
        cursor: text !important;
        -webkit-touch-callout: text !important;
        vertical-align: middle !important;
        margin-right: 25px !important;
      }

      .card_actions .rrc * {
        user-select: text !important;
        -webkit-user-select: text !important;
        -moz-user-select: text !important;
        -ms-user-select: text !important;
        cursor: text !important;
        -webkit-touch-callout: text !important;
      }

      .card_actions .rrc .price {
        display: inline !important;
        visibility: visible !important;
        opacity: 1 !important;
        color: #fff !important;
        background: #202020 !important;
        border-radius: 999px !important;
        padding: 8px 18px 9px !important;
        font-family: "Lato", Arial, Helvetica, sans-serif !important;
        line-height: 1 !important;
        white-space: nowrap !important;
        text-decoration: none !important;
        user-select: text !important;
        -webkit-user-select: text !important;
        -moz-user-select: text !important;
        -ms-user-select: text !important;
        cursor: text !important;
      }

      .card_actions .rrc .woocommerce-Price-amount,
      .card_actions .rrc bdi,
      .card_actions .rrc .woocommerce-Price-currencySymbol {
        display: inline !important;
        visibility: visible !important;
        opacity: 1 !important;
        color: inherit !important;
        font-family: inherit !important;
        line-height: 1 !important;
        text-decoration: none !important;
        user-select: text !important;
        -webkit-user-select: text !important;
        -moz-user-select: text !important;
        -ms-user-select: text !important;
        cursor: text !important;
      }

      .card_actions .rrc ins {
        display: inline !important;
        visibility: visible !important;
        opacity: 1 !important;
        color: #fff !important;
        font-family: "Lato", Arial, Helvetica, sans-serif !important;
        font-size: 22px !important;
        font-weight: 900 !important;
        line-height: inherit !important;
        text-decoration: none !important;
        user-select: text !important;
        -webkit-user-select: text !important;
        -moz-user-select: text !important;
        -ms-user-select: text !important;
        cursor: text !important;
      }

      .card_actions .rrc del {
        display: inline !important;
        visibility: visible !important;
        opacity: 1 !important;
        color: var(--hover-link, #fe5000) !important;
        font-family: "Lato", Arial, Helvetica, sans-serif !important;
        font-size: 17px !important;
        font-weight: 400 !important;
        line-height: inherit !important;
        text-decoration-line: line-through !important;
        text-decoration-color: var(--hover-link, #fe5000) !important;
        text-decoration-thickness: 2px !important;
        user-select: text !important;
        -webkit-user-select: text !important;
        -moz-user-select: text !important;
        -ms-user-select: text !important;
        cursor: text !important;
      }

      .card_actions .rrc .price > .woocommerce-Price-amount {
        color: #fff !important;
        font-family: "Lato", Arial, Helvetica, sans-serif !important;
        font-size: 22px !important;
        font-weight: 900 !important;
      }

      .card_actions .rrc .price::before,
      .card_actions .rrc .price::after {
        user-select: none !important;
        -webkit-user-select: none !important;
        pointer-events: none !important;
      }

      .card_actions .fav_button {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        flex: 0 0 auto !important;
        gap: 8px !important;
        white-space: nowrap !important;
        line-height: 1 !important;
        cursor: pointer !important;
        user-select: none !important;
        vertical-align: middle !important;
        margin-right: 25px !important;
      }

      .card_actions .fav_button > :not(#add-to-favorites):not(.dealer-favorite-label) {
        display: none !important;
      }

      .card_actions .fav_button #add-to-favorites,
      .card_actions .fav_button .dealer-favorite-label,
      .card_actions .fav_button #add-to-favorites svg {
        pointer-events: none !important;
      }

      .dealer-favorite-label {
        display: inline-flex !important;
        align-items: center !important;
        flex: 0 0 auto !important;
        margin-left: 0 !important;
        color: var(--hover-link, #fe5000) !important;
        font: 700 14px/1.2 Arial, sans-serif !important;
        white-space: nowrap !important;
        vertical-align: middle !important;
      }

      .fav_button[aria-pressed="true"] .dealer-favorite-label {
        color: var(--hover-link, #fe5000) !important;
      }

      .card_actions .pin {
        display: inline-flex !important;
        align-items: center !important;
        flex: 0 0 auto !important;
        white-space: nowrap !important;
        vertical-align: middle !important;
        margin-right: 25px !important;
      }

      .dealer-simple-cart-button {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        min-height: 42px !important;
        padding: 0 22px !important;
        border: 0 !important;
        border-radius: 999px !important;
        background: #202020 !important;
        color: #fff !important;
        font: 700 13px/1 Arial, sans-serif !important;
        text-transform: lowercase !important;
        cursor: pointer !important;
        box-shadow: none !important;
        vertical-align: middle !important;
      }

      @media (max-width: 700px) {
        html,
        body,
        body.single-product,
        body.single-product .site,
        body.single-product .default,
        body.single-product .product,
        body.single-product .product_card,
        body.single-product .card_grid,
        body.single-product .card_grid_half,
        body.single-product .card_info,
        body.single-product .summary {
          max-width: 100% !important;
          overflow-x: hidden !important;
          box-sizing: border-box !important;
        }

        body.single-product .card_info {
          padding-left: 0 !important;
          padding-right: 0 !important;
        }

        body.single-product .prod_image,
        body.single-product .prod_image img,
        body.single-product .second_image_cont,
        body.single-product .second_image,
        body.single-product .second_image img,
        body.single-product .add_info,
        body.single-product .add_info img {
          max-width: 100% !important;
          box-sizing: border-box !important;
        }

        body.single-product .card_title h1,
        body.single-product .prod_title {
          max-width: 100% !important;
          overflow-wrap: anywhere !important;
          word-break: normal !important;
        }

        body.single-product .card_actions {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          align-items: center !important;
          gap: 8px 10px !important;
          width: 100% !important;
          max-width: 100% !important;
          white-space: normal !important;
          overflow: visible !important;
        }

        body.single-product .card_actions .rrc,
        body.single-product .card_actions .fav_button,
        body.single-product .card_actions .pin,
        body.single-product .card_actions .dealer-simple-cart-button {
          margin: 0 !important;
        }

        body.single-product .card_actions .rrc {
          display: block !important;
          grid-column: 1 / -1 !important;
          line-height: normal !important;
          max-width: 100% !important;
        }

        body.single-product .card_actions .rrc .price {
          display: inline-flex !important;
          align-items: center !important;
          min-height: 44px !important;
          column-gap: 6px !important;
        }

        body.single-product .card_actions .fav_button,
        body.single-product .card_actions .pin {
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          gap: 6px !important;
          min-width: 0 !important;
          min-height: 44px !important;
          padding: 5px !important;
          border: 0 !important;
          white-space: normal !important;
        }

        body.single-product .card_actions .dealer-simple-cart-button {
          grid-column: 1 / -1 !important;
          width: max-content !important;
          min-width: 120px !important;
          min-height: 44px !important;
          padding: 0 18px !important;
          font-size: 12px !important;
          white-space: nowrap !important;
        }

        body.single-product .dealer-favorite-label,
        body.single-product .card_actions .pin a,
        body.single-product .card_actions .pin span {
          font-size: 12px !important;
          white-space: normal !important;
          overflow-wrap: anywhere !important;
          text-align: center !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function addCartLink() {
    if (document.querySelector('.dealer-local-cart-tab')) return;

    const link = document.createElement('a');
    link.className = 'dealer-local-cart-tab';
    link.href = '../../cart.html';
    link.target = '_blank';
    link.rel = 'noopener';
    link.setAttribute('aria-label', 'Корзина');
    link.title = 'Корзина';
    link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.5 5h2.1l1.8 10.2a2 2 0 0 0 2 1.65h7.35a2 2 0 0 0 1.94-1.5L20.2 8H7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 20.15h.01M17 20.15h.01" stroke="currentColor" stroke-width="3.1" stroke-linecap="round"/></svg><span class="dealer-local-cart-count" data-cart-count data-count-zero>0</span>';
    document.body.appendChild(link);
  }

  function convertAmount(amount) {
    const original = amount.dataset.originalRub || amount.textContent;
    if (amount.dataset.kztDone === '1' && amount.textContent.includes('\u20b8')) return;
    if (amount.textContent.includes('\u20b8')) {
      amount.dataset.kztDone = '1';
      return;
    }

    const raw = numeric(original);
    if (!raw || raw > 10000000) return;

    amount.dataset.originalRub = String(raw);
    amount.dataset.kztDone = '1';
    amount.textContent = formatKzt(isRegularPriceNode(amount) ? roundOldKzt(raw) : (currentPriceOverride() || roundKzt(raw)));
  }

  function textWithoutRegularPrice(node) {
    const clone = node.cloneNode(true);
    clone.querySelectorAll('.regular-price').forEach((regular) => regular.remove());
    return clone.textContent;
  }

  function priceText(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function priceAmountHtml(text) {
    return '<span class="woocommerce-Price-amount amount">' + priceText(text) + '</span>';
  }

  function salePriceHtml(regularKzt, saleKzt) {
    return '<span class="price dealer-product-price dealer-sale-product-price">' +
      '<del>' + priceAmountHtml(regularKzt) + '</del> ' +
      '<ins>' + priceAmountHtml(saleKzt) + '</ins>' +
      '</span>';
  }

  function singlePriceHtml(priceKzt) {
    return '<span class="price dealer-product-price">' + priceAmountHtml(priceKzt) + '</span>';
  }

  function convertRrc(root) {
    (root || document).querySelectorAll('.rrc').forEach((node) => {
      if (node.dataset.kztDone === '1' && node.textContent.includes('\u20b8')) return;
      if (node.textContent.includes('\u20b8')) {
        markKztDone(node);
        return;
      }

      const saleNode = node.querySelector('.sale-price');
      const regularNode = node.querySelector('.regular-price');
      const regular = numeric(regularNode?.textContent);
      const sale = numeric(saleNode ? textWithoutRegularPrice(saleNode) : node.textContent);

      if (!regular && !sale) return;

      if (regular && sale && regular !== sale) {
        node.innerHTML = salePriceHtml(
          formatKzt(regularPriceKzt({ sku: productSku(), display_regular_price: regular, display_price: sale })),
          formatKzt(roundKzt(sale))
        );
      } else {
        const price = currentPriceOverride() || roundKzt(sale || regular);
        const oldPrice = REGULAR_PRICE_KZT_OVERRIDES[productSku()];
        node.innerHTML = oldPrice > price
          ? salePriceHtml(formatKzt(oldPrice), formatKzt(price))
          : singlePriceHtml(formatKzt(price));
      }
      markKztDone(node);
    });
  }

  function convertPrices(root) {
    (root || document).querySelectorAll('.woocommerce-Price-amount.amount').forEach(convertAmount);
    convertRrc(root);
    (root || document).querySelectorAll('.screen-reader-text').forEach((node) => {
      if (/[₽\u20bd]/.test(node.textContent)) node.setAttribute('aria-hidden', 'true');
    });
  }

  function variationPriceHtml(variation) {
    const sale = Number(variation.display_price || 0);
    const regular = Number(variation.display_regular_price || sale || 0);
    if (!sale && !regular) return '';

    const currentKzt = currentPriceOverride() || roundKzt(sale || regular);
    const saleKzt = formatKzt(currentKzt);
    if (Object.prototype.hasOwnProperty.call(REGULAR_PRICE_KZT_OVERRIDES, String(variation.sku))) {
      const oldPrice = REGULAR_PRICE_KZT_OVERRIDES[String(variation.sku)];
      return oldPrice > currentKzt ? salePriceHtml(formatKzt(oldPrice), saleKzt) : singlePriceHtml(saleKzt);
    }
    const regularKzt = formatKzt(regularPriceKzt(variation));
    if (regular && sale && regular !== sale) {
      return salePriceHtml(regularKzt, saleKzt);
    }

    return singlePriceHtml(saleKzt);
  }

  function normalizedPriceLabel(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function renderedPriceText(html) {
    const holder = document.createElement('div');
    holder.innerHTML = html;
    return normalizedPriceLabel(holder.textContent);
  }

  function updateVariationPriceDisplay() {
    const variation = variationData();
    const html = variation ? variationPriceHtml(variation) : '';
    if (!html) return;

    const nextText = renderedPriceText(html);
    document.querySelectorAll('.woocommerce-variation-price, .card_actions .rrc').forEach((priceBox) => {
      const currentText = normalizedPriceLabel(priceBox.textContent);
      const alreadyKzt = priceBox.textContent.includes('\u20b8');
      if (alreadyKzt && (priceBox.dataset.dealerRenderedPrice === nextText || currentText === nextText)) {
        priceBox.dataset.dealerRenderedPrice = nextText;
        priceBox.dataset.kztDone = '1';
        priceBox.querySelectorAll('.woocommerce-Price-amount.amount').forEach((node) => {
          node.dataset.kztDone = '1';
        });
        return;
      }
      priceBox.innerHTML = html;
      priceBox.dataset.dealerRenderedPrice = nextText;
      priceBox.dataset.kztDone = '1';
      priceBox.querySelectorAll('.woocommerce-Price-amount.amount').forEach((node) => {
        node.dataset.kztDone = '1';
      });
    });
  }

  function visiblePrice() {
    const candidates = [
      '.card_actions .rrc',
      '.summary .rrc',
      '.summary .price ins .woocommerce-Price-amount',
      '.summary .price .woocommerce-Price-amount',
      '.entry-summary .woocommerce-Price-amount',
      '.woocommerce-variation-price .woocommerce-Price-amount',
      '.rrc'
    ];

    for (const selector of candidates) {
      const node = document.querySelector(selector);
      const text = node?.textContent || '';
      const kzt = lastKztAmount(text);
      if (kzt) return kzt;

      const raw = numeric(text);
      if (raw && !text.includes('\u20b8')) return roundKzt(raw);
    }

    return 0;
  }

  function variationPrice() {
    const price = Number(variationData()?.display_price || 0);
    return price ? roundKzt(price) : 0;
  }

  function cartPrice() {
    return variationPrice() || visiblePrice();
  }

  function productImage() {
    const image = document.querySelector('.prod_image img, .woocommerce-product-gallery img, .rtwpvg-single-image-container img, .product img');
    return localizeOmoikiriUrl(image?.currentSrc ||
      image?.src ||
      '');
  }

  function selectedColor() {
    const select = document.querySelector('select[name="attribute_pa_color"]');
    if (select && select.selectedIndex >= 0 && select.value) return select.options[select.selectedIndex]?.textContent.trim() || '';

    const active = document.querySelector('.thwvsf-selected, .selected, .rtwpvg-selected');
    return active?.textContent.trim() || active?.getAttribute('title') || '';
  }

  function selectedColorCode() {
    const active = document.querySelector('.thwvs-selected[data-value], .thwvsf-selected[data-value], .selected[data-value], .rtwpvg-selected[data-value]');
    return active?.getAttribute('data-value') ||
      document.querySelector('select[name="attribute_pa_color"]')?.value ||
      new URL(window.location.href).searchParams.get('attribute_pa_color') ||
      '';
  }

  function requestedColorCode() {
    try {
      return new URL(window.location.href).searchParams.get('attribute_pa_color') || '';
    } catch (error) {
      return '';
    }
  }

  function requestedAttributes() {
    const attributes = {};
    try {
      const params = new URL(window.location.href).searchParams;
      params.forEach((value, key) => {
        if (key.startsWith('attribute_') && value) attributes[key] = value;
      });
    } catch (error) {}
    return attributes;
  }

  function selectedAttributes() {
    const attributes = requestedAttributes();

    document.querySelectorAll('select[name^="attribute_"]').forEach((select) => {
      if (select.value) attributes[select.name] = select.value;
    });

    document.querySelectorAll('[data-attribute_name][data-value].thwvs-selected, [data-attribute_name][data-value].thwvsf-selected, [data-attribute_name][data-value].selected, [data-attribute_name][data-value].rtwpvg-selected').forEach((node) => {
      const name = node.getAttribute('data-attribute_name');
      const value = node.getAttribute('data-value');
      if (name && value) attributes[name] = value;
    });

    Object.entries(lastSelectedAttributes).forEach(([name, value]) => {
      if (name && value) attributes[name] = value;
    });

    return attributes;
  }

  function primaryAttributeValue() {
    const attributes = selectedAttributes();
    return attributes.attribute_pa_color || Object.values(attributes)[0] || '';
  }

  function isDiscontinuedSlugColor(slug, colorCode) {
    if (['kitagawa-86-lb', 'yamakawa-75-u-i'].includes(slug) && String(colorCode || '').toLowerCase() === 'az') return true;
    const colors = DISCONTINUED_BY_SLUG_COLOR[slug] || [];
    return colors.includes(String(colorCode || '').toLowerCase());
  }

  function isDiscontinuedVariation(variation, slug = productSlug()) {
    const sku = String(variation?.sku || '').trim();
    const colorCode = String(variation?.attributes?.attribute_pa_color || '').toLowerCase();
    return DISCONTINUED_SKUS.has(sku) || isDiscontinuedSlugColor(slug, colorCode);
  }

  function availableVariations() {
    const form = document.querySelector('form.variations_form[data-product_variations]');
    const raw = form?.getAttribute('data-product_variations');
    if (!raw) return [];

    try {
      const slug = productSlug();
      return JSON.parse(raw).filter((variation) => !isDiscontinuedVariation(variation, slug));
    } catch (error) {
      return [];
    }
  }

  function updateProductUrlColor(colorCode) {
    if (!colorCode) return;

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('attribute_pa_color', colorCode);
      window.history.replaceState(null, document.title, url.href);
    } catch (error) {}
  }

  function chooseAvailableColor() {
    const variations = availableVariations();
    return variations[0]?.attributes?.attribute_pa_color || '';
  }

  function removeDiscontinuedVariants() {
    const form = document.querySelector('form.variations_form[data-product_variations]');
    const raw = form?.getAttribute('data-product_variations');
    if (!raw) return;

    let variations = [];
    let removedColors = new Set();
    const currentBeforeCleanup = requestedColorCode() || selectedColorCode();

    try {
      const slug = productSlug();
      variations = JSON.parse(raw);
      const available = variations.filter((variation) => {
        const discontinued = isDiscontinuedVariation(variation, slug);
        if (discontinued) {
          const colorCode = variation.attributes?.attribute_pa_color;
          if (colorCode) removedColors.add(colorCode);
        }
        return !discontinued;
      });
      form.setAttribute('data-product_variations', JSON.stringify(available));
      variations = available;
    } catch (error) {
      return;
    }

    const slug = productSlug();
    (DISCONTINUED_BY_SLUG_COLOR[slug] || []).forEach((colorCode) => removedColors.add(colorCode));

    removedColors.forEach((colorCode) => {
      document.querySelectorAll(
        'select[name="attribute_pa_color"] option[value="' + CSS.escape(colorCode) + '"], ' +
        '[data-attribute_name="attribute_pa_color"][data-value="' + CSS.escape(colorCode) + '"], ' +
        '.attribute_pa_color[data-value="' + CSS.escape(colorCode) + '"]'
      ).forEach((node) => node.remove());
    });

    const current = currentBeforeCleanup || requestedColorCode() || selectedColorCode();
    if (current && (removedColors.has(current) || isDiscontinuedSlugColor(slug, current))) {
      const replacement = variations[0]?.attributes?.attribute_pa_color || '';
      if (replacement) {
        updateProductUrlColor(replacement);
        applyRequestedColor();
      }
    }

    if (!variations.length) {
      document.body.classList.add('dealer-product-discontinued');
      document.querySelectorAll('form.cart, .card_actions, .summary .price, .summary .rrc').forEach((node) => {
        node.style.display = 'none';
      });
    }
  }

  function applyRequestedColor() {
    if (userChangedColor) return;
    const requested = requestedAttributes();
    let colorCode = requested.attribute_pa_color || '';
    if (colorCode && isDiscontinuedSlugColor(productSlug(), colorCode)) {
      colorCode = chooseAvailableColor();
      updateProductUrlColor(colorCode);
      requested.attribute_pa_color = colorCode;
    }
    if (!Object.keys(requested).length) return;

    applyingRequestedColor = true;
    try {
      Object.entries(requested).forEach(([attributeName, attributeValue]) => {
        const select = document.querySelector('select[name="' + CSS.escape(attributeName) + '"]');
        const swatch = document.querySelector('[data-attribute_name="' + CSS.escape(attributeName) + '"][data-value="' + CSS.escape(attributeValue) + '"], .' + CSS.escape(attributeName) + '[data-value="' + CSS.escape(attributeValue) + '"]');

        if (select && select.value !== attributeValue && [...select.options].some((option) => option.value === attributeValue)) {
          select.value = attributeValue;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          if (window.jQuery) window.jQuery(select).trigger('change');
        }

        if (swatch && !swatch.classList.contains('thwvs-selected')) {
          swatch.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        }
      });
    } finally {
      applyingRequestedColor = false;
    }
  }

  function applyClickedAttribute(target) {
    const swatch = target.closest('[data-attribute_name][data-value], .attribute_pa_color[data-value]');
    if (!swatch) return;

    const attributeName = swatch.getAttribute('data-attribute_name') ||
      (swatch.classList.contains('attribute_pa_color') ? 'attribute_pa_color' : '');
    const attributeValue = swatch.getAttribute('data-value') || '';
    if (!attributeName || !attributeValue) return;
    lastSelectedAttributes[attributeName] = attributeValue;

    const select = document.querySelector('select[name="' + CSS.escape(attributeName) + '"]');
    if (select && [...select.options].some((option) => option.value === attributeValue)) {
      select.value = attributeValue;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      if (window.jQuery) window.jQuery(select).trigger('change');
    }

    document.querySelectorAll('[data-attribute_name="' + CSS.escape(attributeName) + '"], .' + CSS.escape(attributeName) + '[data-value]').forEach((node) => {
      const selected = node.getAttribute('data-value') === attributeValue;
      node.classList.toggle('thwvs-selected', selected);
      node.classList.toggle('selected', selected);
      node.classList.toggle('rtwpvg-selected', selected);
    });

    if (attributeName === 'attribute_pa_color') updateProductUrlColor(attributeValue);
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

  function escapeRegExp(value) {
    return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function titleColorCodeCandidates() {
    const codes = new Set();
    const addCode = (value) => {
      const code = String(value || '').trim();
      if (!/^[a-z0-9-]{1,12}$/i.test(code)) return;

      codes.add(code);
      codes.add(code.toUpperCase());
      codes.add(code.replace(/-p$/i, ''));
      codes.add(code.toUpperCase().replace(/-P$/i, ''));
    };

    addCode(selectedColorCode());

    document.querySelectorAll('select[name="attribute_pa_color"] option[value]').forEach((option) => {
      addCode(option.value);
    });

    document.querySelectorAll('[data-attribute_name="attribute_pa_color"][data-value], .thwvs-wrapper-item-li[data-value], .thwvsf-wrapper-item-li[data-value], .variable-item[data-value]').forEach((node) => {
      addCode(node.getAttribute('data-value'));
    });

    availableVariations().forEach((variation) => {
      addCode(variation?.attributes?.attribute_pa_color);
    });

    return Array.from(codes)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
  }

  function cleanProductTitle(value) {
    let title = String(value || '').replace(/\s+/g, ' ').replace(/\s+-p$/i, '').trim();
    const codes = titleColorCodeCandidates();
    let changed = true;

    while (changed) {
      changed = false;
      for (const code of codes) {
        const next = title
          .replace(new RegExp('\\s+' + escapeRegExp(code) + '(?:-P)?\\s*$', 'i'), '')
          .replace(/\s+/g, ' ')
          .trim();

        if (next !== title) {
          title = next;
          changed = true;
          break;
        }
      }
    }

    return title;
  }

  function selectedColorDisplayCode() {
    const code = selectedColorCode() || variationData()?.attributes?.attribute_pa_color || '';
    if (!/^[a-z0-9-]{1,8}$/i.test(code)) return '';
    return code.toUpperCase();
  }

  function isTapProduct() {
    return productCatalogKey() === 'taps' || Boolean(document.querySelector('.product_cat-taps, .entry.product_cat-taps'));
  }

  function isSinkProduct() {
    return productCatalogKey() === 'sinks' || Boolean(document.querySelector('.product_cat-sinks, .entry.product_cat-sinks'));
  }

  function isBathSinkProduct() {
    return productCatalogKey() === 'bathsinks' || Boolean(document.querySelector('.product_cat-bathsinks, .entry.product_cat-bathsinks'));
  }

  function isDispenserProduct() {
    return productCatalogKey() === 'dispenser' || Boolean(document.querySelector('.product_cat-dispenser, .entry.product_cat-dispenser'));
  }

  function isAccessoryProduct() {
    return productCatalogKey() === 'acs' || Boolean(document.querySelector('.product_cat-acs, .entry.product_cat-acs'));
  }

  const TAP_PAINTED_SUFFIX_SLUGS = new Set([
    'nagano',
    'nagano-pure-drop-lite',
    'nakagawa',
    'shinagawa',
    'yamada'
  ]);
  const TAP_PAINTED_SUFFIX_COLOR_CODES = new Set(['gr', 'sa', 'be', 'ca', 'pa', 'bl', 'es', 'wh', 'pl', 'ch']);

  function tapUsesPaintedSuffix(colorCode = selectedColorCode()) {
    const cleanCode = String(colorCode || '').toLowerCase().replace(/-p$/i, '');
    return isTapProduct() && TAP_PAINTED_SUFFIX_SLUGS.has(productSlug()) && TAP_PAINTED_SUFFIX_COLOR_CODES.has(cleanCode);
  }

  function isDisposerProduct() {
    return Boolean(
      document.querySelector('.product_cat-disposers, .entry.product_cat-disposers, .desc_info.disposers') ||
      /\/product\/nagare(?:-|\/)/i.test(window.location.pathname)
    );
  }

  function productDisplayTitle(value, displayCode = selectedColorDisplayCode()) {
    const title = cleanProductTitle(value);
    if (isDisposerProduct()) return title;
    if (!isTapProduct() && !isSinkProduct() && !isBathSinkProduct() && !isDispenserProduct() && !isAccessoryProduct()) return title;

    let code = displayCode;
    if (/^(wod|wood|wd)$/i.test(code)) code = '';

    if (isSinkProduct() || isBathSinkProduct() || isDispenserProduct() || isAccessoryProduct()) {
      code = code.replace(/-P$/i, '');
    } else if (!tapUsesPaintedSuffix(code)) {
      code = code.replace(/-P$/i, '');
    } else if (code && !/-P$/i.test(code)) {
      code += '-P';
    }

    const suffix = code || '';
    if (!suffix || new RegExp('\\s' + escapeRegExp(suffix) + '$', 'i').test(title)) return title;
    return title + ' ' + suffix;
  }

  function ensureSimpleCartButton() {
    if (document.querySelector('.dealer-simple-cart-button')) return;

    const nativeButton = [...document.querySelectorAll('.single_add_to_cart_button, button[name="add-to-cart"]')]
      .find((button) => {
        const style = getComputedStyle(button);
        return style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          button.offsetWidth > 0 &&
          button.offsetHeight > 0;
      });
    if (nativeButton) return;

    const actions = document.querySelector('.card_actions');
    const price = document.querySelector('.card_actions .rrc, .summary .rrc, .summary .price, .entry-summary .price, .rrc');
    if (!actions || !price) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'single_add_to_cart_button button alt dealer-simple-cart-button';
    button.textContent = 'В корзину';

    const pin = actions.querySelector('.pin');
    if (pin?.nextSibling) {
      actions.insertBefore(button, pin.nextSibling);
    } else {
      actions.appendChild(button);
    }
  }

  function normalizeHeading() {
    const requested = userChangedColor ? '' : requestedColorCode();
    const valid = requested && !isDiscontinuedSlugColor(productSlug(), requested) &&
      Array.from(document.querySelector('select[name="attribute_pa_color"]')?.options || [])
        .some(option => option.value === requested);
    document.querySelectorAll('.prod_title, h1.product_title').forEach((node) => {
      node.querySelectorAll('.current_color, .painted').forEach(span => span.remove());
      const displayTitle = productDisplayTitle(node.textContent, valid ? requested.toUpperCase() : undefined);
      if (displayTitle && node.textContent.trim() !== displayTitle) node.textContent = displayTitle;
    });
  }

  function normalizeTitleAndButtons() {
    document.querySelectorAll('.current_color, .painted').forEach((node) => {
      node.textContent = '';
      node.style.display = 'none';
    });

    document.querySelectorAll('.color_text, .current_color_text').forEach((node) => {
      const cleaned = node.textContent.replace(/^\s*\d+\.\s*/, '');
      if (cleaned !== node.textContent) node.textContent = cleaned;
    });

    normalizeHeading();

    document.querySelectorAll('.single_add_to_cart_button, button[name="add-to-cart"]').forEach((button) => {
      const text = button.textContent.trim();
      if (/^(add to cart|select options|choose an option|no combination)$/i.test(text)) {
        button.textContent = 'В корзину';
      }
    });

    document.querySelectorAll('select[name^="attribute_"] option').forEach((option) => {
      if (/^choose an option$/i.test(option.textContent.trim())) option.textContent = 'Выберите вариант';
    });

    if (window.thwvs_public_var) {
      Object.assign(window.thwvs_public_var, {
        add_to_cart_text: 'В корзину',
        select_option_text: 'Выберите вариант',
        choose_option_text: 'Выберите вариант',
        no_combination_text: 'Нет сочетания'
      });
    }
  }

  function titleWithColor(title, color) {
    title = cleanProductTitle(title);
    const cleanColor = cleanColorName(color);
    if (!cleanColor || new RegExp('\\(' + escapeRegExp(cleanColor) + '\\)', 'i').test(title)) return title;
    return title + ' (' + cleanColor + ')';
  }

  function variationData() {
    const form = document.querySelector('form.variations_form[data-product_variations]');
    const raw = form?.getAttribute('data-product_variations');
    if (!raw) return null;

    try {
      const slug = productSlug();
      const variations = JSON.parse(raw).filter((variation) => !isDiscontinuedVariation(variation, slug));
      const attributes = selectedAttributes();
      const requested = requestedAttributes();
      const matches = (variation, expected) => Object.entries(expected)
        .every(([name, value]) => !value || variation.attributes?.[name] === value);

      return variations.find((variation) => matches(variation, requested)) ||
        variations.find((variation) => matches(variation, attributes)) ||
        variations[0] ||
        null;
    } catch (error) {
      return null;
    }
  }

  function variationImage(variation) {
    return variation?.image?.src ||
      variation?.image?.url ||
      variation?.image?.full_src ||
      variation?.variation_gallery_images?.[0]?.src ||
      variation?.variation_gallery_images?.[0]?.url ||
      variation?.variation_gallery_images?.[0]?.full_src ||
      '';
  }

  function productGalleryImages(variation) {
    const color = variation?.attributes?.attribute_pa_color;
    if (productSlug() === 'kinaru-pro-86-u-i' && ['cn', 'wg', 'wh', 'gb', 'mo'].includes(color)) {
      const base = '/assets/remote/omoikiri.ru/wp-content/uploads/2024/09/kinaru-pro-' + color;
      return [base + '-1.png', base + '-2.png'];
    }

    const primaryId = String(variation?.image_id || '');
    const primarySources = [variation?.image?.src, variation?.image?.full_src, variation?.image?.url]
      .filter(Boolean);
    return (variation?.variation_gallery_images || [])
      .filter((image) => !(
        (primaryId && String(image.image_id) === primaryId) ||
        [image.src, image.full_src, image.url].some((src) => src && primarySources.includes(src))
      ))
      .map((image) => image.src || image.full_src || image.url)
      .filter(Boolean);
  }

  function renderProductGallery(variation) {
    if (productCatalogKey() !== 'sinks') return;

    const container = document.querySelector('.second_image');
    if (!container) return;

    const images = productGalleryImages(variation).slice(0, 2);
    document.body.classList.toggle('dealer-sink-gallery', images.length > 0);
    document.querySelectorAll('.select_view#first, .select_view#second').forEach((dot) => {
      dot.style.display = images.length > 1 ? '' : 'none';
    });
    const key = images.join('|');
    if (container.dataset.dealerGalleryKey === key) return;
    container.dataset.dealerGalleryKey = key;
    container.replaceChildren(...images.map((src, index) => {
      const image = document.createElement('img');
      image.src = src;
      image.alt = variation?.image?.alt || document.querySelector('.prod_title')?.textContent.trim() || '';
      image.classList.toggle('active', index === 0);
      image.loading = 'lazy';
      return image;
    }));
    document.querySelector('.select_view#first')?.classList.add('selected');
    document.querySelector('.select_view#second')?.classList.remove('selected');
  }

  function localizeImageElement(image) {
    if (!image) return;

    ['src', 'data-src', 'data-large_image', 'data-o_src'].forEach((attribute) => {
      const value = image.getAttribute(attribute);
      if (/^https?:\/\/omoikiri\.ru(?=\/)/i.test(value || '') && image.dataset.dealerLocalize === '1') {
        image.setAttribute(attribute, localizeOmoikiriUrl(value));
      }
    });

    if (image.dataset.dealerResponsiveProduct !== '1' && image.hasAttribute('srcset')) image.removeAttribute('srcset');
    if (image.hasAttribute('data-srcset')) image.removeAttribute('data-srcset');
  }

  function localizeProductImages(root) {
    (root || document).querySelectorAll('.prod_image img, .swiper img, .pswp img').forEach(localizeImageElement);
    (root || document).querySelectorAll('.prod_image a, .swiper a').forEach((link) => {
      const href = link.getAttribute('href');
      if (/^https?:\/\/omoikiri\.ru(?=\/)/i.test(href || '') && link.dataset.dealerLocalize === '1') {
        link.setAttribute('href', localizeOmoikiriUrl(href));
      }
    });
  }

  function renderProductImage() {
    const container = document.querySelector('.prod_image');
    if (!container) return;

    const variation = variationData();
    const image = variationImage(variation);
    renderProductGallery(variation);
    if (!image) return;

    function setResponsiveSource(element) {
      const primary = variation?.image;
      if (image === primary?.src && primary.full_src && primary.full_src !== image &&
          Number(primary.src_w) > 0 && Number(primary.full_src_w) > Number(primary.src_w)) {
        element.dataset.dealerResponsiveProduct = '1';
        element.setAttribute('srcset', `${image} ${primary.src_w}w, ${primary.full_src} ${primary.full_src_w}w`);
        element.setAttribute('sizes', '(max-width: 1023px) 300px, min(50vw, 600px)');
      } else {
        delete element.dataset.dealerResponsiveProduct;
        element.removeAttribute('srcset');
        element.removeAttribute('sizes');
      }
    }

    const current = container.querySelector('img');
    if (current) {
      const currentSrc = current.getAttribute('src') || current.src || '';
      const currentUrl = new URL(localizeOmoikiriUrl(currentSrc), window.location.href).href;
      const nextUrl = new URL(image, window.location.href).href;
      if (currentUrl === nextUrl) {
        setResponsiveSource(current);
        localizeImageElement(current);
        return;
      }

      current.removeAttribute('srcset');
      current.setAttribute('src', image);
      current.setAttribute('data-src', image);
      setResponsiveSource(current);
      current.removeAttribute('data-srcset');
      current.onerror = function () {
        const fallback = variationData()?.image?.full_src || variationData()?.image?.url || '';
        if (fallback && current.getAttribute('src') !== fallback) current.setAttribute('src', fallback);
      };
      const anchor = current.closest('a');
      if (anchor) anchor.setAttribute('href', image);
      return;
    }

    const img = document.createElement('img');
    img.src = image;
    setResponsiveSource(img);
    img.alt = variation?.image?.alt || variation?.image?.title || document.querySelector('.prod_title, h1')?.textContent.trim() || '';
    img.loading = 'eager';
    img.decoding = 'async';
    img.onerror = function () {
      const fallback = variationData()?.image?.full_src || variationData()?.image?.url || '';
      if (fallback && img.getAttribute('src') !== fallback) img.setAttribute('src', fallback);
    };
    container.appendChild(img);
  }

  function currentVariationId() {
    const inputValue = document.querySelector('input.variation_id')?.value;
    if (inputValue && inputValue !== '0') return inputValue;
    return variationData()?.variation_id || '';
  }

  function productSku() {
    const visibleSku = document.querySelector('.sku')?.textContent.replace(/^арт\.\s*/i, '').trim();

    const variationSku = variationData()?.sku;
    if (variationSku) return variationSku;

    if (visibleSku && /^\d{6,}$/.test(visibleSku) && !DISCONTINUED_SKUS.has(visibleSku)) return visibleSku;

    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const data = JSON.parse(script.textContent);
        if (data?.sku) return data.sku;
      } catch (error) {}
    }

    return '';
  }

  function renderProductSku() {
    const title = document.querySelector('.prod_title, h1.product_title');
    if (!title) return;

    let node = document.querySelector('.sku, .dealer-product-sku');
    if (!node) {
      node = document.createElement('p');
      node.className = 'sku dealer-product-sku';
      title.insertAdjacentElement('afterend', node);
    } else if (!node.classList.contains('dealer-product-sku')) {
      node.classList.add('dealer-product-sku');
    }

    const sku = productSku();
    if (!sku) {
      node.textContent = '';
      node.hidden = true;
      return;
    }

    const text = '\u0430\u0440\u0442. ' + sku;
    if (node.textContent.trim() !== text) node.textContent = text;
    node.hidden = false;
  }

  function currentProductHref() {
    try {
      const url = new URL(window.location.href);
      Object.entries(selectedAttributes()).forEach(([name, value]) => {
        if (value) url.searchParams.set(name, value);
      });
      return url.href;
    } catch (error) {
      return window.location.href;
    }
  }

  function currentProduct() {
    const displayTitle = productDisplayTitle(document.querySelector('.product_title, h1')?.textContent.trim() || document.title.replace(' - OMOIKIRI', '').trim());
    const color = cleanColorName(selectedColor());
    const variation = productSku() || currentVariationId() || primaryAttributeValue() || cleanColorName(selectedColor()) || 'default';
    const price = cartPrice();

    return {
      id: productSlug() + '-' + String(variation).toLowerCase().replace(/[^a-z0-9а-яё-]+/gi, '-'),
      slug: productSlug(),
      name: displayTitle,
      article: productSku(),
      color,
      colorCode: selectedColorCode(),
      detail: color ? '\u0426\u0432\u0435\u0442: ' + color : '',
      price,
      image: productImage(),
      href: window.location.href
    };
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
        .filter((item) => !isDiscontinuedFavorite(item));
    } catch (error) {
      try {
        return JSON.parse(cookieValue ? decodeURIComponent(cookieValue) : '[]')
          .filter((item) => !isDiscontinuedFavorite(item));
      } catch (cookieError) {
        return [];
      }
    }
  }

  function isDiscontinuedFavorite(item) {
    const sku = String(item?.article || '').trim();
    const slug = item?.slug || productSlugFromHref(item?.href) || '';
    const colorCode = String(item?.colorCode || '').toLowerCase();
    return DISCONTINUED_SKUS.has(sku) || isDiscontinuedSlugColor(slug, colorCode);
  }

  function productSlugFromHref(href) {
    if (!href) return '';

    try {
      const parts = new URL(href, window.location.href).pathname.split('/').filter(Boolean);
      const index = parts.indexOf('product');
      return index >= 0 ? parts[index + 1] : '';
    } catch (error) {
      return '';
    }
  }

  function writeFavorites(items) {
    const value = JSON.stringify(items);

    try {
      window.localStorage.setItem(FAVORITES_KEY, value);
    } catch (error) {}

    document.cookie = encodeURIComponent(FAVORITES_KEY) + '=' + encodeURIComponent(value) + '; path=/; max-age=31536000; SameSite=Lax';
  }

  function favoriteButtonIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 5.6c-1.5-1.9-4.4-2-6-.4L12 7.7 9.5 5.2c-1.6-1.6-4.5-1.5-6 .4-1.6 2-1.2 4.9.8 6.9l7.1 7.1c.3.3.8.3 1.1 0l7.1-7.1c2-2 2.4-4.9.9-6.9Z"/></svg>';
  }

  function ensureFavoriteMarkup() {
    const button = document.getElementById('add-to-favorites');
    if (!button) return null;

    button.innerHTML = favoriteButtonIcon();

    const wrapper = button.closest('.fav_button');
    if (wrapper) {
      wrapper.setAttribute('role', 'button');
      wrapper.setAttribute('tabindex', '0');
      [...wrapper.childNodes].forEach((node) => {
        if (node === button) return;
        if (node.nodeType === Node.TEXT_NODE) {
          node.remove();
          return;
        }
        if (node.nodeType === Node.ELEMENT_NODE && !node.classList.contains('dealer-favorite-label')) {
          node.remove();
        }
      });
    }

    let label = wrapper?.querySelector('.dealer-favorite-label') || document.querySelector('.dealer-favorite-label');
    if (!label) {
      label = document.createElement('span');
      label.className = 'dealer-favorite-label';
      button.insertAdjacentElement('afterend', label);
    } else if (label.previousElementSibling !== button) {
      button.insertAdjacentElement('afterend', label);
    }

    return label;
  }

  function favoriteId() {
    return currentProduct().id;
  }

  function currentFavorite() {
    const product = currentProduct();
    const title = titleWithColor(product.name, product.color);
    const priceNode = document.querySelector('.card_actions .rrc, .summary .rrc, .summary .price, .entry-summary .price, .rrc');
    const selectedPrice = cartPrice();
    const price = selectedPrice ? formatKzt(selectedPrice) : cleanFavoritePrice(priceNode) || (product.price ? formatKzt(product.price) : '');

    return {
      id: favoriteId(),
      href: currentProductHref(),
      image: product.image,
      title,
      price,
      article: productSku() || favoriteId(),
      color: cleanColorName(product.color),
      colorCode: selectedColorCode(),
      variationId: currentVariationId(),
      productId: document.getElementById('add-to-favorites')?.dataset.productId || ''
    };
  }

  function cleanFavoritePrice(priceNode) {
    if (!priceNode) return '';

    const sale = priceNode.querySelector('ins .woocommerce-Price-amount, .sale-price');
    if (sale) {
      const clone = sale.cloneNode(true);
      clone.querySelectorAll('.regular-price, .screen-reader-text').forEach((node) => node.remove());
      return clone.textContent.replace(/\s+/g, ' ').trim();
    }

    const amounts = [...priceNode.querySelectorAll('.woocommerce-Price-amount')]
      .map((node) => node.textContent.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    if (amounts.length > 1) return amounts.join(' – ');
    if (amounts.length) return amounts[0];

    const clone = priceNode.cloneNode(true);
    clone.querySelectorAll('.screen-reader-text').forEach((node) => node.remove());
    return clone.textContent.replace(/\s+/g, ' ').trim();
  }

  function updateFavoritesCount() {
    const count = readFavorites().length;
    document.querySelectorAll('#favorites-count, [data-favorites-count]').forEach((node) => {
      node.textContent = String(count);
      node.toggleAttribute('data-count-zero', count === 0);
    });
    document.querySelectorAll('.favorites-link').forEach((link) => {
      link.href = '../../favorites/index.html';
    });
  }

  function setFavoriteState(active) {
    const button = document.getElementById('add-to-favorites');
    if (!button) return;
    const label = ensureFavoriteMarkup();

    button.classList.toggle('dealer-favorite-active', active);
    button.setAttribute('aria-label', active ? '\u0423\u0431\u0440\u0430\u0442\u044c \u0438\u0437 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e' : '\u0414\u043e\u0431\u0430\u0432\u0438\u0442\u044c \u0432 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435');
    button.closest('.fav_button')?.setAttribute('aria-label', active ? '\u0423\u0431\u0440\u0430\u0442\u044c \u0438\u0437 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e' : '\u0414\u043e\u0431\u0430\u0432\u0438\u0442\u044c \u0432 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435');
    button.closest('.fav_button')?.setAttribute('aria-pressed', active ? 'true' : 'false');

    if (label) label.textContent = active ? '\u0443\u0434\u0430\u043b\u0438\u0442\u044c' : '\u0432 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435';
  }

  function toggleFavorite() {
    const data = currentFavorite();
    const favorites = readFavorites();
    const index = favorites.findIndex((item) => item.id === data.id);

    if (index >= 0) {
      favorites.splice(index, 1);
      setFavoriteState(false);
    } else {
      favorites.push(data);
      setFavoriteState(true);
    }

    writeFavorites(favorites);
    updateFavoritesCount();
  }

  function bindFavorite() {
    const button = document.getElementById('add-to-favorites');
    if (!button) {
      updateFavoritesCount();
      return;
    }

    ensureFavoriteMarkup();

    setFavoriteState(readFavorites().some((item) => item.id === favoriteId()));
    updateFavoritesCount();

    if (document.documentElement.dataset.dealerProductFavoriteBound === '1') return;
    document.documentElement.dataset.dealerProductFavoriteBound = '1';

    document.addEventListener('click', (event) => {
      const target = event.target.closest('.fav_button');
      if (!target) return;
      if (!document.getElementById('add-to-favorites')) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      ensureFavoriteMarkup();
      toggleFavorite();
      window.setTimeout(() => {
        ensureFavoriteMarkup();
        setFavoriteState(readFavorites().some((item) => item.id === favoriteId()));
      }, 0);
    }, true);

    document.addEventListener('keydown', (event) => {
      const target = event.target.closest('.fav_button');
      if (!target || !['Enter', ' '].includes(event.key)) return;
      if (!document.getElementById('add-to-favorites')) return;

      event.preventDefault();
      ensureFavoriteMarkup();
      toggleFavorite();
    }, true);
  }

  function readCart() {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    } catch (error) {
      return [];
    }
  }

  function writeCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartCount(cart);
  }

  function updateCartCount(cart) {
    const items = Array.isArray(cart) ? cart : readCart();
    const count = items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
    document.querySelectorAll('#cart-count, [data-cart-count], .cart-count').forEach((node) => {
      node.textContent = String(count);
      node.toggleAttribute('data-count-zero', count === 0);
    });
  }

  function showToast(text) {
    let toast = document.querySelector('.dealer-local-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'dealer-local-toast';
      document.body.appendChild(toast);
    }

    toast.textContent = decodeMojibakeText(text);
    toast.classList.add('is-visible');
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove('is-visible'), 1800);
  }

  function addToCart() {
    const product = currentProduct();
    if (!product.name) return;

    const cart = readCart();
    const existing = cart.find((item) => item.id === product.id);

    if (existing) {
      existing.qty += 1;
      Object.assign(existing, product);
    } else {
      cart.push({ ...product, qty: 1 });
    }

    writeCart(cart);
    showToast('Добавлено в корзину');
  }

  function bindCart() {
    document.addEventListener('submit', (event) => {
      if (!event.target.closest('form.cart')) return;
      event.preventDefault();
      addToCart();
    }, true);

    document.addEventListener('click', (event) => {
      const button = event.target.closest('.single_add_to_cart_button, button[name="add-to-cart"]');
      if (!button) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      addToCart();
    }, true);
  }

  function revealProductContent() {
    if (document.body) document.body.classList.add('dealer-product-hydrated');
  }

  function init() {
    // Most product pages ship an empty .prod_image. Paint the selected variant
    // before the more expensive catalog cleanup so the photo is never blank.
    renderProductImage();
    addStyle();
    fixMojibake(document);
    normalizeDealerChrome();
    normalizePhoneCountry();
    replaceLegacyInquiryForm();
    addCartLink();
    removeDiscontinuedVariants();
    applyRequestedColor();
    restoreCatalogBreadcrumbLinks();
    normalizeTitleAndButtons();
    ensureSimpleCartButton();
    renderProductSku();
    renderProductImage();
    localizeProductImages(document);
    updateVariationPriceDisplay();
    convertPrices(document);
    loadLivePrices();
    bindCart();
    bindFavorite();
    updateCartCount();
    revealProductContent();

    function refreshFavoriteState() {
      setFavoriteState(readFavorites().some((item) => item.id === favoriteId()));
    }

    document.addEventListener('change', (event) => {
      if (event.target.matches('select[name="attribute_pa_color"], input.variation_id')) {
        if (!applyingRequestedColor) userChangedColor = true;
        window.setTimeout(renderProductImage, 0);
        window.setTimeout(renderProductSku, 0);
        window.setTimeout(updateVariationPriceDisplay, 0);
        window.setTimeout(normalizeTitleAndButtons, 0);
        window.setTimeout(() => fixMojibake(document), 0);
        window.setTimeout(ensureSimpleCartButton, 0);
        window.setTimeout(refreshFavoriteState, 0);
      }
    }, true);

    document.addEventListener('click', (event) => {
      if (event.target.closest('.thwvsf-wrapper-item-li, .thwvsf-selected, .rtwpvg-thumbnail, [data-value]')) {
        if (!applyingRequestedColor) userChangedColor = true;
        applyClickedAttribute(event.target);
        window.setTimeout(renderProductImage, 80);
        window.setTimeout(renderProductSku, 80);
        window.setTimeout(updateVariationPriceDisplay, 80);
        window.setTimeout(normalizeTitleAndButtons, 80);
        window.setTimeout(() => fixMojibake(document), 80);
        window.setTimeout(ensureSimpleCartButton, 80);
        window.setTimeout(refreshFavoriteState, 80);
      }
    }, true);

    let pendingConvert = false;
    function scheduleConvert() {
      if (pendingConvert) return;
      pendingConvert = true;
      window.requestAnimationFrame(() => {
        pendingConvert = false;
        fixMojibake(document);
        normalizeDealerChrome();
        normalizePhoneCountry();
        restoreCatalogBreadcrumbLinks();
        normalizeTitleAndButtons();
        ensureSimpleCartButton();
        renderProductSku();
        renderProductImage();
        localizeProductImages(document);
        updateVariationPriceDisplay();
        convertPrices(document);
        refreshFavoriteState();
      });
    }

    const observer = new MutationObserver((mutations) => {
      if (mutations.some((mutation) => mutation.addedNodes.length || mutation.type === 'characterData')) {
        scheduleConvert();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    [250, 800, 1600, 3200].forEach((delay) => {
      window.setTimeout(() => {
        removeDiscontinuedVariants();
        applyRequestedColor();
        fixMojibake(document);
        normalizeDealerChrome();
        normalizePhoneCountry();
        restoreCatalogBreadcrumbLinks();
        normalizeTitleAndButtons();
        ensureSimpleCartButton();
        renderProductSku();
        renderProductImage();
        localizeProductImages(document);
        updateVariationPriceDisplay();
        convertPrices(document);
        bindFavorite();
      }, delay);
    });
  }

  if (requestedColorCode()) normalizeHeading();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  window.setTimeout(revealProductContent, 2500);
})();
