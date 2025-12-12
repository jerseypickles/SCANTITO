// src/routes/metaAdsRoutes.js
const express = require('express');
const axios = require('axios');
const router = express.Router();

// 🔥 SERVICIOS ACTUALIZADOS
const aiScalingEngine = require('../services/aiScalingEngine');
const dataCollector = require('../services/dataCollector');
const scalingPlanner = require('../services/scalingPlanner');

// ═══════════════════════════════════════════════════════════════
// 🌍 CONFIG
// ═══════════════════════════════════════════════════════════════
const META_ACCESS_TOKEN = process.env.META_ACCESS_TOKEN;
const AD_ACCOUNT_ID = process.env.AD_ACCOUNT_ID;
const META_API_VERSION = 'v19.0';

// ═══════════════════════════════════════════════════════════════
// 🛠️ HELPERS
// ═══════════════════════════════════════════════════════════════

/**
 * Fetch Meta API con manejo de errores
 */
async function fetchMetaAPI(endpoint, params = {}) {
  try {
    const response = await axios.get(
      `https://graph.facebook.com/${META_API_VERSION}/${endpoint}`,
      {
        params: {
          access_token: META_ACCESS_TOKEN,
          ...params
        }
      }
    );
    return response.data;
  } catch (error) {
    console.error(`❌ [Meta API] Error en ${endpoint}:`, error.response?.data || error.message);
    throw error;
  }
}

/**
 * Extraer métricas de insights de Meta
 */
function extractMetricsFromInsights(insights) {
  const spend = parseFloat(insights.spend || 0);
  const revenue = parseFloat(
    insights.action_values?.find(a => a.action_type === 'purchase')?.value || 0
  );
  const purchases = parseInt(
    insights.actions?.find(a => a.action_type === 'purchase')?.value || 0
  );
  const addToCart = parseInt(
    insights.actions?.find(a => a.action_type === 'add_to_cart')?.value || 0
  );
  const initiateCheckout = parseInt(
    insights.actions?.find(a => a.action_type === 'initiate_checkout')?.value || 0
  );

  return {
    spend,
    revenue,
    purchases,
    addToCart,
    initiateCheckout,
    roas: spend > 0 ? revenue / spend : 0,
    cpa: purchases > 0 ? spend / purchases : 0,
    impressions: parseInt(insights.impressions || 0),
    clicks: parseInt(insights.clicks || 0),
    ctr: parseFloat(insights.ctr || 0),
    cpc: parseFloat(insights.cpc || 0),
    cpm: parseFloat(insights.cpm || 0),
    frequency: parseFloat(insights.frequency || 0),
    reach: parseInt(insights.reach || 0)
  };
}

/**
 * Convertir campañas de Meta a formato interno
 */
function convertMetaCampaignsToInternal(campaigns) {
  return campaigns.map(campaign => ({
    id: campaign.id,
    name: campaign.name,
    spend: campaign.metrics?.spend || 0,
    clicks: campaign.metrics?.clicks || 0,
    impressions: campaign.metrics?.impressions || 0,
    addToCarts: campaign.metrics?.addToCart || 0,
    checkouts: campaign.metrics?.initiateCheckout || 0,
    purchases: campaign.metrics?.purchases || 0,
    roas: campaign.metrics?.roas || 0,
    frequency: campaign.metrics?.frequency || null,
    ctr: campaign.metrics?.ctr || 0,
    addToCartRate: campaign.metrics?.clicks > 0 
      ? (campaign.metrics.addToCart / campaign.metrics.clicks) * 100 
      : 0,
    checkoutRate: campaign.metrics?.addToCart > 0 
      ? (campaign.metrics.initiateCheckout / campaign.metrics.addToCart) * 100 
      : 0,
    purchaseRate: campaign.metrics?.initiateCheckout > 0 
      ? (campaign.metrics.purchases / campaign.metrics.initiateCheckout) * 100 
      : 0,
  }));
}

// ═══════════════════════════════════════════════════════════════
// 📊 CORE DATA ENDPOINTS
// ═══════════════════════════════════════════════════════════════

/**
 * GET /campaigns
 * Lista todas las campañas activas con métricas básicas
 */
router.get('/campaigns', async (req, res) => {
  try {
    const campaignsData = await fetchMetaAPI(`${AD_ACCOUNT_ID}/campaigns`, {
      fields: 'id,name,status,daily_budget,lifetime_budget,effective_status,objective'
    });

    const campaigns = campaignsData.data.filter(c => c.status === 'ACTIVE');

    // Enriquecer con métricas de últimos 7 días
    const enriched = await Promise.all(
      campaigns.map(async (campaign) => {
        try {
          const insightsData = await fetchMetaAPI(`${campaign.id}/insights`, {
            fields: 'spend,impressions,clicks,ctr,cpc,frequency,reach,actions,action_values',
            date_preset: 'last_7d'
          });

          const insights = insightsData.data[0] || {};
          const metrics = extractMetricsFromInsights(insights);
          
          // ✅ DIVIDIR POR 7 PARA OBTENER PROMEDIO DIARIO
          const dailyAvg = {
            spend: metrics.spend / 7,
            revenue: metrics.revenue / 7,
            purchases: metrics.purchases / 7,
            impressions: metrics.impressions / 7,
            clicks: metrics.clicks / 7,
            reach: metrics.reach / 7,
          };

          return {
            id: campaign.id,
            name: campaign.name,
            status: campaign.effective_status,
            objective: campaign.objective,
            daily_budget: parseFloat(campaign.daily_budget || 0) / 100, // ✅ Meta devuelve en centavos
            last_7d: {
              // Promedios diarios
              spend: dailyAvg.spend.toFixed(2),
              revenue: dailyAvg.revenue.toFixed(2),
              roas: metrics.roas.toFixed(2), // ROAS no se promedia
              purchases: Math.round(dailyAvg.purchases),
              cpa: metrics.cpa.toFixed(2),
              ctr: metrics.ctr.toFixed(2),
              frequency: metrics.frequency.toFixed(2),
              reach: Math.round(dailyAvg.reach),
              
              // Totales de 7 días (para referencia)
              total_spend: metrics.spend.toFixed(2),
              total_revenue: metrics.revenue.toFixed(2),
              total_purchases: metrics.purchases,
            },
          };
        } catch (err) {
          return {
            id: campaign.id,
            name: campaign.name,
            status: campaign.effective_status,
            error: 'Unable to fetch insights',
          };
        }
      })
    );

    res.json({
      total: enriched.length,
      campaigns: enriched,
    });
  } catch (err) {
    console.error('❌ Error fetching campaigns:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch campaigns' });
  }
});

/**
 * GET /campaigns/:campaign_id/detailed-metrics
 * Métricas detalladas día por día
 */
router.get('/campaigns/:campaign_id/detailed-metrics', async (req, res) => {
  try {
    const { campaign_id } = req.params;
    const { since, until } = req.query;

    const insightsData = await fetchMetaAPI(`${campaign_id}/insights`, {
      fields: 'date_start,date_stop,spend,impressions,clicks,ctr,cpc,cpm,frequency,reach,actions,action_values',
      time_increment: 1,
      time_range: JSON.stringify({
        since: since || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        until: until || new Date().toISOString().split('T')[0],
      })
    });

    const dailyData = insightsData.data.map(day => {
      const metrics = extractMetricsFromInsights(day);
      
      return {
        date: day.date_start,
        spend: metrics.spend.toFixed(2),
        revenue: metrics.revenue.toFixed(2),
        roas: metrics.roas.toFixed(2),
        purchases: metrics.purchases,
        cpa: metrics.cpa.toFixed(2),
        impressions: metrics.impressions,
        clicks: metrics.clicks,
        ctr: metrics.ctr.toFixed(2),
        cpc: metrics.cpc.toFixed(2),
        cpm: metrics.cpm.toFixed(2),
        frequency: metrics.frequency.toFixed(2),
        reach: metrics.reach,
        add_to_cart: metrics.addToCart,
        initiate_checkout: metrics.initiateCheckout,
        conversion_rate: metrics.clicks > 0 
          ? ((metrics.purchases / metrics.clicks) * 100).toFixed(2)
          : '0.00',
      };
    });

    res.json({
      campaign_id,
      period: {
        since: since || 'last_30_days',
        until: until || 'today',
      },
      daily_data: dailyData,
      summary: {
        total_spend: dailyData.reduce((sum, d) => sum + parseFloat(d.spend), 0).toFixed(2),
        total_revenue: dailyData.reduce((sum, d) => sum + parseFloat(d.revenue), 0).toFixed(2),
        total_purchases: dailyData.reduce((sum, d) => sum + d.purchases, 0),
        avg_roas: (dailyData.reduce((sum, d) => sum + parseFloat(d.roas), 0) / dailyData.length).toFixed(2),
        avg_cpa: (dailyData.reduce((sum, d) => sum + parseFloat(d.cpa), 0) / dailyData.length).toFixed(2),
      },
    });
  } catch (err) {
    console.error('❌ Error fetching detailed metrics:', err);
    res.status(500).json({ error: 'Failed to fetch detailed metrics' });
  }
});

// ═══════════════════════════════════════════════════════════════
// 🚀 SCALING ANALYSIS (con servicios nuevos)
// ═══════════════════════════════════════════════════════════════

/**
 * POST /scaling/analyze-all
 * 🔥 ANÁLISIS COMPLETO DE TODAS LAS CAMPAÑAS ACTIVAS
 */
router.post('/scaling/analyze-all', async (req, res) => {
  const startTime = Date.now();
  console.log('🚀 [Scaling Analysis] Iniciando análisis completo...');

  try {
    const useAI = req.body.useAI !== false;

    // 1. Obtener todas las campañas activas
    const campaignsData = await fetchMetaAPI(`${AD_ACCOUNT_ID}/campaigns`, {
      fields: 'id,name,status'
    });

    const activeCampaigns = campaignsData.data.filter(c => c.status === 'ACTIVE');

    // 2. Obtener métricas de cada campaña
    const campaignsWithMetrics = await Promise.all(
      activeCampaigns.map(async (campaign) => {
        try {
          const insightsData = await fetchMetaAPI(`${campaign.id}/insights`, {
            fields: 'spend,impressions,clicks,frequency,actions,action_values',
            date_preset: 'last_7d'
          });

          const insights = insightsData.data[0] || {};
          const metrics = extractMetricsFromInsights(insights);

          return {
            id: campaign.id,
            name: campaign.name,
            ...metrics
          };
        } catch (err) {
          console.error(`⚠️ No se pudieron obtener métricas de ${campaign.name}`);
          return null;
        }
      })
    );

    const validCampaigns = campaignsWithMetrics.filter(c => c !== null);

    // 3. Convertir a formato interno y analizar
    const internalFormat = convertMetaCampaignsToInternal(
      validCampaigns.map(c => ({
        id: c.id,
        name: c.name,
        metrics: c
      }))
    );

    // 4. Ejecutar análisis con aiScalingEngine
    const analysis = await aiScalingEngine.generateScalingIntelligence(internalFormat, { useAI });

    console.log(`✅ [Scaling Analysis] Completado en ${Date.now() - startTime}ms`);
    res.json(analysis);

  } catch (err) {
    console.error(`❌ [Scaling Analysis] Error:`, err);
    res.status(500).json({ 
      error: 'Error en análisis de escalamiento',
      details: err.message 
    });
  }
});

/**
 * POST /scaling/analyze/:campaign_id
 * 🎯 ANÁLISIS DE UNA CAMPAÑA ESPECÍFICA
 */
router.post('/scaling/analyze/:campaign_id', async (req, res) => {
  const startTime = Date.now();
  console.log('🎯 [Campaign Scaling] Analizando campaña específica...');

  try {
    const { campaign_id } = req.params;
    const useAI = req.body.useAI !== false;

    // 1. Obtener info de la campaña
    const campaignData = await fetchMetaAPI(campaign_id, {
      fields: 'id,name'
    });

    // 2. Obtener métricas detalladas (últimos 7 días)
    const insightsData = await fetchMetaAPI(`${campaign_id}/insights`, {
      fields: 'spend,impressions,clicks,ctr,frequency,reach,actions,action_values',
      date_preset: 'last_7d'
    });

    const insights = insightsData.data[0] || {};
    const metrics = extractMetricsFromInsights(insights);

    // 3. Convertir a formato interno
    const campaign = {
      id: campaign_id,
      name: campaignData.name,
      spend: metrics.spend,
      clicks: metrics.clicks,
      impressions: metrics.impressions,
      addToCarts: metrics.addToCart,
      checkouts: metrics.initiateCheckout,
      purchases: metrics.purchases,
      roas: metrics.roas,
      frequency: metrics.frequency,
      ctr: metrics.ctr,
      addToCartRate: metrics.clicks > 0 ? (metrics.addToCart / metrics.clicks) * 100 : 0,
      checkoutRate: metrics.addToCart > 0 ? (metrics.initiateCheckout / metrics.addToCart) * 100 : 0,
      purchaseRate: metrics.initiateCheckout > 0 ? (metrics.purchases / metrics.initiateCheckout) * 100 : 0,
    };

    // 4. Analizar con aiScalingEngine
    const analysis = await aiScalingEngine.generateScalingIntelligence([campaign], { useAI });

    console.log(`✅ [Campaign Scaling] Completado en ${Date.now() - startTime}ms`);
    res.json({
      campaign_id,
      campaign_name: campaignData.name,
      ...analysis
    });

  } catch (err) {
    console.error(`❌ [Campaign Scaling] Error:`, err);
    res.status(500).json({ 
      error: 'Error analizando campaña',
      details: err.message 
    });
  }
});

/**
 * POST /scaling/generate-plan/:campaign_id
 * 📋 GENERAR PLAN DE ESCALAMIENTO
 */
router.post('/scaling/generate-plan/:campaign_id', async (req, res) => {
  try {
    const { campaign_id } = req.params;
    const { target_budget_increase } = req.body;

    // 1. Obtener campaña y presupuesto actual
    const campaignData = await fetchMetaAPI(campaign_id, {
      fields: 'id,name,daily_budget'
    });

    const currentBudget = parseFloat(campaignData.daily_budget || 0);

    // 2. Obtener métricas para readiness check
    const insightsData = await fetchMetaAPI(`${campaign_id}/insights`, {
      fields: 'spend,frequency,actions,action_values',
      date_preset: 'last_7d'
    });

    const insights = insightsData.data[0] || {};
    const metrics = extractMetricsFromInsights(insights);

    // 3. Convertir a formato interno
    const campaign = {
      id: campaign_id,
      name: campaignData.name,
      spend: currentBudget,
      purchases: metrics.purchases,
      roas: metrics.roas,
      ctr: metrics.ctr,
      frequency: metrics.frequency,
      addToCartRate: 0,
      checkoutRate: 0,
      purchaseRate: 0
    };

    // 4. Calcular readiness score
    const readinessScore = aiScalingEngine.calculateReadinessScore(campaign);

    if (readinessScore < 60) {
      return res.json({
        can_scale: false,
        campaign_id,
        campaign_name: campaignData.name,
        readiness_score: readinessScore,
        reason: 'Campaña no cumple criterios mínimos de readiness',
        recommendation: 'Optimiza campaña primero antes de escalar'
      });
    }

    // 5. Generar plan con scalingPlanner
    const mathAnalysis = aiScalingEngine.performMathematicalAnalysis([campaign]);
    const plans = await scalingPlanner.generatePlans([campaign], mathAnalysis, null);

    res.json({
      campaign_id,
      campaign_name: campaignData.name,
      can_scale: true,
      readiness_score: readinessScore,
      current_budget: currentBudget.toFixed(2),
      ...plans.plans[0]
    });

  } catch (err) {
    console.error('❌ Error generating plan:', err);
    res.status(500).json({ 
      error: 'Error generando plan de escalamiento',
      details: err.message 
    });
  }
});

// ═══════════════════════════════════════════════════════════════
// 💾 DATA COLLECTION (Snapshots históricos)
// ═══════════════════════════════════════════════════════════════

/**
 * POST /data/collect-snapshot/:campaign_id
 * Guardar snapshot diario de campaña
 */
router.post('/data/collect-snapshot/:campaign_id', async (req, res) => {
  try {
    const { campaign_id } = req.params;

    const insightsData = await fetchMetaAPI(`${campaign_id}/insights`, {
      fields: 'spend,impressions,clicks,ctr,cpc,frequency,reach,actions,action_values',
      date_preset: 'today'
    });

    const todayData = insightsData.data[0] || {};
    const metrics = extractMetricsFromInsights(todayData);

    const snapshot = await dataCollector.saveSnapshot(campaign_id, metrics);

    res.json({
      success: true,
      message: 'Snapshot guardado correctamente',
      snapshot,
      tip: 'Automatiza esta llamada con un cron job diario'
    });

  } catch (err) {
    console.error('❌ Error collecting snapshot:', err);
    res.status(500).json({ error: 'Error guardando snapshot' });
  }
});

/**
 * POST /data/collect-all-snapshots
 * Guardar snapshots de TODAS las campañas activas
 */
router.post('/data/collect-all-snapshots', async (req, res) => {
  try {
    const campaignsData = await fetchMetaAPI(`${AD_ACCOUNT_ID}/campaigns`, {
      fields: 'id,name,status'
    });

    const activeCampaigns = campaignsData.data.filter(c => c.status === 'ACTIVE');

    const results = await Promise.all(
      activeCampaigns.map(async (campaign) => {
        try {
          const insightsData = await fetchMetaAPI(`${campaign.id}/insights`, {
            fields: 'spend,impressions,clicks,ctr,frequency,actions,action_values',
            date_preset: 'today'
          });

          const todayData = insightsData.data[0] || {};
          const metrics = extractMetricsFromInsights(todayData);

          await dataCollector.saveSnapshot(campaign.id, metrics);

          return {
            campaign_id: campaign.id,
            campaign_name: campaign.name,
            status: 'success'
          };
        } catch (err) {
          return {
            campaign_id: campaign.id,
            campaign_name: campaign.name,
            status: 'error',
            error: err.message
          };
        }
      })
    );

    const successful = results.filter(r => r.status === 'success').length;
    const failed = results.filter(r => r.status === 'error').length;

    res.json({
      success: true,
      message: `Snapshots guardados: ${successful} exitosos, ${failed} fallidos`,
      results,
      tip: 'Programa esto con un cron job diario: 0 23 * * *'
    });

  } catch (err) {
    console.error('❌ Error collecting all snapshots:', err);
    res.status(500).json({ error: 'Error en colección masiva de snapshots' });
  }
});

/**
 * GET /campaigns/:campaign_id/trends
 * Obtener tendencias históricas de una campaña
 */
router.get('/campaigns/:campaign_id/trends', async (req, res) => {
  try {
    const { campaign_id } = req.params;
    const days = parseInt(req.query.days) || 7;

    if (days < 1 || days > 90) {
      return res.status(400).json({ error: 'Days debe estar entre 1 y 90' });
    }

    const trends = await dataCollector.calculateTrends(campaign_id, days);
    
    res.json(trends);

  } catch (err) {
    console.error('❌ Error calculando tendencias:', err);
    res.status(500).json({ error: 'Error calculando tendencias' });
  }
});

// ═══════════════════════════════════════════════════════════════
// 🏠 HOME / INFO
// ═══════════════════════════════════════════════════════════════

router.get('/', (req, res) => {
  res.json({
    message: '🚀 Jersey Pickles - Meta Ads Scaling Intelligence API',
    version: '4.0.0',
    endpoints: {
      campaigns: {
        list: 'GET /campaigns - Lista todas las campañas activas',
        details: 'GET /campaigns/:id/detailed-metrics - Métricas día por día',
        trends: 'GET /campaigns/:id/trends?days=7 - Tendencias históricas'
      },
      scaling: {
        analyzeAll: 'POST /scaling/analyze-all - Analiza todas las campañas',
        analyzeCampaign: 'POST /scaling/analyze/:id - Analiza campaña específica',
        generatePlan: 'POST /scaling/generate-plan/:id - Genera plan de escalamiento'
      },
      dataCollection: {
        snapshot: 'POST /data/collect-snapshot/:id - Guarda snapshot de campaña',
        snapshotAll: 'POST /data/collect-all-snapshots - Guarda todos los snapshots'
      }
    },
    config: {
      adAccount: AD_ACCOUNT_ID ? '✅ Configurado' : '❌ Falta AD_ACCOUNT_ID',
      accessToken: META_ACCESS_TOKEN ? '✅ Configurado' : '❌ Falta META_ACCESS_TOKEN'
    }
  });
});

module.exports = router;