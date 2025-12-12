const express = require('express');
const router = express.Router();
const axios = require('axios');
const { 
  getCustomerRewardPoints, 
  setCustomerRewardPoints,
  findCustomerByEmail,
  createCustomerAccount,
  getCustomerActivityHistory,
  createDiscountCode
} = require('../../utils/shopifyRewards');

// GET /rewards/points/:customerId
router.get('/points/:customerId', async (req, res) => {
  try {
    const points = await getCustomerRewardPoints(req.params.customerId);
    res.json({ points });
  } catch (err) {
    res.status(500).json({ error: 'Error fetching points', details: err.message });
  }
});

// POST /rewards/earn
router.post('/earn', async (req, res) => {
  const { customerId, points } = req.body;
  if (!customerId || typeof points !== 'number') {
    return res.status(400).json({ error: 'customerId and points required' });
  }
  try {
    const current = await getCustomerRewardPoints(customerId);
    const updated = current + points;
    await setCustomerRewardPoints(customerId, updated);
    res.json({ points: updated });
  } catch (err) {
    res.status(500).json({ error: 'Error adding points', details: err.message });
  }
});

// POST /rewards/redeem
router.post('/redeem', async (req, res) => {
  const { customerId, points, rewardId } = req.body;
  if (!customerId || typeof points !== 'number') {
    return res.status(400).json({ error: 'customerId and points required' });
  }
  try {
    const current = await getCustomerRewardPoints(customerId);
    if (current < points) {
      return res.status(400).json({ error: 'Not enough points' });
    }
    const updated = current - points;

    // Crear código de descuento según el tipo de recompensa
    try {
      const discountResult = await createDiscountCode(customerId, rewardId);
      
      // Actualizar los puntos del cliente
      await setCustomerRewardPoints(customerId, updated);
      
      // Devolver los puntos restantes y el código de descuento
      return res.json({ 
        points: updated, 
        code: discountResult.code,
        discount: discountResult.discount
      });
    } catch (discountError) {
      console.error('Error creating discount:', discountError);
      return res.status(400).json({ 
        error: 'Error creating discount', 
        details: discountError.message 
      });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error redeeming points', details: err.message });
  }
});

// GET /rewards/lookup-by-email
// Query params: email
router.get('/lookup-by-email', async (req, res) => {
  const { email } = req.query;
  
  if (!email) {
    return res.status(400).json({ 
      success: false, 
      message: 'Email parameter is required' 
    });
  }
  
  try {
    const result = await findCustomerByEmail(email);
    return res.status(result.success ? 200 : 404).json(result);
  } catch (error) {
    console.error('Error looking up customer:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error looking up customer',
      details: error.message 
    });
  }
});

// POST /rewards/create-account
// Body: { email, name }
router.post('/create-account', async (req, res) => {
  const { email, name } = req.body;
  
  if (!email) {
    return res.status(400).json({ 
      success: false, 
      message: 'Email is required' 
    });
  }
  
  try {
    const result = await createCustomerAccount(email, name);
    return res.json(result);
  } catch (error) {
    console.error('Error creating rewards account:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error creating rewards account',
      details: error.message 
    });
  }
});

// GET /rewards/activity/:customerId
router.get('/activity/:customerId', async (req, res) => {
  const { customerId } = req.params;
  
  if (!customerId) {
    return res.status(400).json({ 
      success: false, 
      message: 'Customer ID is required' 
    });
  }
  
  try {
    const result = await getCustomerActivityHistory(customerId);
    return res.json(result);
  } catch (error) {
    console.error('Error fetching activity:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error fetching activity',
      details: error.message 
    });
  }
});

// GET /rewards/available
router.get('/available', async (req, res) => {
  // Esta ruta devuelve las recompensas disponibles para mostrar en el frontend
  const availableRewards = [
    { 
      id: 'discount_10_percent', 
      name: '10% de descuento', 
      pointsCost: 250, 
      expiry: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString() // 90 días
    },
    { 
      id: 'discount_20_percent', 
      name: '20% de descuento', 
      pointsCost: 350, 
      expiry: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString() // 90 días
    },
    { 
      id: 'discount_30_percent', 
      name: '30% de descuento', 
      pointsCost: 450, 
      expiry: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString() // 90 días
    }
  ];
  
  res.json({
    success: true,
    rewards: availableRewards
  });
});

module.exports = router;