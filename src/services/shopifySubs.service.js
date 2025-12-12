const shopifyAPI = require('../../utils/shopifyClient');

/**
 * Crea un contrato de suscripción en Shopify (versión compatible con API 2024+)
 */
exports.createShopifyContract = async ({ customerId, planType, boxItems }) => {
  try {
    const mutation = `
      mutation subscriptionContractCreate($input: SubscriptionContractCreateInput!) {
        subscriptionContractCreate(input: $input) {
          subscriptionContract {
            id
            status
            nextBillingDate
            customer {
              id
              email
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const nextBillingDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const variables = {
      input: {
        customerId,
        nextBillingDate,
        billingPolicy: {
          interval: planType === 'biweekly' ? 'WEEK' : 'MONTH',
          intervalCount: planType === 'biweekly' ? 2 : 1
        },
        deliveryPolicy: {
          interval: planType === 'biweekly' ? 'WEEK' : 'MONTH',
          intervalCount: planType === 'biweekly' ? 2 : 1
        },
        lines: boxItems.map(item => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity
        }))
      }
    };

    const { data } = await shopifyAPI.post('/graphql.json', { query: mutation, variables });
    const payload = data?.data?.subscriptionContractCreate;

    if (!payload || payload.userErrors?.length) {
      throw new Error(JSON.stringify(payload?.userErrors || data.errors || 'No response'));
    }

    console.log(`✅ Shopify subscriptionContractCreate OK — contrato creado: ${payload.subscriptionContract.id}`);

    return {
      id: payload.subscriptionContract.id,
      nextBillingDate: payload.subscriptionContract.nextBillingDate
    };
  } catch (err) {
    console.error('❌ Shopify subscription create error:', err.response?.data || err.message);
    throw err;
  }
};

/**
 * Actualiza un contrato existente
 */
exports.updateShopifyContract = async ({ contractId, updatedItems }) => {
  try {
    const mutation = `
      mutation subscriptionContractUpdate($contractId: ID!, $input: SubscriptionContractUpdateInput!) {
        subscriptionContractUpdate(contractId: $contractId, input: $input) {
          subscriptionContract {
            id
            status
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const variables = {
      contractId,
      input: {
        lines: updatedItems.map(item => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity
        }))
      }
    };

    const { data } = await shopifyAPI.post('/graphql.json', { query: mutation, variables });
    const payload = data?.data?.subscriptionContractUpdate;

    if (!payload || payload.userErrors?.length) {
      throw new Error(JSON.stringify(payload?.userErrors || data.errors || 'No response'));
    }

    console.log(`✅ Shopify subscriptionContractUpdate OK — contrato actualizado: ${payload.subscriptionContract.id}`);
    return payload.subscriptionContract;
  } catch (err) {
    console.error('❌ Shopify subscription update error:', err.response?.data || err.message);
    throw err;
  }
};
