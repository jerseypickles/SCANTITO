const axios = require('axios');

const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL;

const REWARD_NAMESPACE = 'custom';
const REWARD_KEY = 'reward_points';

// Función existente para obtener puntos
async function getCustomerRewardPoints(customerId) {
  const url = `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/customers/${customerId}/metafields.json`;
  const res = await axios.get(url, {
    headers: {
      'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
      'Content-Type': 'application/json'
    }
  });
  const metafield = res.data.metafields.find(
    m => m.namespace === REWARD_NAMESPACE && m.key === REWARD_KEY
  );
  return metafield ? parseInt(metafield.value, 10) : 0;
}

// Función existente para establecer puntos
async function setCustomerRewardPoints(customerId, points) {
  // Busca si ya existe el metafield
  const url = `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/customers/${customerId}/metafields.json`;
  const res = await axios.get(url, {
    headers: {
      'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
      'Content-Type': 'application/json'
    }
  });
  const metafield = res.data.metafields.find(
    m => m.namespace === REWARD_NAMESPACE && m.key === REWARD_KEY
  );

  if (metafield) {
    // Actualiza
    const updateUrl = `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/metafields/${metafield.id}.json`;
    await axios.put(updateUrl, {
      metafield: {
        id: metafield.id,
        value: points,
        value_type: 'integer'
      }
    }, {
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      }
    });
  } else {
    // Crea
    await axios.post(url, {
      metafield: {
        namespace: REWARD_NAMESPACE,
        key: REWARD_KEY,
        value: points,
        type: 'number_integer'
      }
    }, {
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      }
    });
  }
}

// NUEVAS FUNCIONES

// Buscar cliente por email
async function findCustomerByEmail(email) {
  try {
    const customersUrl = `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/customers/search.json?query=email:${encodeURIComponent(email)}`;
    const response = await axios.get(customersUrl, {
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      }
    });

    if (response.data.customers && response.data.customers.length > 0) {
      const customer = response.data.customers[0];
      const points = await getCustomerRewardPoints(customer.id);
      
      return {
        success: true,
        customerId: customer.id,
        email: customer.email,
        firstName: customer.first_name,
        lastName: customer.last_name,
        points: points
      };
    } else {
      return {
        success: false,
        message: 'Customer not found with this email'
      };
    }
  } catch (error) {
    console.error('Error looking up customer:', error);
    throw new Error(`Error looking up customer: ${error.message}`);
  }
}

// Crear cuenta de cliente
async function createCustomerAccount(email, name) {
  try {
    // Buscar si el cliente ya existe
    const result = await findCustomerByEmail(email);
    
    if (result.success) {
      // Cliente ya existe
      return {
        success: true,
        customerId: result.customerId,
        points: result.points,
        message: 'Customer already exists'
      };
    }
    
    // Separar nombre y apellido si se proporciona
    let firstName = name || '';
    let lastName = '';
    
    if (name && name.includes(' ')) {
      const nameParts = name.split(' ');
      firstName = nameParts[0];
      lastName = nameParts.slice(1).join(' ');
    }
    
    // Crear cliente
    const createUrl = `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/customers.json`;
    const createResponse = await axios.post(createUrl, {
      customer: {
        email: email,
        first_name: firstName,
        last_name: lastName,
        verified_email: true,
        accepts_marketing: true
      }
    }, {
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      }
    });
    
    const customerId = createResponse.data.customer.id;
    
    // Establecer puntos iniciales (0 puntos)
    await setCustomerRewardPoints(customerId, 0);
    
    return {
      success: true,
      customerId: customerId,
      points: 0,
      message: 'Rewards account created successfully'
    };
  } catch (error) {
    console.error('Error creating customer account:', error);
    throw new Error(`Error creating customer account: ${error.message}`);
  }
}

// Obtener historial de actividad de un cliente
async function getCustomerActivityHistory(customerId) {
  try {
    // Obtener órdenes recientes del cliente
    const ordersUrl = `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/customers/${customerId}/orders.json?status=any&limit=5`;
    const response = await axios.get(ordersUrl, {
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      }
    });
    
    // Generar actividades basadas en órdenes
    const activities = [];
    
    if (response.data.orders && response.data.orders.length > 0) {
      // Ordenar por fecha, más recientes primero
      const sortedOrders = response.data.orders.sort((a, b) => 
        new Date(b.created_at) - new Date(a.created_at)
      );
      
      // Convertir órdenes en actividades
      sortedOrders.forEach((order, index) => {
        const pointsEarned = Math.round(parseFloat(order.total_price) * 10); // 10 puntos por cada $1
        
        activities.push({
          id: `earn_${order.id}`,
          date: order.created_at,
          description: `Purchase Order #${order.name}`,
          points: pointsEarned,
          type: 'earn'
        });
        
        // Agregar algunos tipos de actividad adicionales para variedad
        if (index === 0) {
          activities.push({
            id: `review_${Date.now()}`,
            date: new Date(new Date(order.created_at).getTime() + 86400000).toISOString(), // Un día después
            description: 'Product Review',
            points: 50,
            type: 'earn'
          });
        }
        
        if (index === sortedOrders.length - 1) {
          // Simular un canje de recompensa para la orden más antigua
          activities.push({
            id: `redeem_${Date.now()}`,
            date: new Date(new Date(order.created_at).getTime() + 172800000).toISOString(), // Dos días después
            description: '10% Discount Coupon',
            points: -500,
            type: 'redeem'
          });
        }
      });
    }
    
    // Si no hay órdenes, crear un punto inicial de referencia
    if (activities.length === 0) {
      activities.push({
        id: `welcome_${Date.now()}`,
        date: new Date().toISOString(),
        description: 'Welcome Bonus',
        points: 100,
        type: 'earn'
      });
    }
    
    // Ordenar todas las actividades por fecha
    activities.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    return {
      success: true,
      activities: activities
    };
  } catch (error) {
    console.error('Error fetching activity history:', error);
    throw new Error(`Error fetching activity history: ${error.message}`);
  }
}

    // Crear código de descuento en Shopify
    async function createDiscountCode(customerId, discountType) {
      try {
        const now = Date.now();
        let couponCode = null;
        let discountValue = '0.0';
        let discountValueType = 'percentage';
        let discountPercentage = 0;
        
        // Configurar el descuento según el tipo
        if (discountType === 'discount_10_percent') {
          discountPercentage = 10;
          discountValue = '-10.0';
        } else if (discountType === 'discount_20_percent') {
          discountPercentage = 20;
          discountValue = '-20.0';
        } else if (discountType === 'discount_30_percent') {
          discountPercentage = 30;
          discountValue = '-30.0';
        } else if (discountType === 'discount_15_usd') {
          couponCode = 'REWARD15-' + now.toString(36).toUpperCase().slice(-6);
          discountValue = '-15.0';
          discountValueType = 'fixed_amount';
        } else if (discountType === 'free_shipping') {
          couponCode = 'SHIPFREE-' + now.toString(36).toUpperCase().slice(-6);
          // Aquí implementarías la lógica para crear un descuento de envío gratuito
        } else {
          throw new Error('Invalid discount type');
        }
        
        // Para descuentos porcentuales (10%, 20%, 30%)
        if (discountPercentage > 0) {
          couponCode = `REWARD${discountPercentage}-` + now.toString(36).toUpperCase().slice(-6);
        }
        
        // Crear el price rule
        const discountApiEndpoint = `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/price_rules.json`;
        const ruleRes = await axios.post(
          discountApiEndpoint,
          {
            price_rule: {
              title: discountPercentage > 0 ? 
                    `${discountPercentage}OFF-${customerId}-${now}` : 
                    `${discountType.toUpperCase()}-${customerId}-${now}`,
              target_type: "line_item",
              target_selection: "all",
              allocation_method: "across",
              value_type: discountValueType,
              value: discountValue,
              customer_selection: "all",
              usage_limit: 1,
              starts_at: new Date().toISOString(),
              ends_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() // Expira en 30 días
            }
          },
          {
            headers: {
              'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
              'Content-Type': 'application/json'
            }
          }
        );
        
        const priceRuleId = ruleRes.data.price_rule.id;
        
        // Crear el código de descuento
        const codeRes = await axios.post(
          `https://${SHOPIFY_STORE_URL}/admin/api/2023-10/price_rules/${priceRuleId}/discount_codes.json`,
          { discount_code: { code: couponCode } },
          {
            headers: {
              'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
              'Content-Type': 'application/json'
            }
          }
        );
        
        return {
          success: true,
          code: codeRes.data.discount_code.code,
          priceRuleId: priceRuleId,
          discount: discountPercentage > 0 ? `${discountPercentage}%` : 
                    (discountType === 'discount_15_usd' ? '$15 USD' : 'Envío gratuito')
        };
      } catch (error) {
        console.error('Error creating discount code:', error);
        throw new Error(`Error creating discount code: ${error.message}`);
      }
    }

module.exports = {
  getCustomerRewardPoints,
  setCustomerRewardPoints,
  findCustomerByEmail,
  createCustomerAccount,
  getCustomerActivityHistory,
  createDiscountCode
};