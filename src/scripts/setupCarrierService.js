const axios = require('axios');
require('dotenv').config();

const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL;
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const BACKEND_URL = 'https://picker-backend-ffa2d0c892f5.herokuapp.com';

async function createCarrierService() {
  try {
    console.log('🚀 Creando Carrier Service en Shopify...');
    console.log('Backend URL:', BACKEND_URL);
    
    const response = await axios.post(
      `https://${SHOPIFY_STORE_URL}/admin/api/2024-10/carrier_services.json`,
      {
        carrier_service: {
          name: "Jersey Pickles - Black Friday 2024",  // ← Nombre único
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
    
    console.log('✅ Carrier Service creado exitosamente!');
    console.log('ID:', response.data.carrier_service.id);
    console.log('Name:', response.data.carrier_service.name);
    console.log('Callback URL:', response.data.carrier_service.callback_url);
    console.log('\n🎉 Tu carrier service está listo para Black Friday!');
    
  } catch (error) {
    if (error.response?.status === 422) {
      console.log('⚠️ Error al crear:');
      console.log(JSON.stringify(error.response.data, null, 2));
    } else if (error.response?.status === 401) {
      console.log('❌ Error de autenticación. Verifica tu SHOPIFY_ACCESS_TOKEN');
    } else if (error.response?.status === 403) {
      console.log('❌ Permisos insuficientes. Tu access token necesita el scope "write_shipping"');
    } else {
      console.error('❌ Error:', error.response?.data || error.message);
    }
  }
}

createCarrierService();