// src/controllers/shopifyIOSController.js
const axios = require('axios');
const mongoose = require('mongoose');
require('dotenv').config();
const rewardConfig = require('../config/rewardConfig.json');


// Importar el modelo de Order para MongoDB
// Si el modelo aún no existe, necesitarás crearlo primero
const Order = mongoose.model('Order', new mongoose.Schema({
  shopify_order_id: { type: Number, required: true, unique: true },
  shopify_order_number: { type: String, required: true },
  customer: {
    email: { type: String, required: true },
    first_name: { type: String, required: true },
    last_name: { type: String, required: true },
    phone: { type: String }
  },
  shipping_address: {
    first_name: { type: String, required: true },
    last_name: { type: String, required: true },
    address1: { type: String, required: true },
    city: { type: String, required: true },
    province: { type: String, required: true },
    zip: { type: String, required: true },
    country: { type: String, required: true, default: 'US' },
    phone: { type: String }
  },
  line_items: [{
    variant_id: { type: Number, required: true },
    quantity: { type: Number, required: true, default: 1 },
    title: { type: String, required: true },
    price: { type: String, required: true },
    name: { type: String }
  }],
  shipping_lines: [{
    price: { type: String, required: true },
    title: { type: String, required: true },
    code: { type: String }
  }],
  payment: {
    stripe_payment_intent: { type: String },
    stripe_amount: { type: String },
    stripe_last4: { type: String },
    stripe_brand: { type: String },
    payment_method: { type: String, default: 'credit_card' }
  },
  order_details: {
    subtotal: { type: String, required: true },
    shipping_cost: { type: String, required: true },
    taxes: { type: String, required: true },
    total: { type: String, required: true },
    currency: { type: String, default: 'USD' },
    created_at: { type: Date, default: Date.now }
  },
  status: { 
    type: String, 
    enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
    default: 'pending'
  },
  fulfillment_status: { 
    type: String, 
    enum: ['unfulfilled', 'partially_fulfilled', 'fulfilled'],
    default: 'unfulfilled'
  },
  tracking_number: { type: String },
  tracking_company: { type: String },
  notes: { type: String }
}, { timestamps: true }));

// Crear directamente la instancia de axios para Shopify
const shopifyAPI = axios.create({
  baseURL: `https://${process.env.SHOPIFY_STORE_URL}/admin/api/2023-10`,
  headers: {
    'Content-Type': 'application/json',
    'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN,
  },
});

// Verificar estado de la API
exports.checkStatus = async (req, res) => {
  try {
    // Verificar que las variables de entorno existan
    if (!process.env.SHOPIFY_STORE_URL || !process.env.SHOPIFY_ACCESS_TOKEN) {
      return res.status(500).json({
        success: false,
        message: 'Configuración de Shopify incompleta o incorrecta'
      });
    }
    
    // Verificar conectividad con Shopify (opcional)
    try {
      await shopifyAPI.get('/shop.json');
      
      res.json({
        success: true,
        message: 'API de Shopify IOS activa y conectada a Shopify',
        shopify_store: process.env.SHOPIFY_STORE_URL,
        timestamp: new Date().toISOString()
      });
    } catch (shopifyError) {
      res.status(500).json({
        success: false,
        message: 'API activa pero no se pudo conectar con Shopify',
        error: shopifyError.message,
        shopify_store: process.env.SHOPIFY_STORE_URL
      });
    }
  } catch (error) {
    console.error('Error en verificación de estado:', error);
    res.status(500).json({
      success: false,
      error: 'Error en verificación de estado',
      message: error.message
    });
  }
};

// Crear una orden en Shopify
exports.createOrder = async (req, res) => {
  try {
    const orderData = req.body;

      // ————————————————
      // 1️⃣ Permitir rewards con precio cero
      const rewardConfig = require('../config/rewardConfig.json');

      if (orderData.line_items && orderData.line_items.length > 0) {
        orderData.line_items = orderData.line_items.filter(item => {
          const isRewardItem = String(item.variant_id) === String(rewardConfig.reward.variantId);
          
          if (item.price > 0 || isRewardItem) return true;

          console.warn('🧨 Item eliminado por precio 0 y no ser reward:', item);
          return false;
        });

        // 2️⃣ Si ya no queda ninguno, devolvemos error
        if (orderData.line_items.length === 0) {
          return res.status(400).json({
            success: false,
            error: 'Después de filtrar, no quedan productos válidos en la orden'
          });
        }
      }
      // ————————————————


    // Validar los datos mínimos necesarios
    if (!orderData.line_items || orderData.line_items.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Se requieren productos en la orden (line_items)'
      });
    }

    // NUEVO: Validar que cada line_item tenga todos los campos requeridos
      orderData.line_items = await Promise.all(orderData.line_items.map(async (item) => {
        console.log('🛠️ Procesando item inicial:', JSON.stringify(item));

        // 🧩 1. Procesar variant_id desde GID si aplica
        let variantId = item.variant_id;
        if (typeof variantId === 'string' && variantId.includes('gid://shopify/')) {
          variantId = variantId.split('/').pop();
          console.log(`🔄 ID GID detectado, convertido a: ${variantId}`);
        }
        if (!variantId && item.id) {
          const idString = String(item.id);
          if (idString.includes('gid://shopify/')) {
            variantId = idString.split('/').pop();
            console.log(`🔄 Usando item.id como variant_id: ${variantId}`);
          } else {
            variantId = idString;
            console.log(`🔄 Usando item.id numérico como variant_id: ${variantId}`);
          }
        }
        if (variantId) {
          item.variant_id = Number(variantId);
        } else {
          console.error('❌ Line item sin variant_id válido:', item);
          throw new Error('Todos los productos deben tener un ID de variante');
        }

        // 🎁 2. Detectar si este item es el reward
        const isRewardItem = String(item.variant_id) === String(rewardConfig.reward.variantId);

        // 🏷️ 3. Obtener título del producto desde Shopify si no viene en el body
        if (!item.title) {
          try {
            const variantInfo = await shopifyAPI.get(`/variants/${item.variant_id}.json`);
            const productId = variantInfo.data.variant.product_id;
            const productInfo = await shopifyAPI.get(`/products/${productId}.json`);
            item.title = productInfo.data.product.title;
            console.log(`🎯 Título obtenido de Shopify: ${item.title}`);
          } catch (err) {
            console.warn(`⚠️ No se pudo obtener título para variant ${item.variant_id}:`, err.message);
            item.title = `Producto (Variante: ${item.variant_id})`;
          }
        }

        // 💰 4. Validar precio
        if (item.price == null) {
          console.error('❌ Line item sin price:', item);
          throw new Error('Todos los productos deben tener un precio');
        }

        // 🧾 5. Asegurar name
        if (!item.name) {
          item.name = item.title;
        }

        // 🛡️ 6. Agregar propiedad especial si es reward
        if (isRewardItem) {
          item.properties = {
            ...(item.properties || {}),
            'Reward Gift': 'Yes'
          };
          console.log('🎁 Reward detectado, propiedades añadidas:', item);
        }

        console.log('✅ Procesando item final:', JSON.stringify({
          variant_id: item.variant_id,
          quantity: item.quantity,
          title: item.title,
          price: item.price
        }));

        return item;
      }));


    // Guardar información de Stripe antes de que se elimine
    const stripeInfo = {
      stripe_payment_intent: orderData.stripe_payment_intent,
      stripe_amount: orderData.stripe_amount,
      stripe_last4: orderData.stripe_last4,
      stripe_brand: orderData.stripe_brand
    };

    // Si se incluye información de pago de Stripe, añadirla a la orden
    if (orderData.stripe_payment_intent) {
      console.log('Procesando orden con información de Stripe:', orderData.stripe_payment_intent);

      // Asegurar que el financial_status sea "paid"
      orderData.financial_status = "paid";

      // Añadir la transacción
      orderData.transactions = [{
        kind: "sale",
        status: "success",
        gateway: "stripe",
        amount: orderData.stripe_amount || orderData.total_price || "0.00",
        source_name: "ios_app",
        payment_details: {
          credit_card_number: orderData.stripe_last4 || "XXXX",
          credit_card_company: orderData.stripe_brand || "Card"
        },
        receipt: {
          testcase: false,
          authorization: orderData.stripe_payment_intent
        }
      }];

      // Limpiar campos específicos de Stripe que no son requeridos por Shopify
      delete orderData.stripe_payment_intent;
      delete orderData.stripe_amount;
      delete orderData.stripe_last4;
      delete orderData.stripe_brand;
    }

    // NUEVO: Loguear los datos que se envían a Shopify para debugging
    console.log('Enviando datos a Shopify:', JSON.stringify({
      order: {
        ...orderData,
        line_items: orderData.line_items.map(item => ({
          variant_id: item.variant_id,
          quantity: item.quantity,
          title: item.title,
          price: item.price,
          name: item.name
        }))
      }
    }, null, 2));

    // Enviar orden a Shopify
    const response = await shopifyAPI.post('/orders.json', { order: orderData });
    const shopifyOrder = response.data.order;

    // Formatear los datos para el frontend
    const formattedOrder = {
      id: shopifyOrder.id,
      order_number: shopifyOrder.name,
      total_price: shopifyOrder.total_price,
      subtotal_price: shopifyOrder.subtotal_price,
      total_tax: shopifyOrder.total_tax,
      total_shipping: shopifyOrder.total_shipping_price_set?.shop_money?.amount,
      created_at: shopifyOrder.created_at,
      items: shopifyOrder.line_items.map(item => ({
        id: item.id,
        title: item.title,
        quantity: item.quantity,
        price: item.price,
        image: item.image?.src
      })),
      shipping_address: shopifyOrder.shipping_address,
      shipping_lines: shopifyOrder.shipping_lines,
      financial_status: shopifyOrder.financial_status
    };

    // NUEVO: Guardar la orden en MongoDB
    try {
      // Preparar los datos para MongoDB
      const mongoOrderData = {
        shopify_order_id: shopifyOrder.id,
        shopify_order_number: shopifyOrder.name,
        customer: {
          email: req.body.email || '',
          first_name: req.body.shipping_address?.first_name || '',
          last_name: req.body.shipping_address?.last_name || '',
          phone: req.body.shipping_address?.phone || ''
        },
        shipping_address: req.body.shipping_address ? {
          first_name: req.body.shipping_address.first_name,
          last_name: req.body.shipping_address.last_name,
          address1: req.body.shipping_address.address1,
          city: req.body.shipping_address.city,
          province: req.body.shipping_address.province,
          zip: req.body.shipping_address.zip,
          country: req.body.shipping_address.country || 'US',
          phone: req.body.shipping_address.phone
        } : {
          first_name: '',
          last_name: '',
          address1: '',
          city: '',
          province: '',
          zip: '',
          country: 'US',
          phone: ''
        },
        line_items: req.body.line_items.map(item => ({
          variant_id: item.variant_id,
          quantity: item.quantity || 1,
          title: item.title || 'Producto',
          price: item.price,
          name: item.name || item.title || 'Producto'
        })),
        shipping_lines: req.body.shipping_lines || [],
        payment: {
          stripe_payment_intent: stripeInfo.stripe_payment_intent,
          stripe_amount: stripeInfo.stripe_amount,
          stripe_last4: stripeInfo.stripe_last4,
          stripe_brand: stripeInfo.stripe_brand,
          payment_method: 'credit_card'
        },
        order_details: {
          subtotal: shopifyOrder.subtotal_price || '0.00',
          shipping_cost: (shopifyOrder.total_shipping_price_set?.shop_money?.amount || '0.00').toString(),
          taxes: shopifyOrder.total_tax || '0.00',
          total: shopifyOrder.total_price || '0.00',
          currency: 'USD',
          created_at: new Date()
        },
        status: 'pending',
        fulfillment_status: 'unfulfilled'
      };

      // Crear el documento en MongoDB
      const newOrder = new Order(mongoOrderData);
      const savedOrder = await newOrder.save();

      console.log(`Orden guardada en MongoDB con ID: ${savedOrder._id}`);

      formattedOrder.mongoId = savedOrder._id;
    } catch (mongoError) {
      console.error('Error al guardar la orden en MongoDB:', mongoError);
      console.log('Continuando con la respuesta de Shopify');
    }

    // Enviar respuesta al cliente
    res.status(201).json({
      success: true,
      order: formattedOrder
    });
  } catch (error) {
    console.error('Error creating Shopify order:', error.response?.data || error.message);
    res.status(500).json({
      success: false,
      error: 'Error al crear la orden en Shopify',
      message: error.response?.data?.errors || error.message
    });
  }
};


// Obtener detalles de una orden
exports.getOrderDetails = async (req, res) => {
  try {
    const { orderId } = req.params;
    
    // Validar ID
    if (!orderId) {
      return res.status(400).json({
        success: false,
        error: 'Se requiere ID de orden'
      });
    }
    
    // Intentar buscar primero en MongoDB
    try {
      const mongoOrder = await Order.findOne({ shopify_order_id: Number(orderId) });
      if (mongoOrder) {
        console.log(`Orden ${orderId} encontrada en MongoDB`);
      }
    } catch (mongoError) {
      console.error('Error al buscar orden en MongoDB:', mongoError);
    }
    
    // Obtener la orden de Shopify
    const response = await shopifyAPI.get(`/orders/${orderId}.json`);
    const shopifyOrder = response.data.order;
    
    // Obtener información adicional de cada línea de producto
    const enhancedLineItems = await Promise.all(
      shopifyOrder.line_items.map(async (item) => {
        let variantImage = null;
        let barcode = 'N/A';
        let sku = '';
        
        try {
          // Intentar obtener detalles de la variante
          const variantResponse = await shopifyAPI.get(`/variants/${item.variant_id}.json`);
          const variant = variantResponse.data.variant;
          
          barcode = variant.barcode || 'N/A';
          sku = variant.sku || '';
          
          // Si la variante tiene imagen, obtenerla
          if (variant.image_id) {
            const productResponse = await shopifyAPI.get(`/products/${variant.product_id}.json`);
            const product = productResponse.data.product;
            
            const variantImage = product.images.find(img => img.id === variant.image_id);
            if (variantImage) {
              return {
                ...item,
                image: variantImage.src,
                barcode: barcode,
                sku: sku,
                product_title: product.title
              };
            }
          }
          
          // Si no se encontró imagen específica de la variante, usar la imagen principal del producto
          if (variant.product_id) {
            const productResponse = await shopifyAPI.get(`/products/${variant.product_id}.json`);
            const product = productResponse.data.product;
            
            if (product.images && product.images.length > 0) {
              return {
                ...item,
                image: product.images[0].src,
                barcode: barcode,
                sku: sku,
                product_title: product.title
              };
            }
          }
        } catch (err) {
          console.error(`Error al obtener detalles de variante ${item.variant_id}:`, err.message);
        }
        
        // Si no se pudo obtener la imagen, devolver el item sin modificar
        return {
          ...item,
          barcode: barcode,
          sku: sku
        };
      })
    );
    
    // Formatear los datos para el frontend
    const orderDetails = {
      id: shopifyOrder.id,
      order_number: shopifyOrder.name,
      total_price: shopifyOrder.total_price,
      subtotal_price: shopifyOrder.subtotal_price,
      total_tax: shopifyOrder.total_tax,
      total_shipping: shopifyOrder.total_shipping_price_set?.shop_money?.amount,
      created_at: shopifyOrder.created_at,
      items: enhancedLineItems.map(item => ({
        id: item.id,
        title: item.title,
        quantity: item.quantity,
        price: item.price,
        image: item.image,
        barcode: item.barcode,
        sku: item.sku
      })),
      shipping_address: shopifyOrder.shipping_address,
      shipping_lines: shopifyOrder.shipping_lines,
      financial_status: shopifyOrder.financial_status,
      payment_method: shopifyOrder.payment_gateway_names
    };
    
    // Agregar información de tracking si existe
    if (shopifyOrder.fulfillments && shopifyOrder.fulfillments.length > 0) {
      const latestFulfillment = shopifyOrder.fulfillments[0];
      orderDetails.tracking_info = {
        tracking_company: latestFulfillment.tracking_company,
        tracking_number: latestFulfillment.tracking_number,
        tracking_url: latestFulfillment.tracking_url
      };
    }
    
    // Agregar información de transacción si existe
    if (shopifyOrder.transactions && shopifyOrder.transactions.length > 0) {
      const latestTransaction = shopifyOrder.transactions[0];
      orderDetails.payment_info = {
        gateway: latestTransaction.gateway,
        amount: latestTransaction.amount,
        status: latestTransaction.status,
        payment_id: latestTransaction.authorization || latestTransaction.id
      };
    }
    
    // Calcular fecha estimada de entrega
    if (shopifyOrder.shipping_lines && shopifyOrder.shipping_lines.length > 0) {
      const shippingMethod = shopifyOrder.shipping_lines[0];
      const today = new Date();
      // Determinar días de entrega según método (o usar valor por defecto)
      let deliveryDays = 3; // Valor por defecto
      
      if (shippingMethod.code) {
        if (shippingMethod.code.includes('express')) {
          deliveryDays = 1;
        } else if (shippingMethod.code.includes('standard')) {
          deliveryDays = 3;
        } else if (shippingMethod.code.includes('economy')) {
          deliveryDays = 5;
        }
      }
      
      const deliveryDate = new Date(today);
      deliveryDate.setDate(today.getDate() + deliveryDays);
      
      orderDetails.estimated_delivery = deliveryDate.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric'
      });
    }
    
    res.json({
      success: true,
      order: orderDetails
    });
  } catch (error) {
    console.error('Error fetching Shopify order:', error.response?.data || error.message);
    res.status(500).json({
      success: false,
      error: 'Error al obtener detalles de la orden',
      message: error.response?.data?.errors || error.message
    });
  }
};

// Obtener detalles de una variante de producto
exports.getVariantDetails = async (req, res) => {
  try {
    const { variantId } = req.params;
    
    // Validar ID de variante
    if (!variantId) {
      return res.status(400).json({
        success: false,
        error: 'Se requiere ID de variante'
      });
    }
    
    // Obtener detalles de la variante
    const variantResponse = await shopifyAPI.get(`/variants/${variantId}.json`);
    const variant = variantResponse.data.variant;
    
    let image = null;
    let productTitle = '';
    
    // Obtener imagen y título del producto
    if (variant.product_id) {
      try {
        const productResponse = await shopifyAPI.get(`/products/${variant.product_id}.json`);
        const product = productResponse.data.product;
        productTitle = product.title;
        
        // Buscar la imagen específica de la variante
        if (variant.image_id) {
          const variantImage = product.images.find(img => img.id === variant.image_id);
          if (variantImage) {
            image = variantImage.src;
          }
        }
        
        // Si no hay imagen específica, usar la imagen principal del producto
        if (!image && product.images && product.images.length > 0) {
          image = product.images[0].src;
        }
      } catch (err) {
        console.error(`Error al obtener producto ${variant.product_id}:`, err.message);
      }
    }
    
    res.json({
      success: true,
      variant: {
        id: variant.id,
        sku: variant.sku || '',
        barcode: variant.barcode || 'N/A',
        price: variant.price,
        title: variant.title,
        product_id: variant.product_id,
        product_title: productTitle,
        image: image
      }
    });
  } catch (error) {
    console.error('Error fetching variant details:', error.response?.data || error.message);
    res.status(500).json({
      success: false,
      error: 'Error al obtener detalles de la variante',
      message: error.response?.data?.errors || error.message
    });
  }
};

// Obtener las órdenes de un cliente
exports.getCustomerOrders = async (req, res) => {
  try {
    const { customerId } = req.params;
    
    // Validar ID de cliente
    if (!customerId) {
      return res.status(400).json({
        success: false,
        error: 'Se requiere ID de cliente'
      });
    }
    
    // Obtener órdenes del cliente
    const response = await shopifyAPI.get('/orders.json', {
      params: {
        customer_id: customerId,
        status: 'any',
        limit: 50
      }
    });
    
    const orders = response.data.orders;
    
    // Formatear las órdenes para el frontend
    const formattedOrders = orders.map(order => ({
      id: order.id,
      order_number: order.name,
      created_at: order.created_at,
      total_price: order.total_price,
      financial_status: order.financial_status,
      fulfillment_status: order.fulfillment_status,
      items_count: order.line_items.length
    }));
    
    res.json({
      success: true,
      orders: formattedOrders
    });
  } catch (error) {
    console.error('Error fetching customer orders:', error.response?.data || error.message);
    res.status(500).json({
      success: false,
      error: 'Error al obtener órdenes del cliente',
      message: error.response?.data?.errors || error.message
    });
  }
};

// NUEVOS ENDPOINTS PARA MONGODB

// Obtener órdenes de MongoDB
exports.getMongoOrders = async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 });
    
    res.json({
      success: true,
      count: orders.length,
      orders
    });
  } catch (error) {
    console.error('Error al obtener órdenes de MongoDB:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener órdenes',
      message: error.message
    });
  }
};

// Obtener una orden de MongoDB por ID
exports.getMongoOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    
    const order = await Order.findById(id);
    
    if (!order) {
      return res.status(404).json({
        success: false,
        error: 'Orden no encontrada en MongoDB'
      });
    }
    
    res.json({
      success: true,
      order
    });
  } catch (error) {
    console.error('Error al obtener orden de MongoDB:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener la orden',
      message: error.message
    });
  }
};

// Actualizar una orden en MongoDB
exports.updateMongoOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;
    
    // Restringir campos actualizables
    const allowedUpdates = ['status', 'fulfillment_status', 'tracking_number', 'tracking_company', 'notes'];
    const updateObject = {};
    
    Object.keys(updateData).forEach(key => {
      if (allowedUpdates.includes(key)) {
        updateObject[key] = updateData[key];
      }
    });
    
    const updatedOrder = await Order.findByIdAndUpdate(
      id, 
      updateObject,
      { new: true, runValidators: true }
    );
    
    if (!updatedOrder) {
      return res.status(404).json({
        success: false,
        error: 'Orden no encontrada en MongoDB'
      });
    }
    
    res.json({
      success: true,
      order: updatedOrder
    });
  } catch (error) {
    console.error('Error al actualizar orden en MongoDB:', error);
    res.status(500).json({
      success: false,
      error: 'Error al actualizar la orden',
      message: error.message
    });
  }
};

// Buscar órdenes en MongoDB por email del cliente
exports.findMongoOrdersByEmail = async (req, res) => {
  try {
    const { email } = req.params;
    
    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'Se requiere el email del cliente'
      });
    }
    
    const orders = await Order.find({ 'customer.email': email }).sort({ createdAt: -1 });
    
    res.json({
      success: true,
      count: orders.length,
      orders
    });
  } catch (error) {
    console.error('Error al buscar órdenes por email en MongoDB:', error);
    res.status(500).json({
      success: false,
      error: 'Error al buscar órdenes',
      message: error.message
    });
  }
};