// analyticsRoutes.js
const express = require('express');
const router = express.Router();

// Almacenamiento en memoria para las conversiones (en producción, usa una base de datos)
const conversions = [];

/**
 * Endpoint: GET /track
 *
 * Se activa cuando el usuario hace clic en el enlace dinámico.
 * Se espera que reciba un parámetro "token" en la query.
 * Registra la conversión y responde con un mensaje.
 */
router.get('/track', (req, res) => {
  const token = req.query.token;
  if (!token) {
    return res.status(400).send('Token is required');
  }
  const timestamp = new Date().toISOString();
  conversions.push({ token, timestamp });
  console.log(`Conversion recorded for token: ${token} at ${timestamp}`);
  // Puedes redirigir al usuario a la tienda o mostrar un mensaje de confirmación
  res.send('Thank you for your interest! Your action has been recorded.');
});

/**
 * Endpoint: GET /api/analytics/sales
 *
 * Devuelve la cantidad total de conversiones y una lista de ellas.
 */
router.get('/api/analytics/sales', (req, res) => {
  res.json({ totalConversions: conversions.length, conversions });
});

module.exports = router;
