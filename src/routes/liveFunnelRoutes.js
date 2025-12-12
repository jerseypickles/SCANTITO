// liveFunnelRoutes.js - RUTAS MEJORADAS
const express = require('express');
const router = express.Router();
const { 
  handleTracking, 
  getCurrentCounts, 
  getSessionDetails,
  extendUserSession 
} = require('../controllers/liveFunnelController');

// 📡 Tracking principal (tu ruta existente)
router.post('/', handleTracking);

// 📊 Obtener contadores actuales
router.get('/counts', getCurrentCounts);

// 🔍 Ver detalles de sesiones activas (para debugging)
router.get('/sessions', getSessionDetails);

// ⏰ Extender tiempo de sesión
router.post('/extend', extendUserSession);

// 📋 Endpoint de salud del sistema
router.get('/health', (req, res) => {
  const { STAGE_TIMEOUTS } = require('../liveFunnelState');
  
  res.status(200).json({
    status: 'healthy',
    service: 'live-funnel',
    timeouts: STAGE_TIMEOUTS,
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

module.exports = router;