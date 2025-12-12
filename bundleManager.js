// bundleManager.js
// Módulo para manejar bundles automáticos diarios en Shopify
// Para integrar en un servidor Express existente

const axios = require('axios');
const cron = require('node-cron');
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

// Constantes que se toman del archivo .env a través del servidor principal
let SHOPIFY_STORE_URL;
let SHOPIFY_ACCESS_TOKEN;
let shopifyHeaders;

// Modelo de MongoDB para almacenar el historial de bundles
const bundleSchema = new mongoose.Schema({
  bundleId:           { type: String, required: true, unique: true },
  date:               { type: Date,   required: true },
  productIds:         [{ type: String, required: true }],   // IDs de producto
  variantIds:         [{ type: String, required: true }],   // IDs de las variantes QUART
  productHandles:     [{ type: String, required: true }],   // handles de producto
  discountPercentage: { type: Number, required: true },
  discountCode:       { type: String },
  isActive:           { type: Boolean, default: true },
  createdAt:          { type: Date,   default: Date.now }
});

/**
 * Inicializa el módulo con las variables de entorno necesarias
 * @param {Object} config - Configuración con variables de entorno
 */
function initialize(config) {
  SHOPIFY_STORE_URL    = config.SHOPIFY_STORE_URL;
  SHOPIFY_ACCESS_TOKEN = config.SHOPIFY_ACCESS_TOKEN;
  
  shopifyHeaders = {
    'Content-Type':           'application/json',
    'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN
  };
  
  mongoose.models = mongoose.models || {};
  return mongoose.models.Bundle || mongoose.model('Bundle', bundleSchema, 'BUNDLES-1');
}

/**
 * Crea un discount code en Shopify **solo** para las variantes indicadas (entitled_variant_ids).
 * @param {string} bundleId
 * @param {number} discountPercentage
 * @param {Array<string>} entitledVariantIds - IDs de las variantes QUART incluidas en el bundle
 * @returns {Promise<string>} discountCode
 */
async function createDiscountCode(bundleId, discountPercentage, entitledVariantIds) {
  // 1) Crear Price Rule restringida a esas variantes
  const rulePayload = {
    price_rule: {
      title:               `DailyBundle_${bundleId}`,
      target_type:         'line_item',
      target_selection:    'entitled',       // <--- se aplica SOLO a lo "entitled"
      allocation_method:   'across',
      value_type:          'percentage',
      value:               `-${discountPercentage}`,
      customer_selection:  'all',
      starts_at:           new Date().toISOString(),
      entitled_variant_ids: entitledVariantIds
    }
  };

  const ruleResp = await axios.post(
    `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/price_rules.json`,
    rulePayload,
    { headers: shopifyHeaders }
  );
  const priceRuleId = ruleResp.data.price_rule.id;

  // 2) Crear Discount Code con nombre único (para no chocar si se repite descuento)
  const codePayload = {
    discount_code: {
      code: `DB_${discountPercentage}_${bundleId.slice(0,6)}` // Ejemplo: DB_15_abc123
    }
  };

  const codeResp = await axios.post(
    `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/price_rules/${priceRuleId}/discount_codes.json`,
    codePayload,
    { headers: shopifyHeaders }
  );

  return codeResp.data.discount_code.code;
}

/**
 * Obtiene todos los productos activos de Shopify y filtra los que tengan
 * al menos una variante con Size = "QUART" y stock > 0.
 * @param {number} limit
 * @returns {Promise<Array>} productos filtrados
 */
async function getAvailableQuartProducts(limit = 250) {
  const res = await axios.get(
    `https://${SHOPIFY_STORE_URL}/admin/api/2023-07/products.json?limit=${limit}&status=active`,
    { headers: shopifyHeaders }
  );

  // Filtramos solo productos que tengan al menos una variante con option "Size" = "QUART" y stock > 0
  const products = res.data.products.filter(product => {
    return product.variants.some(variant => {
      const sizeOption = variant.option1; // Suponiendo que "Size" está en option1
      return sizeOption === 'QUART' && variant.inventory_quantity > 0;
    });
  });

  return products;
}

/**
 * Devuelve la variante "QUART" (con stock) para un producto.
 */
function findQuartVariant(product) {
  return product.variants.find(v => {
    const sizeOption = v.option1; // Ajustar si tu "Size" está en otra opción
    return sizeOption === 'QUART' && v.inventory_quantity > 0;
  });
}

/**
 * Genera un número "aleatorio" basado en una semilla, entre 0 y max-1.
 */
function seededRandom(seed, max) {
  let seedNum = 0;
  for (let i = 0; i < seed.length; i++) {
    seedNum += seed.charCodeAt(i);
  }
  const a = 1664525, c = 1013904223, m = 2 ** 32;
  seedNum = (a * seedNum + c) % m;
  return Math.floor((seedNum / m) * max);
}

/**
 * Genera un bundle diario con 2 productos distintos, cada uno con la variante QUART,
 * crea un discount code válido únicamente para esas 2 variantes QUART.
 * @param {Object} options
 * @returns {Promise<Object>} el bundle creado
 */
async function generateDailyBundle(options = {}) {
  const Bundle = mongoose.models.Bundle;
  const today      = new Date();
  const dateString = today.toISOString().split('T')[0];

  // Verificar si ya existe un bundle activo hoy
  const existing = await Bundle.findOne({
    date: {
      $gte: new Date(dateString),
      $lt: new Date(dateString + 'T23:59:59.999Z')
    },
    isActive: true
  });
  if (existing) {
    return existing;
  }

  // Obtener productos que tengan al menos una variante QUART
  const products = await getAvailableQuartProducts();
  if (products.length < 2) {
    throw new Error('No hay suficientes productos con variante QUART');
  }

  // Parámetros de descuento
  const [minD, maxD] = [options.minDiscount || 10, options.maxDiscount || 20];
  const seed         = dateString;

  // Escoger producto 1
  const idx1 = seededRandom(seed, products.length);

  // Escoger producto 2, distinto a idx1
  let idx2 = seededRandom(seed + 'salt', products.length);
  let attempts = 0;
  while (idx2 === idx1 && attempts++ < 10) {
    idx2 = (idx2 + 1) % products.length;
  }
  if (idx1 === idx2) {
    throw new Error('No se pudieron escoger dos productos distintos para el bundle');
  }

  const product1 = products[idx1];
  const product2 = products[idx2];

  // Buscar la variante QUART en cada producto
  const quartVariant1 = findQuartVariant(product1);
  const quartVariant2 = findQuartVariant(product2);
  if (!quartVariant1 || !quartVariant2) {
    throw new Error('No se encontró variante QUART en alguno de los productos elegidos');
  }

  // Calcular descuento del día
  const discountPercentage = minD + seededRandom(seed + 'discount', maxD - minD + 1);
  const bundleId           = uuidv4();

  // Crear en la base de datos
  const newBundle = new Bundle({
    bundleId,
    date: today,
    productIds:     [ String(product1.id), String(product2.id) ],
    variantIds:     [ String(quartVariant1.id), String(quartVariant2.id) ],
    productHandles: [ product1.handle, product2.handle ],
    discountPercentage,
    isActive: true
  });

  // 1) Crear discount code restringido SOLO a esas 2 variantes QUART
  const discountCode = await createDiscountCode(
    bundleId,
    discountPercentage,
    [ quartVariant1.id, quartVariant2.id ]
  );

  // 2) Guardar discountCode en Mongo
  newBundle.discountCode = discountCode;
  await newBundle.save();

  // 3) Actualizar metafields en Shopify (opcional, si lo usas para mostrar info en la tienda)
  await updateShopifyMetafields(newBundle);

  return newBundle;
}

/**
 * Actualiza los metafields de Shopify con info del bundle (opcional).
 * @param {Object} bundle
 */
async function updateShopifyMetafields(bundle) {
  const data = {
    metafield: {
      namespace: 'bundles',
      key:       'current_bundle',
      value:     JSON.stringify({
        bundle_id:           bundle.bundleId,
        date:                bundle.date.toISOString().split('T')[0],
        product_ids:         bundle.productIds,
        variant_ids:         bundle.variantIds,
        product_handles:     bundle.productHandles,
        discount_percentage: bundle.discountPercentage,
        discount_code:       bundle.discountCode
      }),
      type: 'json_string'
    }
  };

  await axios.post(
    `https://${SHOPIFY_STORE_URL}/admin/api/2023-07/metafields.json`,
    data,
    { headers: shopifyHeaders }
  );
}

/**
 * Verifica si los productos del carrito coinciden con el bundle (opcional).
 * Aquí se compara por "handles". Si quisieras exactitud, deberías comparar variant IDs.
 */
function checkBundleProductsInCart(cartItems, bundle) {
  const setB = new Set(bundle.productHandles);
  const setC = new Set(cartItems.map(i => i.handle));
  return [...setB].every(h => setC.has(h));
}

/**
 * Retorna el bundle del día si existe o lo genera.
 */
async function getCurrentBundle() {
  const Bundle = mongoose.models.Bundle;
  const today  = new Date().toISOString().split('T')[0];
  const found  = await Bundle.findOne({
    date: {
      $gte: new Date(today),
      $lt: new Date(today + 'T23:59:59.999Z')
    },
    isActive: true
  });
  return found || await generateDailyBundle();
}

/**
 * Configura las rutas de Express
 */
function setupRoutes(app) {
  // Obtiene el bundle actual (y detalle de productos)
  app.get('/api/bundle/current', async (req, res) => {
    try {
      const bundle   = await getCurrentBundle();
      const products = await Promise.all(
        bundle.productIds.map(id =>
          axios.get(
            `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/products/${id}.json`,
            { headers: shopifyHeaders }
          ).then(r => r.data.product)
        )
      );
      res.json({ success: true, bundle: { ...bundle.toObject(), products } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Verifica si los items del carrito califican para el descuento
  app.post('/api/bundle/apply-discount', async (req, res) => {
    const { cartItems } = req.body;
    if (!Array.isArray(cartItems)) {
      return res.status(400).json({ success: false, error: 'Se requieren cartItems' });
    }
    const bundle = await getCurrentBundle();
    const eligible = checkBundleProductsInCart(cartItems, bundle);
    res.json({
      success: true,
      eligible,
      discountCode:       eligible ? bundle.discountCode : null,
      discountPercentage: eligible ? bundle.discountPercentage : 0
    });
  });

  // Generar manualmente un nuevo bundle (por debugging o pruebas)
  app.post('/api/bundle/generate', async (req, res) => {
    try {
      const bundle = await generateDailyBundle(req.body);
      res.json({ success: true, bundle });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
}

/**
 * Scheduler para bundles diarios (a medianoche).
 */
function setupAutomatedBundleGeneration() {
  return cron.schedule('0 0 * * *', async () => {
    try {
      await generateDailyBundle();
    } catch (err) {
      console.error('Error cron bundle:', err);
    }
  });
}

module.exports = {
  initialize,
  generateDailyBundle,
  getCurrentBundle,
  checkBundleProductsInCart,
  updateShopifyMetafields,
  setupRoutes,
  setupAutomatedBundleGeneration
};
