// liveFunnelController.js - CONTROLADOR MEJORADO
const { 
  updateFunnelStage, 
  getFunnelCounts,
  getSessionDetails,
  extendSession 
} = require('../liveFunnelState');
const { io } = require('../liveFunnelSocket');

// 📡 Manejo principal del tracking
exports.handleTracking = (req, res) => {
  const { stage, sessionId, extend = false } = req.body;

  if (!stage || !sessionId) {
    return res.status(400).json({ 
      error: 'Missing stage or sessionId',
      received: { stage, sessionId }
    });
  }

  try {
    // 🔄 Si se solicita extender la sesión
    if (extend) {
      const extended = extendSession(sessionId, 10);
      console.log(`⏰ Session extension ${extended ? 'successful' : 'failed'} for ${sessionId}`);
    }

    // 📊 Actualizar stage del funnel
    const counts = updateFunnelStage(sessionId, stage);

    // 📡 Emitir actualización en tiempo real
    if (io) {
      io.emit('funnelUpdate', {
        counts,
        timestamp: new Date().toISOString(),
        lastUpdate: { sessionId, stage }
      });
    }

    res.status(200).json({ 
      success: true, 
      data: counts,
      sessionId,
      stage,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('❌ Error in handleTracking:', error);
    res.status(500).json({ 
      error: 'Internal server error',
      message: error.message 
    });
  }
};

// 📊 Endpoint para obtener contadores actuales
exports.getCurrentCounts = (req, res) => {
  try {
    const result = getFunnelCounts();
    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error('❌ Error getting counts:', error);
    res.status(500).json({ 
      error: 'Failed to get funnel counts',
      message: error.message 
    });
  }
};

// 🔍 Endpoint para debugging (sesiones activas)
exports.getSessionDetails = (req, res) => {
  try {
    const details = getSessionDetails();
    res.status(200).json({
      success: true,
      activeSessions: Object.keys(details).length,
      sessions: details,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ Error getting session details:', error);
    res.status(500).json({ 
      error: 'Failed to get session details',
      message: error.message 
    });
  }
};

// ⏰ Endpoint para extender sesión manualmente
exports.extendUserSession = (req, res) => {
  const { sessionId, minutes = 10 } = req.body;
  
  if (!sessionId) {
    return res.status(400).json({ 
      error: 'Missing sessionId' 
    });
  }

  try {
    const success = extendSession(sessionId, minutes);
    
    if (success) {
      // Emitir actualización
      if (io) {
        const counts = getFunnelCounts();
        io.emit('funnelUpdate', {
          counts: counts.counts,
          timestamp: new Date().toISOString(),
          sessionExtended: { sessionId, minutes }
        });
      }
      
      res.status(200).json({ 
        success: true, 
        message: `Session extended by ${minutes} minutes`,
        sessionId 
      });
    } else {
      res.status(404).json({ 
        success: false, 
        error: 'Session not found or expired',
        sessionId 
      });
    }
  } catch (error) {
    console.error('❌ Error extending session:', error);
    res.status(500).json({ 
      error: 'Failed to extend session',
      message: error.message 
    });
  }
};