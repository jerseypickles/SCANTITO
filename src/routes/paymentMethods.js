// routes/paymentmethods.js
require('dotenv').config();
const express        = require('express');
const stripe         = require('stripe')(process.env.STRIPE_SECRET_KEY);
const PaymentMethod  = require('../models/PaymentMethod');
const User           = require('../models/User');
const requireAuth    = require('../middleware/requireAuth');

const router = express.Router();

// 0) Aplica autenticación a TODAS las rutas de este router
router.use(requireAuth);

/**
 * GET /payment-methods/:shopifyCustomerId
 * Devuelve todos los métodos de pago de ese customer.
 * Si no hay User, lo crea.
 */
router.get('/:shopifyCustomerId', async (req, res) => {
  const { shopifyCustomerId } = req.params;
  try {
    // 1) Busca o crea el usuario local
    let user = await User.findOne({ shopifyCustomerId });
    if (!user) {
      user = new User({ shopifyCustomerId });
      await user.save();
    }

    // 2) Recupera los métodos de pago
    const methods = await PaymentMethod.find({ userId: user._id });
    return res.json(methods);
  } catch (err) {
    console.error('Error GET /payment-methods:', err);
    return res.status(500).json({ error: 'Error obteniendo métodos de pago' });
  }
});

/**
 * POST /payment-methods
 * Body: { shopifyCustomerId, paymentMethodId, isDefault }
 * Adjunta el método en Stripe y lo guarda en Mongo.
 */
router.post('/', async (req, res) => {
  const { shopifyCustomerId, paymentMethodId, isDefault = false } = req.body;
  if (!shopifyCustomerId || !paymentMethodId) {
    return res
      .status(400)
      .json({ error: 'Falta shopifyCustomerId o paymentMethodId en el body' });
  }

  try {
    // 1) Upserta el usuario local
    let user = await User.findOne({ shopifyCustomerId });
    if (!user) {
      user = new User({ shopifyCustomerId });
      await user.save();
    }

    // 2) Crea o recupera el Stripe Customer
    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        metadata: { appUserId: user._id.toString() }
      });
      customerId = customer.id;
      user.stripeCustomerId = customerId;
      await user.save();
    }

    // 3) Adjunta el método en Stripe
    await stripe.paymentMethods.attach(paymentMethodId, { customer: customerId });

    // 4) Si viene isDefault: lo marca en Stripe y desmarca anteriores
    if (isDefault) {
      await stripe.customers.update(customerId, {
        invoice_settings: { default_payment_method: paymentMethodId }
      });
      await PaymentMethod.updateMany(
        { userId: user._id },
        { isDefault: false }
      );
    }

    // 5) Guarda el nuevo PM en Mongo
    const pm = new PaymentMethod({
      userId:               user._id,
      stripeCustomerId:     customerId,
      stripePaymentMethodId: paymentMethodId,
      isDefault
    });
    await pm.save();

    return res.status(201).json(pm);
  } catch (err) {
    console.error('Error POST /payment-methods:', err);
    return res.status(500).json({ error: 'Error guardando método de pago' });
  }
});

module.exports = router;







