/**
 * smsCampaignAnalytics.js
 *
 * Script que:
 *  1) Obtiene órdenes de Shopify en el período [START_DATE, END_DATE].
 *  2) Filtra las órdenes con discount code "PICKLES-" o note_attributes "SMS Campaign"/"SMS Discount Code".
 *  3) Llama a ClickSend /recharge/transactions y LOGUEA cada transacción
 *     para ver su 'amount' exacto, sumando las negativas.
 */

require('dotenv').config();
const axios = require('axios');

// Ajusta el rango por defecto (ejemplo, 2023 a 2025)
const START_DATE = process.env.START_DATE || '2023-01-01T00:00:00-05:00';
const END_DATE = process.env.END_DATE || '2025-12-31T23:59:59-05:00';

// Credenciales de Shopify
const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL;
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;

// Credenciales de ClickSend
const CLICKSEND_USERNAME = process.env.CLICKSEND_USERNAME;
const CLICKSEND_API_KEY = process.env.CLICKSEND_API_KEY;

/* ======================================
   1) Configurar clientes Axios
====================================== */
function getShopifyAPI() {
  return axios.create({
    baseURL: `https://${SHOPIFY_STORE_URL}/admin/api/2023-10`,
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN
    }
  });
}

function getClickSendAPI() {
  return axios.create({
    baseURL: 'https://rest.clicksend.com/v3',
    auth: {
      username: CLICKSEND_USERNAME,
      password: CLICKSEND_API_KEY
    },
    headers: { 'Content-Type': 'application/json' }
  });
}

/* ======================================
   2) Obtener todas las órdenes de Shopify
====================================== */
async function fetchAllOrdersInPeriod(startDate, endDate) {
  const shopifyAPI = getShopifyAPI();
  let allOrders = [];
  let pageCount = 0;

  const nextUrlBase = '/orders.json?status=any&limit=250';
  const urlParams = `${nextUrlBase}&created_at_min=${encodeURIComponent(startDate)}&created_at_max=${encodeURIComponent(endDate)}`;
  let nextUrl = urlParams;

  while (nextUrl) {
    pageCount++;
    console.log(`\n[fetchAllOrdersInPeriod] -> Fetching page #${pageCount}, url: ${nextUrl}`);
    try {
      const response = await shopifyAPI.get(nextUrl);
      const orders = response.data.orders || [];
      console.log(` -> Received ${orders.length} orders in this page.`);
      allOrders = allOrders.concat(orders);

      const linkHeader = response.headers['link'] || response.headers['Link'];
      if (!linkHeader) {
        console.log(' -> No "Link" header; no more pages.');
        nextUrl = null;
      } else {
        const matchNext = linkHeader.match(/<(.*?)>; rel="next"/);
        if (matchNext && matchNext[1]) {
          nextUrl = matchNext[1];
        } else {
          console.log(' -> No rel="next" link; end of pagination.');
          nextUrl = null;
        }
      }
    } catch (error) {
      console.error(`Error fetching page #${pageCount} -> ${error.message}`);
      nextUrl = null; 
    }
  }
  console.log(`\nDone fetching. Total orders retrieved: ${allOrders.length}`);
  return allOrders;
}

/* ======================================
   3) Filtrar las órdenes de SMS
====================================== */
function filterSmsOrders(orders) {
  let countHasDiscountCodes = 0;
  let countHasPickles = 0;
  let countHasNoteAttributes = 0;
  let countHasSmsNoteAttr = 0;

  const smsOrders = [];
  
  for (let o of orders) {
    const hasDiscounts = o.discount_codes && o.discount_codes.length > 0;
    if (hasDiscounts) countHasDiscountCodes++;

    // Ver si alguno empieza con PICKLES-
    const hasPickles = hasDiscounts && o.discount_codes.some(dc =>
      dc.code && dc.code.toUpperCase().startsWith('PICKLES-')
    );
    if (hasPickles) countHasPickles++;

    // note_attributes
    const hasNoteAttrs = o.note_attributes && o.note_attributes.length > 0;
    if (hasNoteAttrs) countHasNoteAttributes++;

    // ver si hay "SMS Campaign" o "SMS Discount Code"
    let hasSmsNote = false;
    if (hasNoteAttrs) {
      const foundSmsAttr = o.note_attributes.find(attr => {
        const name = (attr.name || '').toLowerCase();
        return name === 'sms campaign' || name === 'sms discount code';
      });
      if (foundSmsAttr) {
        hasSmsNote = true;
        countHasSmsNoteAttr++;
      }
    }

    if (hasPickles || hasSmsNote) {
      smsOrders.push(o);
    }
  }

  console.log('\n[filterSmsOrders] Diagnóstico:');
  console.log(` - Órdenes con AL MENOS 1 discount_code: ${countHasDiscountCodes}`);
  console.log(` - Órdenes con discount_code que empiece con "PICKLES-": ${countHasPickles}`);
  console.log(` - Órdenes con AL MENOS 1 note_attribute: ${countHasNoteAttributes}`);
  console.log(` - Órdenes con note_attribute "SMS Campaign" o "SMS Discount Code": ${countHasSmsNoteAttr}`);
  console.log(`\n => Total "SMS" Orders (Pickles- or SMS Note): ${smsOrders.length}`);

  return smsOrders;
}

/* ======================================
   4) ClickSend: Transacciones
   con LOG de cada transaction para ver su amount
====================================== */
async function getClickSendSMSCostInPeriod(startDate, endDate) {
  const clickSendAPI = getClickSendAPI();

  const dateFrom = startDate.substring(0, 10); // "2023-01-01"
  const dateTo = endDate.substring(0, 10);     // "2025-12-31"

  let totalCost = 0;
  let currentPage = 1;
  let morePages = true;

  while (morePages) {
    console.log(`[getClickSendSMSCostInPeriod] Fetching page=${currentPage}, date_from=${dateFrom}, date_to=${dateTo}`);
    try {
      const response = await clickSendAPI.get('/recharge/transactions', {
        params: {
          page: currentPage,
          start_date: dateFrom,
          end_date: dateTo
        }
      });

      const data = response.data.data;
      if (!data) {
        console.warn(`No data returned for page=${currentPage}`);
        break;
      }

      const transactions = data.data || [];
      console.log(`  -> Found ${transactions.length} transactions in this page.`);

      // Log de cada transacción (ID, type, amount, created_at):
      transactions.forEach(tx => {
        const amount = parseFloat(tx.amount) || 0;
        console.log(`     TxID=${tx.id}, type="${tx.type}", created_at="${tx.created_at}", amount=${tx.amount}`);
        
        // Si amount < 0, es un gasto
        if (amount < 0) {
          totalCost += (amount * -1);
        }
      });

      const meta = data._meta;
      if (meta) {
        const { current_page, total_pages } = meta;
        console.log(`  -> _meta: current_page=${current_page}, total_pages=${total_pages}`);
        if (current_page < total_pages) {
          currentPage++;
        } else {
          morePages = false;
        }
      } else {
        morePages = false;
      }
    } catch (error) {
      console.error(`Error fetching ClickSend transactions on page=${currentPage}:`, error.message);
      morePages = false;
    }
  }

  console.log(`[getClickSendSMSCostInPeriod] -> Total SMS Cost: $${totalCost.toFixed(2)}`);
  return totalCost;
}

/* ======================================
   5) Función principal
====================================== */
async function main() {
  try {
    console.log('==========================================');
    console.log('Análisis de SMS Campaign vs. Ventas con Logs + Detalles de Transacciones');
    console.log('==========================================');
    console.log(`Rango en Shopify:`);
    console.log(`  START_DATE = ${START_DATE}`);
    console.log(`  END_DATE   = ${END_DATE}`);
    console.log('==========================================\n');

    // 1) Shopify Orders
    console.log('=== 1) Fetching Shopify Orders ===');
    const allOrders = await fetchAllOrdersInPeriod(START_DATE, END_DATE);
    console.log(`\n[main] => total de órdenes en el rango: ${allOrders.length}`);

    // 2) Filtrar SMS Orders
    console.log('\n=== 2) Filtrando órdenes de SMS ===');
    const smsOrders = filterSmsOrders(allOrders);
    console.log(`[main] => SMS-related orders found: ${smsOrders.length}`);

    // 3) Calcular Revenue
    let totalSmsRevenue = 0;
    smsOrders.forEach(order => {
      totalSmsRevenue += parseFloat(order.total_price || '0');
    });
    totalSmsRevenue = parseFloat(totalSmsRevenue.toFixed(2));
    console.log(`[main] => Total SMS Revenue: $${totalSmsRevenue}`);

    // 4) ClickSend cost
    console.log('\n=== 3) Fetching SMS cost from ClickSend ===');
    const smsCost = await getClickSendSMSCostInPeriod(START_DATE, END_DATE);

    // 5) ROI
    let roiPercentage = 0;
    if (smsCost > 0) {
      roiPercentage = ((totalSmsRevenue - smsCost) / smsCost) * 100;
    }

    console.log('\n==========================================');
    console.log(`   Total SMS Orders:      ${smsOrders.length}`);
    console.log(`   Total SMS Revenue:    $${totalSmsRevenue.toFixed(2)}`);
    console.log(`   Total SMS Cost:       $${smsCost.toFixed(2)}`);
    console.log(`   ROI (%):               ${roiPercentage.toFixed(2)}%`);
    console.log('==========================================');
    console.log('Done!');
  } catch (error) {
    console.error('Error in main:', error.message);
  }
}

// Ejecutar si se corre con "node smsCampaignAnalytics.js"
if (require.main === module) {
  main();
}

// Exportar por si se quiere importar
module.exports = {
  fetchAllOrdersInPeriod,
  filterSmsOrders,
  getClickSendSMSCostInPeriod,
  runSmsCampaignAnalytics: main
};



