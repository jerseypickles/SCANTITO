'use strict';
const express = require('express');
const Store = require('../models/Store');
const { geocodeAddress } = require('../../utils/geocode');

const router = express.Router();

/** Helpers para no duplicar lógica */
async function createStoreHandler(req, res) {
  try {
    const body = req.body || {};
    // Geocodificar si no vinieron coords pero sí address
    if ((!body.location || !body.location.coordinates) && body.address) {
      const geo = await geocodeAddress(body);
      if (geo) {
        body.location = { type: 'Point', coordinates: [geo.lng, geo.lat] };
      }
    }
    const created = await Store.create(body);
    return res.status(201).json(created);
  } catch (err) {
    console.error('Error creating store:', err);
    return res.status(400).json({ error: err.message });
  }
}

/** === GET /api/locator === (solo activas) */
router.get('/', async (_req, res) => {
  try {
    const stores = await Store.find({ is_active: true }).sort({ name: 1 }).lean();
    return res.json(stores);
  } catch (err) {
    console.error('Error fetching stores:', err);
    return res.status(500).json({ error: 'Error fetching stores' });
  }
});

/** === GET /api/locator/all === (todas) */
router.get('/all', async (_req, res) => {
  try {
    const stores = await Store.find().sort({ name: 1 }).lean();
    return res.json(stores);
  } catch (err) {
    console.error('Error fetching all stores:', err);
    return res.status(500).json({ error: 'Error fetching stores' });
  }
});

/** === GET /api/locator/nearby === */
router.get('/nearby', async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'lat and lng are required as numbers' });
    }
    const radiusKm = Number(req.query.radiusKm || 50);
    const limit = Number(req.query.limit || 50);

    let tagArray = null;
    if (typeof req.query.tags === 'string' && req.query.tags.trim().length > 0) {
      tagArray = req.query.tags.split(',').map(s => s.trim());
    }

    const baseQuery = { is_active: true };
    if (tagArray && tagArray.length > 0) baseQuery.tags = { $in: tagArray };

    const docs = await Store.find({
      ...baseQuery,
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: [lng, lat] },
          $maxDistance: radiusKm * 1000
        }
      }
    }).limit(limit).lean();

    // Distancia Haversine
    const toRad = d => (d * Math.PI) / 180;
    const R = 6371;
    const withDist = docs.map(s => {
      const [slng, slat] = s.location?.coordinates || [0, 0];
      const dLat = toRad(lat - slat);
      const dLng = toRad(lng - slng);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat)) * Math.cos(toRad(slat)) * Math.sin(dLng / 2) ** 2;
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return { ...s, distance_km: +(R * c).toFixed(2) };
    });

    return res.json(withDist);
  } catch (err) {
    console.error('Error in /nearby:', err);
    return res.status(400).json({ error: err.message });
  }
});

/** === POST /api/locator === */
router.post('/', createStoreHandler);

/** 🔁 Alias para compatibilidad: === POST /api/locator/add === */
router.post('/add', createStoreHandler);

/** === PUT /api/locator/:id === */
router.put('/:id', async (req, res) => {
  try {
    const data = { ...req.body };
    if (data.address && (!data.location || !data.location.coordinates)) {
      const geo = await geocodeAddress(data);
      if (geo) {
        data.location = { type: 'Point', coordinates: [geo.lng, geo.lat] };
      }
    }
    const updated = await Store.findByIdAndUpdate(req.params.id, data, { new: true }).lean();
    if (!updated) return res.status(404).json({ error: 'Not found' });
    return res.json(updated);
  } catch (err) {
    console.error('Error updating store:', err);
    return res.status(400).json({ error: err.message });
  }
});

/** === DELETE /api/locator/:id === */
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await Store.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Not found' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('Error deleting store:', err);
    return res.status(400).json({ error: err.message });
  }
});

module.exports = router;
