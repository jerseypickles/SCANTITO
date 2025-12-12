// src/routes/api.js
const express = require('express');
const router = express.Router();

// Rutas de Shopify
const shopifyController = require('../controllers/shopifyController');
console.log('shopifyController:', shopifyController); // Depuración

router.get('/products', shopifyController.getProducts);
router.get('/unfulfilled-orders', shopifyController.getUnfulfilledOrders);
router.post('/confirm-scan', shopifyController.confirmScan);

// Rutas de Klaviyo
const klaviyoController = require('../controllers/klaviyoController');
console.log('klaviyoController:', klaviyoController); // Depuración

// Ejemplo: Obtener métricas de una campaña de Klaviyo por su ID
router.get('/klaviyo/campaign/:id', klaviyoController.getCampaignMetrics);

module.exports = router;





