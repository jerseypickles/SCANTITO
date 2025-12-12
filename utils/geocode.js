const axios = require('axios');

async function geocodeAddress({ address, city, state, postal_code, country = 'US' }) {
  const full = [address, city, state, postal_code, country].filter(Boolean).join(', ');
  const url = 'https://maps.googleapis.com/maps/api/geocode/json';
  const { data } = await axios.get(url, { params: { address: full, key: process.env.GOOGLE_MAPS_KEY } });
  if (data.status !== 'OK' || !data.results?.length) throw new Error(`Geocoding failed: ${data.status}`);
  const { lat, lng } = data.results[0].geometry.location;
  return { lat, lng };
}

module.exports = { geocodeAddress };
