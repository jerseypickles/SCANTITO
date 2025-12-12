// Instala axios primero:
// npm install axios

const axios = require('axios');

// Información de tu tienda Shopify
const SHOP_NAME = '113e43-2';
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;

// URL del endpoint en tu backend Heroku
const CALLBACK_URL = 'https://picker-backend-ffa2d0c892f5.herokuapp.com/api/shopify/rates-dhl';

async function registrarCarrierService() {
  try {
    const url = `https://${SHOP_NAME}.myshopify.com/admin/api/2024-04/carrier_services.json`;
    
    const response = await axios.post(url, {
      carrier_service: {
        name: "Envío Internacional DHL/USPS (Canadá)",
        callback_url: CALLBACK_URL,
        service_discovery: true,
        format: "json",
        active: true
      }
    }, {
      headers: {
        'X-Shopify-Access-Token': ACCESS_TOKEN,
        'Content-Type': 'application/json',
      }
    });
    
    console.log('Carrier Service creado exitosamente:', response.data);
    return response.data;
  } catch (error) {
    console.error('Error al crear el Carrier Service:');
    if (error.response) {
      // La solicitud fue hecha y el servidor respondió con un código de estado
      // que cae fuera del rango de 2xx
      console.error('Datos del error:', error.response.data);
      console.error('Estado:', error.response.status);
      console.error('Cabeceras:', error.response.headers);
    } else if (error.request) {
      // La solicitud fue hecha pero no se recibió respuesta
      console.error('Sin respuesta recibida:', error.request);
    } else {
      // Algo ocurrió durante la configuración de la solicitud
      console.error('Error de configuración:', error.message);
    }
    throw error;
  }
}

registrarCarrierService()
  .then(data => {
    console.log('ID del servicio:', data.carrier_service.id);
    console.log('Guarda este ID para futuras referencias');
  })
  .catch(err => {
    console.error('La operación falló:', err.message);
  });