// src/services/klaviyoservice.js

/**
 * Klaviyo Service Module
 *
 * Proporciona funciones para interactuar con la API de Klaviyo:
 *   - getCampaignMetrics: Recupera las métricas de una campaña específica.
 *   - getAllCampaigns: Recupera todas las campañas de Klaviyo utilizando paginación.
 *   - getAggregatedCampaignData: Agrega los datos de campañas junto con sus métricas.
 */

const axios = require('axios');
const config = require('../config'); // Debe exportar { klaviyoApiKey, klaviyoBaseUrl }

/**
 * Obtiene las métricas de una campaña específica.
 *
 * @param {string} campaignId - El ID de la campaña.
 * @returns {Promise<Object>} La respuesta completa de Axios.
 * @throws {Error} Si la solicitud falla o falta el campaignId.
 */
async function getCampaignMetrics(campaignId) {
  if (!campaignId) {
    throw new Error('El ID de la campaña es obligatorio');
  }

  const url = `${config.klaviyoBaseUrl}/campaigns/${campaignId}`;
  try {
    const response = await axios.get(url, {
      headers: {
        'Authorization': `Klaviyo-API-Key ${config.klaviyoApiKey}`,
        'accept': 'application/vnd.api+json',
        'revision': '2025-01-15'
      }
    });
    return response;
  } catch (error) {
    console.error(
      `Error en getCampaignMetrics para campaignId ${campaignId}:`,
      error.response ? error.response.data : error.message
    );
    throw error;
  }
}

/**
 * Recupera todas las campañas utilizando paginación.
 *
 * @param {number} [page=0] - Número de página actual.
 * @param {number} [count=20] - Número de campañas por página.
 * @param {Array} [accumulatedCampaigns=[]] - Acumulador de campañas.
 * @returns {Promise<Object>} Un objeto con todas las campañas y metadatos.
 */
async function getAllCampaigns(page = 0, count = 20, accumulatedCampaigns = []) {
  const url = `${config.klaviyoBaseUrl}/campaigns`;
  try {
    const response = await axios.get(url, {
      params: {
        api_key: config.klaviyoApiKey,
        page,
        count
      },
      headers: {
        'accept': 'application/vnd.api+json',
        'revision': '2025-01-15'
      }
    });
    const data = response.data;
    const campaigns = accumulatedCampaigns.concat(data.data);
    const totalCampaigns = data.meta?.total || 0;
    if (campaigns.length < totalCampaigns) {
      // Continúa la paginación
      return getAllCampaigns(page + 1, count, campaigns);
    } else {
      return { campaigns, meta: data.meta };
    }
  } catch (error) {
    console.error(
      `Error en getAllCampaigns (página ${page}):`,
      error.response ? error.response.data : error.message
    );
    throw error;
  }
}

/**
 * Agrega datos de campañas junto con sus métricas.
 *
 * Para cada campaña, se obtienen sus métricas y se combina la información.
 *
 * @returns {Promise<Array>} Arreglo de objetos con la información básica de la campaña y sus métricas.
 */
async function getAggregatedCampaignData() {
  try {
    const { campaigns } = await getAllCampaigns();
    const metricsPromises = campaigns.map(async (campaign) => {
      try {
        const metricsResponse = await getCampaignMetrics(campaign.id);
        return {
          id: campaign.id,
          name: campaign.attributes.name,
          status: campaign.attributes.status,
          metrics: metricsResponse.data // Ajusta según la estructura real de la respuesta
        };
      } catch (error) {
        console.error(
          `Error al obtener métricas para la campaña ${campaign.id}:`,
          error.message
        );
        return {
          id: campaign.id,
          name: campaign.attributes.name,
          error: error.message
        };
      }
    });
    const aggregatedData = await Promise.all(metricsPromises);
    return aggregatedData;
  } catch (error) {
    console.error('Error en getAggregatedCampaignData:', error);
    throw error;
  }
}

module.exports = {
  getCampaignMetrics,
  getAllCampaigns,
  getAggregatedCampaignData,
};











