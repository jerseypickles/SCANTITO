// models/Order.js
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

// Esquema para la dirección de envío
const ShippingAddressSchema = new Schema({
  first_name: { type: String, required: true },
  last_name: { type: String, required: true },
  address1: { type: String, required: true },
  city: { type: String, required: true },
  province: { type: String, required: true },
  zip: { type: String, required: true },
  country: { type: String, required: true, default: 'US' },
  phone: { type: String }
});

// Esquema para los items de línea (productos)
const LineItemSchema = new Schema({
  variant_id: { type: Number, required: true },
  quantity: { type: Number, required: true, default: 1 },
  title: { type: String, required: true },
  price: { type: String, required: true },
  name: { type: String },
  product_id: { type: Number }
});

// Esquema para las líneas de envío
const ShippingLineSchema = new Schema({
  price: { type: String, required: true },
  title: { type: String, required: true },
  code: { type: String }
});

// Esquema para los detalles de pago
const PaymentSchema = new Schema({
  stripe_payment_intent: { type: String },
  stripe_amount: { type: String },
  stripe_last4: { type: String },
  stripe_brand: { type: String },
  payment_method: { type: String, default: 'credit_card' }
});

// Esquema para los detalles de la orden
const OrderDetailsSchema = new Schema({
  subtotal: { type: String, required: true },
  shipping_cost: { type: String, required: true },
  taxes: { type: String, required: true },
  total: { type: String, required: true },
  currency: { type: String, default: 'USD' },
  created_at: { type: Date, default: Date.now }
});

// Esquema principal de la orden
const OrderSchema = new Schema({
  shopify_order_id: { type: Number, required: true, unique: true },
  shopify_order_number: { type: String, required: true },
  customer: {
    email: { type: String, required: true },
    first_name: { type: String, required: true },
    last_name: { type: String, required: true },
    phone: { type: String }
  },
  shipping_address: ShippingAddressSchema,
  line_items: [LineItemSchema],
  shipping_lines: [ShippingLineSchema],
  payment: PaymentSchema,
  order_details: OrderDetailsSchema,
  status: { 
    type: String, 
    enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
    default: 'pending'
  },
  fulfillment_status: { 
    type: String, 
    enum: ['unfulfilled', 'partially_fulfilled', 'fulfilled'],
    default: 'unfulfilled'
  },
  tracking_number: { type: String },
  tracking_company: { type: String },
  notes: { type: String },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
}, {
  timestamps: true // Esto agrega automáticamente created_at y updated_at
});

module.exports = mongoose.model('Order', OrderSchema);