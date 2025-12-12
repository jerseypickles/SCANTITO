// backend/easyshipWalmartRoutes.js
// Ruta para obtener shipments enviados (shipment_state=created) de la plataforma Walmart

const express = require('express');
const router = express.Router();
const NodeCache = require('node-cache');
const axios = require('axios');

// Cache para shipments enviados
const walmartCache = new NodeCache({ stdTTL: 300, checkperiod: 320 });

// Nombre de plataforma para filtrar
const WALMART_PLATFORM_NAME = 'walmart';

// Credenciales y headers para Easyship API
const EASYSHIP_TOKEN = process.env.EASYSHIP_TOKEN;
if (!EASYSHIP_TOKEN) console.error('Error: EASYSHIP_TOKEN no está definido');
const easyshipHeaders = {
  Accept: 'application/json',
  Authorization: `Bearer ${EASYSHIP_TOKEN}`,
  'Content-Type': 'application/json'
};

// Configuración de Shopify API
const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL || null; // e.g. your-store.myshopify.com
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN || null;
if (!SHOPIFY_STORE_URL || !SHOPIFY_ACCESS_TOKEN) {
  console.warn('Advertencia: falta configuración de Shopify (SHOPIFY_STORE_URL o SHOPIFY_ACCESS_TOKEN). Se omitirá asociación de barcode.');
}
const shopifyClient = SHOPIFY_STORE_URL && SHOPIFY_ACCESS_TOKEN ? axios.create({
  baseURL: `https://${SHOPIFY_STORE_URL}/admin/api/2024-01`,
  headers: {
    'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
    'Content-Type': 'application/json'
  }
}) : null;

/**
 * Obtiene el barcode de Shopify dado un SKU
 */
async function fetchBarcodeForSKU(sku) {
  if (!shopifyClient) return null;
  try {
    const resp = await shopifyClient.get('/variants.json', { params: { sku } });
    const variants = resp.data.variants;
    return variants?.[0]?.barcode || null;
  } catch (err) {
    console.error(`Error al obtener barcode para SKU=${sku}:`, err.message);
    return null;
  }
}

/**
 * Obtiene todas las shipments y filtra las de Walmart con estado 'created', limitando a 5 páginas
 */
async function fetchWalmartShipments() {
  const all = [];
  let page = 1;
  const maxPages = 5;

  while (page <= maxPages) {
    const url = `https://public-api.easyship.com/2024-09/shipments?page=${page}&per_page=100`;
    console.log(`[DEBUG] GET ${url}`);
    const res = await fetch(url, { method: 'GET', headers: easyshipHeaders });
    if (!res.ok) break;
    const data = await res.json();
    const shipments = data.shipments || [];
    const walmartSent = shipments.filter(s =>
      s.order_data?.platform_name?.toLowerCase() === WALMART_PLATFORM_NAME &&
      s.shipment_state === 'created'
    );
    all.push(...walmartSent);
    const next = data.meta?.pagination?.next;
    if (!next) break;
    page = next;
  }
  return all;
}

/**
 * Enriquecer shipments con ciudad, estado e items con barcode
 */
async function enrichShipments(shipments) {
  return Promise.all(shipments.map(async s => {
    const itemsWithBarcode = await Promise.all(
      s.parcels.flatMap(parcel =>
        parcel.items.map(async item => ({
          ...item,
          barcode: await fetchBarcodeForSKU(item.sku)
        }))
      )
    );
    return {
      ...s,
      ciudad: s.destination_address?.city || 'N/A',
      estado: s.destination_address?.state || 'N/A',
      items: itemsWithBarcode
    };
  }));
}

/**
 * Actualiza la caché periódicamente (cada 5 minutos)
 */
async function updateWalmartCache() {
  try {
    let list = await fetchWalmartShipments();
    list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const enriched = await enrichShipments(list);
    walmartCache.set('walmartShipments', enriched);
  } catch (err) {
    console.error('[ERROR] updateWalmartCache:', err);
  }
}
updateWalmartCache();
setInterval(updateWalmartCache, 5 * 60 * 1000);

/**
 * GET listado de shipments paginados
 */
router.get('/walmart-shipments', async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const perPage = 5;
    let list = walmartCache.get('walmartShipments');
    if (!list) {
      await updateWalmartCache();
      list = walmartCache.get('walmartShipments');
    }
    const total = list.length;
    const start = (page - 1) * perPage;
    res.json({ count: total, currentPage: page, totalPages: Math.ceil(total / perPage), orders: list.slice(start, start + perPage) });
  } catch (err) {
    console.error('[ERROR] GET /walmart-shipments:', err);
    res.status(500).json({ error: 'Error al obtener envíos de Walmart.' });
  }
});

/**
 * GET un shipment específico por ID
 */
router.get('/walmart-shipments/:shipmentId', async (req, res) => {
  try {
    const { shipmentId } = req.params;
    let list = walmartCache.get('walmartShipments');
    if (!list) {
      await updateWalmartCache();
      list = walmartCache.get('walmartShipments');
    }
    let shipment = list.find(s => s.easyship_shipment_id === shipmentId || s.id === shipmentId);
    if (!shipment) {
      const url = `https://public-api.easyship.com/2024-09/shipments/${shipmentId}`;
      const resp = await fetch(url, { method: 'GET', headers: easyshipHeaders });
      if (!resp.ok) {
        const txt = await resp.text();
        return res.status(resp.status).json({ error: txt });
      }
      const data = await resp.json();
      shipment = data.shipment;
      const itemsWithBarcode = await Promise.all(
        shipment.parcels.flatMap(parcel =>
          parcel.items.map(async item => ({ ...item, barcode: await fetchBarcodeForSKU(item.sku) }))
        )
      );
      shipment = { ...shipment, ciudad: shipment.destination_address?.city || 'N/A', estado: shipment.destination_address?.state || 'N/A', items: itemsWithBarcode };
    }
    res.json({ shipment });
  } catch (err) {
    console.error('[ERROR] GET /walmart-shipments/:shipmentId:', err);
    res.status(500).json({ error: 'Error al obtener el envío específico.' });
  }
});

module.exports = router;






































