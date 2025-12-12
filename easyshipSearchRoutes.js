/***************************
 * easyshipSearchRoutes.js
 ***************************/
const express = require('express');
const router = express.Router();

// Node >=18 ya tiene fetch global, en Node 20 igual.
const fetch = global.fetch;

const EASYSHIP_TOKEN = process.env.EASYSHIP_TOKEN;

/**
 * GET /search-tracking/:trackingNumber
 * Brute force en Easyship para encontrar un envío con ese trackingNumber,
 * limitando la búsqueda a los últimos 10 días.
 */
router.get('/search-tracking/:trackingNumber', async (req, res) => {
  try {
    const { trackingNumber } = req.params;
    console.log('[DEBUG] Buscar en Easyship el tracking:', trackingNumber);

    // Fecha de hace 10 días
    const now = new Date();
    const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

    let currentPage = 1;
    let foundShipment = null;

    while (!foundShipment) {
      const url = `https://public-api.easyship.com/2024-09/shipments?page=${currentPage}&per_page=100`;
      console.log('[DEBUG] -> GET', url);

      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${EASYSHIP_TOKEN}`
        }
      });

      if (!resp.ok) {
        const txt = await resp.text();
        console.error('[ERROR] Easyship respondió:', resp.status, txt);
        return res.status(resp.status).json({ error: txt });
      }

      const data = await resp.json();
      const shipments = data.shipments || [];

      // Filtrar los creados en los últimos 10 días
      const recentShipments = shipments.filter(s => {
        const createdAt = new Date(s.created_at);
        return createdAt >= tenDaysAgo; // Solo últimos 10 días
      });

      // Buscar si en recentShipments hay un tracking que coincida
      for (const s of recentShipments) {
        if (s.trackings?.some(t => t.tracking_number === trackingNumber)) {
          foundShipment = s;
          break;
        }
      }

      if (foundShipment) {
        console.log('[DEBUG] ¡Encontrado! shipmentId:', foundShipment.easyship_shipment_id);
        break;
      }

      // Siguiente página
      const nextPage = data.meta?.pagination?.next;
      if (!nextPage) {
        // No hay más páginas
        break;
      }
      currentPage = nextPage;
    }

    if (!foundShipment) {
      return res
        .status(404)
        .json({ error: `No se encontró el tracking ${trackingNumber} en los últimos 10 días.` });
    }

    // Extraer datos relevantes
    const { easyship_shipment_id, order_data, trackings, parcels } = foundShipment;
    const isAmazon = order_data?.platform_name === 'Amazon';

    // APLANAR todos los items de todos los parcels en un solo array
    let allItems = [];
    if (parcels && Array.isArray(parcels)) {
      parcels.forEach(parcel => {
        if (parcel.items && Array.isArray(parcel.items)) {
          allItems = allItems.concat(parcel.items);
        }
      });
    }

    // Podrías mapearlos con un "barcode" o algo si lo necesitas. Ej:
    // allItems = allItems.map(item => ({
    //   sku: item.sku || '',
    //   description: item.description || '',
    //   quantity: item.quantity || 1,
    //   ...
    // }))

    return res.json({
      shipmentId: easyship_shipment_id,
      isAmazon,
      amazonOrderId: order_data?.platform_order_number,
      trackings,
      created_at: foundShipment.created_at,

      // Aquí devolvemos el array de productos
      items: allItems
    });
  } catch (err) {
    console.error('Error en GET /search-tracking:', err.message);
    return res.status(500).json({ error: 'Error interno al buscar tracking en Easyship.' });
  }
});

module.exports = router;


