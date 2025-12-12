// ads-reports.router.js
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const Papa = require('papaparse');
const OpenAI = require('openai');
const { nanoid } = require('nanoid');

const router = express.Router();
const upload = multer({ dest: 'uploads/' });
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// =====================
// Helpers / Utilidades
// =====================

/** 🔹 Convierte valores numéricos pero conserva texto si no es número. */
const parseValue = (value) => {
  if (value === undefined || value === null) return '';
  const clean = value.toString().trim();
  const num = Number(clean.replace(/[,$%]/g, ''));
  return isNaN(num) ? clean : num;
};

/** 🔹 Devuelve la primera columna que coincida con un patrón. */
const findColumn = (row, regexArray) =>
  Object.keys(row).find((k) => regexArray.some((r) => r.test(k))) || null;

/** 🔹 Guarda el último CSV procesado completo. */
const saveLastCSV = (filePath) => {
  const dest = path.join(process.cwd(), 'uploads', 'last_ads_report.csv');
  fs.copyFileSync(filePath, dest);
};

/** 🔹 Calcula días hasta el evento objetivo */
const getDaysUntilEvent = (targetDate = '2025-11-14') => {
  const now = new Date();
  const target = new Date(targetDate);
  const diff = target - now;
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
};

/** 🔹 Calcula estadísticas avanzadas de una campaña */
const calculateCampaignStats = (campaign) => {
  const efficiency = campaign.roas > 0 ? (campaign.spend / campaign.roas) : 0;
  const costPerATC = campaign.addToCarts > 0 ? campaign.spend / campaign.addToCarts : 0;
  const costPerCheckout = campaign.checkouts > 0 ? campaign.spend / campaign.checkouts : 0;

  return {
    ...campaign,
    efficiency,
    costPerATC,
    costPerCheckout,
    conversionVelocity: campaign.purchaseRate * campaign.checkoutRate * campaign.addToCartRate,
  };
};

/** 🔹 Detecta anomalías en las métricas */
const detectAnomalies = (campaigns) => {
  const anomalies = [];
  if (!campaigns.length) return anomalies;

  const avgCTR = campaigns.reduce((sum, c) => sum + c.ctr, 0) / campaigns.length || 0;
  const avgROAS = campaigns.reduce((sum, c) => sum + c.roas, 0) / campaigns.length || 0;
  const avgAddToCartRate = campaigns.reduce((sum, c) => sum + c.addToCartRate, 0) / campaigns.length || 0;

  campaigns.forEach((campaign) => {
    // CTR muy alto pero ROAS muy bajo
    if (avgCTR > 0 && avgROAS > 0 && campaign.ctr > avgCTR * 1.5 && campaign.roas < avgROAS * 0.5) {
      anomalies.push({
        campaign: campaign.name,
        type: 'high_ctr_low_roas',
        severity: 'high',
        description: `CTR ${campaign.ctr.toFixed(2)}% (${((campaign.ctr / (avgCTR || 1) - 1) * 100).toFixed(0)}% arriba del promedio) pero ROAS ${campaign.roas.toFixed(2)}x (${((1 - campaign.roas / (avgROAS || 1)) * 100).toFixed(0)}% abajo del promedio)`,
        recommendation: 'Revisar landing page y promesa creativa; alinear expectativa → oferta.'
      });
    }

    // ROAS extremadamente alto - oportunidad de escalar
    if (avgROAS > 0 && campaign.roas > avgROAS * 2 && campaign.spend < 1000) {
      anomalies.push({
        campaign: campaign.name,
        type: 'high_roas_low_spend',
        severity: 'opportunity',
        description: `ROAS ${campaign.roas.toFixed(2)}x (${((campaign.roas / (avgROAS || 1) - 1) * 100).toFixed(0)}% arriba) con solo $${campaign.spend.toFixed(2)} gastado`,
        recommendation: 'Escalar presupuesto 2–3× de forma controlada con límites diarios.'
      });
    }

    // Spend alto pero performance pobre
    if (campaign.spend > 500 && campaign.roas < 1.5) {
      anomalies.push({
        campaign: campaign.name,
        type: 'high_spend_low_performance',
        severity: 'critical',
        description: `$${campaign.spend.toFixed(2)} gastado pero ROAS ${campaign.roas.toFixed(2)}x`,
        recommendation: 'Pausar/rediseñar creativos y revisar segmentación/landing.'
      });
    }
  });

  return anomalies;
};

/** 🔹 Genera recomendaciones de budget allocation */
const generateBudgetAllocation = (campaigns, totalBudget = 5000) => {
  const scoredCampaigns = campaigns.map((c) => ({
    ...c,
    score: c.roas * (c.ctr / 100) * (c.addToCartRate / 100),
  })).sort((a, b) => b.score - a.score);

  const sTier = scoredCampaigns.filter((c) => c.score > 0.5);
  const aTier = scoredCampaigns.filter((c) => c.score >= 0.2 && c.score <= 0.5);
  const bTier = scoredCampaigns.filter((c) => c.score >= 0.1 && c.score < 0.2);

  const allocation = [];
  const sTierBudget = sTier.length ? totalBudget * 0.6 : 0;
  const aTierBudget = aTier.length ? totalBudget * 0.3 : 0;
  const bTierBudget = bTier.length ? totalBudget * 0.1 : 0;

  if (sTier.length) {
    const each = sTierBudget / sTier.length;
    sTier.forEach((c) => {
      allocation.push({
        campaign: c.name,
        tier: 'S',
        currentSpend: c.spend.toFixed(2),
        recommendedBudget: each.toFixed(2),
        expectedROAS: c.roas.toFixed(2),
        projectedRevenue: (each * c.roas).toFixed(2),
        action: 'Scale agresivamente'
      });
    });
  }

  if (aTier.length) {
    const each = aTierBudget / aTier.length;
    aTier.forEach((c) => {
      allocation.push({
        campaign: c.name,
        tier: 'A',
        currentSpend: c.spend.toFixed(2),
        recommendedBudget: each.toFixed(2),
        expectedROAS: c.roas.toFixed(2),
        projectedRevenue: (each * c.roas).toFixed(2),
        action: 'Mantener y optimizar'
      });
    });
  }

  if (bTier.length) {
    const each = bTierBudget / bTier.length;
    bTier.forEach((c) => {
      allocation.push({
        campaign: c.name,
        tier: 'B',
        currentSpend: c.spend.toFixed(2),
        recommendedBudget: each.toFixed(2),
        expectedROAS: c.roas.toFixed(2),
        projectedRevenue: (each * c.roas).toFixed(2),
        action: 'Test conservador'
      });
    });
  }

  const totalProjectedRevenue = allocation.reduce((sum, a) => sum + parseFloat(a.projectedRevenue), 0);
  const totalProjectedROI = ((totalProjectedRevenue - totalBudget) / totalBudget) * 100;

  return {
    allocations: allocation,
    summary: {
      totalBudget: totalBudget.toFixed(2),
      projectedRevenue: totalProjectedRevenue.toFixed(2),
      projectedROI: totalProjectedROI.toFixed(2) + '%',
      sTierCampaigns: sTier.length,
      aTierCampaigns: aTier.length,
      bTierCampaigns: bTier.length
    }
  };
};

// ========================
// Job queue en memoria
// ========================
const jobs = new Map(); // jobId -> { status: 'processing'|'done'|'error', result?, error?, statusCode? }

/** Runner: ejecuta TODO el análisis y devuelve JSON final (sin res). */
async function runMomentumAnalysis({ useAI = true } = {}) {
  const lastFile = path.join(process.cwd(), 'uploads', 'last_ads_report.csv');
  if (!fs.existsSync(lastFile)) {
    const e = new Error('No hay un CSV procesado previamente.');
    e.status = 404;
    throw e;
  }

  // Cargar CSV completo
  const fileContent = fs.readFileSync(lastFile, 'utf8');
  const { data: rows } = Papa.parse(fileContent, { header: true, skipEmptyLines: true });

  if (!rows || !rows.length) {
    const e = new Error('CSV vacío o inválido.');
    e.status = 400;
    throw e;
  }

  // Limpieza
  const cleaned = rows.map((row) => {
    const c = {};
    for (const key in row) {
      c[key.trim().replace(/^"|"$/g, '')] = parseValue(row[key]);
    }
    return c;
  });

  // Construcción de campañas
  const campaigns = cleaned.map((row) => {
    const clicks = parseFloat(row['Link clicks']) || 0;
    const impressions = parseFloat(row['Impressions']) || 0;
    const addToCarts = parseInt(row['Adds to cart']) || 0;
    const checkouts = parseInt(row['Checkouts initiated']) || 0;
    const purchases = parseInt(row['Results']) || 0;
    const spend = parseFloat(row['Amount spent (USD)']) || 0;
    const roas = parseFloat(row['Purchase ROAS (return on ad spend)']) || 0;

    return {
      name: row['Campaign name'] || 'Sin nombre',
      spend,
      clicks,
      impressions,
      addToCarts,
      checkouts,
      purchases,
      roas,
      ctr: impressions > 0 ? (clicks / impressions) * 100 : 0,
      addToCartRate: clicks > 0 ? (addToCarts / clicks) * 100 : 0,
      checkoutRate: addToCarts > 0 ? (checkouts / addToCarts) * 100 : 0,
      purchaseRate: checkouts > 0 ? (purchases / checkouts) * 100 : 0,
    };
  });

  const campaignsWithStats = campaigns.map(calculateCampaignStats);

  // Métricas globales
  const totalSpend = campaigns.reduce((sum, c) => sum + c.spend, 0);
  const totalClicks = campaigns.reduce((sum, c) => sum + c.clicks, 0);
  const totalATCs = campaigns.reduce((sum, c) => sum + c.addToCarts, 0);
  const totalCheckouts = campaigns.reduce((sum, c) => sum + c.checkouts, 0);
  const totalPurchases = campaigns.reduce((sum, c) => sum + c.purchases, 0);
  const totalImpressions = campaigns.reduce((sum, c) => sum + c.impressions, 0);
  const avgCTR = campaigns.length ? campaigns.reduce((sum, c) => sum + c.ctr, 0) / campaigns.length : 0;
  const avgROAS = campaigns.length ? campaigns.reduce((sum, c) => sum + c.roas, 0) / campaigns.length : 0;
  const avgAddToCartRate = campaigns.length ? campaigns.reduce((sum, c) => sum + c.addToCartRate, 0) / campaigns.length : 0;

  const globalAddToCartRate = totalClicks > 0 ? (totalATCs / totalClicks) * 100 : 0;
  const globalCheckoutRate = totalATCs > 0 ? (totalCheckouts / totalATCs) * 100 : 0;
  const globalPurchaseRate = totalCheckouts > 0 ? (totalPurchases / totalCheckouts) * 100 : 0;

  const anomalies = detectAnomalies(campaignsWithStats);
  const budgetAllocation = generateBudgetAllocation(campaignsWithStats, 5000);
  const daysUntilPickleDay = getDaysUntilEvent('2025-11-14');

  // Si no usamos IA (modo rápido)
  if (!useAI) {
    return {
      executiveSummary: {
        overallHealth: avgROAS >= 2 ? '🟢 Bueno' : avgROAS >= 1 ? '🟡 Aceptable' : '🔴 Crítico',
        keyTakeaway: avgROAS >= 2 ? 'Buen rendimiento con margen para escalar.' : 'Optimizar embudo/creativos antes de escalar.',
        urgentActions: anomalies.filter(a => a.severity === 'critical').length
      },
      countdown: {
        daysUntilEvent: daysUntilPickleDay,
        eventDate: '2025-11-14',
        eventName: 'National Pickle Day',
        phase: daysUntilPickleDay <= 3 ? 'CRÍTICA' : daysUntilPickleDay <= 7 ? 'PRE-EVENTO' : 'CALENTAMIENTO'
      },
      anomalies,
      budgetOptimizer: {
        totalRecommended: budgetAllocation.summary.totalBudget,
        distribution: {
          sTier: { percentage: 60, amount: Number(budgetAllocation.summary.totalBudget) * 0.6, campaigns: campaignsWithStats.sort((a,b)=>b.score-a.score).filter(c=>c.score>0.5).map(c=>c.name), action: 'Scale agresivamente 2-3x' },
          aTier: { percentage: 30, amount: Number(budgetAllocation.summary.totalBudget) * 0.3, campaigns: campaignsWithStats.sort((a,b)=>b.score-a.score).filter(c=>c.score>=0.2 && c.score<=0.5).map(c=>c.name), action: 'Mantener y optimizar' },
          bTier: { percentage: 10, amount: Number(budgetAllocation.summary.totalBudget) * 0.1, campaigns: campaignsWithStats.sort((a,b)=>b.score-a.score).filter(c=>c.score>=0.1 && c.score<0.2).map(c=>c.name), action: 'Test conservador' },
        },
        projectedROI: budgetAllocation.summary.projectedROI,
        expectedRevenue: budgetAllocation.summary.projectedRevenue
      },
      globalMetrics: {
        campaigns: campaigns.length,
        totalSpend: totalSpend.toFixed(2),
        totalImpressions: totalImpressions.toLocaleString(),
        totalClicks: totalClicks.toLocaleString(),
        avgCTR: avgCTR.toFixed(2),
        avgROAS: avgROAS.toFixed(2),
        avgAddToCartRate: avgAddToCartRate.toFixed(2),
        globalAddToCartRate: globalAddToCartRate.toFixed(2),
        globalCheckoutRate: globalCheckoutRate.toFixed(2),
        globalPurchaseRate: globalPurchaseRate.toFixed(2),
      },
      topCampaigns: campaigns
        .sort((a, b) => b.roas - a.roas)
        .slice(0, 10)
        .map((c) => ({
          name: c.name,
          spend: c.spend.toFixed(2),
          impressions: c.impressions.toLocaleString(),
          clicks: c.clicks,
          ctr: c.ctr.toFixed(2),
          addToCartRate: c.addToCartRate.toFixed(2),
          checkoutRate: c.checkoutRate.toFixed(2),
          purchaseRate: c.purchaseRate.toFixed(2),
          roas: c.roas.toFixed(2),
        })),
      metadata: {
        analyzedAt: new Date().toISOString(),
        daysUntilEvent: daysUntilPickleDay,
        dataQuality: campaigns.length >= 5 ? 'high' : campaigns.length >= 3 ? 'medium' : 'low',
        analysisVersion: '3.0.0-pro',
        mode: 'fast'
      }
    };
  }

  // ====== Prompt resumido (para velocidad/timeout) ======
  const top = campaignsWithStats.sort((a,b)=>b.roas-a.roas).slice(0, 8);
  const campaignsList = top.map(c =>
    `• ${c.name}: Spend $${c.spend.toFixed(2)} | CTR ${c.ctr.toFixed(2)}% | ROAS ${c.roas.toFixed(2)}x | ATC ${c.addToCarts} → CO ${c.checkouts} → PU ${c.purchases}`
  ).join('\n');

  const anomaliesSummary = anomalies.length
    ? anomalies.map(a => `- [${a.severity.toUpperCase()}] ${a.campaign}: ${a.description}`).join('\n')
    : 'Sin anomalías críticas';

  const context = `
Cliente: Jersey Pickles (NJ) | Evento: National Pickle Day (2025-11-14) | Días: ${daysUntilPickleDay}
Global: Spend $${totalSpend.toFixed(2)} | CTR ${avgCTR.toFixed(2)}% | ROAS ${avgROAS.toFixed(2)}x
Embudo: ATC ${globalAddToCartRate.toFixed(2)}% | CO ${globalCheckoutRate.toFixed(2)}% | Purchase ${globalPurchaseRate.toFixed(2)}%
Anomalías:
${anomaliesSummary}
Top campañas:
${campaignsList}
Devuelve SOLO JSON válido con todos los bloques solicitados (executiveSummary, countdown, momentumScore, weekOverWeek, waitingBehavior, funnelAnalysis, predictions, budgetOptimizer, recommendations, abTestSuggestions, campaignTiers, anomalies, competitiveContext, narrative).
`;

  // ====== Llamada a OpenAI con límites controlados ======
  const OPENAI_TIMEOUT_MS = 24000;
  const aiReq = client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: 'Eres analista senior de performance marketing. Responde SOLO JSON válido.' },
      { role: 'user', content: context }
    ],
    response_format: { type: 'json_object' },
    temperature: 0.5,
    max_tokens: 1600
  });

  const timeout = new Promise((_,rej)=>setTimeout(()=>rej(new Error('OpenAI timeout')), OPENAI_TIMEOUT_MS));
  const aiResponse = await Promise.race([aiReq, timeout]);

  let analysis = {};
  try {
    analysis = JSON.parse(aiResponse.choices[0]?.message?.content || '{}');
  } catch (e) {
    const err = new Error('Error al parsear respuesta de IA');
    err.status = 502;
    throw err;
  }

  // Enriquecer con métricas propias (como en tu versión anterior)
  analysis.globalMetrics = {
    campaigns: campaigns.length,
    totalSpend: totalSpend.toFixed(2),
    totalImpressions: totalImpressions.toLocaleString(),
    totalClicks: totalClicks.toLocaleString(),
    avgCTR: avgCTR.toFixed(2),
    avgROAS: avgROAS.toFixed(2),
    avgAddToCartRate: avgAddToCartRate.toFixed(2),
    globalAddToCartRate: globalAddToCartRate.toFixed(2),
    globalCheckoutRate: globalCheckoutRate.toFixed(2),
    globalPurchaseRate: globalPurchaseRate.toFixed(2),
  };

  analysis.topCampaigns = campaigns
    .sort((a, b) => b.roas - a.roas)
    .slice(0, 10)
    .map((c) => ({
      name: c.name,
      spend: c.spend.toFixed(2),
      impressions: c.impressions.toLocaleString(),
      clicks: c.clicks,
      ctr: c.ctr.toFixed(2),
      addToCartRate: c.addToCartRate.toFixed(2),
      checkoutRate: c.checkoutRate.toFixed(2),
      purchaseRate: c.purchaseRate.toFixed(2),
      roas: c.roas.toFixed(2),
    }));

  analysis.metadata = {
    analyzedAt: new Date().toISOString(),
    daysUntilEvent: daysUntilPickleDay,
    dataQuality: campaigns.length >= 5 ? 'high' : campaigns.length >= 3 ? 'medium' : 'low',
    analysisVersion: '3.0.0-pro'
  };

  return analysis;
}

// ============================
// Rutas públicas del módulo
// ============================

/* =========================================================================
   🧾 RUTA 1: SUBIR CSV COMPLETO
   ========================================================================= */
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    const filePath = req.file.path;

    // Leer CSV completo con PapaParse
    const fileContent = fs.readFileSync(filePath, 'utf8');
    const { data: rows } = Papa.parse(fileContent, {
      header: true,
      skipEmptyLines: true,
    });

    if (!rows || !rows.length) {
      return res.status(400).json({ error: 'Archivo CSV vacío o inválido.' });
    }

    // Limpieza de datos
    const cleanedRows = rows.map((row) => {
      const cleaned = {};
      for (const key in row) {
        cleaned[key.trim().replace(/^"|"$/g, '')] = parseValue(row[key]);
      }
      return cleaned;
    });

    // Detección automática (por si quieres usar estos datos en el front)
    const spendKey = findColumn(cleanedRows[0], [/amount spent/i]);
    const impressionsKey = findColumn(cleanedRows[0], [/impressions/i]);
    const clicksKey = findColumn(cleanedRows[0], [/link clicks/i]);
    const resultsKey = findColumn(cleanedRows[0], [/^results$/i]);
    const roasKey = findColumn(cleanedRows[0], [/purchase roas/i]);
    const conversionValueKey = findColumn(cleanedRows[0], [/conversion value/i]);

    // Agregados
    const totalSpend = cleanedRows.reduce((sum, r) => sum + (parseFloat(r[spendKey]) || 0), 0);
    const totalImpressions = cleanedRows.reduce((sum, r) => sum + (parseFloat(r[impressionsKey]) || 0), 0);
    const totalClicks = cleanedRows.reduce((sum, r) => sum + (parseFloat(r[clicksKey]) || 0), 0);
    const totalResults = cleanedRows.reduce((sum, r) => sum + (parseFloat(r[resultsKey]) || 0), 0);
    const totalConversionValue = cleanedRows.reduce((sum, r) => sum + (parseFloat(r[conversionValueKey]) || 0), 0);

    const validROAS = cleanedRows
      .map((r) => parseFloat(r[roasKey]))
      .filter((v) => !isNaN(v) && v > 0);

    const avgROAS =
      validROAS.length > 0
        ? validROAS.reduce((a, b) => a + b, 0) / validROAS.length
        : totalSpend > 0
        ? totalConversionValue / totalSpend
        : 0;

    const summary = {
      totalRows: cleanedRows.length,
      totalSpend,
      totalImpressions,
      totalClicks,
      avgCTR: totalImpressions ? (totalClicks / totalImpressions) * 100 : 0,
      avgCPC: totalClicks ? totalSpend / totalClicks : 0,
      avgCPA: totalResults ? totalSpend / totalResults : 0,
      avgROAS,
    };

    // Guardamos CSV completo
    saveLastCSV(filePath);

    // Respondemos con resumen
    res.json({ message: '✅ CSV procesado correctamente', summary });

    // Limpieza temporal
    fs.unlinkSync(filePath);
  } catch (err) {
    console.error('❌ Error procesando CSV:', err);
    res.status(500).json({ error: 'Error al procesar archivo CSV' });
  }
});

/* =========================================================================
   🤖 RUTA 2A: INICIAR JOB (no bloquea 30s)
   ========================================================================= */
router.post('/momentum/ai/start', async (req, res) => {
  try {
    const jobId = nanoid();
    jobs.set(jobId, { status: 'processing' });
    res.json({ jobId, status: 'processing' });

    // Corre en background
    setImmediate(async () => {
      try {
        const result = await runMomentumAnalysis({ useAI: true });
        jobs.set(jobId, { status: 'done', result });
      } catch (err) {
        jobs.set(jobId, {
          status: 'error',
          error: err.message || 'Error desconocido',
          statusCode: err.status || 500
        });
      } finally {
        // Autolimpieza a los 15 minutos
        setTimeout(() => jobs.delete(jobId), 15 * 60 * 1000);
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'No se pudo iniciar el análisis.' });
  }
});

/* =========================================================================
   🤖 RUTA 2B: STATUS DEL JOB
   ========================================================================= */
router.get('/momentum/ai/status/:jobId', (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job no encontrado' });
  res.json(job);
});

/* =========================================================================
   🤖 RUTA 2C: LEGACY GET (rápido o completo)
   - GET /momentum/ai?fast=1  → modo rápido (sin IA)
   - GET /momentum/ai         → intenta IA en línea (puede acercarse a 30s)
   ========================================================================= */
router.get('/momentum/ai', async (req, res) => {
  const startTime = Date.now();
  console.log('⏱️ [START] Análisis IA iniciado (legacy GET)');

  try {
    const fast = req.query.fast === '1';
    const result = await runMomentumAnalysis({ useAI: !fast });
    console.log(`✅ [TOTAL] Análisis completado en ${Date.now() - startTime}ms`);
    res.json(result);
  } catch (err) {
    console.error(`❌ [ERROR] Falló en ${Date.now() - startTime}ms:`, err);
    res.status(err.status || 500).json({ error: err.message || 'Error interno al generar análisis con IA.' });
  }
});

/* =========================================================================
   🟢 RUTA BASE
   ========================================================================= */
router.get('/', (req, res) => {
  res.json({
    message: '🧾 Jersey Pickles - AI Marketing Intelligence API',
    version: '3.0.0-pro',
    endpoints: {
      upload: { method: 'POST', path: '/upload', description: 'Subir CSV de Meta Ads Manager' },
      ai: {
        method: 'GET',
        path: '/momentum/ai',
        description: 'Análisis (usar ?fast=1 para modo rápido sin IA)',
        features: [
          'Momentum Score con tendencias',
          'Week-over-week comparisons',
          'Budget optimizer con ROI projection',
          'Anomaly detection',
          'A/B test suggestions',
          'Funnel analysis profundo',
          'Predictions con confidence intervals',
          'Campaign tier classification',
          'Executive summary',
        ],
      },
      aiStart: { method: 'POST', path: '/momentum/ai/start', description: 'Inicia job asíncrono' },
      aiStatus: { method: 'GET', path: '/momentum/ai/status/:jobId', description: 'Consulta estado/resultados del job' }
    },
    status: 'operational',
  });
});

module.exports = router;
