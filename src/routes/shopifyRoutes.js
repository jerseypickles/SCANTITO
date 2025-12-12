/**
 * shopifyRoutes.js
 * Routes for Shopify API bridge
 */

const express = require('express');
const router = express.Router();
const shopifyController = require('../controllers/shopifybridge');

// IMPORTANTE: Rutas específicas primero
router.get('/shop', shopifyController.getStoreInfo);
router.get('/orders', shopifyController.getAllOrders);
router.get('/orders/search', shopifyController.searchOrders);
router.get('/customer/:customerId', shopifyController.getCustomerOrders);
router.get('/customer', shopifyController.getCustomerOrders);
router.get('/product/:productId', shopifyController.getProductById);

// NUEVA RUTA: Obtener la orden más reciente de un usuario por email
router.get('/user/latest-order', shopifyController.getUserLatestOrder);

// Ruta con parámetro genérico AL FINAL
router.get('/:orderId', shopifyController.getOrderById);

// Webhook handler
router.post('/webhook', shopifyController.handleShopifyWebhook);

module.exports = router;