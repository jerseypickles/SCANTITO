// utils/shopifyClient.js (Corrección)
const axios = require('axios');

const shopifyStoreUrl = process.env.SHOPIFY_STORE_URL;
const shopifyAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;
const apiVersion = process.env.SHOPIFY_API_VERSION || '2024-04'; // Asegúrate que esta versión sea válida

if (!shopifyStoreUrl || !shopifyAccessToken) {
    console.error('❌ ERROR en utils/shopifyClient.js: Faltan SHOPIFY_STORE_URL o SHOPIFY_ACCESS_TOKEN.');
    throw new Error('Faltan variables de entorno para configurar el cliente Shopify API.');
}

const shopifyAPI = axios.create({
  // --- CORRECCIÓN AQUÍ: Usa BACKTICKS (`) ---
  baseURL: `https://${shopifyStoreUrl}/admin/api/${apiVersion}`,
  //       ^-- BACKTICK                                    ^-- BACKTICK
  headers: {
    'Content-Type': 'application/json',
    'X-Shopify-Access-Token': shopifyAccessToken,
  },
  timeout: 15000
});

// Log para confirmar la baseURL correcta al iniciar
console.log(`✅ Cliente Axios para Shopify API (v${apiVersion}) configurado. BaseURL: ${shopifyAPI.defaults.baseURL}`);

module.exports = shopifyAPI;