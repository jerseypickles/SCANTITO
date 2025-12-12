/*****************************
 * server.js (con webhooks RAW + JSON global)
 *****************************/

const express       = require('express');
const axios         = require('axios');
const cors          = require('cors');
const NodeCache     = require('node-cache');
const bodyParser    = require('body-parser');
const mongoose      = require('mongoose');
const path = require('path');
require('dotenv').config();

// Importar módulos
const paymentMethodsRouter = require('./src/routes/paymentMethods');
const requireAuth          = require('./src/middleware/requireAuth');
const bundleManager         = require('./bundleManager');
const inventoryRoutes       = require('./inventarioRoutes');
const walmartRoutes = require('./easyshipWalmartRoutes');
const easyshipSearchRoutes  = require('./easyshipSearchRoutes');
const farmersRoutes         = require('./farmers');
const authRoutes            = require('./authRoutes');
const klaviyoRoutes         = require('./src/routes/klaviyoRoutes');
const shopifyRecoveryRoutes = require('./shopifyRecoveryRoutes');
const analyticsRoutes       = require('./analyticsRoutes');
const adminrutas            = require('./src/models/adminrutas');
const subscriptionController= require('./src/controllers/subscriptionController');
const carrierServiceRoutes  = require('./carrierService');
const rewardsRoutes         = require('./src/routes/rewards');
const walmartOrdersRoutes   = require('./walmartOrdersRoutes');
const shopifyRatesRoutes    = require('./src/routes/shopifyRates');
const scansRoutes           = require('./src/routes/scansRoutes');
const shopifyScannerRoutes  = require('./src/routes/OrdersRoutes');
const shopifyWebhookRoutes  = require('./shopifyWebhookRoutes');
const googlePlacesRoutes    = require('./src/routes/googlePlaces');
const veeqoScannerRoutes = require('./veeqoScannerRoutes');
const paymentRoutes = require('./src/routes/payment');  // Ruta correcta a payment.js
const shopifyIOSRoutes = require('./src/routes/shopifyIOSRoutes');
const shopifyAuthRoutes = require('./src/routes/shopifyAuthRoutes');
const shopifyRoutes = require('./src/routes/shopifyRoutes');
const shopifyRatesDHL = require('./src/routes/shopifyRatesDHL');
const WishlistModel = require('./src/models/Wishlist');
const wishlistRoutes = require('./src/routes/wishlistRoutes');
const addressesRouter = require('./src/routes/addresses');
const PaymentMethod = require('./src/models/PaymentMethod');
const setupStripeRouter = require('./src/routes/setupstripe');
const discountRoutes = require('./src/routes/validateDiscount');
const rewardRoutes = require('./src/routes/productReward');
const stripeWebhook = require('./src/routes/stripeWebhook');
const ticketRoutes = require('./src/routes/ticketRoutes');
const accountRoutes = require('./src/routes/account');
const { initLiveFunnelSocket } = require('./src/liveFunnelSocket');
const liveFunnelRoutes = require('./src/routes/liveFunnelRoutes');
const storeLocatorRoutes = require('./src/routes/storeLocator');
const planBoxRoutes = require('./src/routes/planBox.routes');
const loyaltyRoutes = require('./src/routes/loyaltyRoutes');
const adsReportsRoutes = require('./src/routes/adsReports');
const metaAdsRoutes = require('./src/routes/metaAdsRoutes');
const blackFridayRoutes = require('./src/routes/blackFriday');
const cartProxyRoutes = require('./src/routes/cartProxy');

const app = express();
const PORT = process.env.PORT || 5000;

// 1) CORS + cache-disable + log de cada request
app.use(cors({
  origin: '*',                                     // o el dominio de tu front en producción
  methods: ['GET','POST','PATCH','PUT','DELETE'],  // ahora incluye PATCH
  allowedHeaders: ['Content-Type','Authorization']
}));

app.use((req, res, next) => {
  // Desactivar caché
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  // Log simple
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

// ——— WEBHOOK DE STRIPE ———
// Alineado a tu URL: /webhook/stripe/webhook
app.use(
  '/webhook/stripe/webhook',
  express.raw({ type: 'application/json' }),  // ◀ raw body para firma
  stripeWebhook                              // ◀ tu router con router.post('/', …)
);

// ——— WEBHOOK DE SHOPIFY ———
app.use(
  '/webhooks/shopify',
  express.raw({ type: 'application/json' }),
  require('./shopifyWebhookRoutes')
);


// 2) Primero, aplicar bodyParser.json() y luego bodyParser.urlencoded para las demás rutas
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

const multer  = require('multer');
const upload  = multer({ dest: path.join(__dirname, 'uploads/') });

// 0️⃣ Sirve la carpeta ./uploads en /api/uploads
app.use(
  '/api/uploads',
  express.static(path.join(__dirname, 'uploads'))
);

// 4) Inicializar Bundle Manager
bundleManager.initialize({
  SHOPIFY_STORE_URL: process.env.SHOPIFY_STORE_URL,
  SHOPIFY_ACCESS_TOKEN: process.env.SHOPIFY_ACCESS_TOKEN
});
bundleManager.setupRoutes(app);

// 5) Conectar a MongoDB
mongoose.connect(process.env.MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
.then(async () => {
  console.log('✅ Conectado a MongoDB');
  bundleManager.setupAutomatedBundleGeneration();
  const bundle = await bundleManager.getCurrentBundle();
  console.log('Bundle listo con descuento del', bundle.discountPercentage, '%');
})
.catch(err => console.error('❌ Error al conectar a Mongo:', err));

// 6) Montaje del resto de rutas
app.use('/api/inventario', inventoryRoutes);
app.use('/api/easyship', walmartRoutes);
app.use('/api/easyship/search', easyshipSearchRoutes);
app.use('/api/farmers', farmersRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/klaviyo', klaviyoRoutes);
app.use('/api/recovery', shopifyRecoveryRoutes);
app.use('/api/adminrutas', adminrutas);
app.post('/api/subscribe', subscriptionController.subscribe);
app.use('/api/shopify', shopifyRatesRoutes);
app.use('/api/scans', scansRoutes);
app.use('/api/shopify/scan', shopifyScannerRoutes);
app.use('/api', carrierServiceRoutes);
app.use('/rewards', rewardsRoutes);
app.use('/api/walmart', walmartOrdersRoutes);
app.use('/api/places', googlePlacesRoutes);
app.use('/api/veeqo', veeqoScannerRoutes);
app.use('/api/payment', paymentRoutes);  // Cambio de app.use(paymentRoutes);
app.use('/api/shopify/ios', shopifyIOSRoutes);
app.use('/api/auth/shopify', shopifyAuthRoutes);
app.use('/api/shopify/bridge', shopifyRoutes);
app.use('/api/shopify/rates-dhl', shopifyRatesDHL);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/addresses', addressesRouter);
app.use('/api/payment-methods', requireAuth, paymentMethodsRouter);
app.use('/api/stripe', setupStripeRouter);
app.use('/api/discounts', discountRoutes);
app.use('/api/reward', rewardRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/live-funnel', liveFunnelRoutes);
app.use('/api/locator', storeLocatorRoutes);
app.use('/api/planbox', planBoxRoutes);
app.use('/api/loyalty', loyaltyRoutes);
app.use('/api/ads-reports', adsReportsRoutes);
app.use('/api/meta', metaAdsRoutes);
app.use('/api/black-friday', blackFridayRoutes);
app.use('/api/cart', cartProxyRoutes);



app.use('/', analyticsRoutes);


// 7) Validaciones de entorno
if (!process.env.SHOPIFY_STORE_URL || !process.env.SHOPIFY_ACCESS_TOKEN) {
  console.error('❌ Faltan las variables de entorno de Shopify (SHOPIFY_STORE_URL, SHOPIFY_ACCESS_TOKEN).');
  process.exit(1);
}

if (
  !process.env.LWA_CLIENT_ID ||
  !process.env.LWA_CLIENT_SECRET ||
  !process.env.LWA_REFRESH_TOKEN ||
  !process.env.AWS_ACCESS_KEY_ID ||
  !process.env.AWS_SECRET_ACCESS_KEY
) {
  console.warn('⚠️ Faltan variables de entorno de Amazon SP-API...');
}

// Configuración de la API de Shopify con Axios (export opcional)
const shopifyAPI = axios.create({
  baseURL: `https://${process.env.SHOPIFY_STORE_URL}/admin/api/2023-10`,
  headers: {
    'Content-Type': 'application/json',
    'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN,
  },
});

// Ruta de prueba
app.get('/ping', (req, res) => {
  res.json({ message: 'Servidor en línea', date: new Date().toISOString() });
});

// Iniciar servidor HTTP + WebSocket
const http = require('http');
const server = http.createServer(app);

// Iniciar WebSocket para Live Funnel Tracker
initLiveFunnelSocket(server);

// Escuchar el puerto
server.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
  console.log(`📦 Bundle API disponible en http://localhost:${PORT}/api/bundle/current`);
});

// Exportar shopifyAPI si se necesita
module.exports = { shopifyAPI };





























































