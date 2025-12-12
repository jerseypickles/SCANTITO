const express = require('express');
const router = express.Router();
const loyaltyCtrl = require('../controllers/loyaltyController');

// 🟢 Página pública (un solo QR universal)
router.get('/view', loyaltyCtrl.renderUniversalQRPage);

// 🟡 Registrar o sumar puntos
router.post('/register', express.urlencoded({ extended: true }), loyaltyCtrl.registerOrAddPoints);

// 🎁 Centro de canje de recompensas (HTML)
router.get('/redeem-center', loyaltyCtrl.renderRedeemCenter);

// 🧧 Canjear recompensa (Shopify discount, t-shirt, free shipping)
router.post('/redeem', express.urlencoded({ extended: true }), loyaltyCtrl.redeemReward);

module.exports = router;
