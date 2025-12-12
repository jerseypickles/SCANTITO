const mongoose = require('mongoose');

const BlackFridayOrderSchema = new mongoose.Schema({
  orderId: { 
    type: String, 
    required: true, 
    unique: true 
  },
  orderNumber: Number,
  email: String,
  orderTotal: Number,
  shippingCost: Number,
  usedFreeShipping: { 
    type: Boolean, 
    default: true 
  },
  timestamp: { 
    type: Date, 
    default: Date.now 
  }
});

// Índice para queries rápidas
BlackFridayOrderSchema.index({ timestamp: -1 });
BlackFridayOrderSchema.index({ usedFreeShipping: 1 });

module.exports = mongoose.model('BlackFridayOrder', BlackFridayOrderSchema);