const express = require('express');
const axios = require('axios');
const router = express.Router();
require('dotenv').config();

const rewardConfig = require('../config/rewardConfig.json');

const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL;
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const API_VERSION = '2025-04';

router.post('/validate', async (req, res) => {
  const { cartItems } = req.body;

  console.log('[📥 BACKEND] POST /api/reward/validate');
  console.log('[🛒 Recibido cartItems]', JSON.stringify(cartItems, null, 2));

  if (!Array.isArray(cartItems)) {
    return res.status(400).json({ success: false, message: 'Formato de carrito inválido.' });
  }

  try {
    const subtotal = cartItems.reduce((acc, item) => {
      const rawVariant = item.variant_id || item.variantId;
      const variantId = rawVariant?.toString();
      const isExcluded = variantId && rewardConfig.excludedVariantIds.includes(variantId);
      if (isExcluded || !variantId) return acc;

      const price = parseFloat(item.price || 0);
      const qty = item.quantity || 1;
      return acc + (price * qty);
    }, 0);

    console.log('[🧮 Subtotal filtrado]', subtotal);

    const rewardEligible = subtotal >= rewardConfig.threshold;

    if (!rewardEligible) {
      console.log('[❌ No reward]', `Subtotal $${subtotal.toFixed(2)} < threshold $${rewardConfig.threshold}`);
      return res.json({
        rewardEligible: false,
        currentSubtotal: parseFloat(subtotal.toFixed(2)),
        threshold: rewardConfig.threshold,
        rewardVariantId: rewardConfig.reward.variantId // ✅ clave para eliminar
      });
    }

    // 1️⃣ Obtener variante del producto reward
    const variantId = rewardConfig.reward.variantId;
    const variantRes = await axios.get(
      `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/variants/${variantId}.json`,
      {
        headers: {
          'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
          'Content-Type': 'application/json'
        }
      }
    );

    const variant = variantRes.data.variant;

    // 2️⃣ Obtener producto completo para sacar imagen
    const productRes = await axios.get(
      `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/products/${variant.product_id}.json`,
      {
        headers: {
          'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
          'Content-Type': 'application/json'
        }
      }
    );

    const product = productRes.data.product;

    // 3️⃣ Construir respuesta
    const payload = {
        rewardEligible: true,
        currentSubtotal: parseFloat(subtotal.toFixed(2)),
        threshold: rewardConfig.threshold,
        rewardVariantId: variant.id,
        rewardTitle: product.title || 'Producto Gratis',            // ✅ Título del producto
        rewardVariantTitle: variant.title || null,                  // ✅ Variante (ej. "QUART")
        rewardImage: variant.image?.src || product?.image?.src || null,
        rewardPrice: variant.price
      };

    console.log('[🎁 Reward otorgado]', payload);

    return res.json(payload);

  } catch (error) {
    console.error('❌ Error al obtener reward desde Shopify:', error.response?.data || error.message);
    return res.status(500).json({
      success: false,
      message: 'Error al obtener info del producto reward.',
      error: error.message || 'Unknown error'
    });
  }
});

module.exports = router;


