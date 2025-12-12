const express = require('express');
const router = express.Router();
const BlackFridayOrder = require('../models/BlackFridayOrder');

// 🔥 CONFIGURACIÓN BLACK FRIDAY - 28 de Noviembre 2025 a las 12PM (MEDIODÍA) EST
const BLACK_FRIDAY_START = new Date('2025-11-28T12:00:00-05:00'); // ← 12 PM MEDIODÍA NJ
const BLACK_FRIDAY_END = new Date('2025-11-28T23:59:59-05:00');

// ENDPOINT DE DEBUG - Para verificar hora del servidor
router.get('/check-time', (req, res) => {
  const now = new Date();
  
  return res.json({
    serverTime: now.toISOString(),
    serverTimeEST: now.toLocaleString('en-US', { timeZone: 'America/New_York' }),
    blackFridayStart: BLACK_FRIDAY_START.toISOString(),
    blackFridayStartEST: BLACK_FRIDAY_START.toLocaleString('en-US', { timeZone: 'America/New_York' }),
    blackFridayEnd: BLACK_FRIDAY_END.toISOString(),
    blackFridayEndEST: BLACK_FRIDAY_END.toLocaleString('en-US', { timeZone: 'America/New_York' }),
    hasStarted: now >= BLACK_FRIDAY_START,
    hasEnded: now > BLACK_FRIDAY_END,
    isActive: now >= BLACK_FRIDAY_START && now <= BLACK_FRIDAY_END,
    timeUntilStart: BLACK_FRIDAY_START - now,
    hoursUntilStart: ((BLACK_FRIDAY_START - now) / 1000 / 60 / 60).toFixed(2),
    minutesUntilStart: ((BLACK_FRIDAY_START - now) / 1000 / 60).toFixed(0)
  });
});

// Endpoint que Shopify llama para calcular shipping
router.post('/carrier-service/shipping-rates', async (req, res) => {
  try {
    const { rate } = req.body;
    const items = rate?.items || [];
    
    if (!items || items.length === 0) {
      return res.json({ rates: [] });
    }
    
    const orderTotal = items.reduce((sum, item) => {
      const price = parseFloat(item.price) || 0;
      const quantity = parseInt(item.quantity) || 1;
      return sum + (price * quantity);
    }, 0);
    
    const now = new Date();
    
    // ⏰ VERIFICAR SI BLACK FRIDAY HA COMENZADO (12PM)
    if (now < BLACK_FRIDAY_START) {
      const minutesUntil = Math.floor((BLACK_FRIDAY_START - now) / 1000 / 60);
      console.log(`⏰ BLACK FRIDAY starts at 12PM EST (${minutesUntil} minutes remaining)`);
      return res.json({ rates: [] }); // Transparente hasta las 12PM
    }
    
    // ⏰ VERIFICAR SI BLACK FRIDAY YA TERMINÓ
    if (now > BLACK_FRIDAY_END) {
      console.log(`❌ BLACK FRIDAY ENDED at 11:59:59 PM EST`);
      return res.json({ rates: [] }); // Transparente después de terminar
    }
    
    // Verificar cuántos slots se han usado
    const usedSlots = await BlackFridayOrder.countDocuments({
      usedFreeShipping: true
    });
    
    console.log(`🔥 BF Status: ${usedSlots}/100 | Order: $${(orderTotal/100).toFixed(2)}`);
    
    // ✅ SI HAY SLOTS → Mostrar Black Friday FREE
    if (usedSlots < 100) {
      console.log(`✅ BLACK FRIDAY ACTIVE - ${100 - usedSlots} slots remaining`);
      return res.json({
        rates: [{
          service_name: `🔥 BLACK FRIDAY - FREE SHIPPING`,
          service_code: "BLACK_FRIDAY_FREE",
          total_price: "0.00",
          currency: "USD",
          description: `Only ${100 - usedSlots} spots left!`
        }]
      });
    }
    
    // ❌ SI YA SE AGOTARON → Mostrar mensaje SOLD OUT
    console.log(`❌ BLACK FRIDAY SOLD OUT (100/100)`);
    return res.json({
      rates: [{
        service_name: `⚠️ BLACK FRIDAY FREE SHIPPING - SOLD OUT (100/100)`,
        service_code: "BF_SOLD_OUT",
        total_price: "999.99",
        currency: "USD",
        description: `All 100 spots claimed! Standard shipping rates apply below.`
      }]
    });
    
  } catch (error) {
    console.error('❌ Carrier Service Error:', error);
    return res.json({ rates: [] });
  }
});

// Stats endpoint
router.get('/stats', async (req, res) => {
  try {
    const now = new Date();
    const hasStarted = now >= BLACK_FRIDAY_START;
    const hasEnded = now > BLACK_FRIDAY_END;
    
    const count = await BlackFridayOrder.countDocuments({
      usedFreeShipping: true
    });
    
    const recentOrders = await BlackFridayOrder.find()
      .sort({ timestamp: -1 })
      .limit(10)
      .select('orderNumber email orderTotal timestamp');
    
    return res.json({
      slotsUsed: count,
      slotsRemaining: Math.max(0, 100 - count),
      percentComplete: ((count / 100) * 100).toFixed(1),
      isActive: count < 100 && hasStarted && !hasEnded,
      startsAt: BLACK_FRIDAY_START,
      endsAt: BLACK_FRIDAY_END,
      hasStarted,
      hasEnded,
      recentOrders
    });
  } catch (error) {
    console.error('Stats Error:', error);
    return res.status(500).json({ error: 'Error fetching stats' });
  }
});

module.exports = router;