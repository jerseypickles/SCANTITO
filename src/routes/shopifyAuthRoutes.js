// src/routes/shopifyAuthRoutes.js
const express = require('express');
const router = express.Router();
const axios = require('axios');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

// ————— Aquí añades el middleware —————
const checkEmailExists = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email requerido' });
    }

    const adminUrl = `https://${process.env.SHOPIFY_STORE_URL}/admin/api/2024-04/customers/search.json`;
    const { data } = await axios.get(adminUrl, {
      headers: {
        'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      },
      params: { query: `email:${email}` }
    });

    if (data.customers?.length > 0) {
      return res.status(409).json({
        success: false,
        errorCode: 'EMAIL_TAKEN',
        message: 'Este correo ya está registrado'
      });
    }
    next();
  } catch (err) {
    console.error('Error comprobando email existente:', err);
    next();
  }
};
// ——————————————————————————————

// Comprueba si un email ya existe en Shopify (para tu frontend)
router.get('/check-email', async (req, res) => {
  const { email } = req.query;
  if (!email) {
    return res.status(400).json({ message: 'Email requerido' });
  }
  try {
    const adminUrl = `https://${process.env.SHOPIFY_STORE_URL}/admin/api/2024-04/customers/search.json`;
    const { data } = await axios.get(adminUrl, {
      headers: {
        'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      },
      params: { query: `email:${email}` }
    });
    return res.json({ exists: Array.isArray(data.customers) && data.customers.length > 0 });
  } catch (err) {
    console.error('Error en /check-email:', err);
    return res.status(500).json({ exists: false });
  }
});

// Definir el modelo de ShopifyToken si no existe ya
let ShopifyToken;
try {
  ShopifyToken = mongoose.model('ShopifyToken');
} catch (e) {
  const shopifyTokenSchema = new mongoose.Schema({
    userId: {
      type: String,
      required: true,
      index: true
    },
    email: {
      type: String,
      required: true,
      index: true
    },
    shopifyToken: {
      type: String,
      required: true
    },
    expiresAt: {
      type: Date,
      required: true
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  });
  
  // Índice compuesto para búsquedas eficientes
  shopifyTokenSchema.index({ userId: 1, email: 1 });
  
  ShopifyToken = mongoose.model('ShopifyToken', shopifyTokenSchema);
}

// NUEVA RUTA: Registrar un nuevo cliente en Shopify
router.post('/register', checkEmailExists, async (req, res) => {
  console.log("Procesando solicitud de registro");
  const { firstName, lastName, email, password, phone, acceptsMarketing = false } = req.body;
  
  if (!firstName || !lastName || !email || !password) {
    return res.status(400).json({ 
      success: false, 
      message: 'Nombre, apellido, email y contraseña son requeridos' 
    });
  }
  
  try {
    console.log("Iniciando proceso de registro para:", email);
    // Consulta GraphQL para crear cliente
    const query = `
      mutation customerCreate($input: CustomerCreateInput!) {
        customerCreate(input: $input) {
          customer {
            id
            firstName
            lastName
            email
            phone
          }
          customerUserErrors {
            code
            field
            message
          }
        }
      }
    `;
    
    const variables = {
      input: {
        firstName,
        lastName,
        email,
        password,
        phone,
        acceptsMarketing
      }
    };
    
    console.log("Enviando solicitud de registro a Shopify Storefront API");
    const response = await axios({
      url: `https://${process.env.SHOPIFY_STORE_URL}/api/2024-04/graphql.json`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': process.env.SHOPIFY_STOREFRONT_TOKEN
      },
      data: { query, variables }
    });
    
    const result = response.data;
    console.log("Respuesta de registro:", JSON.stringify(result));
    
    if (result.data?.customerCreate?.customerUserErrors?.length > 0) {
      console.log('Errores de registro:', result.data.customerCreate.customerUserErrors);
      return res.status(400).json({
        success: false,
        message: 'Error al crear la cuenta',
        errors: result.data.customerCreate.customerUserErrors
      });
    }
    
    const customerData = result.data?.customerCreate?.customer;
    
    if (!customerData) {
      console.log("No se pudo crear la cuenta");
      return res.status(500).json({
        success: false,
        message: 'Error al crear la cuenta'
      });
    }
    
    console.log("Cuenta creada exitosamente");
    return res.status(201).json({
      success: true,
      message: 'Cuenta creada exitosamente',
      customer: customerData
    });
  } catch (error) {
    console.error('Error en registro Shopify:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al conectar con Shopify',
      error: error.message
    });
  }
});

// NUEVA RUTA: Recuperar contraseña
router.post('/recover-password', async (req, res) => {
  console.log("Procesando solicitud de recuperación de contraseña");
  const { email } = req.body;
  
  if (!email) {
    return res.status(400).json({ 
      success: false, 
      message: 'Email es requerido' 
    });
  }
  
  try {
    console.log("Iniciando proceso de recuperación para:", email);
    // Consulta GraphQL para recuperar contraseña
    const query = `
      mutation customerRecover($email: String!) {
        customerRecover(email: $email) {
          customerUserErrors {
            code
            field
            message
          }
        }
      }
    `;
    
    const variables = {
      email
    };
    
    console.log("Enviando solicitud de recuperación a Shopify Storefront API");
    const response = await axios({
      url: `https://${process.env.SHOPIFY_STORE_URL}/api/2024-04/graphql.json`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': process.env.SHOPIFY_STOREFRONT_TOKEN
      },
      data: { query, variables }
    });
    
    const result = response.data;
    console.log("Respuesta de recuperación:", JSON.stringify(result));
    
    if (result.data?.customerRecover?.customerUserErrors?.length > 0) {
      console.log('Errores de recuperación:', result.data.customerRecover.customerUserErrors);
      return res.status(400).json({
        success: false,
        message: 'Error al enviar correo de recuperación',
        errors: result.data.customerRecover.customerUserErrors
      });
    }
    
    console.log("Correo de recuperación enviado exitosamente");
    return res.json({
      success: true,
      message: 'Se ha enviado un correo electrónico con instrucciones para recuperar la contraseña'
    });
  } catch (error) {
    console.error('Error en recuperación de contraseña Shopify:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al conectar con Shopify',
      error: error.message
    });
  }
});

// Ruta para autenticar usuarios de Shopify (MANTIENE LA EXISTENTE)
router.post('/login', async (req, res) => {
  console.log("Procesando solicitud de autenticación");
  const { email, password } = req.body;
  
  if (!email || !password) {
    return res.status(400).json({ 
      success: false, 
      message: 'Email y contraseña son requeridos' 
    });
  }
  
  try {
    console.log("Iniciando proceso de autenticación para:", email);
    // Consulta GraphQL para verificar credenciales
    const query = `
      mutation customerAccessTokenCreate($input: CustomerAccessTokenCreateInput!) {
        customerAccessTokenCreate(input: $input) {
          customerAccessToken {
            accessToken
            expiresAt
          }
          customerUserErrors {
            code
            field
            message
          }
        }
      }
    `;
    
    const variables = {
      input: {
        email: email,
        password: password
      }
    };
    
    console.log("Enviando solicitud a Shopify Storefront API");
    const response = await axios({
      url: `https://${process.env.SHOPIFY_STORE_URL}/api/2024-04/graphql.json`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': process.env.SHOPIFY_STOREFRONT_TOKEN
      },
      data: { query, variables }
    });
    
    const result = response.data;
    console.log("Respuesta de autenticación:", JSON.stringify(result));
    
    if (result.data?.customerAccessTokenCreate?.customerUserErrors?.length > 0) {
      console.log('Errores de autenticación:', result.data.customerAccessTokenCreate.customerUserErrors);
      return res.status(401).json({
        success: false,
        message: 'Credenciales inválidas',
        errors: result.data.customerAccessTokenCreate.customerUserErrors
      });
    }
    
    const accessToken = result.data?.customerAccessTokenCreate?.customerAccessToken?.accessToken;
    const expiresAt = result.data?.customerAccessTokenCreate?.customerAccessToken?.expiresAt;
    
    if (!accessToken) {
      console.log("No se obtuvo token de acceso");
      return res.status(401).json({
        success: false,
        message: 'No se pudo autenticar'
      });
    }
    
    console.log("Token obtenido correctamente, obteniendo datos del cliente");
    // Obtener información del cliente - ACTUALIZADO PARA INCLUIR ÓRDENES
    const customerQuery = `
      query($customerAccessToken: String!) {
        customer(customerAccessToken: $customerAccessToken) {
          id
          firstName
          lastName
          email
          orders(first: 10) {
            edges {
              node {
                id
                orderNumber
                processedAt
                financialStatus
                fulfillmentStatus
                totalPrice {
                  amount
                  currencyCode
                }
                lineItems(first: 5) {
                  edges {
                    node {
                      title
                      quantity
                      variant {
                        price {
                          amount
                          currencyCode
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;
    
    try {
      const customerResponse = await axios({
        url: `https://${process.env.SHOPIFY_STORE_URL}/api/2024-04/graphql.json`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Storefront-Access-Token': process.env.SHOPIFY_STOREFRONT_TOKEN
        },
        data: { 
          query: customerQuery,
          variables: {
            customerAccessToken: accessToken
          }
        }
      });
      
      console.log("Respuesta de datos de cliente:", JSON.stringify(customerResponse.data));
      
      const customerData = customerResponse.data.data?.customer;
      
      if (!customerData) {
        console.log("No se pudieron obtener datos del cliente, pero continuaremos con la autenticación");
        // En lugar de fallar, podemos continuar con información básica
        const basicUserData = {
          id: "shopify-user",
          email: email,
          firstName: "",
          lastName: ""
        };
        
        // Generar JWT con información básica
        const token = jwt.sign(
          { 
            userId: basicUserData.id,
            email: basicUserData.email,
            source: 'shopify'
          },
          process.env.JWT_SECRET || 'default-secret-key-change-in-production',
          { expiresIn: '24h' }
        );
        
        return res.json({
          success: true,
          token: token,
          user: basicUserData,
          note: "Autenticación exitosa pero no se pudieron obtener datos completos del perfil"
        });
      }
      
      // Guardar el token de Shopify en la base de datos
      try {
        // Primero buscar si ya existe un token para este usuario
        let shopifyTokenDoc = await ShopifyToken.findOne({ userId: customerData.id });
        
        if (shopifyTokenDoc) {
          // Actualizar token existente
          shopifyTokenDoc.shopifyToken = accessToken;
          shopifyTokenDoc.expiresAt = new Date(expiresAt);
          await shopifyTokenDoc.save();
          console.log('Token de Shopify actualizado para:', email);
        } else {
          // Crear nuevo registro de token
          shopifyTokenDoc = new ShopifyToken({
            userId: customerData.id,
            email: email,
            shopifyToken: accessToken,
            expiresAt: new Date(expiresAt)
          });
          await shopifyTokenDoc.save();
          console.log('Token de Shopify guardado para:', email);
        }
      } catch (dbError) {
        console.error('Error guardando token en base de datos:', dbError);
        // Continuamos a pesar del error - no es crítico
      }
      
      console.log("Datos del cliente obtenidos, generando JWT");
      // Generar JWT para la sesión
      const token = jwt.sign(
        { 
          userId: customerData.id,
          email: customerData.email,
          source: 'shopify'
        },
        process.env.JWT_SECRET || 'default-secret-key-change-in-production',
        { expiresIn: '24h' }
      );
      
      // Procesar órdenes para la respuesta
      const orders = customerData.orders && customerData.orders.edges 
        ? customerData.orders.edges.map(edge => ({
            id: edge.node.id,
            orderNumber: edge.node.orderNumber,
            date: edge.node.processedAt,
            status: edge.node.fulfillmentStatus,
            financialStatus: edge.node.financialStatus,
            total: {
              amount: edge.node.totalPrice.amount,
              currency: edge.node.totalPrice.currencyCode
            },
            items: edge.node.lineItems.edges.map(item => ({
              title: item.node.title,
              quantity: item.node.quantity,
              price: item.node.variant?.price?.amount || "0"
            }))
          }))
        : [];
      
      console.log("Proceso completado exitosamente");
      return res.json({
        success: true,
        token: token,
        user: {
          id: customerData.id,
          email: customerData.email,
          firstName: customerData.firstName,
          lastName: customerData.lastName,
          orders: orders
        }
      });
    } catch (customerError) {
      console.error("Error obteniendo datos del cliente:", customerError);
      
      // Si falla la consulta del cliente, aún podemos continuar con la autenticación
      // ya que tenemos un token válido
      const basicUserData = {
        id: "shopify-user",
        email: email,
        firstName: "",
        lastName: ""
      };
      
      const token = jwt.sign(
        { 
          userId: basicUserData.id,
          email: basicUserData.email,
          source: 'shopify'
        },
        process.env.JWT_SECRET || 'default-secret-key-change-in-production',
        { expiresIn: '24h' }
      );
      
      return res.json({
        success: true,
        token: token,
        user: basicUserData,
        note: "Autenticación exitosa pero hubo un error al obtener datos del perfil"
      });
    }
  } catch (error) {
    console.error('Error en autenticación Shopify:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al conectar con Shopify',
      error: error.message
    });
  }
});

// Ruta protegida de ejemplo
router.get('/profile', (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;

  if (!token) {
    return res.status(401).json({ success: false, message: 'Token no proporcionado' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'default-secret-key-change-in-production');
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Token inválido' });
  }
}, (req, res) => {
  res.json({ 
    success: true, 
    message: 'Perfil obtenido correctamente',
    user: req.user 
  });
});

// Endpoint de órdenes actualizado para usar token almacenado
router.get('/orders', (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;

  if (!token) {
    return res.status(401).json({ success: false, message: 'Token no proporcionado' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'default-secret-key-change-in-production');
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Token inválido' });
  }
}, async (req, res) => {
  try {
    const userId = req.user.userId;
    const userEmail = req.user.email;
    
    console.log(`Buscando órdenes para usuario: ${userId} (${userEmail})`);
    
    // Buscar token en la base de datos
    const shopifyTokenDoc = await ShopifyToken.findOne({ userId });
    
    if (!shopifyTokenDoc || !shopifyTokenDoc.shopifyToken) {
      return res.status(401).json({
        success: false,
        message: 'No se encontró un token de acceso para este usuario. Por favor, inicie sesión nuevamente.'
      });
    }
    
    // Verificar si el token ha expirado
    if (new Date() > new Date(shopifyTokenDoc.expiresAt)) {
      return res.status(401).json({
        success: false,
        message: 'El token de acceso ha expirado. Por favor, inicie sesión nuevamente.'
      });
    }
    
    // Utilizar el token para obtener las órdenes actualizadas
    console.log('Obteniendo órdenes actualizadas con token almacenado');
    
    const query = `
      query($customerAccessToken: String!) {
        customer(customerAccessToken: $customerAccessToken) {
          orders(first: 20) {
            edges {
              node {
                id
                orderNumber
                processedAt
                financialStatus
                fulfillmentStatus
                totalPrice {
                  amount
                  currencyCode
                }
                lineItems(first: 10) {
                  edges {
                    node {
                      title
                      quantity
                      variant {
                        price {
                          amount
                          currencyCode
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;
    
    const response = await axios({
      url: `https://${process.env.SHOPIFY_STORE_URL}/api/2024-04/graphql.json`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': process.env.SHOPIFY_STOREFRONT_TOKEN
      },
      data: { 
        query: query,
        variables: {
          customerAccessToken: shopifyTokenDoc.shopifyToken
        }
      }
    });
    
    const customerData = response.data.data?.customer;
    
    if (!customerData || !customerData.orders) {
      return res.status(404).json({
        success: false,
        message: 'No se pudieron obtener las órdenes del cliente'
      });
    }
    
    // Procesar órdenes para la respuesta
    const orders = customerData.orders.edges.map(edge => ({
      id: edge.node.id,
      orderNumber: edge.node.orderNumber,
      date: edge.node.processedAt,
      status: edge.node.fulfillmentStatus,
      financialStatus: edge.node.financialStatus,
      total: {
        amount: edge.node.totalPrice.amount,
        currency: edge.node.totalPrice.currencyCode
      },
      items: edge.node.lineItems.edges.map(item => ({
        title: item.node.title,
        quantity: item.node.quantity,
        price: item.node.variant?.price?.amount || "0"
      }))
    }));
    
    return res.json({
      success: true,
      orders: orders
    });
  } catch (error) {
    console.error("Error al obtener órdenes:", error);
    return res.status(500).json({
      success: false,
      message: "Error al procesar la solicitud de órdenes",
      error: error.message
    });
  }
});

module.exports = router;