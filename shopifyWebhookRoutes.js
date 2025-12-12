// shopifyWebhookRoutes.js (Con Black Friday)
const express = require('express');
const crypto = require('crypto');
const BlackFridayOrder = require('./src/models/BlackFridayOrder'); // ← NUEVO

console.log('[Webhook Route] Cargando módulo shopifyWebhookRoutes.js...');

let shopifyAPI;
try {
  shopifyAPI = require('./utils/shopifyClient');
  if (!shopifyAPI) {
    console.error('[Webhook Route] ERROR: No se pudo importar shopifyAPI desde utils/shopifyClient.js');
  } else {
    console.log('[Webhook Route] shopifyAPI importado exitosamente.');
  }
} catch (importError) {
  console.error('[Webhook Route] ERROR FATAL al importar desde ./utils/shopifyClient.js:', importError);
}

const router = express.Router();

const METAFIELD_NAMESPACE = 'custom';
const METAFIELD_KEY = 'reward_points';
const METAFIELD_TYPE = 'number_integer';

// --- Middleware de verificación HMAC ---
const verifyShopifyWebhook = (req, res, next) => {
  const SHOPIFY_WEBHOOK_SECRET = process.env.SHOPIFY_WEBHOOK_SECRET;
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');

  if (!SHOPIFY_WEBHOOK_SECRET || typeof SHOPIFY_WEBHOOK_SECRET !== 'string') {
    console.error('[Webhook Verify] Falta o tipo inválido de SHOPIFY_WEBHOOK_SECRET.');
    return res.status(500).send('Error de configuración del servidor');
  }

  if (!hmacHeader) {
    console.warn('[Webhook Verify] Falta header X-Shopify-Hmac-Sha256.');
    return res.status(401).send('Firma HMAC faltante');
  }

  if (!Buffer.isBuffer(req.body)) {
    console.error('[Webhook Verify] req.body no es un Buffer.');
    return res.status(400).send('Cuerpo no válido para HMAC');
  }

  try {
    const hmac = crypto.createHmac('sha256', SHOPIFY_WEBHOOK_SECRET);
    hmac.update(req.body);
    const generatedHash = hmac.digest('base64');

    const trusted = Buffer.from(hmacHeader, 'base64');
    const untrusted = Buffer.from(generatedHash, 'base64');

    const isEqual = (trusted.length === untrusted.length &&
      crypto.timingSafeEqual(trusted, untrusted));

    if (!isEqual) {
      console.error('[Webhook Verify] Error: HMAC no coincide.');
      return res.status(403).send('HMAC inválido');
    }

    console.log('[Webhook Verify] Verificación HMAC Exitosa ✅');
    req.webhookData = JSON.parse(req.body.toString('utf8'));
    next();

  } catch (err) {
    console.error('[Webhook Verify] Error en validación:', err);
    return res.status(400).send(`Error en verificación HMAC: ${err.message}`);
  }
};

// --- Webhook: Order Paid ---
router.post(
  '/orders/paid',
  verifyShopifyWebhook,
  async (req, res) => {
    const topic = req.get('X-Shopify-Topic');
    const shopDomain = req.get('X-Shopify-Shop-Domain');
    const orderData = req.webhookData;
    const customerId = orderData?.customer?.id;
    const orderId = orderData?.id;

    console.log(`[Webhook Handler] Recibido ${topic} de ${shopDomain}. Order: ${orderId}, Customer: ${customerId}`);

    res.status(200).send('Webhook recibido correctamente.');

    try {
      if (!customerId || !orderId || !orderData) {
        console.warn(`[Webhook Handler] Datos incompletos. Order: ${orderId}`);
        return;
      }

      // ========== LÓGICA DE PUNTOS (EXISTENTE) ==========
      const orderTotal = parseFloat(orderData?.total_price || '0');
      const pointsToAward = Math.floor(orderTotal);

      if (pointsToAward > 0) {
        if (!shopifyAPI || typeof shopifyAPI.get !== 'function' || typeof shopifyAPI.post !== 'function') {
          console.error('[Webhook Handler] shopifyAPI inválido.');
        } else {
          console.log(`[Webhook Handler] Leyendo puntos cliente ${customerId}.`);
          const getMetafieldUrl = `customers/${customerId}/metafields.json?namespace=${METAFIELD_NAMESPACE}&key=${METAFIELD_KEY}`;
          const getResponse = await shopifyAPI.get(getMetafieldUrl);

          let currentPoints = 0;
          if (getResponse.data?.metafields?.length > 0) {
            const value = getResponse.data.metafields[0].value;
            currentPoints = parseInt(value, 10);
            if (isNaN(currentPoints)) currentPoints = 0;
          }

          const newPoints = currentPoints + pointsToAward;
          const postMetafieldUrl = `customers/${customerId}/metafields.json`;
          const metafieldPayload = {
            metafield: {
              namespace: METAFIELD_NAMESPACE,
              key: METAFIELD_KEY,
              value: newPoints,
              type: METAFIELD_TYPE
            }
          };

          await shopifyAPI.post(postMetafieldUrl, metafieldPayload);
          console.log(`[Webhook Handler] PUNTOS GUARDADOS: ${pointsToAward} otorgados (nuevo total: ${newPoints}) para cliente ${customerId}. Order: ${orderId}`);
        }
      }

      // ========== LÓGICA DE BLACK FRIDAY (NUEVO) ==========
      const usedBlackFridayShipping = orderData.shipping_lines?.some(line => 
        line.code === "BLACK_FRIDAY_FREE" || 
        (line.price === "0.00" && line.title?.includes("BLACK FRIDAY"))
      );

      if (usedBlackFridayShipping && orderTotal >= 100) {
        
        const savedOrder = await BlackFridayOrder.findOneAndUpdate(
          { orderId: orderId.toString() },
          {
            orderId: orderId.toString(),
            orderNumber: orderData.order_number,
            email: orderData.email,
            orderTotal: orderTotal,
            shippingCost: 0,
            usedFreeShipping: true,
            timestamp: new Date(orderData.created_at || Date.now())
          },
          { upsert: true, new: true }
        );
        
        const currentCount = await BlackFridayOrder.countDocuments();
        
        console.log(`🔥 BLACK FRIDAY ORDER #${currentCount}/100 - Order #${orderData.order_number}`);
        
        if (currentCount === 100) {
          console.log('🎉🎉🎉 BLACK FRIDAY LIMIT REACHED - 100 ORDERS COMPLETE! 🎉🎉🎉');
        }
      }

    } catch (error) {
      console.error(`[Webhook Handler] Error procesando webhook Order ${orderId}:`, error.message || error);
    }
  }
);

module.exports = router;