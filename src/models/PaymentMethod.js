// models/PaymentMethod.js
const mongoose = require('mongoose');

const PaymentMethodSchema = new mongoose.Schema({
  userId: {
    type: String,       // ahora es String para aceptar cualquier ID (p.ej. la GID de Shopify)
    required: true,
    index: true         // índice para búsquedas más rápidas
  },
  stripeCustomerId: {
    type: String,
    required: true
  },
  stripePaymentMethodId: {
    type: String,
    required: true
  },
  isDefault: {
    type: Boolean,
    default: false      // marca cuál es el método por defecto
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  collection: 'payment_methods'
});

module.exports = mongoose.model('PaymentMethod', PaymentMethodSchema);

