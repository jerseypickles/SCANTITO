// Carga variables de entorno (solo en local; en Heroku ya vienen cargadas)
require('dotenv').config();

// Importar dependencias
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const paypal = require('@paypal/checkout-server-sdk');

// Configurar entorno de PayPal usando PAYPAL_MODE
const clientId     = process.env.PAYPAL_CLIENT_ID;
const clientSecret = process.env.PAYPAL_CLIENT_SECRET;
const mode         = process.env.PAYPAL_MODE || 'sandbox'; // 'live' o 'sandbox'

let paypalEnvironment;
if (mode === 'live') {
  paypalEnvironment = new paypal.core.LiveEnvironment(clientId, clientSecret);
} else {
  paypalEnvironment = new paypal.core.SandboxEnvironment(clientId, clientSecret);
}
const paypalClient = new paypal.core.PayPalHttpClient(paypalEnvironment);
console.log('▶️ PayPal mode:', mode);

// Crear router
const router = express.Router();

// Endpoint para crear un PaymentIntent con Stripe (con PaymentSheet y Apple Pay)
router.post('/create-stripe-payment', async (req, res) => {
  const { amount } = req.body;         // Monto en centavos
  // Leemos la key enviada por el cliente o generamos una nueva
  const idempotencyKey = req.get('Idempotency-Key') || uuidv4();

  try {
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount,
        currency: 'usd',
        automatic_payment_methods: { enabled: true }
      },
      { idempotencyKey }
    );

    res.json({ clientSecret: paymentIntent.client_secret });
  } catch (err) {
    console.error('Stripe error:', err);
    res.status(400).json({ error: err.message });
  }
});

// Endpoint para crear una orden de PayPal
router.post('/create-paypal-order', async (req, res) => {
  const { amount } = req.body; // Monto en centavos
  try {
    const amountInDollars = (amount / 100).toFixed(2);
    const request = new paypal.orders.OrdersCreateRequest();
    request.prefer('return=representation');
    request.requestBody({
      intent: 'CAPTURE',
      purchase_units: [{
        amount: {
          currency_code: 'USD',
          value: amountInDollars
        }
      }],
      application_context: {
        return_url: process.env.PAYPAL_RETURN_URL,
        cancel_url: process.env.PAYPAL_CANCEL_URL
      }
    });

    const order = await paypalClient.execute(request);
    res.json({ id: order.result.id, links: order.result.links });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Endpoint para capturar el pago de PayPal una vez aprobado
router.post('/capture-paypal-order', async (req, res) => {
  const { orderId } = req.body;
  try {
    const request = new paypal.orders.OrdersCaptureRequest(orderId);
    request.requestBody({});

    const capture = await paypalClient.execute(request);
    const captureId = capture.result.purchase_units[0].payments.captures[0].id;
    const status    = capture.result.status;

    res.json({ captureId, status });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Exportar el router
module.exports = router;

