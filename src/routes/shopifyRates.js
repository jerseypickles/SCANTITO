// routes/shopifyRates.js
const express = require('express');
const router = express.Router();
const EasyPost = require('@easypost/api');

// Inicializar EasyPost con la variable de entorno (API Key Live en producción)
const easypostApiKey = process.env.EASYPOST_API_KEY;
const easypostClient = new EasyPost(easypostApiKey);

/**
 * Origen (From Address):
 * 314 Queen Anne Rd, Teaneck, NJ 07666, USA
 * con phone y email
 */
const fromAddress = {
  street1: '314 Queen Anne Rd',
  city: 'Teaneck',
  state: 'NJ',
  zip: '07666',
  country: 'US',
  phone: '201 809-9372',
  email: 'info@jerseypickles.com'
};

/**
 * Definición de las cajas disponibles
 * Todas son cajas cúbicas (misma medida para largo, ancho y alto)
 * Dimensiones en pulgadas, maxWeight en onzas
 */
const availableBoxes = [
  { 
    id: 'box_7x7x7', 
    name: 'Box 7×7×7', 
    length: 7, 
    width: 7, 
    height: 7, 
    maxWeight: 112, // 7 libras aproximadamente
    volume: 343 // 7×7×7
  },
  { 
    id: 'box_8x8x8', 
    name: 'Box 8×8×8', 
    length: 8, 
    width: 8, 
    height: 8, 
    maxWeight: 144, // 9 libras aproximadamente
    volume: 512 // 8×8×8
  },
  { 
    id: 'box_9x9x9', 
    name: 'Box 9×9×9', 
    length: 9, 
    width: 9, 
    height: 9, 
    maxWeight: 192, // 12 libras aproximadamente
    volume: 729 // 9×9×9
  },
  { 
    id: 'box_10x10x10', 
    name: 'Box 10×10×10', 
    length: 10, 
    width: 10, 
    height: 10, 
    maxWeight: 240, // 15 libras aproximadamente
    volume: 1000 // 10×10×10
  },
  { 
    id: 'box_12x12x12', 
    name: 'Box 12×12×12', 
    length: 12, 
    width: 12, 
    height: 12, 
    maxWeight: 320, // 20 libras aproximadamente
    volume: 1728 // 12×12×12
  }
];

/**
 * Definición de productos específicos con sus pesos estándar
 * Pesos en onzas
 */
const productWeights = {
  quart: 32,     // 2 libras (32 oz)
  halfGallon: 64, // 4 libras (64 oz)
  gallon: 128    // 8 libras (128 oz)
};

/**
 * Endpoint para cotizar tarifas con Shopify:
 * POST /api/shopify/rates
 */
router.post('/rates', async (req, res) => {
  try {
    console.log('Recibida solicitud de tarifas:', JSON.stringify(req.body, null, 2));
    
    const { rate } = req.body;
    if (!rate || !rate.destination) {
      return res.status(400).json({
        error: 'Faltan campos necesarios en la solicitud de Shopify (rate.destination)'
      });
    }
    
    // 1. Dirección destino
    const destination = rate.destination;
    const toAddress = {
      city: destination.city,
      state: destination.province,
      zip: destination.postal_code,
      country: destination.country
    };
    
    // 2. Analizar productos y calcular peso total
    let totalWeight = 0;
    let totalItems = 0;
    let productCounts = {
      quart: 0,
      halfGallon: 0,
      gallon: 0,
      other: 0
    };
    
    // Variables para análisis de Build Your Box
    let totalBuildYourBoxItems = 0;
    let totalBuildYourBoxWeight = 0;
    
    console.log("Iniciando detección de productos y cálculo de peso...");
    console.log(`DATOS COMPLETOS DE ITEMS:`, JSON.stringify(rate.items, null, 2));
    
    // Detectar tipos de productos y Build Your Box
    if (Array.isArray(rate.items)) {
      rate.items.forEach((item) => {
        const quantity = item.quantity || 1;
        
        // Usar name si está disponible, si no usar title
        const title = ((item.title || item.name) || '').toLowerCase();
        
        // NUEVO: Detectar si es Build Your Box
        const isBuildYourBox = title.includes('build your box') || 
                               item.productId?.includes('9777050190099') || 
                               (item.isBox === true && item.boxContents && Array.isArray(item.boxContents));
        
        if (isBuildYourBox) {
          console.log(`Detectado Build Your Box: ${title}, boxSize: ${item.boxSize}, boxCapacity: ${item.boxCapacity}, isBox: ${item.isBox}, price: ${item.price}`);
          
          // NUEVO: Añadir más información de diagnóstico para Build Your Box
          if (item.boxContents && Array.isArray(item.boxContents)) {
            console.log(`Contenido de la caja: ${item.boxContents.length} ítems`);
          }
          
          // Calcular el peso basado en boxSize y boxCapacity
          const boxSize = (item.boxSize || '').toLowerCase();
          let boxCapacity = parseInt(item.boxCapacity || 0);
          
          // NUEVO: Si boxCapacity no está definido, intentar inferirlo del precio
          if (boxCapacity <= 0) {
            const price = parseFloat(item.price || "0");
            
            // Determinar boxSize (por defecto QUART si no se especifica)
            const inferredBoxSize = boxSize || 'quart';
            
            if (inferredBoxSize.includes('quart')) {
              // QUART - Mapeo de precios a capacidades
              if (price >= 110) { // Margen para ajustes de precio
                boxCapacity = 12; // 12 ITEMS ($115)
              } else if (price >= 85) {
                boxCapacity = 8;  // 8 ITEMS ($91)
              } else if (price >= 70) {
                boxCapacity = 6;  // 6 ITEMS ($75)
              } else {
                boxCapacity = 4;  // 4 ITEMS ($55) - valor por defecto para QUART
              }
            } else if (inferredBoxSize.includes('1/2') || inferredBoxSize.includes('half')) {
              // HALF GALLON - Mapeo de precios a capacidades
              if (price >= 90) {
                boxCapacity = 6;  // 6 ITEMS ($93)
              } else if (price >= 70) {
                boxCapacity = 4;  // 4 ITEMS ($72)
              } else {
                boxCapacity = 2;  // 2 ITEMS ($41) - valor por defecto para HALF GALLON
              }
            } else {
              // Si no podemos determinar el tipo, asumimos QUART con 4 items
              boxCapacity = 4;
            }
            
            console.log(`Inferido boxCapacity=${boxCapacity} basado en precio=${price} y tipo=${inferredBoxSize}`);
          }
          
          // Usar la capacidad calculada o inferida
          const effectiveCapacity = boxCapacity > 0 ? boxCapacity : 4; // Cambiado de 6 a 4 como valor por defecto
          totalBuildYourBoxItems += effectiveCapacity;
          
          if (boxSize === 'quart') {
            // Cada ítem QUART pesa 2 libras (32 oz)
            boxWeight = effectiveCapacity * productWeights.quart;
            productCounts.quart += effectiveCapacity; // Contar cada ítem dentro de la caja
            console.log(`Build Your Box QUART con ${effectiveCapacity} ítems: ${boxWeight}oz (${boxWeight/16} lb)`);
          } else if (boxSize.includes('1/2') || boxSize.includes('half')) {
            // Cada ítem 1/2 GALLON pesa 4 libras (64 oz)
            boxWeight = effectiveCapacity * productWeights.halfGallon;
            productCounts.halfGallon += effectiveCapacity; // Contar cada ítem dentro de la caja
            console.log(`Build Your Box 1/2 GALLON con ${effectiveCapacity} ítems: ${boxWeight}oz (${boxWeight/16} lb)`);
          } else {
            // Si no se reconoce el tamaño, usar peso por defecto de QUART (caso más común)
            boxWeight = effectiveCapacity * productWeights.quart;
            productCounts.quart += effectiveCapacity;
            console.log(`Build Your Box con tamaño no reconocido (${boxSize}). Usando peso de QUART por defecto para ${effectiveCapacity} ítems: ${boxWeight}oz`);
          }
          
          // Añadir el peso de la caja al total
          totalWeight += boxWeight;
          totalBuildYourBoxWeight += boxWeight;
          totalItems += effectiveCapacity; // Cada ítem dentro de la caja cuenta como un ítem
          
          // Continuar con el siguiente ítem del carrito
          return;
        }
        
        // Si no es Build Your Box, continuar con la detección normal
        // MODIFICADO: Mejorado para detectar por título, size o variante
        // Primero intentar identificar por propiedad size o variant_title
        const size = (item.size || '').toLowerCase();
        const variant_title = (item.variant_title || '').toLowerCase();
        
        let productType = 'other'; // Valor predeterminado
        
        // Detección por size (si está disponible)
        if (size) {
          if (size.includes('quart') || size === 'quart' || size === 'QUART') {
            productType = 'quart';
            productCounts.quart += quantity;
            console.log(`Detectado producto tipo QUART por size: ${item.title}, size: ${size}, cantidad: ${quantity}`);
          } else if (size.includes('1/2 gallon') || size === '1/2 gallon' || size === '1/2 GALLON') {
            productType = 'halfGallon';
            productCounts.halfGallon += quantity;
            console.log(`Detectado producto tipo 1/2 GALLON por size: ${item.title}, size: ${size}, cantidad: ${quantity}`);
          } else if (size.includes('gallon') || size === 'gallon' || size === 'GALLON') {
            productType = 'gallon';
            productCounts.gallon += quantity;
            console.log(`Detectado producto tipo GALLON por size: ${item.title}, size: ${size}, cantidad: ${quantity}`);
          }
        }
        // Detección por variant_title (si está disponible y no se ha identificado por size)
        else if (variant_title && productType === 'other') {
          if (variant_title.includes('quart') || variant_title.includes('QUART')) {
            productType = 'quart';
            productCounts.quart += quantity;
            console.log(`Detectado producto tipo QUART por variant_title: ${item.title}, variant: ${variant_title}, cantidad: ${quantity}`);
          } else if (variant_title.includes('1/2 gallon') || variant_title.includes('1/2 GALLON')) {
            productType = 'halfGallon';
            productCounts.halfGallon += quantity;
            console.log(`Detectado producto tipo 1/2 GALLON por variant_title: ${item.title}, variant: ${variant_title}, cantidad: ${quantity}`);
          } else if (variant_title.includes('gallon') || variant_title.includes('GALLON')) {
            productType = 'gallon';
            productCounts.gallon += quantity;
            console.log(`Detectado producto tipo GALLON por variant_title: ${item.title}, variant: ${variant_title}, cantidad: ${quantity}`);
          }
        }
        // Detección por título (si aún no se ha identificado)
        else if (productType === 'other') {
          if (title.includes('quart') || title.includes('QUART')) {
            productType = 'quart';
            productCounts.quart += quantity;
            console.log(`Detectado producto tipo QUART por título: ${item.title}, cantidad: ${quantity}`);
          } else if (title.includes('1/2 gallon') || title.includes('1/2 GALLON')) {
            productType = 'halfGallon';
            productCounts.halfGallon += quantity;
            console.log(`Detectado producto tipo 1/2 GALLON por título: ${item.title}, cantidad: ${quantity}`);
          } else if (title.includes('gallon') || title.includes('GALLON')) {
            productType = 'gallon';
            productCounts.gallon += quantity;
            console.log(`Detectado producto tipo GALLON por título: ${item.title}, cantidad: ${quantity}`);
          } else {
            productCounts.other += quantity;
            console.log(`Producto genérico: ${item.name || item.title}, cantidad: ${quantity}`);
          }
        }
        
        // Calcular peso según los datos de Shopify
        // Si no hay peso en Shopify, usar los pesos estándar definidos
        let itemWeight = 0;
        
        if (item.grams && item.grams > 0) {
          // Usar peso de Shopify si está disponible
          itemWeight = (item.grams / 28.3495) * quantity; // Convertir gramos a onzas
          console.log(`DIAGNÓSTICO DE PESO: Producto "${item.name || item.title}" tiene ${item.grams}g según Shopify (${(item.grams/453.6).toFixed(2)} lb). Con cantidad ${quantity}, el peso total es ${itemWeight.toFixed(2)}oz`);
          
          // NUEVO: Forzar corrección de peso basado en el tipo de producto real
          // Si el peso es aproximadamente 1 libra (454g ±10%), intentamos determinar el tipo real
          if (Math.abs(item.grams - 454) < 45) { // 10% de margen
            // Intentar detectar por características del producto
            const productName = (item.name || item.title || '').toLowerCase();
            
            // Lista de palabras clave para identificar tipos específicos
            const quartKeywords = ['spears', 'pickles', 'pickle', 'tomatoes', 'olives', 'peppers', 'quart'];
            const halfGallonKeywords = ['half gallon', '1/2 gallon', 'half-gallon', 'medium jar'];
            const gallonKeywords = ['gallon', 'large jar', 'big jar'];
            
            // Verificar si contiene palabras clave de QUART
            if (quartKeywords.some(keyword => productName.includes(keyword))) {
              // Asignar peso de QUART (2 libras)
              const quartsWeight = productWeights.quart * quantity;
              console.log(`CORRECCIÓN DE PESO: "${productName}" detectado como QUART por palabras clave. Ajustando peso de ${itemWeight.toFixed(2)}oz a ${quartsWeight.toFixed(2)}oz`);
              itemWeight = quartsWeight;
              // Actualizar contador si no fue contabilizado antes
              if (productType !== 'quart') {
                productCounts.quart += quantity;
                productCounts.other -= quantity; // Restar del contador "otros"
              }
            }
            // Verificar si contiene palabras clave de 1/2 GALLON
            else if (halfGallonKeywords.some(keyword => productName.includes(keyword))) {
              // Asignar peso de 1/2 GALLON (4 libras)
              const halfGallonWeight = productWeights.halfGallon * quantity;
              console.log(`CORRECCIÓN DE PESO: "${productName}" detectado como 1/2 GALLON por palabras clave. Ajustando peso de ${itemWeight.toFixed(2)}oz a ${halfGallonWeight.toFixed(2)}oz`);
              itemWeight = halfGallonWeight;
              // Actualizar contador si no fue contabilizado antes
              if (productType !== 'halfGallon') {
                productCounts.halfGallon += quantity;
                productCounts.other -= quantity; // Restar del contador "otros"
              }
            }
            // Verificar si contiene palabras clave de GALLON
            else if (gallonKeywords.some(keyword => productName.includes(keyword))) {
              // Asignar peso de GALLON (8 libras)
              const gallonWeight = productWeights.gallon * quantity;
              console.log(`CORRECCIÓN DE PESO: "${productName}" detectado como GALLON por palabras clave. Ajustando peso de ${itemWeight.toFixed(2)}oz a ${gallonWeight.toFixed(2)}oz`);
              itemWeight = gallonWeight;
              // Actualizar contador si no fue contabilizado antes
              if (productType !== 'gallon') {
                productCounts.gallon += quantity;
                productCounts.other -= quantity; // Restar del contador "otros"
              }
            }
          }
        } else {
          // Usar pesos estándar si no hay peso en Shopify
          if (productType === 'quart') {
            itemWeight = productWeights.quart * quantity;
          } else if (productType === 'halfGallon') {
            itemWeight = productWeights.halfGallon * quantity;
          } else if (productType === 'gallon') {
            itemWeight = productWeights.gallon * quantity;
          } else {
            // Para productos desconocidos, asignar un peso predeterminado de 16 onzas (1 libra)
            itemWeight = 16 * quantity;
          }
          console.log(`Usando peso estándar para ${item.title} (tipo: ${productType}): ${itemWeight.toFixed(2)}oz`);
        }
        
        totalWeight += itemWeight;
        totalItems += quantity;
      });
    }
    
    // 3. Seleccionar la caja óptima
    // Calcular el volumen estimado necesario
    let requiredVolume = 0;
    
    // Volúmenes estimados en pulgadas cúbicas para cada tipo de producto
    const quartVolume = 70;     // Estimación para un quart jar
    const halfGallonVolume = 140; // Estimación para un 1/2 gallon jar
    const gallonVolume = 250;    // Estimación para un gallon jar
    const otherVolume = 50;      // Estimación para otros productos
    
    requiredVolume += productCounts.quart * quartVolume;
    requiredVolume += productCounts.halfGallon * halfGallonVolume;
    requiredVolume += productCounts.gallon * gallonVolume;
    requiredVolume += productCounts.other * otherVolume;
    
    // Añadir espacio para material de embalaje (20% extra)
    requiredVolume = requiredVolume * 1.2;
    
    console.log(`Volumen requerido estimado: ${requiredVolume} pulgadas cúbicas`);
    console.log(`Peso total: ${totalWeight.toFixed(2)} onzas (${(totalWeight/16).toFixed(2)} libras)`);
    console.log(`Conteo de productos por tipo: Quart: ${productCounts.quart}, 1/2 Gallon: ${productCounts.halfGallon}, Gallon: ${productCounts.gallon}, Otros: ${productCounts.other}`);
    
    // Mostrar información detallada sobre Build Your Box si existe
    if (totalBuildYourBoxItems > 0) {
      console.log(`Información de Build Your Box: Total items: ${totalBuildYourBoxItems}, Peso total: ${totalBuildYourBoxWeight.toFixed(2)}oz (${(totalBuildYourBoxWeight/16).toFixed(2)} lb)`);
    }
    
    // CORRECCIÓN: Primero verificar si hay cajas que cumplan con el peso requerido
    // Filtrar cajas que pueden soportar el peso total
    const weightFilteredBoxes = availableBoxes.filter(box => box.maxWeight >= totalWeight);
    
    // Declaramos selectedBox en un ámbito accesible para todo el bloque
    let selectedBox = null;
    
    if (weightFilteredBoxes.length === 0) {
      console.log(`Advertencia: El peso total (${totalWeight.toFixed(2)} oz) excede la capacidad de todas las cajas.`);
      // Si ninguna caja soporta el peso, usar la de mayor capacidad
      selectedBox = availableBoxes.reduce((max, box) => max.maxWeight > box.maxWeight ? max : box);
    } else {
      // Reglas específicas para selección de cajas, pero primero asegurarse que la caja soporta el peso
      if (totalItems === productCounts.quart && productCounts.quart <= 4 && totalWeight <= 112) {
        // Para 1-4 quarts, usar la caja 7×7×7 (solo si soporta el peso)
        selectedBox = availableBoxes.find(box => box.id === 'box_7x7x7');
      } else if (totalItems === productCounts.quart && productCounts.quart <= 8 && totalWeight <= 192) {
        // Para 5-8 quarts, usar la caja 9×9×9 (solo si soporta el peso)
        selectedBox = availableBoxes.find(box => box.id === 'box_9x9x9');
      } else if (totalItems === productCounts.halfGallon && productCounts.halfGallon <= 2 && totalWeight <= 144) {
        // Para 1-2 medio galones, usar la caja 8×8×8 (solo si soporta el peso)
        selectedBox = availableBoxes.find(box => box.id === 'box_8x8x8');
      } else if (totalItems === productCounts.halfGallon && productCounts.halfGallon <= 4 && totalWeight <= 240) {
        // Para 3-4 medio galones, usar la caja 10×10×10 (solo si soporta el peso)
        selectedBox = availableBoxes.find(box => box.id === 'box_10x10x10');
      } else if (totalItems === productCounts.gallon && productCounts.gallon === 1 && totalWeight <= 144) {
        // Para 1 galón, usar la caja 8×8×8 (solo si soporta el peso)
        selectedBox = availableBoxes.find(box => box.id === 'box_8x8x8');
      } else if (totalItems === productCounts.gallon && productCounts.gallon === 2 && totalWeight <= 240) {
        // Para 2 galones, usar la caja 10×10×10 (solo si soporta el peso)
        selectedBox = availableBoxes.find(box => box.id === 'box_10x10x10');
      } else if (totalItems === productCounts.gallon && productCounts.gallon > 2 && totalWeight <= 320) {
        // Para más de 2 galones, usar la caja más grande (solo si soporta el peso)
        selectedBox = availableBoxes.find(box => box.id === 'box_12x12x12');
      }
      
      // Si no se seleccionó mediante reglas específicas, o la caja seleccionada no soporta el peso
      // seleccionar por volumen y peso entre las cajas filtradas por peso
      if (!selectedBox) {
        // Ordenar cajas que soportan el peso por volumen (de menor a mayor)
        const sortedBoxes = [...weightFilteredBoxes].sort((a, b) => a.volume - b.volume);
        
        // Encontrar la primera caja que puede contener el volumen
        for (const box of sortedBoxes) {
          if (box.volume >= requiredVolume) {
            selectedBox = box;
            break;
          }
        }
        
        // Si ninguna caja es suficiente para el volumen, usar la más grande de las que soportan el peso
        if (!selectedBox && sortedBoxes.length > 0) {
          selectedBox = sortedBoxes[sortedBoxes.length - 1];
          console.log(`Advertencia: El pedido excede el volumen de nuestras cajas estándar. Usando la más grande disponible que soporta el peso.`);
        }
      }
      
      // Si aún no se ha seleccionado una caja (caso improbable), usar la más grande disponible
      if (!selectedBox) {
        selectedBox = availableBoxes[availableBoxes.length - 1];
        console.log(`Advertencia: No se pudo seleccionar una caja adecuada. Usando la más grande disponible.`);
      }
    }
    
    // Verificar una última vez si la caja seleccionada existe
    if (!selectedBox) {
      // Asignar la caja más grande por defecto en caso de fallos en la lógica
      selectedBox = availableBoxes[availableBoxes.length - 1];
      console.log(`Error en la selección de caja. Usando la más grande disponible por defecto.`);
    }
    
    console.log(`Caja seleccionada: ${selectedBox.name} (${selectedBox.length}×${selectedBox.width}×${selectedBox.height})`);
    console.log(`Capacidad de peso de la caja: ${selectedBox.maxWeight} oz, Peso del pedido: ${totalWeight.toFixed(2)} oz`);
    
    // 4. Crear objeto parcel con las dimensiones de la caja seleccionada
    const parcel = {
      length: selectedBox.length,
      width: selectedBox.width,
      height: selectedBox.height,
      weight: Math.max(1, Math.ceil(totalWeight)) // EasyPost requiere al menos 1 oz
    };
    
    console.log('Enviando solicitud a EasyPost:', JSON.stringify({
      from_address: fromAddress,
      to_address: toAddress,
      parcel: parcel
    }, null, 2));
    
    // 5. Crear el Shipment en EasyPost
    const shipment = await easypostClient.Shipment.create({
      from_address: fromAddress,
      to_address: toAddress,
      parcel,
      carrier_accounts: ['ca_95fc9a7645c24a989f56631188787693'] // ID de cuenta UPS
    });
    
      // 6. Filtrar: carrier es "UPSDAP", servicios Ground, 2ndDayAir, 3DaySelect
      const allowedCarriers = ['UPSDAP'];
      const allowedServices = ['Ground', '2ndDayAir', '3DaySelect'];

      const rates = shipment.rates || [];
      console.log(`Tarifas recibidas de EasyPost: ${rates.length}`);

      const filteredRates = rates.filter((rateEP) => {
        return (
          allowedCarriers.includes(rateEP.carrier) &&
          allowedServices.includes(rateEP.service)
        );
      });

      console.log(`Tarifas filtradas: ${filteredRates.length}`);

      // 7. Convertir tarifas a formato Shopify (con +5.4% de fees ocultos: handling + Stripe)
      const shopifyRates = filteredRates.map((rateEP) => {
        const basePrice = parseFloat(rateEP.rate);

        // 💰 Total de fees: 2.5% handling + 2.9% Stripe = 5.4%
        const totalFeeRate = 0.05 + 0.029; // 7.9%
        const combinedFee = basePrice * totalFeeRate;
        const finalPrice = basePrice + combinedFee;

        const priceCents = Math.round(finalPrice * 100); // Shopify requiere centavos

        // 🐱‍👤 Log interno para monitoreo
        console.log(`[💸 FEE DEBUG] Carrier: ${rateEP.carrier}, Service: ${rateEP.service}`);
        console.log(`[💰 Base] $${basePrice.toFixed(2)} | [Fee] $${combinedFee.toFixed(2)} | [Final] $${finalPrice.toFixed(2)} (${priceCents} cents)`);

        const deliveryDays = rateEP.est_delivery_days || 5;

        // 🏷️ Nombre del servicio con estimación de días
        let serviceName = `${rateEP.carrier} - ${rateEP.service}`;
        if (deliveryDays === 1) {
          serviceName += ' (Next Day)';
        } else if (deliveryDays === 2) {
          serviceName += ' (2 Days)';
        } else if (deliveryDays === 3) {
          serviceName += ' (3 Days)';
        } else {
          serviceName += ` (${deliveryDays} Days)`;
        }

        // 🧾 Estructura final para Shopify
        return {
          service_name: serviceName,
          service_code: `${rateEP.carrier.toLowerCase()}_${rateEP.service.toLowerCase()}`,
          total_price: priceCents.toString(), // ← incluye 5.4% oculto
          description: `Envío vía ${rateEP.carrier} - Caja: ${selectedBox.name}`,
          currency: rateEP.currency || 'USD',
          min_delivery_date: new Date().toISOString(),
          max_delivery_date: new Date(
            Date.now() + deliveryDays * 24 * 60 * 60 * 1000
          ).toISOString()
        };
      });

    // Ordenar tarifas por precio (de menor a mayor)
    shopifyRates.sort((a, b) => parseInt(a.total_price) - parseInt(b.total_price));
    
    console.log('Enviando respuesta a Shopify:', JSON.stringify({ rates: shopifyRates }, null, 2));
    
    return res.json({ rates: shopifyRates });
  } catch (err) {
    console.error('Error al cotizar con EasyPost:', err);
    return res.status(500).json({ error: 'Ocurrió un error al obtener tarifas', details: err.message });
  }
});

module.exports = router;