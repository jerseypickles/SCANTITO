// routes/shopifyRatesSimple.js
const express = require('express');
const router = express.Router();

// Tarifas fijas por tipo de producto para Canadá (en CAD)
const FIXED_SHIPPING_RATES = {
  'QUART': {
    name: 'Quart Size',
    baseRate: 37.99,        // CDN $37.99 por orden
    additionalRate: 5.99,   // CDN $5.99 por item adicional
    maxWeight: 2,           // Peso máximo en libras
    estimatedDays: '7-10'   // Días estimados de entrega
  },
  'HALF_GALLON': {
    name: 'Half Gallon Size',
    baseRate: 39.99,        // CDN $39.99 por orden
    additionalRate: 5.99,   // CDN $5.99 por item adicional
    maxWeight: 4,
    estimatedDays: '7-10'
  },
  'GALLON': {
    name: 'Gallon Size',
    baseRate: 42.99,        // CDN $42.99 por orden
    additionalRate: 7.99,   // CDN $7.99 por item adicional
    maxWeight: 8,
    estimatedDays: '7-10'
  }
};

// Países soportados - Canadá con tarifas base, otros con multiplicadores en USD
const COUNTRY_MULTIPLIERS = {
  'CA': { name: 'Canada', multiplier: 1.0, currency: 'CAD' },      // Tarifas base en CAD
  'MX': { name: 'Mexico', multiplier: 1.2, currency: 'USD' },      // 20% más caro en USD
  'GB': { name: 'United Kingdom', multiplier: 1.5, currency: 'USD' }, // 50% más caro en USD
  'AU': { name: 'Australia', multiplier: 1.8, currency: 'USD' },   // 80% más caro en USD
  'DE': { name: 'Germany', multiplier: 1.4, currency: 'USD' },     // 40% más caro en USD
  'FR': { name: 'France', multiplier: 1.4, currency: 'USD' },      // 40% más caro en USD
  'JP': { name: 'Japan', multiplier: 1.6, currency: 'USD' }        // 60% más caro en USD
};

// Función para detectar el tipo de producto
function detectProductType(productName) {
  if (!productName) return null;
  
  const name = productName.toUpperCase();
  
  if (name.includes('QUART') && !name.includes('HALF') && !name.includes('1/2')) {
    return 'QUART';
  } else if (name.includes('HALF GALLON') || name.includes('1/2 GALLON')) {
    return 'HALF_GALLON';
  } else if (name.includes('GALLON') && !name.includes('HALF') && !name.includes('1/2')) {
    return 'GALLON';
  }
  
  return null;
}

// Función para calcular la tarifa de envío
function calculateShippingRate(productCounts, countryCode) {
  const countryInfo = COUNTRY_MULTIPLIERS[countryCode];
  if (!countryInfo) {
    throw new Error(`País no soportado: ${countryCode}`);
  }

  let totalRate = 0;
  const breakdown = [];

  // Calcular por cada tipo de producto
  Object.keys(productCounts).forEach(productType => {
    const count = productCounts[productType];
    if (count > 0 && FIXED_SHIPPING_RATES[productType]) {
      const rateInfo = FIXED_SHIPPING_RATES[productType];
      
      // Primer item: tarifa base, items adicionales: tarifa adicional
      const baseRate = rateInfo.baseRate;
      const additionalRate = rateInfo.additionalRate * (count - 1);
      const subtotal = (baseRate + additionalRate) * countryInfo.multiplier;
      
      totalRate += subtotal;
      
      breakdown.push({
        productType,
        productName: rateInfo.name,
        quantity: count,
        baseRate: baseRate.toFixed(2),
        additionalRate: (additionalRate / countryInfo.multiplier).toFixed(2),
        subtotal: subtotal.toFixed(2),
        country: countryInfo.name,
        multiplier: countryInfo.multiplier
      });
    }
  });

  return {
    totalRate: Math.round(totalRate * 100), // Convertir a centavos
    breakdown,
    country: countryInfo.name,
    estimatedDays: '7-10' // Días estimados estándar
  };
}

// Endpoint principal
router.post('/', async (req, res) => {
  try {
    console.log('Simple shipping rates endpoint hit');
    console.log('Request body:', JSON.stringify(req.body, null, 2));

    const { rate } = req.body;
    if (!rate || !rate.destination) {
      return res.status(400).json({ error: 'Falta rate.destination' });
    }

    const countryCode = rate.destination.country;
    if (!COUNTRY_MULTIPLIERS[countryCode]) {
      return res.status(400).json({ 
        error: `Envíos no disponibles para ${countryCode}`,
        supportedCountries: Object.keys(COUNTRY_MULTIPLIERS)
      });
    }

    // Verificar que existan items
    if (!rate.items || !rate.items.length) {
      return res.status(400).json({ error: 'No hay productos en el carrito' });
    }

    // Contar productos por tipo
    const productCounts = {
      'QUART': 0,
      'HALF_GALLON': 0,
      'GALLON': 0
    };

    let hasUnknownProducts = false;
    const unknownProducts = [];

    // Procesar cada artículo del carrito
    rate.items.forEach(item => {
      const quantity = item.quantity || 1;
      const productType = detectProductType(item.name);
      
      if (productType) {
        productCounts[productType] += quantity;
        console.log(`Producto detectado: ${item.name} => ${productType} x${quantity}`);
      } else {
        hasUnknownProducts = true;
        unknownProducts.push({
          name: item.name,
          quantity: quantity
        });
        console.log(`Producto no reconocido: ${item.name} x${quantity}`);
      }
    });

    // Si hay productos desconocidos, devolver error informativo
    if (hasUnknownProducts) {
      return res.status(400).json({
        error: 'Productos no reconocidos en el carrito',
        unknownProducts,
        supportedProducts: Object.keys(FIXED_SHIPPING_RATES),
        message: 'Solo se pueden enviar productos Quart, Half Gallon o Gallon'
      });
    }

    // Verificar que haya al menos un producto conocido
    const totalProducts = Object.values(productCounts).reduce((sum, count) => sum + count, 0);
    if (totalProducts === 0) {
      return res.status(400).json({ error: 'No hay productos válidos para envío' });
    }

    console.log('Conteo de productos por tipo:', productCounts);

    // Obtener información del país
    const countryInfo = COUNTRY_MULTIPLIERS[countryCode];

    // Calcular tarifa de envío
    const shippingCalculation = calculateShippingRate(productCounts, countryCode);
    
    console.log('Cálculo de envío:', shippingCalculation);

    // Crear opciones de envío (puedes ofrecer diferentes velocidades)
    const shippingOptions = [
      {
        service_name: `International Shipping to ${shippingCalculation.country}`,
        service_code: `intl_standard_${countryCode.toLowerCase()}`,
        total_price: shippingCalculation.totalRate.toString(),
        description: `Standard international shipping (${shippingCalculation.estimatedDays} business days)`,
        currency: countryInfo.currency,
        min_delivery_date: new Date(Date.now() + (7 * 86400000)).toISOString(), // 7 días
        max_delivery_date: new Date(Date.now() + (10 * 86400000)).toISOString() // 10 días
      }
    ];

    // Opcional: Agregar envío express (más caro y más rápido)
    const expressRate = Math.round(shippingCalculation.totalRate * 1.5); // 50% más caro
    shippingOptions.push({
      service_name: `Express Shipping to ${shippingCalculation.country}`,
      service_code: `intl_express_${countryCode.toLowerCase()}`,
      total_price: expressRate.toString(),
      description: `Express international shipping (3-5 business days)`,
      currency: countryInfo.currency,
      min_delivery_date: new Date(Date.now() + (3 * 86400000)).toISOString(), // 3 días
      max_delivery_date: new Date(Date.now() + (5 * 86400000)).toISOString()  // 5 días
    });

    // Respuesta con información detallada para debugging
    const response = {
      rates: shippingOptions,
      debug: {
        productCounts,
        shippingCalculation,
        destination: rate.destination.country,
        totalProducts
      }
    };

    return res.json(response);

  } catch (err) {
    console.error('Error al calcular tarifas:', err);
    return res.status(500).json({ 
      error: 'Error al calcular tarifas de envío', 
      details: err.message
    });
  }
});

// Endpoint para obtener información de tarifas (opcional - para debugging)
router.get('/rates-info', (req, res) => {
  res.json({
    fixedRates: FIXED_SHIPPING_RATES,
    supportedCountries: COUNTRY_MULTIPLIERS,
    message: 'Tarifas fijas por tipo de producto'
  });
});

module.exports = router;