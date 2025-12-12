// routes/googlePlaces.js
const express = require('express');
const router = express.Router();
const axios = require('axios');

const GOOGLE_PLACES_API_KEY = process.env.GOOGLE_PLACES_API_KEY;
if (!GOOGLE_PLACES_API_KEY) {
  console.error('ERROR: falta GOOGLE_PLACES_API_KEY en .env');
}

// Autocomplete de direcciones
router.get('/autocomplete', async (req, res) => {
  const { input } = req.query;
  if (!input || input.length < 3) {
    return res.status(400).json({
      error: 'Se requiere un texto de búsqueda de al menos 3 caracteres'
    });
  }

  try {
    const { data } = await axios.get(
      'https://maps.googleapis.com/maps/api/place/autocomplete/json',
      {
        params: {
          input,
          types: 'address',
          components: 'country:us',
          key: GOOGLE_PLACES_API_KEY
        }
      }
    );
    console.log('Google Places Autocomplete Response:', data);

    // Si Google devuelve un error
    if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      console.error('Google Autocomplete Error:', data.status, data.error_message);
      return res.status(500).json({
        error: data.error_message || 'Error al obtener sugerencias de direcciones',
        status: data.status
      });
    }

    // Mapear predicciones (incluso si ZERO_RESULTS)
    const suggestions = (data.predictions || []).map(prediction => ({
      place_id:    prediction.place_id,
      description: prediction.description
    }));

    return res.json({ suggestions });
  } catch (err) {
    console.error('Error en Google Places Autocomplete:', err.message);
    return res.status(500).json({
      error: 'Error al obtener sugerencias de direcciones'
    });
  }
});

// Detalles de una dirección
router.get('/details', async (req, res) => {
  const { place_id } = req.query;
  if (!place_id) {
    return res.status(400).json({
      error: 'Se requiere un place_id válido'
    });
  }

  try {
    const { data } = await axios.get(
      'https://maps.googleapis.com/maps/api/place/details/json',
      {
        params: {
          place_id,
          fields: 'address_component',
          key: GOOGLE_PLACES_API_KEY
        }
      }
    );
    console.log('Google Places Details Response:', data);

    if (data.status !== 'OK') {
      console.error('Google Details Error:', data.status, data.error_message);
      return res.status(500).json({
        error: data.error_message || 'Error al obtener detalles de la dirección',
        status: data.status
      });
    }

    const components = data.result.address_components || [];
    const addressDetails = {
      street_number: '',
      route: '',
      city: '',
      state: '',
      state_code: '',
      postal_code: '',
      country: 'United States'
    };

    components.forEach(c => {
      if (c.types.includes('street_number')) {
        addressDetails.street_number = c.long_name;
      }
      if (c.types.includes('route')) {
        addressDetails.route = c.long_name;
      }
      if (c.types.includes('locality')) {
        addressDetails.city = c.long_name;
      }
      if (c.types.includes('administrative_area_level_1')) {
        addressDetails.state      = c.long_name;
        addressDetails.state_code = c.short_name;
      }
      if (c.types.includes('postal_code')) {
        addressDetails.postal_code = c.long_name;
      }
    });

    addressDetails.full_address = `${addressDetails.street_number} ${addressDetails.route}`.trim();

    return res.json({ addressDetails });
  } catch (err) {
    console.error('Error en Google Places Details:', err.message);
    return res.status(500).json({
      error: 'Error al obtener detalles de la dirección'
    });
  }
});

module.exports = router;
