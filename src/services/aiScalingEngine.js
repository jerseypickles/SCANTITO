// services/aiScalingEngine.js
const OpenAI = require('openai');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

class AIScalingEngine {
  
  /**
   * 🧠 ANÁLISIS COMPLETO DE ESCALAMIENTO CON IA
   */
  async generateScalingIntelligence(campaigns, options = {}) {
    const startTime = Date.now();
    console.log(`🚀 [AI Engine] Iniciando análisis de ${campaigns.length} campañas...`);

    try {
      // PASO 1: Análisis matemático
      const mathAnalysis = this.performMathematicalAnalysis(campaigns);
      
      // PASO 2: Clasificar por tier
      const tieredCampaigns = this.classifyCampaignsByTier(campaigns);
      
      // PASO 3: Detectar anomalías
      const anomalies = this.detectAnomalies(campaigns, mathAnalysis);
      
      // PASO 4: Generar planes de escalamiento
      const scalingPlans = this.generateScalingPlans(tieredCampaigns.sTier, mathAnalysis);
      
      // PASO 5: Insights de IA (opcional)
      let aiInsights = null;
      const topCampaigns = tieredCampaigns.sTier.concat(tieredCampaigns.aTier);
      
      if (options.useAI && topCampaigns.length > 0) {
        aiInsights = await this.generateAIInsights(topCampaigns, mathAnalysis);
      }
      
      console.log(`✅ [AI Engine] Completado en ${Date.now() - startTime}ms`);
      
      return {
        overview: {
          totalCampaigns: campaigns.length,
          readyToScale: tieredCampaigns.sTier.length,
          needsOptimization: tieredCampaigns.bTier.length + tieredCampaigns.cTier.length,
          criticalIssues: anomalies.filter(a => a.severity === 'critical').length,
        },
        
        mathematicalAnalysis: mathAnalysis,
        
        campaignTiers: {
          sTier: tieredCampaigns.sTier.map(c => ({
            name: c.name,
            readinessScore: c.readinessScore,
            projectedROI: c.projectedROI,
            recommendation: 'ESCALAR AGRESIVAMENTE'
          })),
          aTier: tieredCampaigns.aTier.map(c => ({
            name: c.name,
            readinessScore: c.readinessScore,
            recommendation: 'ESCALAR MODERADAMENTE'
          })),
          bTier: tieredCampaigns.bTier.map(c => ({
            name: c.name,
            issues: c.issues,
            recommendation: 'OPTIMIZAR PRIMERO'
          })),
          cTier: tieredCampaigns.cTier.map(c => ({
            name: c.name,
            recommendation: 'PAUSAR O REDISEÑAR'
          }))
        },
        
        aiInsights: aiInsights || {
          available: false,
          message: 'AI analysis disabled or no top performers found'
        },
        
        scalingPlans,
        
        anomalies: anomalies.map(a => ({
          campaign: a.campaign,
          type: a.type,
          severity: a.severity,
          description: a.description,
          action: a.recommendation
        })),
        
        executiveSummary: this.generateExecutiveSummary(
          campaigns,
          tieredCampaigns,
          anomalies,
          scalingPlans
        ),
        
        metadata: {
          analyzedAt: new Date().toISOString(),
          analysisTime: `${Date.now() - startTime}ms`,
          aiEnabled: options.useAI,
          version: '4.0.0'
        }
      };
      
    } catch (error) {
      console.error('❌ [AI Engine] Error:', error.message);
      throw error;
    }
  }
  
  /**
   * 📊 ANÁLISIS MATEMÁTICO
   */
  performMathematicalAnalysis(campaigns) {
    const totalSpend = campaigns.reduce((sum, c) => sum + (c.spend || 0), 0);
    const totalRevenue = campaigns.reduce((sum, c) => sum + (c.spend * c.roas || 0), 0);
    
    return {
      aggregates: {
        totalSpend: totalSpend.toFixed(2),
        totalRevenue: totalRevenue.toFixed(2),
        overallROAS: totalSpend > 0 ? (totalRevenue / totalSpend).toFixed(2) : 0,
        avgCTR: this.calculateAvg(campaigns, 'ctr'),
        avgFrequency: this.calculateAvg(campaigns, 'frequency') || 'N/A',
      },
      
      distributions: {
        roasDistribution: this.calculateDistribution(campaigns, 'roas'),
        spendDistribution: this.calculateDistribution(campaigns, 'spend'),
        ctrDistribution: this.calculateDistribution(campaigns, 'ctr'),
      },
      
      correlations: {
        spendVsROAS: this.calculateCorrelation(campaigns, 'spend', 'roas'),
        ctrVsConversion: this.calculateCorrelation(campaigns, 'ctr', 'purchaseRate'),
        frequencyVsROAS: this.calculateCorrelation(campaigns, 'frequency', 'roas'),
      },
      
      thresholds: {
        healthyROAS: 2.5,
        healthyCTR: 1.5,
        healthyFrequency: 3.0,
        minConversionsForScaling: 10,
      }
    };
  }
  
  /**
   * 🎯 CLASIFICAR POR TIER
   */
  classifyCampaignsByTier(campaigns) {
    const scored = campaigns.map(c => {
      const readinessScore = this.calculateReadinessScore(c);
      const issues = this.identifyIssues(c);
      
      return {
        ...c,
        readinessScore,
        issues,
        projectedROI: this.calculateProjectedROI(c)
      };
    });
    
    return {
      sTier: scored.filter(c => c.readinessScore >= 80),
      aTier: scored.filter(c => c.readinessScore >= 60 && c.readinessScore < 80),
      bTier: scored.filter(c => c.readinessScore >= 40 && c.readinessScore < 60),
      cTier: scored.filter(c => c.readinessScore < 40)
    };
  }
  
  /**
   * 🔢 READINESS SCORE
   */
  calculateReadinessScore(campaign) {
    let score = 0;
    
    // ROAS (40 puntos)
    if (campaign.roas >= 3.0) score += 40;
    else if (campaign.roas >= 2.0) score += 30;
    else if (campaign.roas >= 1.5) score += 20;
    else if (campaign.roas >= 1.0) score += 10;
    
    // CTR (20 puntos)
    if (campaign.ctr >= 2.0) score += 20;
    else if (campaign.ctr >= 1.5) score += 15;
    else if (campaign.ctr >= 1.0) score += 10;
    else if (campaign.ctr >= 0.5) score += 5;
    
    // Conversion Rate (20 puntos)
    const conversionRate = campaign.purchaseRate || 0;
    if (conversionRate >= 3.0) score += 20;
    else if (conversionRate >= 2.0) score += 15;
    else if (conversionRate >= 1.0) score += 10;
    else if (conversionRate >= 0.5) score += 5;
    
    // Volumen (10 puntos)
    if (campaign.purchases >= 20) score += 10;
    else if (campaign.purchases >= 10) score += 7;
    else if (campaign.purchases >= 5) score += 5;
    
    // Spend efficiency (10 puntos)
    if (campaign.spend >= 100 && campaign.roas >= 2.0) score += 10;
    else if (campaign.spend >= 50) score += 5;
    
    return Math.min(score, 100);
  }
  
  /**
   * 🚨 DETECTAR ANOMALÍAS
   */
  detectAnomalies(campaigns, mathAnalysis) {
    const anomalies = [];
    const avgROAS = parseFloat(mathAnalysis.aggregates.overallROAS);
    const avgCTR = parseFloat(mathAnalysis.aggregates.avgCTR);
    
    campaigns.forEach(campaign => {
      // Alto CTR pero bajo ROAS
      if (campaign.ctr > avgCTR * 1.5 && campaign.roas < avgROAS * 0.5) {
        anomalies.push({
          campaign: campaign.name,
          type: 'high_ctr_low_roas',
          severity: 'high',
          description: `CTR ${campaign.ctr.toFixed(2)}% alto pero ROAS ${campaign.roas.toFixed(2)}x bajo`,
          recommendation: 'Revisar landing page y alineación mensaje-oferta'
        });
      }
      
      // Alto gasto pero pobre performance
      if (campaign.spend > 500 && campaign.roas < 1.5) {
        anomalies.push({
          campaign: campaign.name,
          type: 'high_spend_low_performance',
          severity: 'critical',
          description: `$${campaign.spend.toFixed(2)} gastado con ROAS ${campaign.roas.toFixed(2)}x`,
          recommendation: 'PAUSAR - Rediseñar creativos y segmentación'
        });
      }
      
      // Oportunidad de scaling
      if (campaign.roas > avgROAS * 1.5 && campaign.spend < 200) {
        anomalies.push({
          campaign: campaign.name,
          type: 'scaling_opportunity',
          severity: 'opportunity',
          description: `ROAS ${campaign.roas.toFixed(2)}x excelente con solo $${campaign.spend.toFixed(2)}`,
          recommendation: 'ESCALAR 2-3x con monitoreo diario'
        });
      }
    });
    
    return anomalies;
  }
  
  /**
   * 📋 GENERAR PLANES DE ESCALAMIENTO
   */
  generateScalingPlans(sTierCampaigns, mathAnalysis) {
    if (!sTierCampaigns || !sTierCampaigns.length) {
      return {
        available: false,
        message: 'No hay campañas listas para escalar'
      };
    }
    
    const plans = sTierCampaigns.map(campaign => {
      const currentSpend = campaign.spend;
      const targetIncrease = this.calculateSafeIncreasePercentage(campaign);
      const targetSpend = currentSpend * (1 + targetIncrease / 100);
      
      return {
        campaignName: campaign.name,
        currentMetrics: {
          dailySpend: currentSpend.toFixed(2),
          roas: campaign.roas.toFixed(2),
          ctr: campaign.ctr.toFixed(2),
          purchases: campaign.purchases,
          readinessScore: campaign.readinessScore
        },
        
        scalingStrategy: {
          approach: targetIncrease >= 50 ? 'AGGRESSIVE' : 'MODERATE',
          targetIncrease: `${targetIncrease}%`,
          targetDailySpend: targetSpend.toFixed(2),
          timeline: '7 días',
          risk: campaign.readinessScore >= 85 ? 'BAJO' : 'MEDIO'
        },
        
        dayByDayPlan: this.generateDayByDayPlan(currentSpend, targetSpend, campaign),
        
        killSwitches: [
          {
            metric: 'ROAS',
            threshold: `Baja más del 20% (< ${(campaign.roas * 0.8).toFixed(2)}x)`,
            action: 'REVERTIR al presupuesto anterior inmediatamente'
          },
          {
            metric: 'CPA',
            threshold: 'Sube más del 30% vs baseline',
            action: 'PAUSAR escalamiento y analizar'
          },
          {
            metric: 'CTR',
            threshold: 'Baja más del 25%',
            action: 'Revisar relevancia de anuncios'
          }
        ],
        
        expectedOutcome: {
          projectedDailyRevenue: (targetSpend * campaign.roas).toFixed(2),
          projectedROI: this.calculateProjectedROI(campaign),
          confidence: campaign.readinessScore >= 85 ? 'ALTA' : 'MEDIA'
        }
      };
    });
    
    return {
      available: true,
      totalPlans: plans.length,
      plans
    };
  }
  
  /**
   * 📆 PLAN DÍA POR DÍA
   */
  generateDayByDayPlan(currentSpend, targetSpend, campaign) {
    const increments = [1.10, 1.10, 1.20, 1.20, 1.35, 1.35, 1.50];
    const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    
    return increments.map((multiplier, index) => {
      const daySpend = currentSpend * multiplier;
      const isObservation = index % 2 === 1;
      
      return {
        day: index + 1,
        dayName: days[index],
        budget: daySpend.toFixed(2),
        increase: `+${((multiplier - 1) * 100).toFixed(0)}%`,
        action: isObservation ? '👀 OBSERVAR' : '📈 INCREMENTAR',
        description: isObservation 
          ? 'Mantener mismo presupuesto. Monitorear estabilidad.'
          : `Aumentar presupuesto a $${daySpend.toFixed(2)}`,
        successCriteria: isObservation
          ? `ROAS estable (±5% vs día ${index})`
          : `ROAS > ${(campaign.roas * 0.85).toFixed(2)}x`
      };
    });
  }
  
  /**
   * 🎯 CALCULAR % DE INCREMENTO SEGURO
   */
  calculateSafeIncreasePercentage(campaign) {
    if (campaign.readinessScore >= 90) return 100;
    if (campaign.readinessScore >= 85) return 75;
    if (campaign.readinessScore >= 80) return 50;
    return 30;
  }
  
  /**
   * 🤖 GENERAR INSIGHTS CON IA
   */
  async generateAIInsights(topCampaigns, mathAnalysis) {
    try {
      const campaignsSummary = topCampaigns.slice(0, 5).map(c => ({
        name: c.name,
        spend: c.spend.toFixed(2),
        roas: c.roas.toFixed(2),
        ctr: c.ctr.toFixed(2),
        purchases: c.purchases,
        readinessScore: c.readinessScore
      }));
      
      const prompt = `
Eres un Growth Hacker experto en Meta Ads para ecommerce (Jersey Pickles).

CONTEXTO:
- ROAS global: ${mathAnalysis.aggregates.overallROAS}x
- CTR promedio: ${mathAnalysis.aggregates.avgCTR}%
- Spend total: $${mathAnalysis.aggregates.totalSpend}

TOP CAMPAÑAS:
${JSON.stringify(campaignsSummary, null, 2)}

INSTRUCCIONES:
1. Identifica 3 PATRONES ocultos
2. Detecta VENTANA DE TIEMPO óptima para escalar
3. Sugiere 3 TESTS A/B específicos
4. Predice IMPACTO de escalar +50%

Responde SOLO con JSON válido (sin markdown):
{
  "hidden_patterns": [
    {
      "pattern": "Descripción",
      "confidence": 85,
      "actionable_insight": "Qué hacer"
    }
  ],
  "scaling_windows": {
    "best_time": "Mejor momento",
    "reasoning": "Por qué"
  },
  "ab_tests": [
    {
      "test_name": "Nombre",
      "hypothesis": "Hipótesis",
      "expected_lift": "% mejora"
    }
  ],
  "scaling_prediction": {
    "budget_increase": "50%",
    "expected_roas": "ROAS esperado",
    "risk_level": "low|medium|high",
    "confidence_interval": "Rango"
  },
  "critical_warnings": ["Advertencias"],
  "quick_wins": ["Optimizaciones rápidas"]
}`;

      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'Eres experto en Meta Ads. Respondes SOLO con JSON válido.'
          },
          { role: 'user', content: prompt }
        ],
        temperature: 0.4,
        max_tokens: 2000,
        response_format: { type: 'json_object' }
      });
      
      let responseText = completion.choices[0].message.content.trim();
      responseText = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      
      const insights = JSON.parse(responseText);
      
      return {
        available: true,
        tokensUsed: completion.usage.total_tokens,
        ...insights
      };
      
    } catch (error) {
      console.error('❌ [AI Insights] Error:', error.message);
      return {
        available: false,
        error: error.message,
        fallback: 'AI insights no disponibles. Usando análisis matemático.'
      };
    }
  }
  
  /**
   * 📋 EXECUTIVE SUMMARY
   */
  generateExecutiveSummary(campaigns, tieredCampaigns, anomalies, scalingPlans) {
    const readyToScale = tieredCampaigns.sTier.length;
    const needsWork = tieredCampaigns.bTier.length + tieredCampaigns.cTier.length;
    const critical = anomalies.filter(a => a.severity === 'critical').length;
    
    let healthStatus = '🟢 EXCELENTE';
    let mainRecommendation = 'Sistema operando óptimamente. Procede con scaling.';
    
    if (critical > 0) {
      healthStatus = '🔴 CRÍTICO';
      mainRecommendation = `${critical} campañas críticas. Pausar y optimizar ANTES de escalar.`;
    } else if (readyToScale === 0) {
      healthStatus = '🟡 PRECAUCIÓN';
      mainRecommendation = 'Ninguna campaña lista. Enfócate en optimización.';
    } else if (readyToScale < campaigns.length * 0.3) {
      healthStatus = '🟡 ACEPTABLE';
      mainRecommendation = `Solo ${readyToScale} campañas listas. Optimiza las demás.`;
    }
    
    return {
      healthStatus,
      mainRecommendation,
      keyMetrics: {
        campaignsReadyToScale: readyToScale,
        campaignsNeedingOptimization: needsWork,
        criticalIssues: critical,
        opportunitiesDetected: anomalies.filter(a => a.severity === 'opportunity').length
      },
      nextSteps: [
        readyToScale > 0 ? `✅ Escalar ${readyToScale} campañas S-Tier` : null,
        critical > 0 ? `🚨 URGENTE: Resolver ${critical} campañas críticas` : null,
        needsWork > 0 ? `⚠️ Optimizar ${needsWork} campañas` : null,
        '📊 Implementar A/B tests sugeridos'
      ].filter(Boolean)
    };
  }
  
  // ============ HELPERS ============
  
  calculateAvg(arr, key) {
    const vals = arr.map(item => item[key]).filter(v => v != null && !isNaN(v));
    return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : 0;
  }
  
  calculateDistribution(arr, key) {
    const values = arr.map(item => item[key]).filter(v => v != null && !isNaN(v)).sort((a, b) => a - b);
    if (!values.length) return { min: 0, max: 0, median: 0, p25: 0, p75: 0 };
    
    return {
      min: values[0].toFixed(2),
      max: values[values.length - 1].toFixed(2),
      median: values[Math.floor(values.length / 2)].toFixed(2),
      p25: values[Math.floor(values.length * 0.25)].toFixed(2),
      p75: values[Math.floor(values.length * 0.75)].toFixed(2)
    };
  }
  
  calculateCorrelation(arr, key1, key2) {
    const pairs = arr.map(item => [item[key1], item[key2]]).filter(([a, b]) => a != null && b != null);
    if (pairs.length < 3) return 'N/A';
    
    const mean1 = pairs.reduce((sum, [a]) => sum + a, 0) / pairs.length;
    const mean2 = pairs.reduce((sum, [, b]) => sum + b, 0) / pairs.length;
    
    let num = 0, den1 = 0, den2 = 0;
    pairs.forEach(([a, b]) => {
      num += (a - mean1) * (b - mean2);
      den1 += (a - mean1) ** 2;
      den2 += (b - mean2) ** 2;
    });
    
    const correlation = num / Math.sqrt(den1 * den2);
    return isNaN(correlation) ? 'N/A' : correlation.toFixed(3);
  }
  
  identifyIssues(campaign) {
    const issues = [];
    if (campaign.roas < 1.5) issues.push('ROAS bajo');
    if (campaign.ctr < 1.0) issues.push('CTR bajo');
    if (campaign.purchases < 5) issues.push('Poco volumen');
    if (campaign.purchaseRate < 1.0) issues.push('Tasa conversión baja');
    return issues;
  }
  
  calculateProjectedROI(campaign) {
    const revenue = campaign.spend * campaign.roas;
    const roi = campaign.spend > 0 ? ((revenue - campaign.spend) / campaign.spend) * 100 : 0;
    return roi.toFixed(2) + '%';
  }
}

module.exports = new AIScalingEngine();