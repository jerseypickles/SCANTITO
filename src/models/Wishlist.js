const mongoose = require('mongoose');

const wishlistSchema = new mongoose.Schema({
  customerId: { type: String, required: true, index: true },
  productId:  { type: String, required: true, index: true },
  title:      { type: String, required: true },  // Nuevo campo
  imageUrl:   { type: String, required: true },  // Nuevo campo
  createdAt:  { type: Date,   default: Date.now }
});

// Índice compuesto para que cada par customerId+productId sea único
wishlistSchema.index(
  { customerId: 1, productId: 1 },
  { unique: true }
);

module.exports = mongoose.model('Wishlist', wishlistSchema);
