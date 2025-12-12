// src/routes/setupstripe.js
const express = require('express');
const router = express.Router();
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const User = require('../models/User');

router.post('/setup-intent', async (req, res) => {
  const shopifyCustomerId = req.body.userId; // ej: "7119723692307"
  if (!shopifyCustomerId) {
    return res.status(400).json({ error: 'Falta userId en el body' });
  }

  try {
    // 1) Upsert del usuario local (crea si no existe)
    let user = await User.findOneAndUpdate(
      { shopifyCustomerId },
      { $setOnInsert: { shopifyCustomerId } },
      { upsert: true, new: true }
    );

    // 2) Crea el Stripe Customer si aún no tiene uno
    if (!user.stripeCustomerId) {
      const customerData = {};
      if (user.email) {
        customerData.email = user.email;
      }
      const customer = await stripe.customers.create(customerData);
      user.stripeCustomerId = customer.id;
      await user.save();
    }

    // 3) Crea el SetupIntent para tokenizar la tarjeta
    const setupIntent = await stripe.setupIntents.create({
      customer: user.stripeCustomerId,
      usage: 'off_session',
      payment_method_types: ['card'],
    });

    // 4) Devuelve el client_secret al frntend
    return res.json({ clientSecret: setupIntent.client_secret });
  } catch (err) {
    console.error('Error en /api/stripe/setup-intent:', err);
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;


