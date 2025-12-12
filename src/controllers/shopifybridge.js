/**
 * shopifybridge.js
 * Controller to handle communication with Shopify API
 */

const axios = require('axios');
require('dotenv').config();

// Shopify API credentials from environment variables
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL;
const SHOPIFY_ADMIN_STORE_ID = process.env.SHOPIFY_ADMIN_STORE_ID;

// Validate required environment variables
if (!SHOPIFY_ACCESS_TOKEN || !SHOPIFY_STORE_URL) {
  console.error('ERROR: Faltan variables de entorno requeridas para Shopify');
  console.error('Asegúrate de que SHOPIFY_ACCESS_TOKEN y SHOPIFY_STORE_URL estén definidos en tu archivo .env');
}

// Headers for Shopify API requests
const getShopifyHeaders = () => {
  return {
    'Content-Type': 'application/json',
    'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN
  };
};

/**
 * Get order details by order ID
 * @param {string} orderId - Shopify order ID
 */
exports.getOrderById = async (req, res) => {
    const { orderId } = req.params;
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'Se requiere ID de orden' });
    }
  
    try {
      // 1) Query GraphQL corregido para ShippingLines
      const query = `
        query getOrder($id: ID!) {
          order(id: $id) {
            id
            name
            displayFinancialStatus
            displayFulfillmentStatus
            createdAt
            processedAt
            totalTaxSet { shopMoney { amount } }
            totalPriceSet { shopMoney { amount } }
            totalShippingPriceSet { shopMoney { amount } }
            currencyCode
            
            # Información completa del cliente
            customer { 
              id 
              email 
              firstName 
              lastName 
              phone
              defaultAddress {
                phone
                firstName
                lastName
              }
            }
            
            # Dirección de envío completa
            shippingAddress { 
              firstName
              lastName
              address1 
              address2
              company
              city 
              province 
              zip 
              country
              phone
            }
            
            # Dirección de facturación completa
            billingAddress { 
              firstName
              lastName
              address1 
              address2
              company
              city 
              province 
              zip 
              country
              phone
            }
            
            # Información del envío corregida
            shippingLines(first: 1) {
              edges {
                node {
                  title
                  carrierIdentifier
                  code
                  source
                  originalPriceSet {
                    shopMoney {
                      amount
                    }
                  }
                }
              }
            }
            
            # Líneas de productos con imágenes
            lineItems(first: 50) {
              edges {
                node {
                  id
                  name
                  quantity
                  originalUnitPriceSet { shopMoney { amount } }
                  variant {
                    id
                    title
                    sku
                    barcode
                    image {
                      url
                    }
                    product {
                      featuredImage {
                        url
                      }
                    }
                  }
                }
              }
            }
            
            # Información de cumplimiento más detallada
            fulfillments {
              id
              createdAt
              status
              trackingInfo {
                number
                url
                company
              }
              deliveredAt
              estimatedDeliveryAt
            }
          }
        }
      `;
      const variables = { id: `gid://shopify/Order/${orderId}` };
  
      // 2) Ejecuta la llamada
      const graphqlResp = await axios.post(
        `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/graphql.json`,
        { query, variables },
        { headers: getShopifyHeaders() }
      );
  
      // 3) Validaciones
      if (graphqlResp.data.errors?.length) {
        return res.status(500).json({
          success: false,
          message: graphqlResp.data.errors.map(e => e.message).join(', ')
        });
      }
      const orderData = graphqlResp.data?.data?.order;
      if (!orderData) {
        return res.status(500).json({
          success: false,
          message: 'La respuesta de Shopify GraphQL no incluye la orden'
        });
      }
  
      // 4) Mapea los line items incluyendo la imagen
      const items = orderData.lineItems.edges.map(({ node }) => ({
        id:       node.id,
        title:    node.name,
        variant: {
          id:       node.variant?.id,
          title:    node.variant?.title,
          sku:      node.variant?.sku,
          barcode:  node.variant?.barcode || ''
        },
        quantity: node.quantity,
        price:    node.originalUnitPriceSet.shopMoney.amount,
        image:    node.variant?.image?.url || 
                  node.variant?.product?.featuredImage?.url || 
                  null
      }));
  
      // 5) Extraer información del método de envío si existe
      const shippingMethod = orderData.shippingLines?.edges?.length > 0 
        ? {
            title: orderData.shippingLines.edges[0].node.title,
            carrier: orderData.shippingLines.edges[0].node.carrierIdentifier,
            code: orderData.shippingLines.edges[0].node.code,
            price: orderData.shippingLines.edges[0].node.originalPriceSet?.shopMoney?.amount
          }
        : null;
  
      // 6) Formatea la respuesta final con información de contacto combinada
      const formattedOrder = {
        id:                 orderData.id,
        order_number:       orderData.name,
        status:             orderData.displayFinancialStatus,
        fulfillment_status: orderData.displayFulfillmentStatus,
        created_at:         orderData.createdAt,
        processed_at:       orderData.processedAt,
        total_tax:          orderData.totalTaxSet.shopMoney.amount,
        total_price:        orderData.totalPriceSet.shopMoney.amount,
        total_shipping:     orderData.totalShippingPriceSet.shopMoney.amount,
        currency:           orderData.currencyCode,
        
        // Combinamos toda la información de contacto
        customer: {
          id:       orderData.customer?.id,
          email:    orderData.customer?.email,
          firstName: orderData.customer?.firstName || orderData.shippingAddress?.firstName,
          lastName:  orderData.customer?.lastName || orderData.shippingAddress?.lastName,
          phone:    orderData.customer?.phone || 
                    orderData.customer?.defaultAddress?.phone || 
                    orderData.shippingAddress?.phone || 
                    orderData.billingAddress?.phone || null
        },
        
        // Información completa de envío
        shipping_address:   orderData.shippingAddress,
        billing_address:    orderData.billingAddress,
        
        // Método de envío
        shipping_method: shippingMethod,
        
        items,
        
        // Información de tracking mejorada
        tracking_info: orderData.fulfillments && orderData.fulfillments.length > 0
          ? {
              tracking_number: orderData.fulfillments[0].trackingInfo && 
                               orderData.fulfillments[0].trackingInfo.length > 0 ? 
                               orderData.fulfillments[0].trackingInfo[0]?.number : null,
              tracking_url:    orderData.fulfillments[0].trackingInfo && 
                               orderData.fulfillments[0].trackingInfo.length > 0 ? 
                               orderData.fulfillments[0].trackingInfo[0]?.url : null,
              carrier:         orderData.fulfillments[0].trackingInfo && 
                               orderData.fulfillments[0].trackingInfo.length > 0 ? 
                               orderData.fulfillments[0].trackingInfo[0]?.company : null,
              delivered_at:    orderData.fulfillments[0].deliveredAt,
              estimated_delivery: orderData.fulfillments[0].estimatedDeliveryAt
            }
          : {}
      };
  
      return res.status(200).json({ success: true, order: formattedOrder });
  
    } catch (error) {
      console.error('Error al obtener detalles de la orden (GraphQL):', error.message);
      return res.status(error.response?.status || 500).json({
        success: false,
        message: error.response?.data?.errors || 'No se pudo obtener la orden de Shopify',
        error: error.message,
        details: error.response?.data || null
      });
    }
  };

/**
 * Get orders for a specific customer
 * @param {string} customerId - Shopify customer ID
 */
exports.getCustomerOrders = async (req, res) => {
  const { customerId } = req.params;
  const { email } = req.query;
  
  if (!customerId && !email) {
    return res.status(400).json({
      success: false,
      message: 'Se requiere ID de cliente o email'
    });
  }
  
  try {
    let response;
    
    // Query by customer ID
    if (customerId) {
      response = await axios.get(
        `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/orders.json?customer_id=${customerId}`,
        {
          headers: getShopifyHeaders()
        }
      );
    } 
    // Query by email
    else if (email) {
      response = await axios.get(
        `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/orders.json?email=${email}`,
        {
          headers: getShopifyHeaders()
        }
      );
    }
    
    // Map and format order summary data 
    const orders = response.data.orders.map(order => ({
      id: order.id,
      order_number: order.order_number,
      created_at: order.created_at,
      processed_at: order.processed_at,
      status: order.financial_status,
      fulfillment_status: order.fulfillment_status,
      total_price: order.total_price,
      currency: order.currency,
      item_count: order.line_items.length,
      // Simple preview of items - limited information
      items_preview: order.line_items.slice(0, 3).map(item => ({
        title: item.title,
        quantity: item.quantity,
        variant: {
          title: item.variant_title || 'Default',
          id: item.variant_id
        }
      })),
      has_more_items: order.line_items.length > 3
    }));
    
    return res.status(200).json({
      success: true,
      orders: orders
    });
    
  } catch (error) {
    console.error('Error al obtener órdenes del cliente:', error.message);
    
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudieron obtener las órdenes del cliente',
      error: error.message,
      details: error.response?.data || null
    });
  }
};

/**
 * NUEVO: Get latest order for a user by email
 * @param {string} email - User's email address
 */
exports.getUserLatestOrder = async (req, res) => {
  const { email } = req.query;
  
  if (!email) {
    return res.status(400).json({
      success: false,
      message: 'Se requiere email del usuario'
    });
  }
  
  try {
    console.log(`Buscando la orden más reciente para el usuario: ${email}`);
    
    // Query Shopify API for orders with this email, status any to include all orders
    const response = await axios.get(
      `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/orders.json?email=${encodeURIComponent(email)}&status=any&limit=10`,
      {
        headers: getShopifyHeaders()
      }
    );
    
    const orders = response.data.orders;
    
    // If no orders found for this user
    if (!orders || orders.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No se encontraron órdenes para este usuario',
        order: null
      });
    }
    
    // Sort orders by date (most recent first)
    orders.sort((a, b) => {
      const dateA = new Date(a.processed_at || a.created_at);
      const dateB = new Date(b.processed_at || b.created_at);
      return dateB - dateA;
    });
    
    // Get the most recent order
    const latestOrder = orders[0];
    
    // Get detailed order information using the existing GraphQL function
    // But we need to adapt it for internal use
    
    // Prepare for GraphQL query
    const orderId = latestOrder.id;
    const query = `
      query getOrder($id: ID!) {
        order(id: $id) {
          id
          name
          displayFinancialStatus
          displayFulfillmentStatus
          createdAt
          processedAt
          totalTaxSet { shopMoney { amount } }
          totalPriceSet { shopMoney { amount } }
          totalShippingPriceSet { shopMoney { amount } }
          currencyCode
          
          # Información completa del cliente
          customer { 
            id 
            email 
            firstName 
            lastName 
            phone
            defaultAddress {
              phone
              firstName
              lastName
            }
          }
          
          # Dirección de envío completa
          shippingAddress { 
            firstName
            lastName
            address1 
            address2
            company
            city 
            province 
            zip 
            country
            phone
          }
          
          # Dirección de facturación completa
          billingAddress { 
            firstName
            lastName
            address1 
            address2
            company
            city 
            province 
            zip 
            country
            phone
          }
          
          # Información del envío corregida
          shippingLines(first: 1) {
            edges {
              node {
                title
                carrierIdentifier
                code
                source
                originalPriceSet {
                  shopMoney {
                    amount
                  }
                }
              }
            }
          }
          
          # Líneas de productos con imágenes
          lineItems(first: 50) {
            edges {
              node {
                id
                name
                quantity
                originalUnitPriceSet { shopMoney { amount } }
                variant {
                  id
                  title
                  sku
                  barcode
                  image {
                    url
                  }
                  product {
                    featuredImage {
                      url
                    }
                  }
                }
              }
            }
          }
          
          # Información de cumplimiento más detallada
          fulfillments {
            id
            createdAt
            status
            trackingInfo {
              number
              url
              company
            }
            deliveredAt
            estimatedDeliveryAt
          }
        }
      }
    `;
    const variables = { id: `gid://shopify/Order/${orderId}` };

    // Execute GraphQL query
    const graphqlResp = await axios.post(
      `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/graphql.json`,
      { query, variables },
      { headers: getShopifyHeaders() }
    );
    
    // Validate response
    if (graphqlResp.data.errors?.length) {
      // If GraphQL error, fall back to basic order info
      console.error('Error en GraphQL, usando información básica de la orden:', 
        graphqlResp.data.errors.map(e => e.message).join(', '));
      
      // Format basic order data
      const basicOrder = {
        id: latestOrder.id,
        order_number: latestOrder.order_number,
        created_at: latestOrder.created_at,
        processed_at: latestOrder.processed_at,
        status: latestOrder.financial_status,
        fulfillment_status: latestOrder.fulfillment_status,
        total_price: latestOrder.total_price,
        currency: latestOrder.currency,
        
        // Customer info
        customer: {
          email: email,
          firstName: latestOrder.shipping_address?.first_name || '',
          lastName: latestOrder.shipping_address?.last_name || '',
          phone: latestOrder.shipping_address?.phone || null
        },
        
        // Basic items info
        items: latestOrder.line_items.map(item => ({
          id: item.id,
          title: item.title,
          variant: {
            id: item.variant_id,
            title: item.variant_title || 'Default'
          },
          quantity: item.quantity,
          price: item.price
        }))
      };
      
      return res.status(200).json({
        success: true,
        order: basicOrder
      });
    }
    
    const orderData = graphqlResp.data?.data?.order;
    if (!orderData) {
      // If no order data, fall back to basic order info (same as above)
      console.error('La respuesta de GraphQL no incluye la orden, usando información básica');
      
      // Format basic order data (same as above)
      const basicOrder = {
        id: latestOrder.id,
        order_number: latestOrder.order_number,
        created_at: latestOrder.created_at,
        processed_at: latestOrder.processed_at,
        status: latestOrder.financial_status,
        fulfillment_status: latestOrder.fulfillment_status,
        total_price: latestOrder.total_price,
        currency: latestOrder.currency,
        
        // Customer info
        customer: {
          email: email,
          firstName: latestOrder.shipping_address?.first_name || '',
          lastName: latestOrder.shipping_address?.last_name || '',
          phone: latestOrder.shipping_address?.phone || null
        },
        
        // Basic items info
        items: latestOrder.line_items.map(item => ({
          id: item.id,
          title: item.title,
          variant: {
            id: item.variant_id,
            title: item.variant_title || 'Default'
          },
          quantity: item.quantity,
          price: item.price
        }))
      };
      
      return res.status(200).json({
        success: true,
        order: basicOrder
      });
    }
    
    // Format complete order data if GraphQL succeeds
    // The code below is similar to getOrderById but adapted for this function
    
    // 1) Map line items
    const items = orderData.lineItems.edges.map(({ node }) => ({
      id:       node.id,
      title:    node.name,
      variant: {
        id:       node.variant?.id,
        title:    node.variant?.title,
        sku:      node.variant?.sku,
        barcode:  node.variant?.barcode || ''
      },
      quantity: node.quantity,
      price:    node.originalUnitPriceSet.shopMoney.amount,
      image:    node.variant?.image?.url || 
                node.variant?.product?.featuredImage?.url || 
                null
    }));

    // 2) Extract shipping method info
    const shippingMethod = orderData.shippingLines?.edges?.length > 0 
      ? {
          title: orderData.shippingLines.edges[0].node.title,
          carrier: orderData.shippingLines.edges[0].node.carrierIdentifier,
          code: orderData.shippingLines.edges[0].node.code,
          price: orderData.shippingLines.edges[0].node.originalPriceSet?.shopMoney?.amount
        }
      : null;

    // 3) Format final response
    const formattedOrder = {
      id:                 orderData.id,
      order_number:       orderData.name,
      status:             orderData.displayFinancialStatus,
      fulfillment_status: orderData.displayFulfillmentStatus,
      created_at:         orderData.createdAt,
      processed_at:       orderData.processedAt,
      total_tax:          orderData.totalTaxSet.shopMoney.amount,
      total_price:        orderData.totalPriceSet.shopMoney.amount,
      total_shipping:     orderData.totalShippingPriceSet.shopMoney.amount,
      currency:           orderData.currencyCode,
      
      // Combinamos toda la información de contacto
      customer: {
        id:       orderData.customer?.id,
        email:    orderData.customer?.email,
        firstName: orderData.customer?.firstName || orderData.shippingAddress?.firstName,
        lastName:  orderData.customer?.lastName || orderData.shippingAddress?.lastName,
        phone:    orderData.customer?.phone || 
                  orderData.customer?.defaultAddress?.phone || 
                  orderData.shippingAddress?.phone || 
                  orderData.billingAddress?.phone || null
      },
      
      // Información completa de envío
      shipping_address:   orderData.shippingAddress,
      billing_address:    orderData.billingAddress,
      
      // Método de envío
      shipping_method: shippingMethod,
      
      items,
      
      // Información de tracking mejorada
      tracking_info: orderData.fulfillments && orderData.fulfillments.length > 0
        ? {
            tracking_number: orderData.fulfillments[0].trackingInfo && 
                             orderData.fulfillments[0].trackingInfo.length > 0 ? 
                             orderData.fulfillments[0].trackingInfo[0]?.number : null,
            tracking_url:    orderData.fulfillments[0].trackingInfo && 
                             orderData.fulfillments[0].trackingInfo.length > 0 ? 
                             orderData.fulfillments[0].trackingInfo[0]?.url : null,
            carrier:         orderData.fulfillments[0].trackingInfo && 
                             orderData.fulfillments[0].trackingInfo.length > 0 ? 
                             orderData.fulfillments[0].trackingInfo[0]?.company : null,
            delivered_at:    orderData.fulfillments[0].deliveredAt,
            estimated_delivery: orderData.fulfillments[0].estimatedDeliveryAt
          }
        : {}
    };
    
    return res.status(200).json({
      success: true,
      order: formattedOrder
    });
    
  } catch (error) {
    console.error('Error al obtener la orden más reciente del usuario:', error.message);
    
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudo obtener la orden del usuario',
      error: error.message,
      details: error.response?.data || null
    });
  }
};



/**
 * Utility function to calculate estimated delivery date
 * This is just an example - customize based on your business logic
 */
function calculateEstimatedDelivery(order) {
  // If order is already delivered, return null or actual delivery date
  if (order.fulfillment_status === 'fulfilled') {
    // If there's a delivery date in the fulfillment, use that
    if (order.fulfillments && order.fulfillments.length > 0 && order.fulfillments[0].created_at) {
      return order.fulfillments[0].created_at;
    }
    return null;
  }
  
  // If order is shipped but not delivered
  if (order.fulfillments && order.fulfillments.length > 0) {
    // Get shipment date
    const shipmentDate = new Date(order.fulfillments[0].created_at);
    // Add 5 days for delivery (adjust as needed for your shipping times)
    shipmentDate.setDate(shipmentDate.getDate() + 5);
    return shipmentDate.toISOString().split('T')[0]; // Format as YYYY-MM-DD
  }
  
  // If order is not yet shipped
  if (order.created_at) {
    // Get order creation date
    const orderDate = new Date(order.created_at);
    // Add 7 days for processing + shipping (adjust as needed)
    orderDate.setDate(orderDate.getDate() + 7);
    return orderDate.toISOString().split('T')[0]; // Format as YYYY-MM-DD
  }
  
  return null;
}

/**
 * Get all orders with pagination support
 */
exports.getAllOrders = async (req, res) => {
    // Sólo usamos limit, status y since_id
    const { limit = 50, status, since_id } = req.query;
  
    try {
      // Armo query para traer sólo N órdenes, ordenadas por fecha descendente
      let queryParams = `limit=${limit}&order=created_at%20desc`;
      if (since_id) queryParams += `&since_id=${since_id}`;
      if (status)   queryParams += `&status=${status}`;
  
      // Request to Shopify API
      const response = await axios.get(
        `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/orders.json?${queryParams}`,
        { headers: getShopifyHeaders() }
      );
  
      // Formateo las órdenes para la respuesta
      const orders = response.data.orders.map(order => ({
        id: order.id,
        order_number: order.order_number,
        created_at: order.created_at,
        processed_at: order.processed_at,
        status: order.financial_status,
        fulfillment_status: order.fulfillment_status,
        total_price: order.total_price,
        currency: order.currency,
        customer: order.customer
          ? {
              id: order.customer.id,
              email: order.customer.email,
              name: `${order.customer.first_name || ''} ${order.customer.last_name || ''}`.trim()
            }
          : null,
        items_count: order.line_items.length,
        items_preview: order.line_items.slice(0, 3).map(item => ({
          title: item.title,
          variant: {
            title: item.variant_title || 'Default',
            id: item.variant_id
          }
        }))
      }));
  
      return res.status(200).json({
        success: true,
        orders,
        pagination: {
          limit: parseInt(limit),
          total: response.headers['x-shopify-shop-api-call-limit']
            ? parseInt(response.headers['x-shopify-shop-api-call-limit'].split('/')[1])
            : null
        }
      });
  
    } catch (error) {
      console.error('Error al obtener todas las órdenes:', error.message);
      return res.status(error.response?.status || 500).json({
        success: false,
        message: error.response?.data?.errors || 'No se pudieron obtener las órdenes de Shopify',
        error: error.message,
        details: error.response?.data || null
      });
    }
  };
  
/**
 * Search orders by various criteria
 */
exports.searchOrders = async (req, res) => {
  const { query, fields } = req.query;
  
  if (!query) {
    return res.status(400).json({
      success: false,
      message: 'Se requiere una consulta de búsqueda'
    });
  }
  
  try {
    // Build request URL with search parameters
    let requestUrl = `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/orders/search.json?query=${encodeURIComponent(query)}`;
    
    if (fields) {
      requestUrl += `&fields=${fields}`;
    }
    
    // Make request to Shopify API
    const response = await axios.get(requestUrl, {
      headers: getShopifyHeaders()
    });
    
    // Format search results
    const orders = response.data.orders.map(order => ({
      id: order.id,
      order_number: order.order_number,
      created_at: order.created_at,
      processed_at: order.processed_at,
      status: order.financial_status,
      fulfillment_status: order.fulfillment_status,
      total_price: order.total_price,
      currency: order.currency,
      customer: order.customer ? {
        id: order.customer.id,
        email: order.customer.email,
        name: `${order.customer.first_name || ''} ${order.customer.last_name || ''}`.trim()
      } : null,
      items_count: order.line_items ? order.line_items.length : 0,
      items_preview: order.line_items ? order.line_items.slice(0, 3).map(item => ({
        title: item.title,
        variant: {
          title: item.variant_title || 'Default',
          id: item.variant_id
        }
      })) : []
    }));
    
    return res.status(200).json({
      success: true,
      orders: orders,
      count: orders.length
    });
    
  } catch (error) {
    console.error('Error al buscar órdenes:', error.message);
    
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudieron buscar órdenes en Shopify',
      error: error.message,
      details: error.response?.data || null
    });
  }
};

/**
 * Verify Shopify webhook for order updates
 */
exports.handleShopifyWebhook = async (req, res) => {
  // Get hmac header to verify webhook
  const hmac = req.headers['x-shopify-hmac-sha256'];
  
  // Verify webhook signature here
  // This is important for security - implement proper verification
  
  try {
    // Process webhook data
    const webhookData = req.body;
    
    // Handle different webhook topics
    switch (req.headers['x-shopify-topic']) {
      case 'orders/create':
        // Handle new order
        console.log('Nueva orden creada:', webhookData.id);
        break;
        
      case 'orders/updated':
        // Handle order update
        console.log('Orden actualizada:', webhookData.id);
        break;
        
      case 'orders/fulfilled':
        // Handle order fulfillment
        console.log('Orden completada:', webhookData.id);
        break;
        
      default:
        console.log('Tema de webhook no manejado:', req.headers['x-shopify-topic']);
    }
    
    // Always return 200 to acknowledge receipt
    return res.status(200).send('Webhook recibido');
    
  } catch (error) {
    console.error('Error al procesar webhook:', error);
    return res.status(500).json({ 
      success: false,
      error: 'Error al procesar el webhook',
      details: error.message 
    });
  }
};

/**
 * Get a specific product by ID
 * @param {string} productId - Shopify product ID
 */
exports.getProductById = async (req, res) => {
  const { productId } = req.params;
  
  if (!productId) {
    return res.status(400).json({
      success: false,
      message: 'Se requiere ID de producto'
    });
  }
  
  try {
    // Request to Shopify API
    const response = await axios.get(
      `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/products/${productId}.json`,
      {
        headers: getShopifyHeaders()
      }
    );
    
    const productData = response.data.product;
    
    // Format product data
    const formattedProduct = {
      id: productData.id,
      title: productData.title,
      handle: productData.handle,
      description: productData.body_html,
      vendor: productData.vendor,
      product_type: productData.product_type,
      created_at: productData.created_at,
      updated_at: productData.updated_at,
      published_at: productData.published_at,
      tags: productData.tags ? productData.tags.split(',').map(tag => tag.trim()) : [],
      variants: productData.variants.map(variant => ({
        id: variant.id,
        title: variant.title,
        price: variant.price,
        sku: variant.sku,
        position: variant.position,
        inventory_quantity: variant.inventory_quantity,
        requires_shipping: variant.requires_shipping,
        barcode: variant.barcode || variant.sku || ''
      })),
      options: productData.options.map(option => ({
        id: option.id,
        name: option.name,
        position: option.position,
        values: option.values
      })),
      images: productData.images.map(image => ({
        id: image.id,
        src: image.src,
        position: image.position,
        alt: image.alt || '',
        variant_ids: image.variant_ids
      })),
      image: productData.image ? {
        id: productData.image.id,
        src: productData.image.src,
        alt: productData.image.alt || ''
      } : null
    };
    
    return res.status(200).json({
      success: true,
      product: formattedProduct
    });
    
  } catch (error) {
    console.error('Error al obtener detalles del producto:', error.message);
    
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudo obtener el producto de Shopify',
      error: error.message,
      details: error.response?.data || null
    });
  }
};

/**
 * Get store information
 */
exports.getStoreInfo = async (req, res) => {
  try {
    // Request to Shopify API
    const response = await axios.get(
      `https://${SHOPIFY_STORE_URL}/admin/api/2024-04/shop.json`,
      {
        headers: getShopifyHeaders()
      }
    );
    
    const shopData = response.data.shop;
    
    // Format shop data (removing sensitive information)
    const formattedShop = {
      id: shopData.id,
      name: shopData.name,
      email: shopData.email,
      domain: shopData.domain,
      primary_locale: shopData.primary_locale,
      address1: shopData.address1,
      address2: shopData.address2,
      city: shopData.city,
      province: shopData.province,
      country: shopData.country,
      zip: shopData.zip,
      phone: shopData.phone,
      created_at: shopData.created_at,
      shop_owner: shopData.shop_owner,
      money_format: shopData.money_format,
      timezone: shopData.timezone,
      currency: shopData.currency
    };
    
    return res.status(200).json({
      success: true,
      shop: formattedShop
    });
    
  } catch (error) {
    console.error('Error al obtener información de la tienda:', error.message);
    
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudo obtener información de la tienda',
      error: error.message,
      details: error.response?.data || null
    });
  }
};

module.exports = exports;