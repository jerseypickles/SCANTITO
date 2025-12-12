// shopifyScannerRoutes.js
const express = require('express');
const router = express.Router();
const axios = require('axios');

const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL;

/* =========================
   Cola Simple (sin deps)
   ========================= */
class SimpleQueue {
  constructor() {
    this.queue = [];
    this.processing = false;
    this.waitingResolvers = new Map();
  }
  push(task) {
    return new Promise((resolve, reject) => {
      const taskId = Date.now() + '-' + Math.random().toString(36).substr(2, 9);
      this.waitingResolvers.set(taskId, { resolve, reject });
      this.queue.push({ ...task, id: taskId });
      console.log(`>>> [Scanner Queue] Tarea añadida a la cola. ID: ${taskId}, Tareas en cola: ${this.queue.length}`);
      if (!this.processing) this.processNext();
    });
  }
  async processNext() {
    if (this.queue.length === 0) {
      this.processing = false;
      console.log('>>> [Scanner Queue] Cola vacía, procesamiento detenido.');
      return;
    }
    this.processing = true;
    const task = this.queue.shift();
    console.log(`>>> [Scanner Queue] Procesando tarea: ${task.id}, Tracking: ${task.trackingNumber}`);
    try {
      const result = await processScan(task.trackingNumber, task.allScanned, task.scanMode);
      if (this.waitingResolvers.has(task.id)) {
        const { resolve } = this.waitingResolvers.get(task.id);
        resolve(result);
        this.waitingResolvers.delete(task.id);
      }
      console.log(`>>> [Scanner Queue] Tarea completada con éxito: ${task.id}`);
    } catch (error) {
      if (this.waitingResolvers.has(task.id)) {
        const { reject } = this.waitingResolvers.get(task.id);
        reject(error);
        this.waitingResolvers.delete(task.id);
      }
      console.error(`>>> [Scanner Queue] Error en tarea ${task.id}:`, error.message);
    }
    setTimeout(() => this.processNext(), 1000);
  }
  getStats() {
    return {
      tasksInQueue: this.queue.length,
      isProcessing: this.processing,
      waitingResponses: this.waitingResolvers.size
    };
  }
}
const scanQueue = new SimpleQueue();

/* =========================
   HTTP Helpers
   ========================= */
function createShopifyAxios() {
  return axios.create({
    baseURL: `https://${SHOPIFY_STORE_URL}/admin/api/2023-10`,
    headers: {
      'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
      'Content-Type': 'application/json',
    },
    timeout: 30000,
  });
}
function createShopifyGraphQLAxios() {
  return axios.create({
    baseURL: `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/graphql.json`,
    headers: {
      'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
      'Content-Type': 'application/json',
    },
    timeout: 60000,
  });
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* =========================
   Utils (properties/parsing)
   ========================= */
function normalizeProps(propsArray = []) {
  const map = {};
  for (const p of propsArray) {
    if (!p?.name) continue;
    const k = String(p.name).trim().toLowerCase().replace(/\s+/g, '_');
    map[k] = (p.value ?? '').toString().trim();
  }
  return map;
}

// Devuelve la primera property no vacía entre varios alias
function getProp(map, candidates = []) {
  for (const k of candidates) {
    const v = map[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  return '';
}

function isBybLineItem(lineItem) {
  const props = normalizeProps(lineItem.properties || []);
  return Boolean(
    props['selected_product_names'] ||
    props['selected_barcodes'] ||
    props['barcodes'] ||              // soporte nuevo
    props['box_contents'] ||
    props['jar_type']
  );
}

// Limpia bullets/saltos y elimina líneas de “nota/jars”
function preprocessSelectedProductsString(str = "") {
  let s = String(str)
    .replace(/\r?\n/g, ",")
    .replace(/•/g, ",")
    .replace(/，/g, ",")
    .replace(/[;|]/g, ",");

  const DROP_PATTERNS = [
    /^note\b/i,
    /^jar\s*:/i,
    /^\d+\s*(half|quarter|quart)?\s*gallon\s*jars?$/i,
    /^(half|quarter|quart)\s*gallon\s*jars?$/i,
    /^\d+\s*jars?$/i,
    /^jars?$/i
  ];

  s = s
    .split(",")
    .map(t => t.trim())
    .filter(t => t && !DROP_PATTERNS.some(rx => rx.test(t)))
    .join(",");

  s = s
    .replace(/\(\s*(\d+)\s*\)/g, " x$1")
    .replace(/\bx\s+(\d+)\b/gi, " x$1");

  return s;
}

function parseSelectedProductsFlexible(input) {
  const out = [];
  if (!input) return out;
  const parts = input.split(",").map(p => p.trim()).filter(Boolean);
  for (const raw of parts) {
    const m = raw.match(/^(.*?)(?:\s+x(\d+))?$/i); // nombre [x2]
    if (!m) continue;
    const name = (m[1] || "").trim();
    const qty = Number(m[2] || 1);
    if (!name) continue;
    out.push({ name, quantity: qty > 0 ? qty : 1 });
  }
  return out;
}

// Compat parser antiguo ("Nombre x2")
function parseSelectedProducts(selectedProducts) {
  const products = [];
  if (!selectedProducts) return products;
  for (const line of selectedProducts.split(',').map(s => s.trim())) {
    const m = line.match(/(.*) x(\d+)/);
    if (m) {
      const q = parseInt(m[2].trim(), 10);
      if (!isNaN(q) && q > 0) products.push({ name: m[1].trim(), quantity: q });
      else console.warn(`>>> [Scanner - parseSelectedProducts] Ignorando línea inválida: "${line}"`);
    } else {
      console.warn(`>>> [Scanner - parseSelectedProducts] No se pudo parsear la línea: "${line}"`);
    }
  }
  return products;
}

// Barcodes flexibles: soporta JSON/CSV/líneas; NO dedupea (repeticiones = unidades)
function parseBarcodesFlexible(val) {
  if (val == null) return [];
  const s = String(val).trim();
  if (!s) return [];
  if (s.startsWith('[') || s.startsWith('{')) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed.map(x => String(x).trim()).filter(Boolean);
      if (parsed && Array.isArray(parsed.barcodes)) return parsed.barcodes.map(x => String(x).trim()).filter(Boolean);
    } catch {}
  }
  return s.split(/[\n,;|]+/).map(x => x.trim()).filter(Boolean);
}

function ordenYaFueEscaneada(nota) {
  if (!nota) return false;
  return /Escaneado el:\s*\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/i.test(nota);
}

/* =========================
   Matching nombre ↔ barcode
   ========================= */
function canon(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b(quart|half\s*gallon|gallon|jar|jars)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

/**
 * Llena .barcode en cada línea de selectedProducts usando barcodes pendientes.
 * 1) intenta por similitud con los títulos de variante/producto (detailsLookup)
 * 2) fallback: asignación en orden
 */
function assignBarcodesByNameMatch(selected, barcodes, detailsLookup) {
  const pool = new Set((barcodes || []).filter(Boolean));
  const result = selected.map(sp => ({ ...sp, barcode: sp.barcode || null }));

  // intento por similitud
  for (let i = 0; i < result.length; i++) {
    if (!pool.size) break;
    const key = canon(result[i].name);
    if (!key) continue;
    let matched = null;
    for (const b of pool) {
      const det = detailsLookup[b];
      const hay = canon(det?.productName || det?.name || '');
      if (!hay) continue;
      if (hay.includes(key) || key.includes(hay)) { matched = b; break; }
    }
    if (matched) {
      result[i].barcode = matched;
      pool.delete(matched);
    }
  }

  // fallback por orden
  if (pool.size > 0) {
    const rest = Array.from(pool);
    for (let i = 0, j = 0; i < result.length && j < rest.length; i++) {
      if (!result[i].barcode) {
        result[i].barcode = rest[j++];
      }
    }
  }
  return result;
}

/* =========================
   Shopify: Búsqueda de orden
   ========================= */
async function searchOrderByTrackingNumberGraphQL(trackingNumber) {
  console.log(`>>> [Scanner - Búsqueda Directa] Buscando orden con tracking: ${trackingNumber}`);
  const shopifyGraphQL = createShopifyGraphQLAxios();
  const query = `
    query SearchOrdersByTrackingNumber($query: String!) {
      orders(first: 5, query: $query) {
        edges {
          node {
            id
            name
            note
            lineItems(first: 50) {
              edges {
                node {
                  id
                  name
                  quantity
                  sku
                  properties { name value }
                }
              }
            }
            fulfillments(first: 10) {
              trackingInfo { number }
              trackingNumbers
            }
          }
        }
      }
    }
  `;
  const variables = { query: `fulfillment_tracking:${trackingNumber}` };
  try {
    const result = await shopifyGraphQL.post('', { query, variables });
    if (result.data?.data?.orders?.edges) {
      const orders = result.data.data.orders.edges;
      console.log(`>>> [Scanner - Búsqueda Directa] Se encontraron ${orders.length} posibles coincidencias.`);
      for (const orderEdge of orders) {
        const order = orderEdge.node;
        let trackingFound = false;
        if (order.fulfillments && order.fulfillments.length > 0) {
          for (const f of order.fulfillments) {
            if (Array.isArray(f.trackingNumbers) && f.trackingNumbers.includes(trackingNumber)) { trackingFound = true; break; }
            if (!trackingFound && f.trackingInfo) {
              for (const ti of f.trackingInfo) { if (ti.number === trackingNumber) { trackingFound = true; break; } }
            }
            if (trackingFound) break;
          }
        }
        if (trackingFound) {
          console.log(`>>> [Scanner - Búsqueda Directa] Orden encontrada directamente: ${order.name}`);
          return {
            id: order.id.split('/').pop(),
            name: order.name,
            note: order.note,
            line_items: order.lineItems?.edges?.map(edge => {
              const item = edge.node;
              return {
                name: item.name,
                quantity: item.quantity,
                sku: item.sku,
                properties: item.properties ? item.properties : []
              };
            }) || [],
            fulfillments: order.fulfillments
          };
        }
      }
    }
    console.log('>>> [Scanner - Búsqueda Directa] No se encontró orden con ese tracking, fallback a búsqueda paginada.');
    return null;
  } catch (error) {
    console.error(`>>> [Scanner - Búsqueda Directa] Error en búsqueda GraphQL: ${error.message}`);
    console.error(`>>> [Scanner - Búsqueda Directa] Detalles: ${JSON.stringify(error.response?.data || {})}`);
    return null;
  }
}

async function fetchOrdersPage(shopify, pageUrl = null, createdAtMin, limit = 250) {
  if (pageUrl) {
    console.log(`>>> [Scanner - fetchOrdersPage] Fetching next page using full URL: ${pageUrl}`);
    return await shopify.get(pageUrl);
  } else {
    const params = { status: 'any', limit, fields: 'id,name,line_items,fulfillments,note', order: 'created_at desc' };
    if (createdAtMin) params.created_at_min = createdAtMin;
    console.log(`>>> [Scanner - fetchOrdersPage] Fetching initial page with params:`, params);
    return await shopify.get('/orders.json', { params });
  }
}

/* =========================
   Proceso principal
   ========================= */
async function processScan(trackingNumber, allScanned = false, scanMode = 'auto') {
  console.log(`\n>>> [Scanner] Iniciando escaneo para Tracking: ${trackingNumber}, AllScanned: ${allScanned}, Mode: ${scanMode}`);
  let foundOrder = null;
  let paginationUsed = false;

  try {
    foundOrder = await searchOrderByTrackingNumberGraphQL(trackingNumber);
    if (foundOrder) console.log(`>>> [Scanner] Orden encontrada mediante búsqueda directa: ${foundOrder.name} (ID: ${foundOrder.id})`);
  } catch {}

  if (!foundOrder) {
    console.log(`>>> [Scanner] Búsqueda directa no encontró resultados, comenzando paginación tradicional.`);
    paginationUsed = true;
    const createdAtMin = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    let nextPageUrl = null, pageCount = 0;
    const MAX_PAGE_FETCH_RETRIES = 3, MAX_PAGES = 50;
    const shopifyRest = createShopifyAxios();

    while (!foundOrder && pageCount < MAX_PAGES) {
      pageCount++;
      console.log(`>>> [Scanner - Paginación] Buscando en página #${pageCount}...`);
      let response = null, success = false, retries = 0;

      while (retries < MAX_PAGE_FETCH_RETRIES && !success) {
        try {
          response = !nextPageUrl
            ? await fetchOrdersPage(shopifyRest, null, createdAtMin, 250)
            : await fetchOrdersPage(shopifyRest, nextPageUrl, null, 250);
          success = true;
          const apiUsage = response.headers['x-shopify-shop-api-call-limit'];
          if (apiUsage) console.log(`>>> [Scanner - Paginación] Uso API REST: ${apiUsage}`);
        } catch (pageError) {
          retries++;
          const statusCode = pageError.response?.status;
          const retryAfter = pageError.response?.headers['retry-after'];
          console.error(`>>> [Scanner - Paginación] Error página ${pageCount} (Intento ${retries}/${MAX_PAGE_FETCH_RETRIES}):`, statusCode || 'N/A', pageError.message);
          if ((statusCode === 429 || (statusCode >= 500 && statusCode < 600)) && retries < MAX_PAGE_FETCH_RETRIES) {
            let waitTimeMs = (retryAfter ? parseInt(retryAfter, 10) * 1000 : 1000 * Math.pow(2, retries - 1));
            waitTimeMs = Math.min(waitTimeMs, 8000);
            console.log(`>>> [Scanner - Paginación] Reintentando en ${waitTimeMs}ms...`);
            await sleep(waitTimeMs);
          } else {
            throw new Error(`Error buscando órdenes en página ${pageCount} tras ${retries} intentos: ${pageError.message}`);
          }
        }
      }
      if (!success || !response) throw new Error(`Fallo crítico obteniendo página ${pageCount} tras ${MAX_PAGE_FETCH_RETRIES} intentos.`);

      const orders = response.data.orders || [];
      console.log(`>>> [Scanner - Paginación] Página ${pageCount} obtenida, ${orders.length} órdenes.`);
      for (let order of orders) {
        if (order.fulfillments && Array.isArray(order.fulfillments)) {
          for (let f of order.fulfillments) {
            if (Array.isArray(f.tracking_numbers) && f.tracking_numbers.includes(trackingNumber)) {
              console.log(`>>> [Scanner - Paginación] ¡Tracking Number encontrado en orden ${order.name} (ID: ${order.id})!`);
              foundOrder = order; break;
            }
          }
        }
        if (foundOrder) break;
      }
      if (foundOrder) break;

      const linkHeader = response.headers['link'] || response.headers['Link'];
      if (!linkHeader) { console.log('>>> [Scanner - Paginación] Sin cabecera "Link".'); break; }
      const match = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
      if (!match) { console.log('>>> [Scanner - Paginación] Sin rel="next".'); break; }
      nextPageUrl = match[1];
      console.log(`>>> [Scanner - Paginación] Enlace a siguiente página encontrado.`);
      await sleep(250);
    }
    if (!foundOrder && pageCount >= MAX_PAGES) {
      const error = new Error(`No se encontró ninguna orden con ese tracking en los últimos 30 días tras revisar ${pageCount} páginas.`);
      error.statusCode = 404;
      throw error;
    }
  }

  if (!foundOrder) {
    console.log(`>>> [Scanner] No se encontró orden con trackingNumber=${trackingNumber}.`);
    const error = new Error(`No se encontró ninguna orden con trackingNumber=${trackingNumber}.`);
    error.statusCode = 404;
    throw error;
  }

  if (!paginationUsed) {
    console.log(`>>> [Scanner] Orden ${foundOrder.name} (ID: ${foundOrder.id}) encontrada mediante búsqueda directa. Procesando...`);
  } else {
    console.log(`>>> [Scanner] Orden ${foundOrder.name} (ID: ${foundOrder.id}) encontrada mediante paginación. Procesando...`);
  }
  console.log('>>> [Scanner] Nota inicial en la orden:', foundOrder.note || '(Vacía)');

  if (ordenYaFueEscaneada(foundOrder.note)) {
    console.warn('>>> [Scanner] La orden ya ha sido previamente escaneada. Abortando.');
    const error = new Error('Esta orden ya fue escaneada y no puede volverse a escanear.');
    error.statusCode = 400;
    error.orderData = { orderId: foundOrder.id, orderName: foundOrder.name, note: foundOrder.note };
    throw error;
  }

  const orderId = foundOrder.id;
  let lineItemsBasic = foundOrder.line_items.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    sku: item.sku || null,
    properties: item.properties || [],
    isBuildYourBox: false,
    selectedProducts: [],
    jarType: null,
    barcode: null,
    variantImage: null,
    productImages: [],
    _pendingBarcodes: [] // se asignan luego
  }));

  /* =========================
     BYB: parseo sin asignación por índice
     ========================= */
  let collectedSubproductBarcodes = [];

  foundOrder.line_items.forEach((it, idx) => {
    const propsMap = normalizeProps(it.properties || []);
    if (!isBybLineItem(it)) return;

    const jarType = propsMap['jar_type'] || null;

    // nombres/cantidades
    const rawSelected = getProp(propsMap, [
      'selected_product_names',
      'box_contents',
      'selected_products'
    ]);
    const normalizedSelected = preprocessSelectedProductsString(rawSelected);
    let parsedSubproducts = parseSelectedProductsFlexible(normalizedSelected);
    if (parsedSubproducts.length === 0 && rawSelected) {
      parsedSubproducts = parseSelectedProducts(rawSelected); // fallback
    }

    // barcodes (acepta "Barcodes")
    const rawBarcodes = getProp(propsMap, [
      'selected_barcodes',
      'barcodes',
      'selected_barcodes_csv',
      'barcodes_csv'
    ]);
    const subBarcodes = parseBarcodesFlexible(rawBarcodes);

    const totalQty = parsedSubproducts.reduce((sum, sp) => sum + (Number(sp.quantity) || 0), 0);
    console.log(`>>> [Scanner - BYB] Líneas=${parsedSubproducts.length}, QtyTotal=${totalQty}, barcodes(units)=${subBarcodes.length}`);

    parsedSubproducts = parsedSubproducts.map(sp => ({
      ...sp,
      jarType,
      sku: null,
      variantImage: null,
      productImages: [],
      barcode: null // se asigna por matching después
    }));

    collectedSubproductBarcodes.push(...subBarcodes);

    lineItemsBasic[idx] = {
      ...lineItemsBasic[idx],
      isBuildYourBox: true,
      selectedProducts: parsedSubproducts,
      jarType,
      _pendingBarcodes: subBarcodes
    };

    console.log(`>>> [Scanner] BYB detectado en LI#${idx}: ${it.name} — líneas=${parsedSubproducts.length}, barcodes=${subBarcodes.length}`);
  });

  console.log(`>>> [Scanner] Total barcodes BYB recolectados: ${collectedSubproductBarcodes.length}`);

  /* =========================
     Nota (si allScanned)
     ========================= */
  if (allScanned) {
    console.log('>>> [Scanner] allScanned=true, actualizando la nota de la orden...');
    const now = new Date();
    const dateStr = now.toISOString();
    const noteLines = [
      `Escaneado el: ${dateStr} (modo ${scanMode})`,
      `Tracking: ${trackingNumber}`,
      '--- Productos ---'
    ];
    for (const item of lineItemsBasic) {
      let lineStr = `- ${item.name} x${item.quantity}` + (item.sku ? ` (SKU: ${item.sku})` : '');
      if (item.isBuildYourBox && item.selectedProducts.length > 0) {
        lineStr += ` [Caja Personalizada${item.jarType ? ' - ' + item.jarType : ''}]`;
        lineStr += `\n  Subproductos:`;
        item.selectedProducts.forEach((sub) => {
          lineStr += `\n    * ${sub.name} x${sub.quantity}` + (sub.barcode ? ` (BC: ${sub.barcode})` : '');
        });
      }
      noteLines.push(lineStr);
    }
    const finalNote = noteLines.join('\n');

    const shopifyRest = createShopifyAxios();
    try {
      await shopifyRest.put(`/orders/${orderId}.json`, { order: { id: orderId, note: finalNote } });
      console.log('>>> [Scanner] Nota actualizada exitosamente en Shopify.');
      foundOrder.note = finalNote;
    } catch (updateError) {
      const errorMsg = updateError.response?.data ? JSON.stringify(updateError.response.data) : updateError.message;
      console.error(`>>> [Scanner] Error al actualizar la nota en Shopify: ${updateError.code || 'N/A'} - ${errorMsg}`);
    }
  } else {
    console.log('>>> [Scanner] allScanned=false, no se actualiza la nota.');
  }

  /* =========================
     GraphQL: detalles por barcode
     ========================= */
  const orderGid = `gid://shopify/Order/${orderId}`;
  const shopifyGraphQL = createShopifyGraphQLAxios();
  let mainLineItemsData = [];
  let subproductDetails = {};

  try {
    console.log(">>> [GraphQL] Construyendo query combinada...");

    const coreQuery = `
      order(id: $orderId) {
        name
        lineItems(first: 50) {
          edges {
            node {
              id
              name
              quantity
              sku
              variant {
                id
                barcode
                image { originalSrc }
                product {
                  id
                  images(first: 10) { edges { node { originalSrc } } }
                }
              }
            }
          }
        }
      }
    `;

    let variantQueryPart = "";
    const uniqueBarcodes = [...new Set(collectedSubproductBarcodes.filter(Boolean))];
    if (uniqueBarcodes.length > 0) {
      console.log(`>>> [GraphQL] Añadiendo ${uniqueBarcodes.length} queries de variantes a la petición...`);
      variantQueryPart = uniqueBarcodes.map((barcode, index) => {
        const alias = `v${index}_${barcode.replace(/[^a-zA-Z0-9_]/g, '')}`;
        const escaped = barcode.replace(/'/g, "\\'");
        return `
          ${alias}: productVariants(first: 1, query: "barcode:'${escaped}'") {
            edges {
              node {
                id
                title
                sku
                barcode
                image { originalSrc }
                product {
                  id
                  title
                  images(first: 5) { edges { node { originalSrc } } }
                }
              }
            }
          }
        `;
      }).join('\n');
    } else {
      console.log(`>>> [GraphQL] No hay barcodes de subproductos para añadir.`);
    }

    const finalQueryString = `
      query CombinedOrderAndVariantDetails($orderId: ID!) {
        ${coreQuery}
        ${variantQueryPart}
      }
    `;
    const graphQuery = { query: finalQueryString, variables: { orderId: orderGid } };

    console.log(">>> [GraphQL] Ejecutando llamada GraphQL combinada...");
    const graphRes = await shopifyGraphQL.post('', graphQuery);
    const responseData = graphRes.data;

    if (responseData.errors) {
      console.error(">>> [GraphQL] Errores en respuesta GraphQL combinada:", JSON.stringify(responseData.errors, null, 2));
    }
    if (!responseData.data) {
      console.error('[GraphQL] La respuesta GraphQL combinada no contiene `data`.');
    } else {
      const data = responseData.data;

      if (data.order?.lineItems?.edges) {
        mainLineItemsData = data.order.lineItems.edges.map(({ node }) => {
          const productImagesEdges = node.variant?.product?.images?.edges || [];
          const productImages = productImagesEdges.map((e) => e.node.originalSrc).filter(Boolean);
          return {
            lineItemId: node.id,
            name: node.name,
            quantity: node.quantity,
            sku: node.sku || null,
            barcode: node.variant?.barcode || null,
            variantImage: node.variant?.image?.originalSrc || null,
            productImages,
            variantId: node.variant?.id,
            productId: node.variant?.product?.id
          };
        });
        console.log(`>>> [GraphQL] Parte 'order' procesada. ${mainLineItemsData.length} line items principales.`);
      } else {
        console.warn(">>> [GraphQL] No se encontró 'order.lineItems.edges' en la respuesta.");
      }

      subproductDetails = {};
      Object.keys(data).forEach(key => {
        if (/^v\d+_/.test(key)) {
          const aliasResult = data[key];
          if (aliasResult?.edges?.length > 0) {
            const node = aliasResult.edges[0].node;
            if (node && node.barcode) {
              const productImagesEdges = node.product?.images?.edges || [];
              const productImages = productImagesEdges.map(e => e.node.originalSrc).filter(Boolean);
              subproductDetails[node.barcode] = {
                name: node.title || 'Nombre no disponible',
                sku: node.sku || null,
                barcode: node.barcode,
                variantImage: node.image?.originalSrc || null,
                productImages,
                variantId: node.id,
                productId: node.product?.id,
                productName: node.product?.title || null,
              };
            } else {
              console.warn(`[GraphQL] Nodo inválido o sin barcode para alias ${key}`);
            }
          }
        }
      });
      console.log(`>>> [GraphQL] Parte 'variants' procesada. ${Object.keys(subproductDetails).length} detalles de subproductos encontrados.`);
    }
  } catch (graphError) {
    const errorMsg = graphError.response?.data ? JSON.stringify(graphError.response.data) : graphError.message;
    console.error(`>>> [GraphQL] Error durante llamada GraphQL combinada: ${graphError.code || 'N/A'} - ${errorMsg}`);
    console.warn(">>> [Scanner] Continuando con datos parciales debido a error GraphQL.");
  }

  /* =========================
     Asignar barcodes por matching
     ========================= */
  lineItemsBasic = lineItemsBasic.map(item => {
    if (!item.isBuildYourBox) return item;
    const mapped = assignBarcodesByNameMatch(item.selectedProducts, item._pendingBarcodes, subproductDetails);
    return { ...item, selectedProducts: mapped };
  });

  /* =========================
     Merge final
     ========================= */
  console.log(">>> [Scanner] Fusionando información final de productos...");
  const mergedItems = lineItemsBasic.map((basicItem) => {
    const graphItem = mainLineItemsData.find(g => g.name === basicItem.name && g.quantity === basicItem.quantity);
    let merged = {
      ...basicItem,
      ...(graphItem ? {
        barcode: graphItem.barcode,
        variantImage: graphItem.variantImage,
        productImages: graphItem.productImages,
        sku: graphItem.sku || basicItem.sku,
        _lineItemIdGraph: graphItem.lineItemId,
        _variantIdGraph: graphItem.variantId,
        _productIdGraph: graphItem.productId
      } : {}),
    };
    if (merged.isBuildYourBox && merged.selectedProducts && Object.keys(subproductDetails).length > 0) {
      console.log(`>>> [Scanner - Fusion] Enriqueciendo ${merged.selectedProducts.length} subproductos de la caja...`);
      merged.selectedProducts = merged.selectedProducts.map(sub => {
        const det = sub.barcode ? subproductDetails[sub.barcode] : null;
        if (det) {
          return {
            ...sub,
            // NO renombrar sub.name, solo adjuntar títulos de variante
            variantTitle: det.name || null,
            sku: det.sku ?? sub.sku,
            productName: det.productName || sub.productName || '',
            variantImage: det.variantImage ?? sub.variantImage,
            productImages: det.productImages?.length ? det.productImages : sub.productImages,
            _variantIdGraph: det.variantId,
            _productIdGraph: det.productId
          };
        }
        return sub;
      });
    }
    return merged;
  });

  const finalMessage = allScanned
    ? 'Orden encontrada y nota actualizada (con detalles completos)'
    : 'Orden encontrada (escaneo parcial, con detalles completos)';

  console.log(`>>> [Scanner] Escaneo completado para ${trackingNumber}. Preparando respuesta.`);
  return {
    message: finalMessage,
    orderId: orderId,
    orderName: foundOrder.name,
    note: foundOrder.note || '',
    products: mergedItems,
    searchMethod: paginationUsed ? 'paginación' : 'búsqueda directa'
  };
}

/* =========================
   Rutas
   ========================= */
router.post('/', async (req, res) => {
  const { trackingNumber, allScanned = false, scanMode = 'auto' } = req.body;
  if (!trackingNumber) return res.status(400).json({ error: 'Falta el trackingNumber en el body' });

  console.log(`>>> [Scanner] Añadiendo escaneo a la cola: ${trackingNumber}, modo: ${scanMode}`);
  try {
    const result = await scanQueue.push({ trackingNumber, allScanned, scanMode });
    console.log(`>>> [Scanner] Escaneo completado con éxito para: ${trackingNumber}`);
    return res.json(result);
  } catch (err) {
    console.error(`>>> [Scanner] Error en el escaneo: ${err.message}`);
    if (err.statusCode === 404) {
      return res.status(404).json({ error: `No se encontró ninguna orden con trackingNumber=${trackingNumber}.` });
    } else if (err.statusCode === 400 && err.orderData) {
      return res.status(400).json({
        error: err.message,
        orderId: err.orderData.orderId,
        orderName: err.orderData.orderName,
        note: err.orderData.note
      });
    }
    return res.status(500).json({ error: `Error interno del servidor durante el escaneo: ${err.message}` });
  }
});

router.get('/queue-status', (req, res) => {
  const stats = scanQueue.getStats();
  return res.json({ message: 'Estado actual del sistema de escaneo', queueStats: stats });
});

module.exports = router;











