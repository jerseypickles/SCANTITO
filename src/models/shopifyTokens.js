// src/models/shopifyTokens.js
const mongoose = require('mongoose');

const shopifyTokenSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    index: true
  },
  email: {
    type: String,
    required: true,
    index: true
  },
  shopifyToken: {
    type: String,
    required: true
  },
  expiresAt: {
    type: Date,
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Índice compuesto para búsquedas eficientes
shopifyTokenSchema.index({ userId: 1, email: 1 });

module.exports = mongoose.model('ShopifyToken', shopifyTokenSchema);