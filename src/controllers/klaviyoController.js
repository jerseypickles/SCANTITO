// src/controllers/klaviyocontroller.js

/**
 * Klaviyo Controller
 *
 * Expone los métodos para:
 *  - Obtener métricas de una campaña individual.
 *  - Obtener análisis global (datos agregados de todas las campañas).
 */

const klaviyoservice = require('../services/klaviyoService');

/**
 * Obtiene las métricas de una campaña específica.
 */
const getCampaignMetrics = async (req, res) => {
  try {
    const campaignId = req.params.id;
    if (!campaignId) {
      return res.status(400).json({ error: 'El ID de la campaña es requerido.' });
    }
    const response = await klaviyoservice.getCampaignMetrics(campaignId);
    return res.status(response.status || 200).json(response.data);
  } catch (error) {
    console.error('Error en getCampaignMetrics:', error.response ? error.response.data : error.message);
    return res.status(500).json({ error: error.message });
  }
};

/**
 * Obtiene análisis global de las campañas.
 */
const getCampaignAnalytics = async (req, res) => {
  try {
    const aggregatedData = await klaviyoservice.getAggregatedCampaignData();
    // Aquí puedes incluir lógica adicional para analizar los datos (p.ej., calcular promedios, clasificar desempeño, etc.)
    // Por ejemplo, si tuvieras una función analyzeCampaigns(aggregatedData) que retorne un objeto de análisis.
    // const analysis = analyzeCampaigns(aggregatedData);
    // return res.status(200).json(analysis);
    return res.status(200).json(aggregatedData);
  } catch (error) {
    console.error('Error en getCampaignAnalytics:', error.message);
    return res.status(500).json({ error: error.message });
  }
};

module.exports = {
  getCampaignMetrics,
  getCampaignAnalytics,
};



