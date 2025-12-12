// validateDiscount.js
require('dotenv').config();
const express = require('express');
const axios = require('axios');

const router = express.Router();

// ENV vars
const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL;
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const API_VERSION = '2025-04';

// POST /api/discounts/validate
router.post('/validate', async (req, res) => {
  const { code } = req.body;

  if (!code) {
    return res.status(400).json({ valid: false, message: 'Discount code is required.' });
  }

  try {
    // 1️⃣ Obtener todas las reglas de precios
    const rulesUrl = `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/price_rules.json`;
    const rulesResponse = await axios.get(rulesUrl, {
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      }
    });

    const rules = rulesResponse.data.price_rules;

    // 2️⃣ Recorrer cada regla y obtener sus discount_codes
    for (const rule of rules) {
      const codesUrl = `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/price_rules/${rule.id}/discount_codes.json`;
      const codesResponse = await axios.get(codesUrl, {
        headers: {
          'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
          'Content-Type': 'application/json'
        }
      });

      const discountCodes = codesResponse.data.discount_codes;

      const foundCode = discountCodes.find(dc => dc.code.toLowerCase() === code.toLowerCase());

      if (foundCode) {
        // Validaciones extra (fecha, uso)
        const now = new Date();
        const endsAt = rule.ends_at ? new Date(rule.ends_at) : null;

        console.log('🔍 Rule data:', {
            code: foundCode.code,
            ends_at: rule.ends_at,
            now,
            usage_limit: rule.usage_limit,
            times_used: rule.times_used
          });

        const isValidDate = !endsAt || endsAt > now;
        const isUnderLimit = true; // Shopify no expone `times_used` por código específico

        if (!isValidDate || !isUnderLimit) {
          return res.status(403).json({ valid: false, message: 'Code expired or usage limit reached.' });
        }

        // Tipo de descuento
        const amount = rule.value_type === 'percentage'
          ? `${Math.abs(rule.value)}%`
          : `$${Math.abs(rule.value).toFixed(2)}`;

        return res.status(200).json({
          valid: true,
          code: foundCode.code,
          rule_id: rule.id,
          amount,
          type: rule.value_type,
          value: rule.value,
        });
      }
    }

    // 3️⃣ Si no se encontró el código
    return res.status(404).json({ valid: false, message: 'Discount code not found.' });

  } catch (error) {
    console.error('❌ Error validating discount code:', error.response?.data || error.message);
    return res.status(500).json({ valid: false, message: 'Server error validating discount code.' });
  }
});

module.exports = router;
