const express = require('express');
const axios = require('axios');
const NodeCache = require('node-cache');  // Cache en memoria
const mongoose = require('mongoose');
const router = express.Router();

// Definición del esquema y modelo de Scan en línea para evitar errores de sobrecarga de modelos
const ScanSchema = new mongoose.Schema({
  orderId: {
    type: Number,
    required: true
  },
  trackingNumber: {
    type: String
  },
  lineItems: [
    {
      id: Number,
      title: String,
      sku: String,
      upc: String,
      quantity: Number
    }
  ],
  scannedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});
const Scan = mongoose.models.Scan || mongoose.model('Scan', ScanSchema);  // Definir el modelo Scan

// Lee la clave de Veeqo desde la variable de entorno
const API_KEY = process.env.VEEQO_API_KEY;
if (!API_KEY) {
  throw new Error("Falta definir la variable de entorno VEEQO_API_KEY");
}

// Definir la URL base del endpoint de órdenes de Veeqo
const BASE_URL = 'https://api.veeqo.com/orders';
const AMAZON_CHANNEL_ID = 719315;  // Ajustar si tienes otra Store ID de Amazon

// Configuración de headers
const headersConfig = {
  'x-api-key': API_KEY,
  'Content-Type': 'application/json',
};

// Instancia de NodeCache (tiempo de vida reducido a 60s = 1 minuto para evitar problemas de caché)
const veeqoCache = new NodeCache({ stdTTL: 60 });

/**
 * Función genérica para obtener órdenes desde la API de Veeqo,
 * con parámetros de consulta dinámicos. Incluye cache en memoria.
 */
async function fetchOrders(queryParams = {}, forceRefresh = false) {
  const cacheKey = `orders-${JSON.stringify(queryParams)}`;
  
  const cachedData = !forceRefresh ? veeqoCache.get(cacheKey) : null;
  if (cachedData) {
    console.log(`Retornando datos desde caché para: ${cacheKey}`);
    return cachedData;
  }

  console.log(`Solicitando datos frescos a Veeqo para: ${JSON.stringify(queryParams)}`);
  
  try {
    const response = await axios.get(BASE_URL, {
      headers: headersConfig,
      params: queryParams
    });

    console.log(`Respuesta recibida de Veeqo con status: ${response.status}`);
    
    let orders = [];
    if (response.data.orders) {
      orders = response.data.orders;
    } else if (response.data.data) {
      orders = response.data.data;
    } else if (Array.isArray(response.data)) {
      orders = response.data;
    }

    console.log(`Procesadas ${orders.length} órdenes de la respuesta`);
    
    veeqoCache.set(cacheKey, orders);
    return orders;
  } catch (error) {
    console.error('Error al obtener las órdenes:', error.response ? error.response.data : error.message);
    return [];
  }
}

/**
 * Búsqueda paginada en paralelo (hasta 3 páginas) para trackingNumber.
 */
async function findOrderByTrackingNumberPaginated(trackingNumber, forceRefresh = false) {
  console.log(`Buscando orden con tracking number: ${trackingNumber} (forceRefresh: ${forceRefresh})`);
  const pageSize = 100;
  const pages = [1, 2, 3];

  const promises = pages.map(page => fetchOrders({
    page,
    page_size: pageSize,
    channel_ids: [AMAZON_CHANNEL_ID],
    status: 'shipped',
    sort_by: 'shipped_at',
    order: 'desc'
  }, forceRefresh));

  const results = await Promise.all(promises);
  const allOrders = results.flat(); 

  console.log(`Total de órdenes recuperadas: ${allOrders.length}`);
  
  const matchingOrders = allOrders.filter(order => {
    if (Array.isArray(order.tracking_numbers)) {
      if (order.tracking_numbers.includes(trackingNumber)) {
        return true;
      }
    }
    if (order.shipment && order.shipment.tracking_number && order.shipment.tracking_number.tracking_number === trackingNumber) {
      return true;
    }
    if (Array.isArray(order.allocations)) {
      for (let alloc of order.allocations) {
        if (alloc.shipment && alloc.shipment.tracking_number && alloc.shipment.tracking_number.tracking_number === trackingNumber) {
          return true;
        }
      }
    }
    return false;
  });

  console.log(`Órdenes encontradas para ${trackingNumber}: ${matchingOrders.length}`);
  return matchingOrders;
}

/**
 * Búsqueda paginada en paralelo (hasta 3 páginas) para Amazon Order ID.
 */
async function findOrderByAmazonOrderIdPaginated(amazonOrderId, forceRefresh = false) {
  console.log(`Buscando orden con Amazon Order ID: ${amazonOrderId} (forceRefresh: ${forceRefresh})`);
  const pageSize = 100;
  const pages = [1, 2, 3];

  const promises = pages.map(page => fetchOrders({
    page,
    page_size: pageSize,
    channel_ids: [AMAZON_CHANNEL_ID],
    sort_by: 'shipped_at',
    order: 'desc'
  }, forceRefresh));

  const results = await Promise.all(promises);
  const allOrders = results.flat();

  console.log(`Total de órdenes recuperadas: ${allOrders.length}`);
  
  const matchingOrders = allOrders.filter(order => order.number === amazonOrderId);
  console.log(`Órdenes encontradas para Amazon Order ID ${amazonOrderId}: ${matchingOrders.length}`);
  
  return matchingOrders;
}

/**
 * Endpoint A:
 * GET /orders/shipped - Obtiene únicamente las órdenes "shipped" de Amazon.
 */
router.get('/orders/shipped', async (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  const forceRefresh = req.query.refresh === 'true';
  
  const queryParams = {
    status: 'shipped',
    channel_ids: [AMAZON_CHANNEL_ID],
  };

  const orders = await fetchOrders(queryParams, forceRefresh);
  if (!orders || orders.length === 0) {
    return res.status(404).json({ error: 'No se recuperaron órdenes "shipped" de Amazon.' });
  }
  res.json({
    orders: orders,
    timestamp: new Date().toISOString()
  });
});

/**
 * Endpoint B:
 * GET /orders - Obtiene todas las órdenes de Amazon (sin filtrar por status).
 */
router.get('/orders', async (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  const forceRefresh = req.query.refresh === 'true';
  
  const queryParams = {
    channel_ids: [AMAZON_CHANNEL_ID],
  };

  const orders = await fetchOrders(queryParams, forceRefresh);
  if (!orders || orders.length === 0) {
    return res.status(404).json({ error: 'No se recuperaron órdenes de Amazon.' });
  }
  res.json({
    orders: orders,
    timestamp: new Date().toISOString()
  });
});

/**
 * Manejo específico para OPTIONS
 */
router.options('/track', (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.sendStatus(204); // No content
});

/**
 * Endpoint C:
 * GET /track - Permite rastrear una orden por trackingNumber o amazonOrderId.
 * Se reciben los parámetros de query "trackingNumber" o "amazonOrderId".
 */
router.get('/track', async (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  let { trackingNumber, amazonOrderId } = req.query;
  let finalTrackingNumber = trackingNumber;

  if (trackingNumber) {
    if (trackingNumber.length === 30 && trackingNumber.startsWith('420')) {
      const potentialTracking = trackingNumber.slice(-22);
      if (/^\d+$/.test(potentialTracking) && potentialTracking.length === 22) {
        finalTrackingNumber = potentialTracking;
      }
    }
  }

  if (!finalTrackingNumber && !amazonOrderId) {
    return res.status(400).json({ error: 'Debes proporcionar "trackingNumber" o "amazonOrderId".' });
  }

  const forceRefresh = req.query.refresh === 'true';
  let result = [];

  try {
    if (finalTrackingNumber) {
      result = await findOrderByTrackingNumberPaginated(finalTrackingNumber, forceRefresh);
    } else if (amazonOrderId) {
      result = await findOrderByAmazonOrderIdPaginated(amazonOrderId, forceRefresh);
    }

    if (!result || result.length === 0) {
      return res.status(404).json({
        error: 'No se encontró ninguna orden con el criterio proporcionado.',
        searchCriteria: { trackingNumber: finalTrackingNumber, amazonOrderId },
        timestamp: new Date().toISOString()
      });
    }

    res.json({
      orders: result,
      searchCriteria: { trackingNumber: finalTrackingNumber, amazonOrderId },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error al buscar la orden:', error);
    res.status(500).json({
      error: 'Error interno al buscar la orden.',
      details: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Función genérica para obtener todos los canales (stores)
async function fetchChannels(forceRefresh = false) {
  const cacheKey = 'veeqo-channels';
  const cached = !forceRefresh ? veeqoCache.get(cacheKey) : null;
  if (cached) return cached;

  try {
    const resp = await axios.get('https://api.veeqo.com/channels', {
      headers: headersConfig,
      params: { page_size: 100, page: 1 }
    });
    const channels = Array.isArray(resp.data) ? resp.data : resp.data.channels;
    veeqoCache.set(cacheKey, channels);
    return channels;
  } catch (err) {
    console.error('Error al obtener channels:', err.response?.data || err.message);
    return [];
  }
}

// Endpoint para listar todos los canales y marcar el de Amazon
router.get('/channels', async (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  const force = req.query.refresh === 'true';
  const channels = await fetchChannels(force);

  if (!channels.length) {
    return res.status(404).json({ error: 'No se encontraron canales.' });
  }

  // Filtrar tiendas Amazon: suelen tener seller_id y marketplace_id definidos
  const amazonChannels = channels.filter(ch =>
    ch.seller_id || ch.marketplace_id
  );

  res.json({
    all: channels,
    amazon: amazonChannels,
    timestamp: new Date().toISOString()
  });
});

module.exports = router;




