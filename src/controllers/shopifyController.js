// src/controllers/shopifyController.js
const axios = require('axios');
const NodeCache = require('node-cache');
require('dotenv').config();

const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const SHOPIFY_STORE_NAME = process.env.SHOPIFY_STORE_NAME;
const SHOPIFY_API_VERSION = process.env.SHOPIFY_API_VERSION;

// Configuración de Axios para Shopify
const shopify = axios.create({
    baseURL: `https://${SHOPIFY_STORE_NAME}.myshopify.com/admin/api/${SHOPIFY_API_VERSION}`,
    headers: {
        'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json',
    },
});

// Configuración de Cache (TTL: 5 minutos)
const cache = new NodeCache({ stdTTL: 300 });

// Función para parsear el encabezado Link para paginación
const parseLinkHeader = (header) => {
    const linkHeadersArray = header.split(',').map(str => str.trim());
    const links = {};

    linkHeadersArray.forEach(linkHeader => {
        const match = linkHeader.match(/<(.*)>; rel="(.*)"/);
        if (match) {
            links[match[2]] = match[1];
        }
    });

    return links;
};

// Función para obtener todas las órdenes no cumplidas con paginación y caching
const fetchAllUnfulfilledOrders = async () => {
    const cacheKey = 'unfulfilledOrders';
    if (cache.has(cacheKey)) {
        console.log('Obteniendo órdenes desde el cache');
        return cache.get(cacheKey);
    }

    let orders = [];
    let nextPage = true;
    let linkHeader = null;
    let pageInfo = null;

    while (nextPage) {
        // Construir los parámetros condicionalmente
        const params = {
            fields: 'id,order_number,line_items,shipping_address,tracking_numbers,fulfillment_status',
            limit: 250,
            ...(pageInfo ? { page_info: pageInfo } : { fulfillment_status: 'unfulfilled' }),
        };

        console.log('Fetching orders with params:', params);

        try {
            const response = await shopify.get('/orders.json', { params });

            console.log(`Fetched ${response.data.orders.length} orders`);

            orders = orders.concat(response.data.orders);

            linkHeader = response.headers.link;
            console.log('Link Header:', linkHeader);

            if (linkHeader) {
                const links = parseLinkHeader(linkHeader);
                console.log('Parsed Links:', links);

                if (links.next) {
                    const url = new URL(links.next);
                    const newPageInfo = url.searchParams.get('page_info');
                    console.log('New page_info:', newPageInfo);

                    if (newPageInfo) {
                        pageInfo = newPageInfo;
                    } else {
                        nextPage = false;
                    }
                } else {
                    nextPage = false;
                }
            } else {
                nextPage = false;
            }
        } catch (error) {
            console.error('Error fetching orders:', error.response?.data || error.message);
            throw error;
        }
    }

    // Asegurar que tracking_numbers es siempre un arreglo
    orders = orders.map(order => ({
        ...order,
        tracking_numbers: Array.isArray(order.tracking_numbers) ? order.tracking_numbers : []
    }));

    // Almacenar en el cache
    cache.set(cacheKey, orders);
    console.log('Órdenes almacenadas en el cache');

    return orders;
};

// Función para obtener todas las productos con paginación
const fetchAllProducts = async () => {
    let products = [];
    let nextPage = true;
    let linkHeader = null;
    let pageInfo = null;

    while (nextPage) {
        const params = {
            fields: 'id,title,images,variants',
            limit: 250,
            ...(pageInfo ? { page_info: pageInfo } : {}),
        };

        console.log('Fetching products with params:', params);

        try {
            const response = await shopify.get('/products.json', { params });

            products = products.concat(response.data.products);

            linkHeader = response.headers.link;
            console.log('Link Header:', linkHeader);

            if (linkHeader) {
                const links = parseLinkHeader(linkHeader);
                console.log('Parsed Links:', links);

                if (links.next) {
                    const url = new URL(links.next);
                    const newPageInfo = url.searchParams.get('page_info');
                    console.log('New page_info:', newPageInfo);

                    if (newPageInfo) {
                        pageInfo = newPageInfo;
                    } else {
                        nextPage = false;
                    }
                } else {
                    nextPage = false;
                }
            } else {
                nextPage = false;
            }
        } catch (error) {
            console.error('Error fetching products:', error.response?.data || error.message);
            throw error;
        }
    }

    return products;
};

// Obtener Productos
exports.getProducts = async (req, res) => {
    try {
        const products = await fetchAllProducts();
        res.json(products);
    } catch (error) {
        console.error('Error obteniendo productos:', error.response?.data || error.message);
        res.status(500).json({ error: 'Error obteniendo productos' });
    }
};

// Obtener Órdenes No Cumplidas
exports.getUnfulfilledOrders = async (req, res) => {
    try {
        const orders = await fetchAllUnfulfilledOrders();
        res.json(orders);
    } catch (error) {
        console.error('Error obteniendo órdenes no cumplidas:', error.response?.data || error.message);
        res.status(500).json({ error: 'Error obteniendo órdenes no cumplidas' });
    }
};

// Confirmar Escaneo
exports.confirmScan = async (req, res) => {
    const { orderId, productId, barcode } = req.body;

    if (!orderId || !productId || !barcode) {
        return res.status(400).json({ error: 'Faltan parámetros requeridos' });
    }

    try {
        // Obtener detalles de la orden
        const orderResponse = await shopify.get(`/orders/${orderId}.json`, {
            params: {
                fields: 'id,line_items,fulfillment_status',
            },
        });
        const order = orderResponse.data.order;

        // Verificar si la orden ya está cumplida
        if (order.fulfillment_status === 'fulfilled') {
            return res.status(400).json({ error: 'La orden ya está cumplida' });
        }

        // Verificar que el producto pertenece a la orden
        const lineItem = order.line_items.find(item => item.product_id === productId);
        if (!lineItem) {
            return res.status(400).json({ error: 'Producto no encontrado en la orden' });
        }

        // Obtener variante del producto para verificar el código de barras
        const variantResponse = await shopify.get(`/variants/${lineItem.variant_id}.json`);
        const variant = variantResponse.data.variant;

        if (variant.barcode !== barcode) {
            return res.status(400).json({ error: 'Código de barras no coincide' });
        }

        // Aquí puedes agregar lógica para actualizar el estado de la orden o gestionar el cumplimiento
        // Por ejemplo, crear un fulfillment
        /*
        const fulfillmentData = {
            fulfillment: {
                location_id: tu_location_id,
                tracking_numbers: [tracking_number],
                notify_customer: true,
            },
        };

        const fulfillmentResponse = await shopify.post(`/orders/${orderId}/fulfillments.json`, fulfillmentData);
        */

        res.json({ message: 'Producto escaneado y confirmado correctamente' });
    } catch (error) {
        console.error('Error confirmando escaneo:', error.response?.data || error.message);
        res.status(500).json({ error: 'Error confirmando escaneo' });
    }
};






