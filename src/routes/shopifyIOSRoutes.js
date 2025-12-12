// src/routes/shopifyIOSRoutes.js
const express = require('express');
const router = express.Router();
const shopifyIOSController = require('../controllers/shopifyIOSController');

// ¡IMPORTANTE! Las rutas específicas deben ir ANTES de las rutas con parámetros
// Ruta de prueba simple (sin dependencias de Shopify)
router.get('/simple-test', (req, res) => {
  res.json({
    success: true,
    message: 'Endpoint de prueba simple funcionando correctamente',
    timestamp: new Date().toISOString()
  });
});

// Ruta para verificar estado de la API
router.get('/status', shopifyIOSController.checkStatus);

// Ruta para crear una orden
router.post('/create', shopifyIOSController.createOrder);

// NUEVA RUTA: Obtener detalles de una variante específica
router.get('/products/variant/:variantId', shopifyIOSController.getVariantDetails);

// NUEVAS RUTAS PARA MONGODB
// Obtener todas las órdenes de MongoDB
router.get('/mongo/orders', shopifyIOSController.getMongoOrders);

// Buscar órdenes en MongoDB por email del cliente (debe ir ANTES de /mongo/orders/:id)
router.get('/mongo/orders/email/:email', shopifyIOSController.findMongoOrdersByEmail);

// Obtener una orden específica de MongoDB por ID
router.get('/mongo/orders/:id', shopifyIOSController.getMongoOrderById);

// Actualizar una orden en MongoDB
router.patch('/mongo/orders/:id', shopifyIOSController.updateMongoOrder);

// Rutas con parámetros deben ir al final
// Ruta para obtener órdenes de un cliente
router.get('/customer/:customerId', shopifyIOSController.getCustomerOrders);

// Ruta para obtener detalles de una orden específica (DEBE IR AL FINAL)
router.get('/:orderId', shopifyIOSController.getOrderDetails);

module.exports = router;