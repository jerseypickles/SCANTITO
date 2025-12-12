// smsCampaignExportPhones.js
require('dotenv').config();
const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');

const START_DATE = process.env.START_DATE || '2023-01-01T00:00:00-05:00';
const END_DATE   = process.env.END_DATE   || '2025-12-31T23:59:59-05:00';

const SHOPIFY_STORE_URL   = process.env.SHOPIFY_STORE_URL;     // ej: mystore.myshopify.com
const SHOPIFY_ACCESS_TOKEN= process.env.SHOPIFY_ACCESS_TOKEN;
const SHOPIFY_API_VERSION = process.env.SHOPIFY_API_VERSION || '2023-10'; // puedes subir a '2025-01'

// -------------------- Utils --------------------
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// URL inicial ABSOLUTA con filtros de fecha
function buildInitialOrdersUrl(store, apiVersion, startDate, endDate) {
  const base = `https://${store}/admin/api/${apiVersion}/orders.json`;
  const qs = new URLSearchParams({
    status: 'any',
    limit: '250',
    created_at_min: startDate,
    created_at_max: endDate
  }).toString();
  return `${base}?${qs}`;
}

// Extrae la URL ABSOLUTA de rel="next" desde el Link header
function getNextAbsoluteUrlFromLink(linkHeader) {
  if (!linkHeader) return null;
  const m = linkHeader.match(/<([^>]+)>;\s*rel="next"/i);
  return m ? m[1] : null;
}

// -------------------- Fetch Shopify Orders (con paginación por URL absoluta) --------------------
async function fetchAllOrdersInPeriod(startDate, endDate) {
  let allOrders = [];
  let pageCount = 0;

  let nextUrl = buildInitialOrdersUrl(SHOPIFY_STORE_URL, SHOPIFY_API_VERSION, startDate, endDate);

  while (nextUrl) {
    pageCount++;
    console.log(`\n[fetchAllOrdersInPeriod] -> Fetching page #${pageCount}\nURL: ${nextUrl}`);

    try {
      // Nota: URL absoluta -> ignoramos baseURL, pero igual pasamos el token
      const { data, headers } = await axios.get(nextUrl, {
        headers: { 'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN, 'Content-Type': 'application/json' },
        timeout: 60000
      });

      const orders = data?.orders || [];
      console.log(` -> Received ${orders.length} orders in this page.`);
      allOrders = allOrders.concat(orders);

      const linkHeader = headers['link'] || headers['Link'];
      const nextAbs = getNextAbsoluteUrlFromLink(linkHeader);
      if (nextAbs) {
        nextUrl = nextAbs; // usar tal cual; no agregar ni quitar params
      } else {
        console.log(' -> No rel="next" link; end of pagination.');
        nextUrl = null;
      }
    } catch (error) {
      const status = error.response?.status;
      const body   = error.response?.data;
      console.error(`Error fetching page #${pageCount} -> ${status || ''} ${error.message}`);

      // Manejo básico de rate limit
      if (status === 429) {
        const retryAfter = parseInt(error.response?.headers?.['retry-after'] || '2', 10);
        console.warn(`Rate limited. Sleeping ${retryAfter}s and retrying same page...`);
        await sleep(retryAfter * 1000);
        continue; // reintenta misma URL
      }

      if (body) {
        try {
          console.error('Shopify response:', JSON.stringify(body).slice(0, 500));
        } catch (_) { /* noop */ }
      }
      // corta el loop para no ciclar en otros errores
      nextUrl = null;
    }
  }

  console.log(`\nDone fetching. Total orders retrieved: ${allOrders.length}`);
  return allOrders;
}

// -------------------- Filtro SMS / PICKLES --------------------
function filterSmsOrders(orders) {
  const smsOrders = [];

  for (let o of orders) {
    const hasDiscounts = Array.isArray(o.discount_codes) && o.discount_codes.length > 0;
    const hasPickles = hasDiscounts && o.discount_codes.some(dc =>
      dc.code && dc.code.toUpperCase().startsWith('PICKLES-')
    );

    let hasSmsNote = false;
    if (Array.isArray(o.note_attributes) && o.note_attributes.length > 0) {
      const foundSmsAttr = o.note_attributes.find(attr => {
        const name = (attr.name || '').toLowerCase();
        return name === 'sms campaign' || name === 'sms discount code';
      });
      if (foundSmsAttr) hasSmsNote = true;
    }

    if (hasPickles || hasSmsNote) smsOrders.push(o);
  }

  console.log(`[filterSmsOrders] -> Found ${smsOrders.length} SMS-related orders`);
  return smsOrders;
}

// -------------------- Teléfonos --------------------
function normalizePhone(raw) {
  if (!raw) return null;
  raw = String(raw).trim();
  if (!raw) return null;
  const keepPlus = raw.startsWith('+');
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return null;
  return (keepPlus ? '+' : '') + digits;
}

function extractPhoneFromOrder(order) {
  const candidates = [
    order.phone,
    order.customer && order.customer.phone,
    order.billing_address && order.billing_address.phone,
    order.shipping_address && order.shipping_address.phone,
    order.customer && order.customer.default_address && order.customer.default_address.phone
  ];
  for (let c of candidates) {
    const n = normalizePhone(c);
    if (n) return n;
  }
  return null;
}

// -------------------- Exports de archivos --------------------
async function exportNumbersTxt(numbersSet, outPath) {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const arr = Array.from(numbersSet);
  const content = arr.join('\n') + (arr.length ? '\n' : '');
  await fs.writeFile(outPath, content, 'utf8');
  console.log(`[exportNumbersTxt] Wrote ${arr.length} numbers to ${outPath}`);
}

async function exportCustomersCsv(phoneToMetaMap, outPath) {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const header = 'phone,order_id,customer_email,discount_code,total_price,created_at\n';
  const lines = [header];

  for (const [phone, meta] of phoneToMetaMap.entries()) {
    const esc = v => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    lines.push([
      esc(phone),
      esc(meta.order_id),
      esc(meta.email),
      esc(meta.discount_code),
      esc(meta.total_price),
      esc(meta.created_at)
    ].join(',') + '\n');
  }

  await fs.writeFile(outPath, lines.join(''), 'utf8');
  console.log(`[exportCustomersCsv] Wrote ${phoneToMetaMap.size} rows to ${outPath}`);
}

// -------------------- Main --------------------
async function runExportPhones(startDate = START_DATE, endDate = END_DATE) {
  try {
    console.log('=== Run: Export PICKLES phone numbers ===');
    console.log(`Range: ${startDate} -> ${endDate}`);
    const allOrders = await fetchAllOrdersInPeriod(startDate, endDate);
    const smsOrders = filterSmsOrders(allOrders);

    const numbersSet = new Set();
    const phoneToMetaMap = new Map();

    for (const order of smsOrders) {
      const phone = extractPhoneFromOrder(order);
      if (!phone) continue;

      if (!numbersSet.has(phone)) {
        numbersSet.add(phone);

        // Discount code PICKLES-
        let discountCode = '';
        if (order.discount_codes?.length) {
          const pick = order.discount_codes.find(dc => dc.code && dc.code.toUpperCase().startsWith('PICKLES-'));
          if (pick) discountCode = pick.code;
        }
        // Fallback: note_attributes
        if (!discountCode && order.note_attributes?.length) {
          const na = order.note_attributes.find(a => {
            const name = (a.name || '').toLowerCase();
            return name === 'sms discount code' || name === 'sms campaign';
          });
          if (na?.value) discountCode = na.value;
        }

        const email = order.email || order.customer?.email || '';
        phoneToMetaMap.set(phone, {
          order_id: order.id || '',
          email,
          discount_code: discountCode,
          total_price: order.total_price || '',
          created_at: order.created_at || ''
        });
      }
    }

    const outDir = path.join(process.cwd(), 'output');
    await exportNumbersTxt(numbersSet, path.join(outDir, 'pickles_numbers.txt'));
    await exportCustomersCsv(phoneToMetaMap, path.join(outDir, 'pickles_customers.csv'));

    console.log('=== Export finished ===');
    console.log(`Files created:\n - ${path.join(outDir, 'pickles_numbers.txt')}\n - ${path.join(outDir, 'pickles_customers.csv')}`);
    return { count: numbersSet.size };
  } catch (err) {
    console.error('Error in runExportPhones:', err.message || err);
    throw err;
  }
}

// -------------------- CLI --------------------
if (require.main === module) {
  // Validación mínima de envs clave
  if (!SHOPIFY_STORE_URL || !SHOPIFY_ACCESS_TOKEN) {
    console.error('Faltan variables de entorno: SHOPIFY_STORE_URL y/o SHOPIFY_ACCESS_TOKEN');
    process.exit(1);
  }
  runExportPhones().catch(err => {
    console.error('Fatal:', err);
    process.exit(1);
  });
}

// -------------------- Exports --------------------
module.exports = {
  fetchAllOrdersInPeriod,
  filterSmsOrders,
  extractPhoneFromOrder,
  runExportPhones
};
