// models/planBox.model.js
const mongoose = require('mongoose');

const planBoxSchema = new mongoose.Schema({
  customerId: String, // Shopify ID del cliente
  shopifyContractId: String, // ID real del contrato en Shopify
  planType: { type: String, enum: ['weekly', 'biweekly', 'monthly'], default: 'monthly' },
  boxVariantId: String,
  boxTitle: String,
  boxItems: [
    {
      title: String,
      quantity: Number,
      barcode: String
    }
  ],
  nextBillingDate: Date,
  status: { type: String, enum: ['active', 'paused', 'cancelled'], default: 'active' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('PlanBox', planBoxSchema);
