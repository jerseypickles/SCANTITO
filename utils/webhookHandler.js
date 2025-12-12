/**
 * webhookHandler.js
 * ------------------
 * Procesa los webhooks de Shopify relacionados a suscripciones:
 * - subscription_contracts/create
 * - subscription_contracts/update
 * - subscription_contracts/cancel
 *
 * Cada webhook llega como RAW JSON al endpoint que ya definiste en server.js:
 *   /webhooks/shopify
 *
 * Este handler se encarga de:
 *   1. Validar la firma HMAC del webhook (para seguridad)
 *   2. Actualizar o crear el registro correspondiente en Mongo (PlanBox)
 *   3. Loguear eventos importantes para diagnóstico
 */

const crypto = require('crypto');
const PlanBox = require('../models/planBox.model');

/**
 * ✅ Verifica la firma HMAC del webhook
 */
function verifyShopifyWebhook(req) {
  const hmacHeader = req.headers['x-shopify-hmac-sha256'];
  const generatedHmac = crypto
    .createHmac('sha256', process.env.SHOPIFY_WEBHOOK_SECRET)
    .update(req.body, 'utf8', 'hex')
    .digest('base64');
  return crypto.timingSafeEqual(Buffer.from(generatedHmac), Buffer.from(hmacHeader));
}

/**
 * ✅ Handler principal
 */
async function handleShopifyWebhook(req, res) {
  try {
    // 1. Verificar HMAC
    if (!verifyShopifyWebhook(req)) {
      console.warn('❌ HMAC inválido en webhook de Shopify');
      return res.status(401).send('Invalid signature');
    }

    // 2. Parsear el cuerpo
    const topic = req.headers['x-shopify-topic'];
    const shop = req.headers['x-shopify-shop-domain'];
    const data = JSON.parse(req.body.toString());

    console.log(`📬 Webhook recibido (${topic}) desde ${shop}`);

    // 3. Procesar según el tipo de evento
    switch (topic) {
      case 'subscription_contracts/create':
        await PlanBox.create({
          customerId: data.customer_id,
          shopifyContractId: data.admin_graphql_api_id,
          planType: data.billing_policy?.interval || 'monthly',
          status: 'active',
          nextBillingDate: data.next_billing_date,
          boxItems: (data.lines || []).map(line => ({
            title: line.title,
            quantity: line.quantity,
            barcode: line.sku || '',
          })),
        });
        console.log(`✅ Nueva suscripción registrada: ${data.admin_graphql_api_id}`);
        break;

      case 'subscription_contracts/update':
        await PlanBox.findOneAndUpdate(
          { shopifyContractId: data.admin_graphql_api_id },
          {
            status: data.status || 'active',
            nextBillingDate: data.next_billing_date,
            boxItems: (data.lines || []).map(line => ({
              title: line.title,
              quantity: line.quantity,
              barcode: line.sku || '',
            })),
          },
          { new: true }
        );
        console.log(`🔄 Suscripción actualizada: ${data.admin_graphql_api_id}`);
        break;

      case 'subscription_contracts/cancel':
        await PlanBox.findOneAndUpdate(
          { shopifyContractId: data.admin_graphql_api_id },
          { status: 'cancelled' }
        );
        console.log(`❌ Suscripción cancelada: ${data.admin_graphql_api_id}`);
        break;

      default:
        console.log(`⚠️ Webhook no manejado: ${topic}`);
    }

    res.status(200).send('ok');
  } catch (err) {
    console.error('❌ Error procesando webhook de Shopify:', err);
    res.status(500).send('error');
  }
}

module.exports = { handleShopifyWebhook };
