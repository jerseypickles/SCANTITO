const express = require('express');
const router  = express.Router();
const requireAuth = require('../middleware/requireAuth');
const {
  getCustomerAddresses,
  getAddressesByEmail,
  createAddress,
  updateAddress,
  deleteAddress
} = require('../controllers/shopifyAddresses');

// Todas las rutas requieren JWT
router.use(requireAuth);

// Listar direcciones de un cliente
// GET  /api/addresses/:customerId
router.get('/:customerId', getCustomerAddresses);

// Buscar por email
// GET  /api/addresses?email=foo@bar.com
router.get('/', getAddressesByEmail);

// Crear nueva
// POST /api/addresses
router.post('/', createAddress);

// **Actualizar** (ahora con customerId y addressId)
// PUT  /api/addresses/:customerId/:addressId
router.put('/:customerId/:addressId', updateAddress);

// Eliminar
// DELETE /api/addresses/:customerId/:addressId
router.delete('/:customerId/:addressId', deleteAddress);

module.exports = router;
