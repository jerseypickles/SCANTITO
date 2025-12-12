// src/models/User.js
const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  // ID de cliente en Shopify (usado para buscar/crear el usuario local)
  shopifyCustomerId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },

  // Email del usuario (si lo tienes, no es obligatorio)
  email: {
    type: String,
    unique: true,
    sparse: true // permite que haya documentos sin email
  },

  // ID de cliente en Stripe (se asigna al crear o recuperar en Stripe)
  stripeCustomerId: {
    type: String,
    default: null
  },

  // Puedes agregar aquí otros datos de tu usuario, por ejemplo:
  firstName: { type: String },
  lastName:  { type: String },
  // …etc
}, {
  collection: 'users',
  timestamps: true
});

module.exports = mongoose.model('User', UserSchema);

