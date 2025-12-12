const express = require('express');
const router = express.Router();

// Importamos los DAOs para las consultas a la DB
const { getAllConversations, getConversationById } = require('./conversationDAO');
const { getAbandonedCarts } = require('./abandonedCartDAO');
const { getStats } = require('./statsDAO'); // Función que devuelve estadísticas

// 1. Conversaciones
router.get('/conversations', async (req, res) => {
  try {
    const conversations = await getAllConversations(); 
    res.json(conversations);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 1.b Detalle de una conversación
router.get('/conversations/:id', async (req, res) => {
  try {
    const conv = await getConversationById(req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversación no encontrada' });
    res.json(conv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Carritos abandonados con filtros opcionales de envío y compra
// Se esperan los parámetros de consulta: 
//  - sent: "true" o "false" para indicar si el SMS fue enviado
//  - purchase: "true" o "false" para indicar si se completó la compra
router.get('/abandonedCarts', async (req, res) => {
  const { sent, purchase } = req.query;
  let filter = {};

  if (sent === 'true') {
    filter.actualSend = { $ne: null };
  } else if (sent === 'false') {
    filter.actualSend = null;
  }

  if (purchase === 'true') {
    filter.completedPurchase = true;
  } else if (purchase === 'false') {
    filter.completedPurchase = false;
  }

  try {
    const carts = await getAbandonedCarts(filter);
    res.json(carts);
  } catch (err) {
    console.error('Error al obtener carritos abandonados:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// 3. Stats
router.get('/stats', async (req, res) => {
  const { startDate, endDate } = req.query;
  try {
    const stats = await getStats(startDate, endDate);
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

