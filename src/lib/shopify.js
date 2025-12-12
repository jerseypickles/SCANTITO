// src/lib/shopify.js
const axios = require('axios');

const shopifyGraphQL = async ({ query, variables }) => {
  const endpoint = `https://${process.env.SHOPIFY_STORE_URL}/admin/api/2023-10/graphql.json`;
  const headers = {
    'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN,
    'Content-Type': 'application/json',
  };
  const resp = await axios.post(
    endpoint,
    { query, variables },
    { headers }
  );
  if (resp.data.errors) {
    const e = new Error('Shopify GraphQL error');
    e.details = resp.data.errors;
    throw e;
  }
  return resp.data.data;
};

module.exports = { shopifyGraphQL };
