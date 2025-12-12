// controllers/subscriptionController.js
const axios = require('axios');
const Subscription = require('../models/Subscription'); // Importamos el modelo

exports.subscribe = async (req, res) => {
  try {
    // Extraer datos enviados desde el front-end
    const { customerEmail, subscriptionType, orderId } = req.body;
    
    // Validar que se hayan enviado los datos mínimos requeridos
    if (!orderId || !subscriptionType) {
      return res.status(400).json({ error: 'Faltan datos requeridos (orderId, subscriptionType).' });
    }

    // Guardar la suscripción en MongoDB
    const subscriptionRecord = new Subscription({
      customerEmail,
      subscriptionType,
      orderId
    });
    await subscriptionRecord.save();

    // Construir la URL para actualizar el pedido en Shopify (asegurarse de incluir "https://")
    const shopifyUrl = `https://${process.env.SHOPIFY_STORE_URL}/admin/api/2023-01/orders/${orderId}.json`;

    // Definir el payload para agregar el metafield de suscripción al pedido
    const metafieldPayload = {
      metafield: {
        namespace: 'suscripcion',
        key: 'tipo',
        value: subscriptionType,
        type: 'single_line_text_field'
      }
    };

    // Configurar los headers usando el access token
    const config = {
      headers: {
        'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      }
    };

    // Realizar la llamada PUT para actualizar el pedido con el nuevo metafield
    const response = await axios.put(shopifyUrl, metafieldPayload, config);

    // Devolver respuesta exitosa, incluyendo el registro de DB si se desea
    return res.status(200).json({
      message: 'Suscripción registrada y sincronizada con Shopify.',
      shopifyResponse: response.data,
      dbRecord: subscriptionRecord
    });
  } catch (error) {
    console.error('Error en la suscripción:', error.response ? error.response.data : error.message);
    return res.status(500).json({ error: error.message });
  }
};
