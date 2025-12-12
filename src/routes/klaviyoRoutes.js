// src/routes/klaviyoroutes.js

/**
 * Klaviyo Routes
 *
 * Define las rutas para la integración con la API de Klaviyo.
 */
const express = require('express');
const { param, validationResult } = require('express-validator');
const router = express.Router();
const klaviyocontroller = require('../controllers/klaviyoController');

// Middleware para manejar errores de validación.
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

/**
 * GET /api/klaviyo/campaign/:id
 * Devuelve las métricas de una campaña específica.
 */
router.get(
  '/campaign/:id',
  [
    param('id', 'El ID de la campaña es obligatorio y debe ser un string.')
      .exists()
      .isString(),
    validate,
  ],
  klaviyocontroller.getCampaignMetrics
);

/**
 * GET /api/klaviyo/analytics
 * Devuelve el análisis global de las campañas (datos agregados y métricas).
 */
router.get('/analytics', klaviyocontroller.getCampaignAnalytics);

module.exports = router;



