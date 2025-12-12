const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');

// Conexión Mongo
mongoose.connect(process.env.MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => console.log('MongoDB connected!'))
.catch(err => console.error('MongoDB connection error:', err));

// Esquema
const marketSchema = new mongoose.Schema({
  name: { type: String, required: true },
  date: { type: String, required: true }, // o Date
  location: { type: String }
});
const FarmersMarket = mongoose.model('FarmersMarket', marketSchema);

// GET /api/farmers/markets
router.get('/markets', async (req, res) => {
  try {
    const markets = await FarmersMarket.find().sort({ _id: 1 });
    res.json(markets);
  } catch (err) {
    console.error('Error fetching markets:', err);
    res.status(500).json({ error: 'Error fetching markets' });
  }
});

// POST /api/farmers/markets
router.post('/markets', async (req, res) => {
  try {
    const { name, date, location } = req.body;
    if (!name || !date) {
      return res.status(400).json({ error: 'Name and date are required' });
    }
    const newMarket = new FarmersMarket({ name, date, location });
    const saved = await newMarket.save();
    res.status(201).json(saved);
  } catch (err) {
    console.error('Error creating market:', err);
    res.status(500).json({ error: 'Error creating market' });
  }
});

// DELETE /api/farmers/markets/:id
router.delete('/markets/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await FarmersMarket.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Market not found' });
    }
    res.json({ message: 'Market deleted' });
  } catch (err) {
    console.error('Error deleting market:', err);
    res.status(500).json({ error: 'Error deleting market' });
  }
});

// NUEVO: PUT /api/farmers/markets/:id (editar Market)
router.put('/markets/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, date, location } = req.body;
    // Validar
    if (!name || !date) {
      return res.status(400).json({ error: 'Name and date are required' });
    }
    const updated = await FarmersMarket.findByIdAndUpdate(
      id,
      { name, date, location },
      { new: true } // retorna doc actualizado
    );
    if (!updated) {
      return res.status(404).json({ error: 'Market not found' });
    }
    res.json(updated);
  } catch (err) {
    console.error('Error updating market:', err);
    res.status(500).json({ error: 'Error updating market' });
  }
});

// NUEVO: POST /api/farmers/markets/:id/duplicate (duplicar Market)
router.post('/markets/:id/duplicate', async (req, res) => {
  try {
    const { id } = req.params;
    const original = await FarmersMarket.findById(id);
    if (!original) {
      return res.status(404).json({ error: 'Market not found to duplicate' });
    }
    const duplicate = new FarmersMarket({
      name: original.name + ' (Copy)',
      date: original.date,
      location: original.location
    });
    const saved = await duplicate.save();
    res.status(201).json(saved);
  } catch (err) {
    console.error('Error duplicating market:', err);
    res.status(500).json({ error: 'Error duplicating market' });
  }
});


module.exports = router;





