// src/routes/planBox.routes.js
const express = require('express');
const router = express.Router();
const controller = require('../controllers/planBox.controller');
// const requireAuth = require('../middleware/requireAuth'); // 🔹 desactivado solo mientras pruebas

// Ruta de prueba
router.get('/test', (req, res) => res.json({ ok: true, message: 'PlanBox route working' }));

// Rutas principales sin auth
router.post('/', controller.createPlanBox);
router.get('/:customerId', controller.getUserPlans);
router.patch('/:id', controller.updatePlanBox);
router.delete('/:id', controller.cancelPlanBox);

module.exports = router;
