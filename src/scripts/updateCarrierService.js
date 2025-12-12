const axios = require('axios');
require('dotenv').config();

const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL;
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const BACKEND_URL = 'https://picker-backend-ffa2d0c892f5.herokuapp.com';
const CARRIER_SERVICE_ID = 95858655507; // ID del DHL/USPS existente

async function updateCarrierService() {
  try {
    console.log('🔄 Actualizando Carrier Service para Black Friday...');
    console.log('ID:', CARRIER_SERVICE_ID);
    console.log('Nuevo callback:', `${BACKEND_URL}/api/black-friday/carrier-service/shipping-rates`);
    
    const response = await axios.put(
      `https://${SHOPIFY_STORE_URL}/admin/api/2024-10/carrier_services/${CARRIER_SERVICE_ID}.json`,
      {
        carrier_service: {
          name: "🔥 Black Friday Shipping - Jersey Pickles",
          callback_url: `${BACKEND_URL}/api/black-friday/carrier-service/shipping-rates`,
          service_discovery: true
        }
      },
      {
        headers: {
          'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
          'Content-Type': 'application/json'
        }
      }
    );
    
    console.log('✅ Carrier Service actualizado exitosamente!');
    console.log('Nuevo nombre:', response.data.carrier_service.name);
    console.log('Nuevo callback URL:', response.data.carrier_service.callback_url);
    console.log('\n🎉 Black Friday Carrier Service está listo!');
    
  } catch (error) {
    console.error('❌ Error:', error.response?.data || error.message);
  }
}

updateCarrierService();