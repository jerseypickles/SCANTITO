// src/controllers/orderWebhook.js
const Subscription = require('../models/Subscription'); // Asegúrate de que el modelo esté correctamente definido

// Función para manejar el webhook de "orders/create" de Shopify
exports.handleOrderCreate = async (req, res) => {
  try {
    // Shopify envía el payload completo de la orden en req.body
    const order = req.body;
    
    // Extraemos el email del cliente y el ID del pedido
    const customerEmail = order.email; // Shopify normalmente incluye el email en order.email
    const orderId = order.id;

    // Si deseas registrar la opción de suscripción, puedes extraerla de los note_attributes,
    // suponiendo que hayas enviado ese dato en el proceso de la orden.
    // Aquí se busca un atributo con el nombre "Subscription" (puedes ajustar según necesites)
    let subscriptionType = "One-Time"; // Valor por defecto
    if (order.note_attributes && Array.isArray(order.note_attributes)) {
      const subAttr = order.note_attributes.find(attr => attr.name.toLowerCase() === 'subscription');
      if (subAttr && subAttr.value) {
        subscriptionType = subAttr.value;
      }
    }
    
    // Crea y guarda el registro de suscripción en MongoDB
    const subscriptionRecord = new Subscription({
      customerEmail,
      subscriptionType,
      orderId
    });
    await subscriptionRecord.save();

    console.log('Subscription record created:', subscriptionRecord);
    // Responde a Shopify confirmando el procesamiento correcto del webhook
    res.status(200).send('Webhook processed successfully');
  } catch (error) {
    console.error('Error processing order webhook:', error);
    res.status(500).send('Webhook processing failed');
  }
};
