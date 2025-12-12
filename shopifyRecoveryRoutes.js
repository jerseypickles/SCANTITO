require('dotenv').config();
const express = require('express');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');

// DAOs
const {
  createAbandonedCart,
  markCartAsCompleted,
  findAbandonedCartByDiscountCode
} = require('./src/models/abandonedCartDAO');
const {
  findConversationByPhone,
  createConversation,
  addMessageToConversation
} = require('./src/models/conversationDAO');
const { createSmsLog } = require('./src/models/smsLogDAO');

/** 
 * (0) Store Information 
 */
const storeInfo = `
Welcome to Jersey Pickles (www.jerseypickles.com).
We specialize in artisanal pickles and olives.

1) Dill Pickles:
   - Ingredients: Fresh cucumbers, water, vinegar, salt, garlic, dill, and spices.
   - Nutrition Facts (per 28g serving): 5 calories, 0g fat, 1g carbs, 0g protein, 220mg sodium.

2) Kalamata Olives:
   - Ingredients: Kalamata olives, water, vinegar, salt, olive oil.
   - Nutrition Facts (per 30g serving): 25 calories, 2.5g fat, 1g carbs, 0g protein, 100mg sodium.

Shipping across the USA.
If a customer asks about ingredients, uses, nutritional value, or any product details,
answer using only this information.
Do not make up data that isn't listed here.
`;

/** 
 * (A) In-memory conversation/history 
 */
const conversationHistory = {};

// Nuevo: Store para manejar ofertas de envío gratis con expiración
const freeShippingOffers = {};

/** 
 * (B) Shopify Helpers 
 */
function getShopifyAPI() {
  return axios.create({
    baseURL: `https://${process.env.SHOPIFY_STORE_URL}/admin/api/2023-10`,
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN,
    },
  });
}

async function findCustomerByPhone(phone) {
  try {
    const normalizedPhone = phone.replace('+', '');
    const shopifyAPI = getShopifyAPI();
    const response = await shopifyAPI.get(
      `/customers/search.json?query=phone:${normalizedPhone}`
    );
    const customers = response.data.customers;
    if (!customers.length) {
      console.log(`No Shopify customer found with phone: ${phone}`);
      return null;
    }
    return customers[0];
  } catch (error) {
    console.error('Error searching customer by phone:', error.message);
    return null;
  }
}

async function getLastOrderOfCustomer(customerId) {
  try {
    const shopifyAPI = getShopifyAPI();
    const res = await shopifyAPI.get(
      `/orders.json?status=any&limit=1&customer_id=${customerId}`
    );
    const orders = res.data.orders;
    if (!orders.length) return null;
    return orders[0];
  } catch (error) {
    console.error('Error fetching last order:', error.message);
    return null;
  }
}

/** 
 * (C) Free Shipping Helpers - NUEVO
 */
async function createFreeShippingRule() {
  const shopifyAPI = getShopifyAPI();
  const priceRulePayload = {
    price_rule: {
      title: `Free Shipping - ${Date.now()}`,
      target_type: 'shipping_line',
      target_selection: 'all',
      allocation_method: 'across',
      value_type: 'percentage',
      value: '-100', // 100% off shipping
      customer_selection: 'all',
      usage_limit: 1,
      starts_at: new Date().toISOString(),
      ends_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(), // 15 minutos
    },
  };
  const response = await shopifyAPI.post('/price_rules.json', priceRulePayload);
  return response.data.price_rule;
}

async function createFreeShippingCode(priceRuleId) {
  const shopifyAPI = getShopifyAPI();
  const randomCode = `FREESHIP-${uuidv4().split('-')[0].toUpperCase()}`;
  const discountCodePayload = { discount_code: { code: randomCode } };
  const response = await shopifyAPI.post(
    `/price_rules/${priceRuleId}/discount_codes.json`,
    discountCodePayload
  );
  return response.data.discount_code;
}

async function generateFreeShippingDiscount(cartToken = '') {
  const priceRule = await createFreeShippingRule();
  const discountCode = await createFreeShippingCode(priceRule.id);
  const storeDomain = 'www.jerseypickles.com';
  
  const discountLink = `https://${storeDomain}/discount/${discountCode.code}?redirect=/cart?cart_token=${cartToken}`;
  
  return {
    discountCode: discountCode.code.toUpperCase(),
    discountLink,
    expiresAt: new Date(Date.now() + 15 * 60 * 1000) // 15 minutos desde ahora
  };
}

function isOfferExpired(offerId) {
  const offer = freeShippingOffers[offerId];
  if (!offer) return true;
  return new Date() > offer.expiresAt;
}

function cleanupExpiredOffers() {
  const now = new Date();
  Object.keys(freeShippingOffers).forEach(offerId => {
    if (freeShippingOffers[offerId].expiresAt < now) {
      delete freeShippingOffers[offerId];
    }
  });
}

// Cleanup cada 5 minutos
setInterval(cleanupExpiredOffers, 5 * 60 * 1000);

/** 
 * (D) Discounts - MODIFICADO
 */
async function createPriceRule(discountPercentage) {
  const shopifyAPI = getShopifyAPI();
  const priceRulePayload = {
    price_rule: {
      title: `Discount - ${discountPercentage}% OFF - ${Date.now()}`,
      target_type: 'line_item',
      target_selection: 'all',
      allocation_method: 'across',
      value_type: 'percentage',
      value: `-${discountPercentage}`,
      customer_selection: 'all',
      usage_limit: 1,
      starts_at: new Date().toISOString(),
    },
  };
  const response = await shopifyAPI.post('/price_rules.json', priceRulePayload);
  return response.data.price_rule;
}

async function createDiscountCode(priceRuleId) {
  const shopifyAPI = getShopifyAPI();
  const randomCode = `PICKLES-${uuidv4().split('-')[0].toUpperCase()}`;
  const discountCodePayload = { discount_code: { code: randomCode } };
  const response = await shopifyAPI.post(
    `/price_rules/${priceRuleId}/discount_codes.json`,
    discountCodePayload
  );
  return response.data.discount_code;
}

async function generateDiscountAndLinkFixed(discountPercentage, cartToken = '') {
  const priceRule = await createPriceRule(discountPercentage);
  const discountCode = await createDiscountCode(priceRule.id);
  const storeDomain = 'www.jerseypickles.com';

  const discountLink = `https://${storeDomain}/discount/${discountCode.code}?redirect=/cart?cart_token=${cartToken}`;

  return {
    discountPercentage,
    discountCode: discountCode.code.toUpperCase(),
    discountLink
  };
}

/** 
 * (E) Send SMS Immediately 
 */
async function sendSmsImmediate(to, body, customString = '') {
  const smsData = {
    messages: [
      {
        from: process.env.CLICKSEND_SENDER_ID,
        to: to,
        body: body,
        custom_string: customString
      }
    ]
  };

  const clickSendResponse = await axios.post(
    'https://rest.clicksend.com/v3/sms/send',
    smsData,
    {
      auth: {
        username: process.env.CLICKSEND_USERNAME,
        password: process.env.CLICKSEND_API_KEY
      },
      headers: { 'Content-Type': 'application/json' }
    }
  );
  return clickSendResponse.data;
}

/** 
 * (F) Dynamic Operator Names 
 */
const operatorNames = ["Rebecca", "Carlos", "Samantha", "Alfredo", "John", "Maria", "David", "Alexa"];

function getRandomOperatorName() {
  const index = Math.floor(Math.random() * operatorNames.length);
  return operatorNames[index];
}

/** 
 * (G) Router 
 */
const router = express.Router();

/**
 * (G.1) /sms/inbound - MODIFICADO PARA MANEJAR ENVÍO GRATIS
 */
router.post('/sms/inbound', async (req, res) => {
  console.log("Inbound SMS payload:", JSON.stringify(req.body, null, 2));

  const { from, body } = req.body;
  if (!from || !body) {
    console.log("Missing 'from' or 'body' in inbound SMS.");
    return res.status(400).json({ error: "Missing 'from' or 'body' in the inbound SMS." });
  }

  console.log(`Incoming message from ${from}: ${body}`);

  // Guardar mensaje de usuario en DB
  try {
    let conv = await findConversationByPhone(from);
    if (!conv) await createConversation(from);
    await addMessageToConversation(from, {
      role: 'user',
      content: body,
      timestamp: new Date()
    });
  } catch (dbError) {
    console.error('Error saving user message in DB:', dbError.message);
  }

  if (!conversationHistory[from]) {
    conversationHistory[from] = {
      messages: [],
      state: {
        discountGenerated: false,
        discountLink: null,
        discountCode: null,
        discountPercentage: null,
        cartToken: null,
        waitingDiscountConfirmation: false,
        // NUEVO: Estados para envío gratis
        offerType: null, // 'discount' o 'free_shipping'
        waitingFreeShippingConfirmation: false,
        freeShippingOfferId: null
      },
    };
  }

  const { messages, state } = conversationHistory[from];

  // Agregamos mensajes de sistema si es nuevo
  if (messages.length === 0) {
    messages.push(
      {
        role: "system",
        content: "You are a friendly assistant from North Jersey for Jersey Pickles. Provide short, helpful replies."
      },
      { role: "system", content: storeInfo }
    );
  }

  // Buscar datos del cliente en Shopify y añadir como contexto
  let dynamicContext = "";
  const shopifyCustomer = await findCustomerByPhone(from);
  if (shopifyCustomer) {
    const { first_name, last_name, email, id } = shopifyCustomer;
    const lastOrder = await getLastOrderOfCustomer(id);
    dynamicContext = `Customer name: ${first_name || ''} ${last_name || ''} (ID: ${id}), email: ${email || 'unknown'}. `;
    if (lastOrder) {
      dynamicContext += `Last order (#${lastOrder.order_number}) on ${lastOrder.created_at}, total $${lastOrder.total_price}. `;
    } else {
      dynamicContext += `No previous orders found. `;
    }
    dynamicContext += `Use this info to personalize your reply if needed.`;
  } else {
    dynamicContext = `No Shopify customer found for phone ${from}. Provide a general response.`;
  }

  messages.push({ role: "system", content: dynamicContext });
  messages.push({ role: "user", content: body });

  const lowerBody = body.toLowerCase().trim();
  let replyText = "";

  /**
   * NUEVA LÓGICA: Manejar confirmaciones de envío gratis
   */
  if (state.waitingFreeShippingConfirmation) {
    if (lowerBody.includes('yes') || lowerBody.includes('si')) {
      // Verificar si la oferta aún es válida
      if (state.freeShippingOfferId && !isOfferExpired(state.freeShippingOfferId)) {
        const offer = freeShippingOffers[state.freeShippingOfferId];
        
        replyText = `
🎉 Awesome! Here's your FREE SHIPPING code:

CODE: ${offer.discountCode}

⏰ HURRY! This code expires in just a few minutes.

IMPORTANT: Remove any existing discount codes from checkout, then enter "${offer.discountCode}" or click here:
${offer.discountLink}

Complete your order now to get FREE shipping!
        `.trim();
        
        state.waitingFreeShippingConfirmation = false;
      } else {
        replyText = "Sorry, that free shipping offer has expired. But I can still help you with a discount if you'd like!";
        state.waitingFreeShippingConfirmation = false;
        state.freeShippingOfferId = null;
      }
    } else if (lowerBody.includes('no')) {
      replyText = "No problem! Let me know if there's anything else I can help you with.";
      state.waitingFreeShippingConfirmation = false;
      if (state.freeShippingOfferId) {
        delete freeShippingOffers[state.freeShippingOfferId];
        state.freeShippingOfferId = null;
      }
    } else {
      replyText = "Would you like the FREE SHIPPING? Just reply YES or NO (offer expires soon!)";
    }
  }
  /**
   * Lógica original para descuentos normales
   */
  else if (state.waitingDiscountConfirmation) {
    if (lowerBody.includes('yes') || lowerBody.includes('si')) {
      try {
        const discountData = await generateDiscountAndLinkFixed(
          state.discountPercentage, 
          state.cartToken || ""
        );

        state.discountGenerated = true;
        state.discountLink = discountData.discountLink;
        state.discountCode = discountData.discountCode;
        state.waitingDiscountConfirmation = false;

        replyText = `
Awesome! Here is your ${discountData.discountPercentage}% discount:

CODE: ${discountData.discountCode}

IMPORTANT: Please remove any existing discount code from your checkout before applying this one.
Then enter "${discountData.discountCode}" or click this link to apply automatically:
${discountData.discountLink}

Enjoy your pickles!
`.trim();

      } catch (err) {
        console.error('Error generating discount on-demand:', err.message);
        replyText = "Sorry, I'm having trouble generating a discount right now. Please try again later.";
      }
    } else if (lowerBody.includes('no')) {
      replyText = "No worries! We're here if you change your mind. Have a great day!";
      state.waitingDiscountConfirmation = false;
    } else {
      replyText = "I didn't catch that. Would you like a discount? Just say YES or NO.";
    }
  } else {
    // Respuesta normal
    const discountRequested =
      lowerBody.includes("discount") ||
      lowerBody.includes("coupon") ||
      lowerBody.includes("code");

    if (discountRequested && !state.discountGenerated) {
      try {
        const discountData = await generateDiscountAndLinkFixed(15, state.cartToken || "");
        state.discountGenerated = true;
        state.discountLink = discountData.discountLink;
        state.discountCode = discountData.discountCode;

        replyText = `Great choice! We can offer you a ${discountData.discountPercentage}% discount.
Click here: ${discountData.discountLink}
Enjoy!`;
      } catch (err) {
        console.error("Error generating discount on-demand:", err.message);
        replyText = "Oops, we had an issue generating your discount. Please try again later.";
      }
    } else {
      // Llamada a la API de OpenAI
      try {
        const openAiResponse = await axios.post(
          'https://api.openai.com/v1/chat/completions',
          {
            model: "gpt-3.5-turbo",
            messages: messages,
            max_tokens: 150,
          },
          {
            headers: {
              'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
              'Content-Type': 'application/json'
            }
          }
        );
        replyText = openAiResponse.data.choices[0].message.content;
        messages.push({ role: "assistant", content: replyText });
      } catch (error) {
        console.error('Error with OpenAI API:', error.message);
        replyText = "Sorry, we're experiencing technical difficulties. Please try again later.";
      }
    }
  }

  // Guardar el mensaje de respuesta en DB
  try {
    await addMessageToConversation(from, {
      role: 'assistant',
      content: replyText,
      timestamp: new Date()
    });
  } catch (err) {
    console.error('Error saving assistant message in DB:', err.message);
  }

  // Enviar la respuesta por SMS
  try {
    const sendResult = await sendSmsImmediate(from, replyText, `inbound-reply-${uuidv4()}`);
    console.log('SMS reply sent:', sendResult);
    return res.status(200).json({ success: true, reply: replyText });
  } catch (error) {
    console.error('Error sending SMS reply:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

/**
 * (G.2) Abandoned Checkout Webhook - MODIFICADO PARA ENVÍO GRATIS
 */
router.post('/shopifyAbandonedCheckout', async (req, res) => {
  const payload = req.body;
  const customer = payload.customer || {};
  const phone = customer.phone 
    || (payload.shipping_address && payload.shipping_address.phone) 
    || (payload.billing_address && payload.billing_address.phone);
  const customerName = customer.first_name || 'Customer';

  const note = payload.note || '';
  const products = (payload.line_items || [])
    .filter(item => item.quantity > 0)
    .map(i => `${i.title} x${i.quantity}`).join(', ');

  let dynamicLink = payload.abandoned_checkout_url;
  const cartToken = payload.cart_token;
  if (!dynamicLink) {
    dynamicLink = cartToken
      ? `https://www.jerseypickles.com/cart?cart_token=${cartToken}`
      : 'https://www.jerseypickles.com';
  }

  console.log(`[ABANDONED] Phone: ${phone || 'N/A'} | Name: ${customerName} | Note: "${note}" | Products: ${products} | Link: ${dynamicLink}`);

  if (!phone) {
    console.warn('No phone number in the webhook payload. Skipping abandoned checkout.');
    return res.status(200).json({ success: true, skipped: true, reason: 'No phone number' });
  }

  // NUEVA LÓGICA: Determinar si ofrecer envío gratis o descuento
  const totalPrice = parseFloat(payload.total_price) || 0;
  let offerType, discountPercentage, messageBody;
  
  if (totalPrice >= 80) {
    // Para carritos ≥ $80: Ofrecer ENVÍO GRATIS (expira en 15 min)
    offerType = 'free_shipping';
    
    try {
      const lineItems = [];
      if (payload.line_items && Array.isArray(payload.line_items) && payload.line_items.length > 0) {
        const excludedProductId = 9150953160979;
        const excludedVariantIds = [49736091468051, 49968738042131, 49972251951379];
        lineItems = payload.line_items
          .filter(item => !(item.product_id === excludedProductId && excludedVariantIds.includes(item.variant_id)))
          .map(item => item.title);
      }

      let displayedProducts = lineItems.slice(0, 2).join(', ');
      if (lineItems.length > 2) {
        displayedProducts += '...';
      }
      if (!displayedProducts) {
        displayedProducts = 'some items';
      }

      // Crear la oferta de envío gratis
      const freeShippingData = await generateFreeShippingDiscount(cartToken || '');
      const offerId = uuidv4();
      
      // Guardar la oferta con expiración
      freeShippingOffers[offerId] = {
        ...freeShippingData,
        phone,
        cartToken: cartToken || null,
        createdAt: new Date()
      };

      // Actualizar conversation history
      if (!conversationHistory[phone]) {
        conversationHistory[phone] = {
          messages: [],
          state: {
            cartToken: cartToken || null,
            discountGenerated: false,
            offerType: 'free_shipping',
            waitingFreeShippingConfirmation: true,
            freeShippingOfferId: offerId,
            waitingDiscountConfirmation: false
          },
        };
      } else {
        conversationHistory[phone].state.cartToken = cartToken || null;
        conversationHistory[phone].state.offerType = 'free_shipping';
        conversationHistory[phone].state.waitingFreeShippingConfirmation = true;
        conversationHistory[phone].state.freeShippingOfferId = offerId;
        conversationHistory[phone].state.waitingDiscountConfirmation = false;
      }

      const randomOperatorName = getRandomOperatorName();
      messageBody = `
🚚 Hey ${customerName}, this is ${randomOperatorName} from Jersey Pickles!

I saw you were about to order ${displayedProducts} ($${totalPrice}) - great choice!

Since it's a larger order, I can offer you FREE SHIPPING! 

⏰ BUT this offer expires in exactly 15 minutes.

Want me to send you the free shipping code? Reply YES now!

(or send STOP to opt-out)
      `.trim();

      await createAbandonedCart({
        phone,
        scheduledSend: new Date(),
        checkoutUrl: dynamicLink,
        discountCode: freeShippingData.discountCode,
        offerType: 'free_shipping'
      });

    } catch (error) {
      console.error('Error creating free shipping offer:', error.message);
      // Fallback al sistema de descuentos normal
      offerType = 'discount';
      discountPercentage = totalPrice >= 100 ? 25 : 20;
    }
  } else {
    // Para carritos < $80: Sistema normal de descuentos
    offerType = 'discount';
    
    if (totalPrice < 50) {
      discountPercentage = 15;
    } else if (totalPrice < 80) {
      discountPercentage = 18;
    }

    // Lógica original para descuentos
    await createAbandonedCart({
      phone,
      scheduledSend: new Date(),
      checkoutUrl: dynamicLink,
      discountCode: null 
    });

    let lineItems = [];
    if (payload.line_items && Array.isArray(payload.line_items) && payload.line_items.length > 0) {
      const excludedProductId = 9150953160979;
      const excludedVariantIds = [49736091468051, 49968738042131, 49972251951379];
      lineItems = payload.line_items
        .filter(item => !(item.product_id === excludedProductId && excludedVariantIds.includes(item.variant_id)))
        .map(item => item.title);
    }

    let displayedProducts = lineItems.slice(0, 2).join(', ');
    if (lineItems.length > 2) {
      displayedProducts += '...';
    }
    if (!displayedProducts) {
      displayedProducts = 'some items';
    }

    if (!conversationHistory[phone]) {
      conversationHistory[phone] = {
        messages: [],
        state: {
          cartToken: cartToken || null,
          discountGenerated: false,
          discountLink: null,
          discountCode: null,
          discountPercentage,
          waitingDiscountConfirmation: true,
          offerType: 'discount'
        },
      };
    } else {
      conversationHistory[phone].state.cartToken = cartToken || null;
      conversationHistory[phone].state.discountGenerated = false;
      conversationHistory[phone].state.discountLink = null;
      conversationHistory[phone].state.discountCode = null;
      conversationHistory[phone].state.discountPercentage = discountPercentage;
      conversationHistory[phone].state.waitingDiscountConfirmation = true;
      conversationHistory[phone].state.offerType = 'discount';
    }

    const randomOperatorName = getRandomOperatorName();
    messageBody = `
Hey ${customerName}, this is ${randomOperatorName} from Jersey Pickles.
I noticed you were checking out ${displayedProducts}. Great choice!
Would you like me to see if I can get you a discount?
Feel free to not reply or send STOP to opt-out and you won't hear from us again :)
    `.trim();
  }

  try {
    const result = await sendSmsImmediate(phone, messageBody, `abandoned-cart-${uuidv4()}`);
    console.log(`${offerType === 'free_shipping' ? 'Free shipping' : 'Discount'} SMS sent immediately:`, result);

    await createSmsLog({
      phone,
      messageType: offerType === 'free_shipping' ? 'free_shipping_offer' : 'abandoned_cart',
      scheduledSend: new Date(),
      messageBody,
      customString: `abandoned-cart-${uuidv4()}`
    });

    return res.status(200).json({ success: true, data: result, offerType });
  } catch (error) {
    console.error('Error sending SMS:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// Resto del código permanece igual...
router.post('/sms/browseAbandonment', async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) {
      return res.status(400).json({ error: "Missing 'phone' in request body." });
    }

    const discountData = await generateDiscountAndLinkFixed(10, "");
    const messageBody = `Hi there! We noticed you were browsing Jersey Pickles. Enjoy a special 10% discount on your next purchase. Use code ${discountData.discountCode} or click here: ${discountData.discountLink}.`;

    const result = await sendSmsImmediate(phone, messageBody, `browse-abandonment-${uuidv4()}`);
    console.log('Browse Abandonment SMS immediate:', result);

    await createSmsLog({
      phone,
      messageType: 'browse_abandonment',
      scheduledSend: new Date(),
      messageBody,
      customString: `browse-abandonment-${uuidv4()}`
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('Error in Browse Abandonment Flow:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

router.post('/webhookOrderCreated', async (req, res) => {
  try {
    const order = req.body;
    if (!order || !order.id) {
      return res.status(400).json({ error: 'Missing order data in the webhook.' });
    }

    const discountCodes = order.discount_codes || [];
    let usedSmsDiscount = null;

    // Buscar tanto códigos PICKLES- como FREESHIP-
    for (const codeObj of discountCodes) {
      if (codeObj.code && (
        codeObj.code.toUpperCase().startsWith("PICKLES-") ||
        codeObj.code.toUpperCase().startsWith("FREESHIP-")
      )) {
        usedSmsDiscount = codeObj.code.toUpperCase(); 
        break;
      }
    }

    if (usedSmsDiscount) {
      console.log(`Order #${order.id} used SMS Code: ${usedSmsDiscount}`);

      const cartDoc = await findAbandonedCartByDiscountCode(usedSmsDiscount);
      if (cartDoc) {
        const totalPrice = parseFloat(order.total_price) || 0;
        await markCartAsCompleted(cartDoc._id, totalPrice);
        console.log(`Carrito ${cartDoc._id} marcado como completado con $${totalPrice}`);
      }

      const shopifyAPI = getShopifyAPI();
      const orderId = order.id;
      const campaignType = usedSmsDiscount.startsWith('FREESHIP-') ? 'Free Shipping' : 'Abandoned Cart';
      
      const updatePayload = {
        order: {
          id: orderId,
          note_attributes: [
            {
              name: 'SMS Discount Code',
              value: usedSmsDiscount
            },
            {
              name: 'SMS Campaign',
              value: campaignType
            }
          ]
        }
      };
      await shopifyAPI.put(`/orders/${orderId}.json`, updatePayload);
      console.log(`Added note_attributes to order #${orderId} -> Code: ${usedSmsDiscount}, Campaign: ${campaignType}`);
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error in order creation webhook:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// NUEVO: Endpoint para verificar el estado de ofertas de envío gratis
router.get('/api/free-shipping-offers', (req, res) => {
  const activeOffers = Object.keys(freeShippingOffers).map(offerId => ({
    id: offerId,
    phone: freeShippingOffers[offerId].phone,
    discountCode: freeShippingOffers[offerId].discountCode,
    expiresAt: freeShippingOffers[offerId].expiresAt,
    createdAt: freeShippingOffers[offerId].createdAt,
    isExpired: isOfferExpired(offerId)
  }));
  
  res.json({ activeOffers, total: activeOffers.length });
});

// NUEVO: Endpoint para limpiar ofertas expiradas manualmente
router.post('/api/cleanup-expired-offers', (req, res) => {
  const beforeCount = Object.keys(freeShippingOffers).length;
  cleanupExpiredOffers();
  const afterCount = Object.keys(freeShippingOffers).length;
  
  res.json({ 
    success: true, 
    removedOffers: beforeCount - afterCount,
    remainingOffers: afterCount 
  });
});

module.exports = router;