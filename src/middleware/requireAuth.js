// src/middleware/requireAuth.js
const jwt = require('jsonwebtoken');
const User = require('../models/User');

module.exports = async (req, res, next) => {
  const auth = req.headers.authorization;

  if (!auth) {
    console.warn('[AUTH] ❌ No se envió Authorization header');
    return res.status(401).json({ success: false, message: 'No token provided' });
  }

  const [scheme, token] = auth.split(' ');
  if (scheme !== 'Bearer' || !token) {
    console.warn('[AUTH] ❌ Formato de token inválido:', auth);
    return res.status(401).json({ success: false, message: 'Formato de token inválido' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
    console.log('[AUTH] ✅ Token verificado. Payload:', payload);
  } catch (err) {
    console.error('[AUTH] ❌ Error al verificar token:', err.message);
    return res.status(401).json({ success: false, message: 'Token inválido o expirado' });
  }

  // Esperamos que el payload tenga `userId` (shopifyCustomerId)
  const shopifyCustomerId = payload.userId;
  const email = payload.email || null;

  if (!shopifyCustomerId) {
    console.warn('[AUTH] ⚠️ Token no contiene userId (shopifyCustomerId)');
    return res.status(401).json({ success: false, message: 'Token inválido: falta userId' });
  }

  try {
    const user = await User.findOneAndUpdate(
      { shopifyCustomerId },
      { $setOnInsert: { shopifyCustomerId, email } },
      { upsert: true, new: true }
    );

    req.user = user;
    next();
  } catch (err) {
    console.error('[AUTH] ❌ Error en DB (upsert):', err);
    res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
};

