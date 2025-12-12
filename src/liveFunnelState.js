// liveFunnelState.js - VERSIÓN MEJORADA CON TIMEOUTS
const funnelCounts = { cart: 0, checkout: 0, payment: 0 };
const sessions = {}; // { sessionId: { stage, lastActivity, expires } }

// ⏰ Configuración de timeouts por stage (en minutos)
const STAGE_TIMEOUTS = {
  cart: 15,      // 15 minutos en carrito
  checkout: 30,  // 30 minutos en checkout  
  payment: 10    // 10 minutos en payment
};

// 🧹 Función para limpiar sesiones expiradas
function cleanupExpiredSessions() {
  const now = Date.now();
  let hasChanges = false;
  
  Object.keys(sessions).forEach(sessionId => {
    const session = sessions[sessionId];
    
    // Si la sesión expiró
    if (now > session.expires) {
      console.log(`🗑️ Cleaning expired session: ${sessionId} from ${session.stage}`);
      
      // Decrementar contador
      if (funnelCounts[session.stage] > 0) {
        funnelCounts[session.stage]--;
        hasChanges = true;
      }
      
      // Eliminar sesión
      delete sessions[sessionId];
    }
  });
  
  return hasChanges;
}

// 📊 Función principal mejorada
function updateFunnelStage(sessionId, newStage) {
  const stages = ['cart', 'checkout', 'payment'];
  if (!stages.includes(newStage)) return funnelCounts;

  const now = Date.now();
  const timeoutMinutes = STAGE_TIMEOUTS[newStage] || 15;
  const expires = now + (timeoutMinutes * 60 * 1000);

  // 🧹 Limpiar sesiones expiradas antes de actualizar
  cleanupExpiredSessions();

  // 📉 Si ya existía la sesión, decrementar stage anterior
  const prevSession = sessions[sessionId];
  if (prevSession && funnelCounts[prevSession.stage] > 0) {
    funnelCounts[prevSession.stage]--;
  }

  // 📈 Actualizar nueva sesión
  sessions[sessionId] = {
    stage: newStage,
    lastActivity: now,
    expires: expires
  };
  
  funnelCounts[newStage] = (funnelCounts[newStage] || 0) + 1;

  console.log(`📡 Updated funnel: ${sessionId} -> ${newStage} (expires in ${timeoutMinutes}min)`);
  return funnelCounts;
}

// 🔍 Función para obtener contadores actualizados
function getFunnelCounts() {
  // Limpiar antes de devolver contadores
  const hasChanges = cleanupExpiredSessions();
  return { 
    counts: funnelCounts, 
    lastCleanup: new Date().toISOString(),
    hasChanges 
  };
}

// 📋 Función para obtener detalles de sesiones (debugging)
function getSessionDetails() {
  cleanupExpiredSessions();
  
  const details = {};
  Object.keys(sessions).forEach(sessionId => {
    const session = sessions[sessionId];
    const timeLeft = Math.max(0, session.expires - Date.now());
    
    details[sessionId] = {
      stage: session.stage,
      timeLeftMinutes: Math.floor(timeLeft / (60 * 1000)),
      lastActivity: new Date(session.lastActivity).toISOString()
    };
  });
  
  return details;
}

// 🕐 Función para extender tiempo de una sesión (opcional)
function extendSession(sessionId, extraMinutes = 10) {
  const session = sessions[sessionId];
  if (session) {
    session.expires += (extraMinutes * 60 * 1000);
    session.lastActivity = Date.now();
    console.log(`⏰ Extended session ${sessionId} by ${extraMinutes} minutes`);
    return true;
  }
  return false;
}

// 🔄 Auto-cleanup cada 5 minutos
setInterval(() => {
  console.log('🔄 Running scheduled cleanup...');
  const hasChanges = cleanupExpiredSessions();
  
  if (hasChanges) {
    console.log('📊 Funnel counts after cleanup:', funnelCounts);
    // Emit update to connected clients
    const { io } = require('./liveFunnelSocket');
    if (io) {
      io.emit('funnelUpdate', { 
        counts: funnelCounts, 
        lastCleanup: new Date().toISOString() 
      });
    }
  }
}, 5 * 60 * 1000); // Cada 5 minutos

module.exports = { 
  updateFunnelStage, 
  getFunnelCounts,
  getSessionDetails,
  extendSession,
  cleanupExpiredSessions,
  STAGE_TIMEOUTS
};