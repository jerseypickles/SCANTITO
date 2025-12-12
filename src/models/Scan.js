// src/models/Scan.js
const mongoose = require('mongoose');

const ScanSchema = new mongoose.Schema(
  {
    orderId: {
      type: Number,
      required: true
    },
    trackingNumber: {
      type: String
    },
    lineItems: [
      {
        id: Number,
        title: String,
        sku: String,
        upc: String,
        quantity: Number
      }
    ],
    scannedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true // Esto añade automáticamente createdAt y updatedAt
  }
);

module.exports = mongoose.model('Scan', ScanSchema);


