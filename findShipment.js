// findShipment.js
require('dotenv').config();
const axios = require('axios');

// Función para obtener shipment desde Easyship por tracking number
async function getShipmentByTrackingNumber(trackingNumber) {
    try {
        const response = await axios.get(`https://public-api.easyship.com/2024-09/shipments/trackings`, {
            params: { tracking_number: trackingNumber, per_page: 100 },
            headers: {
                'Accept': 'application/json',
                'Authorization': `Bearer ${process.env.EASYSHIP_API_TOKEN}`
            }
        });
        const shipments = response.data.shipments;
        // Filtrar por tracking number
        const shipment = shipments.find(shipment => 
            shipment.trackings && shipment.trackings.some(tracking => tracking.tracking_number === trackingNumber)
        );
        return shipment;
    } catch (error) {
        console.error('Error al obtener shipment de Easyship:', error.response ? error.response.data : error.message);
        throw error;
    }
}

// Función para obtener detalles de orden desde Shopify por order number
async function getShopifyOrder(orderNumber) {
    try {
        const response = await axios.get(`https://${process.env.SHOPIFY_STORE_URL}/admin/api/2023-10/orders.json`, {
            params: { name: `#${orderNumber}` },
            headers: {
                'Content-Type': 'application/json',
                'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN
            }
        });
        const orders = response.data.orders;
        const order = orders.find(order => order.name === `#${orderNumber}`);
        return order;
    } catch (error) {
        console.error('Error al obtener orden de Shopify:', error.response ? error.response.data : error.message);
        throw error;
    }
}

// Función principal
(async () => {
    const trackingNumber = '1ZE1D4100335485880';
    try {
        // Obtener la shipment de Easyship
        const shipment = await getShipmentByTrackingNumber(trackingNumber);
        if (!shipment) {
            console.log('No se encontró ninguna shipment con ese número de seguimiento.');
            return;
        }

        // Obtener el número de orden de la shipment
        const orderNumber = shipment.platform_order_number;
        console.log(`Número de Orden en Shopify: ${orderNumber}`);

        // Obtener detalles de la orden de Shopify
        const order = await getShopifyOrder(orderNumber);
        if (!order) {
            console.log('No se encontró ninguna orden en Shopify con ese número de orden.');
            return;
        }

        // Mostrar productos de la orden
        console.log('Productos en la Orden:');
        order.line_items.forEach(item => {
            console.log(`- ${item.name} (Cantidad: ${item.quantity})`);
        });
    } catch (error) {
        console.error('Error en el proceso de actualización:', error.message);
    }
})();
