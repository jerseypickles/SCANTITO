// shopifyAuthController.js

const axios = require('axios');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
require('dotenv').config();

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

// Configuración de Shopify (usando variables de entorno)
const shopifyConfig = {
  shopName: process.env.SHOPIFY_STORE_URL,
  storefrontAccessToken: process.env.SHOPIFY_STOREFRONT_TOKEN
};

exports.registerShopifyCustomer = async (req, res) => {
  console.log("Procesando solicitud de registro");
  const { firstName, lastName, email, password, phone, acceptsMarketing = false } = req.body;
  
  // Registrar datos de entrada (omitiendo contraseña por seguridad)
  console.log(`Datos de registro: Email=${email}, Phone=${phone}, Nombre=${firstName} ${lastName}`);
  
  if (!firstName || !lastName || !email || !password || !phone) {
    console.log("Error: Datos incompletos en formulario de registro");
    return res.status(400).json({ 
      success: false, 
      message: 'Nombre, apellido, email, contraseña y teléfono son requeridos' 
    });
  }
  
  try {
    console.log(`Iniciando proceso de registro para: ${email}`);
    console.log(`Verificando si ya existe alguna cuenta con email=${email} o phone=${phone}`);
    
    // Verificar si el cliente ya existe antes de intentar crearlo
    const checkCustomerQuery = `
      query($email: String!) {
        customers(first: 1, query: $email) {
          edges {
            node {
              id
              email
              phone
            }
          }
        }
      }
    `;
    
    try {
      // Usa Admin API para comprobar si existe (si tienes permisos)
      // Aquí asumo que estás utilizando el Storefront API que normalmente
      // no tiene acceso para buscar clientes directamente
      
      // Si no puedes verificar antes, procede directamente a crear
      console.log("Enviando solicitud de registro a Shopify Storefront API");
      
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
      
      const response = await axios({
        url: `https://${shopifyConfig.shopName}/api/2024-04/graphql.json`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Storefront-Access-Token': shopifyConfig.storefrontAccessToken
        },
        data: { query, variables }
      });
      
      const result = response.data;
      console.log("Respuesta de registro:", JSON.stringify(result));
      
      // MEJORADO: Verificación de errores de throttling
      if (result.errors) {
        console.log("Errores generales de la API:", JSON.stringify(result.errors));
        
        // Verificar específicamente errores de límite de tasa (THROTTLED)
        const throttledError = result.errors.find(err => 
          (err.extensions && err.extensions.code === "THROTTLED") || 
          (err.message && (
            err.message.includes("Limit exceeded") || 
            err.message.includes("Creating Customer Limit") ||
            err.message.includes("rate limit")
          ))
        );
        
        if (throttledError) {
          console.log("Error de límite de tasa detectado:", throttledError.message);
          
          // Responder con un código 429 (Too Many Requests) y mensaje claro
          return res.status(429).json({
            success: false,
            message: 'Has excedido el límite de intentos de creación de cuentas. Por favor, espera unos minutos antes de intentar nuevamente.',
            errorCode: 'RATE_LIMIT',
            // Incluir tiempo recomendado de espera (en minutos)
            waitTime: 15,
            retryAfter: new Date(Date.now() + 15*60*1000).toISOString()
          });
        }
        
        // Otros errores generales
        return res.status(500).json({
          success: false,
          message: 'Error en la comunicación con Shopify',
          error: result.errors[0].message
        });
      }
      
      // Verificar errores específicos del cliente
      if (result.data?.customerCreate?.customerUserErrors?.length > 0) {
        const customerErrors = result.data.customerCreate.customerUserErrors;
        console.log("Errores de registro:", customerErrors);
        
        // Procesamos errores específicos para dar mensajes más claros
        const emailTakenError = customerErrors.find(err => 
          err.field.includes('email') && err.code === 'TAKEN'
        );
        
        if (emailTakenError) {
          console.log(`Email ${email} ya está registrado`);
          return res.status(400).json({
            success: false,
            message: 'Este correo electrónico ya está registrado. Por favor utiliza otro o inicia sesión.',
            errorCode: 'EMAIL_TAKEN'
          });
        }
        
        const phoneTakenError = customerErrors.find(err => 
          err.field.includes('phone') && err.code === 'TAKEN'
        );
        
        if (phoneTakenError) {
          console.log(`Teléfono ${phone} ya está registrado`);
          return res.status(400).json({
            success: false,
            message: 'Este número de teléfono ya está asociado a una cuenta. Por favor utiliza otro número o intenta iniciar sesión.',
            errorCode: 'PHONE_TAKEN'
          });
        }
        
        const phoneInvalidError = customerErrors.find(err => 
          err.field.includes('phone') && err.code === 'INVALID'
        );
        
        if (phoneInvalidError) {
          console.log(`Formato de teléfono inválido: ${phone}`);
          return res.status(400).json({
            success: false,
            message: 'El formato del teléfono no es válido. Asegúrate de usar el formato internacional, por ejemplo: +12345678900.',
            errorCode: 'PHONE_INVALID'
          });
        }
        
        // Cualquier otro error específico del cliente
        return res.status(400).json({
          success: false,
          message: 'Error al crear la cuenta',
          errors: customerErrors
        });
      }
      
      // Verificar si se pudo crear el cliente
      const customerData = result.data?.customerCreate?.customer;
      
      if (!customerData) {
        console.log("No se pudo crear la cuenta - respuesta incompleta");
        return res.status(500).json({
          success: false,
          message: 'Error al crear la cuenta'
        });
      }
      
      console.log(`Cuenta creada exitosamente para ${email} con ID: ${customerData.id}`);
      
      return res.status(201).json({
        success: true,
        message: 'Cuenta creada exitosamente',
        customer: customerData
      });
      
    } catch (shopifyError) {
      console.error("Error en la solicitud a Shopify:", shopifyError.message);
      
      // Intentar extraer más información de error si está disponible
      if (shopifyError.response?.data) {
        console.error("Detalles de error:", JSON.stringify(shopifyError.response.data));
      }
      
      // Manejo mejorado de errores de red o conexión
      let errorMessage = 'Error al conectar con Shopify';
      let statusCode = 500;
      let errorCode = null;
      
      // Verificar si es un error de timeout
      if (shopifyError.code === 'ECONNABORTED' || 
          (shopifyError.message && shopifyError.message.includes('timeout'))) {
        errorMessage = 'Tiempo de espera agotado al conectar con Shopify. Por favor, intenta nuevamente.';
        statusCode = 504; // Gateway Timeout
        errorCode = 'TIMEOUT';
      }
      
      // Verificar si es un error de red
      if (shopifyError.code === 'ENOTFOUND' || shopifyError.code === 'ECONNREFUSED') {
        errorMessage = 'No se pudo establecer conexión con Shopify. Verifica tu conexión a internet.';
        statusCode = 503; // Service Unavailable
        errorCode = 'CONNECTION_ERROR';
      }
      
      // Verificar si la respuesta contiene un error de límite de tasa
      if (shopifyError.response?.data?.errors) {
        const errors = shopifyError.response.data.errors;
        const throttledError = errors.find(err => 
          (err.extensions && err.extensions.code === "THROTTLED") || 
          (err.message && (
            err.message.includes("Limit exceeded") || 
            err.message.includes("Creating Customer Limit") ||
            err.message.includes("rate limit")
          ))
        );
        
        if (throttledError) {
          console.log("Error de límite de tasa detectado en respuesta de error:", throttledError.message);
          return res.status(429).json({
            success: false,
            message: 'Has excedido el límite de intentos de creación de cuentas. Por favor, espera unos minutos antes de intentar nuevamente.',
            errorCode: 'RATE_LIMIT',
            waitTime: 15,
            retryAfter: new Date(Date.now() + 15*60*1000).toISOString()
          });
        }
      }
      
      return res.status(statusCode).json({
        success: false,
        message: errorMessage,
        error: shopifyError.message,
        errorCode: errorCode
      });
    }
    
  } catch (error) {
    console.error('Error en registro Shopify:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al conectar con Shopify',
      error: error.message
    });
  }
};

// NUEVA FUNCIÓN: Recuperar contraseña
exports.recoverPassword = async (req, res) => {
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
      url: `https://${shopifyConfig.shopName}/api/2024-04/graphql.json`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': shopifyConfig.storefrontAccessToken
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
};

// RENOMBRADO: Alias para compatibilidad con rutas existentes
exports.loginCustomer = exports.authenticateShopifyUser;

// Autenticar usuario con credenciales de Shopify
exports.authenticateShopifyUser = async (req, res) => {
  const { email, password } = req.body;
  
  if (!email || !password) {
    return res.status(400).json({ 
      success: false, 
      message: 'Email y contraseña son requeridos' 
    });
  }
  
  try {
    // Consulta GraphQL para verificar credenciales
    const tokenResult = await createCustomerAccessToken(email, password);
    
    if (!tokenResult || !tokenResult.accessToken) {
      return res.status(401).json({
        success: false,
        message: 'Credenciales inválidas'
      });
    }
    
    const accessToken = tokenResult.accessToken;
    
    // Obtener información del cliente
    const customerData = await getCustomerData(accessToken);
    
    if (!customerData) {
      return res.status(404).json({
        success: false,
        message: 'No se pudo obtener información del cliente'
      });
    }
    
    // Crear token JWT para tu aplicación
    const token = generateJWT(customerData);
    
    // Guardar el token de Shopify en la base de datos
    try {
      // Buscar si ya existe un token para este usuario
      let shopifyTokenDoc = await ShopifyToken.findOne({ userId: customerData.id });
      
      if (shopifyTokenDoc) {
        // Actualizar token existente
        shopifyTokenDoc.shopifyToken = accessToken;
        shopifyTokenDoc.expiresAt = new Date(tokenResult.expiresAt);
        await shopifyTokenDoc.save();
        console.log('Token de Shopify actualizado para:', email);
      } else {
        // Crear nuevo registro de token
        shopifyTokenDoc = new ShopifyToken({
          userId: customerData.id,
          email: email,
          shopifyToken: accessToken,
          expiresAt: new Date(tokenResult.expiresAt)
        });
        await shopifyTokenDoc.save();
        console.log('Token de Shopify guardado para:', email);
      }
    } catch (dbError) {
      console.error('Error guardando token en base de datos:', dbError);
      // Continuamos a pesar del error - no es crítico
    }
    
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
          items: edge.node.lineItems?.edges?.map(item => ({
            title: item.node.title,
            quantity: item.node.quantity,
            price: item.node.variant?.price?.amount || "0"
          })) || []
        }))
      : [];
    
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
    
  } catch (error) {
    console.error('Error en autenticación Shopify:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al conectar con Shopify'
    });
  }
};

// Función para crear un token de acceso del cliente
async function createCustomerAccessToken(email, password) {
  try {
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
    
    const response = await axios({
      url: `https://${shopifyConfig.shopName}/api/2024-04/graphql.json`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': shopifyConfig.storefrontAccessToken
      },
      data: { query, variables }
    });
    
    const result = response.data;
    
    if (result.data?.customerAccessTokenCreate?.customerUserErrors?.length > 0) {
      console.log('Errores de autenticación:', result.data.customerAccessTokenCreate.customerUserErrors);
      return null;
    }
    
    return {
      accessToken: result.data?.customerAccessTokenCreate?.customerAccessToken?.accessToken,
      expiresAt: result.data?.customerAccessTokenCreate?.customerAccessToken?.expiresAt
    };
  } catch (error) {
    console.error('Error creando token de acceso:', error);
    throw error;
  }
}

// Función para obtener datos del cliente
async function getCustomerData(accessToken) {
  try {
    const query = `
      query($customerAccessToken: String!) {
        customer(customerAccessToken: $customerAccessToken) {
          id
          firstName
          lastName
          email
          phone
          defaultAddress {
            id
            address1
            city
            country
            province
            zip
          }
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
    
    const response = await axios({
      url: `https://${shopifyConfig.shopName}/api/2024-04/graphql.json`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': shopifyConfig.storefrontAccessToken
      },
      data: { 
        query: query,
        variables: {
          customerAccessToken: accessToken
        }
      }
    });
    
    return response.data.data?.customer || null;
  } catch (error) {
    console.error('Error obteniendo datos del cliente:', error);
    throw error;
  }
}

// Función para generar JWT
function generateJWT(userData) {
  const secretKey = process.env.JWT_SECRET || 'default-secret-key-change-in-production';

  // 🔧 EXTRAER solo el número de ID de Shopify del GID
  const rawId = userData.id.replace('gid://shopify/Customer/', '');

  return jwt.sign(
    { 
      userId: rawId, // ✅ Esto será "1234567890", lo que tu middleware espera
      email: userData.email,
      source: 'shopify'
    },
    secretKey,
    { expiresIn: '24h' }
  );
}


// Verificar token JWT (middleware)
exports.verifyToken = (req, res, next) => {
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
};

// Obtener órdenes del cliente
exports.getCustomerOrders = async (req, res) => {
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
      url: `https://${shopifyConfig.shopName}/api/2024-04/graphql.json`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': shopifyConfig.storefrontAccessToken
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
    console.error('Error obteniendo órdenes:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al obtener órdenes del cliente',
      error: error.message
    });
  }
};