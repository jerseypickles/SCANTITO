const express = require('express');
const router = express.Router();
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');

// Validar variables de entorno necesarias
const { WALMART_CLIENT_ID, WALMART_CLIENT_SECRET, WALMART_CHANNEL_TYPE } = process.env;
if (!WALMART_CLIENT_ID || !WALMART_CLIENT_SECRET || WALMART_CHANNEL_TYPE === undefined) {
  console.error('❌ Error: Faltan credenciales de la API de Walmart. Verifique WALMART_CLIENT_ID, WALMART_CLIENT_SECRET y WALMART_CHANNEL_TYPE.');
  // Opcional: lanzar error o terminar proceso si las credenciales son indispensables al iniciar el servidor
}

// Constantes de la API de Walmart
const WALMART_API_BASE = 'https://marketplace.walmartapis.com';
const TOKEN_ENDPOINT = '/v3/token';
const ORDERS_ENDPOINT = '/v3/orders';

/**
 * Función auxiliar para obtener un token de acceso de Walmart Marketplace usando client_credentials.
 * Usa las credenciales (Client ID y Client Secret) desde variables de entorno.
 */
async function getWalmartAccessToken() {
  // Construir el encabezado de autorización básica (Basic Auth) con client_id:client_secret en Base64
  const basicAuth = Buffer.from(`${WALMART_CLIENT_ID}:${WALMART_CLIENT_SECRET}`).toString('base64');
  
  // Encabezados para la solicitud de token
  const tokenHeaders = {
    'Authorization': `Basic ${basicAuth}`,              // Autenticación básica con Client ID y Client Secret
    'Content-Type': 'application/x-www-form-urlencoded',// Tipo de contenido para envío de formulario
    'Accept': 'application/json',                       // Esperamos respuesta JSON
    'WM_SVC.NAME': 'Walmart Marketplace',               // Nombre del servicio de Walmart (requerido)
    'WM_SVC.VERSION': '1.0.0',                          // Versión del servicio
    'WM_QOS.CORRELATION_ID': uuidv4()                   // ID de correlación único para esta petición
  };
  // Incluir WM_CONSUMER.CHANNEL.TYPE si está definido (identificador de canal)
  if (WALMART_CHANNEL_TYPE) {
    tokenHeaders['WM_CONSUMER.CHANNEL.TYPE'] = WALMART_CHANNEL_TYPE;
  }

  console.log('[Walmart API] Solicitando token de acceso...');
  // Realizar la solicitud POST para obtener el token (grant_type=client_credentials)
  const response = await axios.post(
    `${WALMART_API_BASE}${TOKEN_ENDPOINT}`,
    'grant_type=client_credentials',  // cuerpo de la solicitud en x-www-form-urlencoded
    { headers: tokenHeaders }
  );
  
  const accessToken = response.data.access_token;
  console.log('[Walmart API] Token de acceso obtenido correctamente.');
  return accessToken;
}

/**
 * Ruta GET para obtener únicamente las órdenes "no enviadas" (Estados Created/Acknowledged) desde Walmart.
 * Ejemplo: GET /walmart/orders/unshipped  (dependiendo de cómo se monte este router en la aplicación principal)
 */
router.get('/unshipped', async (req, res) => {
  try {
    // 1. Obtener token de acceso OAuth 2.0 de Walmart
    const accessToken = await getWalmartAccessToken();

    // 2. Preparar encabezados comunes para la solicitud a la API de órdenes
    const orderHeaders = {
      'WM_SEC.ACCESS_TOKEN': accessToken,        // Token de acceso (válido por ~15 minutos)
      'WM_SVC.NAME': 'Walmart Marketplace',      // Nombre del servicio
      'WM_SVC.VERSION': '1.0.0',                 // Versión del servicio
      'WM_QOS.CORRELATION_ID': uuidv4(),         // ID de correlación único para la petición de órdenes
      'Accept': 'application/json'               // Solicitar respuesta en formato JSON
    };
    // Incluir WM_CONSUMER.CHANNEL.TYPE si está configurado
    if (WALMART_CHANNEL_TYPE) {
      orderHeaders['WM_CONSUMER.CHANNEL.TYPE'] = WALMART_CHANNEL_TYPE;
    }

    console.log('[Walmart API] Obteniendo órdenes con estado "Created"...');
    // 3. Solicitar órdenes con estado "Created" (creadas, aún no enviadas ni confirmadas por el vendedor)
    const createdResponse = await axios.get(`${WALMART_API_BASE}${ORDERS_ENDPOINT}?status=Created`, { headers: orderHeaders });
    
    console.log('[Walmart API] Obteniendo órdenes con estado "Acknowledged"...');
    // 4. Solicitar órdenes con estado "Acknowledged" (ya confirmadas/acknowledged, pero no enviadas)
    const acknowledgedResponse = await axios.get(`${WALMART_API_BASE}${ORDERS_ENDPOINT}?status=Acknowledged`, { headers: orderHeaders });
    
    // 5. Extraer las listas de órdenes de cada respuesta.
    // La estructura de datos puede variar; asumimos que la respuesta tiene un array de órdenes 
    // (por ejemplo, `orders`, `elements` o dentro de `list.elements`). Ajustamos según el caso.
    let createdOrders = createdResponse.data;
    let acknowledgedOrders = acknowledgedResponse.data;
    if (createdResponse.data.list && Array.isArray(createdResponse.data.list.elements)) {
      createdOrders = createdResponse.data.list.elements;
    } else if (Array.isArray(createdResponse.data.orders)) {
      createdOrders = createdResponse.data.orders;
    }
    if (acknowledgedResponse.data.list && Array.isArray(acknowledgedResponse.data.list.elements)) {
      acknowledgedOrders = acknowledgedResponse.data.list.elements;
    } else if (Array.isArray(acknowledgedResponse.data.orders)) {
      acknowledgedOrders = acknowledgedResponse.data.orders;
    }

    // Combinar las órdenes de ambos estados en una sola lista
    const unshippedOrders = [
      ... (Array.isArray(createdOrders) ? createdOrders : []),
      ... (Array.isArray(acknowledgedOrders) ? acknowledgedOrders : [])
    ];

    console.log(`[Walmart API] Se obtuvieron ${unshippedOrders.length} órdenes no enviadas (Created/Acknowledged).`);
    // 6. Responder con la lista combinada de órdenes no enviadas
    return res.json(unshippedOrders);
  } catch (error) {
    // Manejo de errores: loguear el error y responder con código 500
    console.error('[Walmart API] Error al obtener órdenes no enviadas:', error.response ? error.response.data : error.message);
    return res.status(500).json({ error: 'Error al obtener órdenes no enviadas desde Walmart API.' });
  }
});

module.exports = router;
