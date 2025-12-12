// src/routes/stripeWebhook.js
const express = require('express');
const router = express.Router();
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

// Webhook handler for Stripe events
router.post('/', (req, res) => {
  const sig = req.headers['stripe-signature'];
  const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;
  let event;

  try {
    // req.body is a raw Buffer (ensure express.raw() middleware in server.js)
    event = stripe.webhooks.constructEvent(req.body, sig, endpointSecret);
    console.log(`✅ Evento recibido: ${event.type} | ID: ${event.id}`);
  } catch (err) {
    console.error('❌ Webhook signature error:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle specific event types
  switch (event.type) {
    case 'payment_intent.succeeded': {
      const intent = event.data.object;
      console.log('✅ PaymentIntent exitoso:', intent.id);
      // TODO: create order in your system, ensure idempotency
      break;
    }
    case 'charge.succeeded': {
      const charge = event.data.object;
      console.log('💳 Cargo exitoso:', charge.id);
      // TODO: handle charge success
      break;
    }
    default:
      console.log(`📬 Evento no manejado: ${event.type}`);
  }

  // Return a 200 to acknowledge receipt of the event
  res.json({ received: true });
});

module.exports = router;
