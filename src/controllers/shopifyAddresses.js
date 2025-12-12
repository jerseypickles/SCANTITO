// controllers/shopifyAddresses.js
const axios = require('axios');
require('dotenv').config();

const SHOPIFY_STORE_URL    = process.env.SHOPIFY_STORE_URL;
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;
const API_VERSION          = '2024-04';

if (!SHOPIFY_STORE_URL || !SHOPIFY_ACCESS_TOKEN) {
  console.error('ERROR: faltan SHOPIFY_STORE_URL o SHOPIFY_ACCESS_TOKEN en .env');
}

const getHeaders = () => ({
  'Content-Type': 'application/json',
  'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN
});

/**
 * GET /customer/:customerId/addresses
 * Lista todas las direcciones de un customer por su ID
 */
exports.getCustomerAddresses = async (req, res) => {
  const { customerId } = req.params;
  if (!customerId) {
    return res.status(400).json({ success: false, message: 'Se requiere customerId' });
  }

  try {
    const resp = await axios.get(
      `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/customers/${customerId}/addresses.json`,
      { headers: getHeaders() }
    );

    const addresses = resp.data.addresses.map(a => ({
      id:        a.id,
      firstName: a.first_name,
      lastName:  a.last_name,
      company:   a.company,
      address1:  a.address1,
      address2:  a.address2,
      city:      a.city,
      province:  a.province,
      zip:       a.zip,
      country:   a.country,
      phone:     a.phone,
      default:   a.default
    }));

    return res.status(200).json({ success: true, addresses });
  } catch (error) {
    console.error('Error al obtener direcciones:', error.message);
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudieron obtener direcciones',
      details: error.response?.data
    });
  }
};

/**
 * GET /addresses?email=foo@bar.com
 * Busca customer por email y luego retorna sus direcciones
 */
exports.getAddressesByEmail = async (req, res) => {
  const { email } = req.query;
  if (!email) {
    return res.status(400).json({ success: false, message: 'Se requiere email' });
  }

  try {
    // 1) Buscar customer
    const search = await axios.get(
      `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/customers/search.json?query=email:${encodeURIComponent(email)}`,
      { headers: getHeaders() }
    );
    const customers = search.data.customers;
    if (!customers.length) {
      return res.status(200).json({ success: true, addresses: [] });
    }

    // 2) Tomar el primero y pedir sus direcciones
    const customerId = customers[0].id;
    const addrResp = await axios.get(
      `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/customers/${customerId}/addresses.json`,
      { headers: getHeaders() }
    );

    const addresses = addrResp.data.addresses.map(a => ({
      id:        a.id,
      firstName: a.first_name,
      lastName:  a.last_name,
      company:   a.company,
      address1:  a.address1,
      address2:  a.address2,
      city:      a.city,
      province:  a.province,
      zip:       a.zip,
      country:   a.country,
      phone:     a.phone,
      default:   a.default
    }));

    return res.status(200).json({ success: true, addresses });
  } catch (error) {
    console.error('Error al buscar direcciones por email:', error.message);
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudieron buscar direcciones',
      details: error.response?.data
    });
  }
};

/**
 * POST /addresses
 * Crea una nueva dirección para un customer
 * Body: { customerId, address: { ... } }
 */
exports.createAddress = async (req, res) => {
  const { customerId, address } = req.body;
  if (!customerId || !address) {
    return res.status(400).json({ success: false, message: 'Se requiere customerId y address' });
  }

  try {
    const resp = await axios.post(
      `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/customers/${customerId}/addresses.json`,
      { address },
      { headers: getHeaders() }
    );

    const created = resp.data.customer_address;
    return res.status(201).json({ success: true, address: created });
  } catch (error) {
    console.error('Error al crear dirección:', error.message);
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudo crear la dirección',
      details: error.response?.data
    });
  }
};

/**
 * PUT /addresses/:customerId/:addressId
 * Actualiza una dirección existente
 * Body: { address: { ... } }
 */
exports.updateAddress = async (req, res) => {
  const { customerId, addressId } = req.params;
  const { address } = req.body;
  if (!customerId || !addressId || !address) {
    return res.status(400).json({ success: false, message: 'Se requieren customerId, addressId y address' });
  }

  try {
    const resp = await axios.put(
      `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/customers/${customerId}/addresses/${addressId}.json`,
      { address },
      { headers: getHeaders() }
    );

    const updated = resp.data.customer_address;
    return res.status(200).json({ success: true, address: updated });
  } catch (error) {
    console.error('Error al actualizar dirección:', error.message);
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudo actualizar la dirección',
      details: error.response?.data
    });
  }
};

/**
 * DELETE /addresses/:customerId/:addressId
 * Elimina una dirección
 */
exports.deleteAddress = async (req, res) => {
  const { customerId, addressId } = req.params;
  if (!customerId || !addressId) {
    return res.status(400).json({ success: false, message: 'Se requieren customerId y addressId' });
  }

  try {
    await axios.delete(
      `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/customers/${customerId}/addresses/${addressId}.json`,
      { headers: getHeaders() }
    );

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error al eliminar dirección:', error.message);
    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.errors || 'No se pudo eliminar la dirección',
      details: error.response?.data
    });
  }
};

/**
 * DELETE /api/addresses/:addressId?email=foo@bar.com
 * Busca al customer por email, luego elimina la dirección addressId
 */
exports.deleteAddressByEmail = async (req, res) => {
    const { addressId } = req.params;
    const { email }     = req.query;
    if (!addressId || !email) {
      return res.status(400).json({ success: false, message: 'Se requiere addressId y email' });
    }
  
    try {
      // 1) Buscar customer por email
      const search = await axios.get(
        `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/customers/search.json?query=email:${encodeURIComponent(email)}`,
        { headers: getHeaders() }
      );
      const customers = search.data.customers;
      if (!customers.length) {
        return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
      }
      const customerId = customers[0].id;
  
      // 2) Eliminar la dirección
      await axios.delete(
        `https://${SHOPIFY_STORE_URL}/admin/api/${API_VERSION}/customers/${customerId}/addresses/${addressId}.json`,
        { headers: getHeaders() }
      );
  
      return res.json({ success: true });
    } catch (error) {
      console.error('Error al eliminar dirección:', error.message);
      return res.status(error.response?.status || 500).json({
        success: false,
        message: error.response?.data?.errors || 'No se pudo eliminar la dirección'
      });
    }
  };