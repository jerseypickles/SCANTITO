const mongoose = require('mongoose');

const LoyaltyCustomerSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true },
  apellido: { type: String, required: true, trim: true },
  telefono: { type: String, required: true, trim: true, index: true },
  puntos: { type: Number, default: 0 },
  lastScanAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('LoyaltyCustomer', LoyaltyCustomerSchema);
