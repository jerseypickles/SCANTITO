const express     = require('express');
const router      = express.Router();
const requireAuth = require('../middleware/requireAuth');
const Wishlist    = require('../models/Wishlist');

// Todas las rutas requieren autenticación
router.use(requireAuth);

// GET /api/wishlist/items/:customerId
// Ahora devolvemos sólo los campos que necesitamos
router.get('/items/:customerId', async (req, res) => {
  try {
    const { customerId } = req.params;
    const items = await Wishlist.find({ customerId })
      .select('productId title imageUrl -_id')
      .lean();
    res.json({ items });
  } catch (err) {
    console.error('Error al obtener wishlist:', err);
    res.status(500).json({ error: 'Error al obtener favoritos' });
  }
});

// GET /api/wishlist/check?customerId=…&productId=…
router.get('/check', async (req, res) => {
  try {
    const { customerId, productId } = req.query;
    if (!customerId || !productId) {
      return res.status(400).json({ error: 'Faltan customerId o productId' });
    }
    const exists = await Wishlist.findOne({ customerId, productId });
    res.json({ isFavorite: !!exists });
  } catch (err) {
    console.error('Error al verificar favorito:', err);
    res.status(500).json({ error: 'Error al verificar favorito' });
  }
});

// POST /api/wishlist/add
// Ahora esperamos title e imageUrl en el body
router.post('/add', async (req, res) => {
  console.log('← Recibido en /wishlist/add:', req.body);
  try {
    const { customerId, productId, title, imageUrl } = req.body;
    if (!customerId || !productId || !title || !imageUrl) {
      return res.status(400).json({
        error: 'Faltan customerId, productId, title o imageUrl'
      });
    }
    await Wishlist.findOneAndUpdate(
      { customerId, productId },
      { customerId, productId, title, imageUrl },
      { upsert: true, new: true }
    );
    res.json({ success: true });
  } catch (err) {
    console.error('Error al añadir a favoritos:', err);
    res.status(500).json({ error: 'Error al añadir a favoritos' });
  }
});

// POST /api/wishlist/remove
router.post('/remove', async (req, res) => {
  try {
    const { customerId, productId } = req.body;
    if (!customerId || !productId) {
      return res.status(400).json({ error: 'Faltan customerId o productId' });
    }
    await Wishlist.deleteOne({ customerId, productId });
    res.json({ success: true });
  } catch (err) {
    console.error('Error al eliminar de favoritos:', err);
    res.status(500).json({ error: 'Error al eliminar de favoritos' });
  }
});

module.exports = router;
