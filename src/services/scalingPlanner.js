// services/scalingPlanner.js

class ScalingPlanner {
  
  /**
   * 📅 GENERAR PLANES DE ESCALAMIENTO PARA CAMPAÑAS S-TIER
   */
  async generatePlans(sTierCampaigns, mathAnalysis, aiInsights) {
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
          projectedROI: this.calculateProjectedROI(targetSpend, campaign.roas),
          confidence: campaign.readinessScore >= 85 ? 'ALTA' : 'MEDIA'
        },
        
        monitoringChecklist: [
          '✅ Revisar ROAS cada mañana (8-9 AM)',
          '✅ Monitorear Frequency (mantener < 3.5)',
          '✅ Check CPA vs baseline',
          '✅ Validar que CTR se mantiene estable',
          '✅ Revisar comentarios negativos en ads'
        ]
      };
    });
    
    // Integrar insights de IA si están disponibles
    if (aiInsights && aiInsights.available) {
      plans.forEach(plan => {
        plan.aiRecommendations = {
          bestTimeToScale: aiInsights.scaling_windows?.best_time || 'Lunes-Jueves mañana',
          suggestedTests: aiInsights.ab_tests?.slice(0, 2) || [],
          criticalWarnings: aiInsights.critical_warnings || [],
          quickWins: aiInsights.quick_wins || []
        };
      });
    }
    
    return {
      available: true,
      totalPlans: plans.length,
      plans,
      globalRecommendations: this.generateGlobalRecommendations(plans, aiInsights)
    };
  }
  
  /**
   * 📆 PLAN DÍA POR DÍA
   */
  generateDayByDayPlan(currentSpend, targetSpend, campaign) {
    const increments = [1.10, 1.10, 1.20, 1.20, 1.35, 1.35, 1.50]; // Escalamiento gradual
    const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    
    return increments.map((multiplier, index) => {
      const daySpend = currentSpend * multiplier;
      const isObservation = index % 2 === 1; // Días 2, 4, 6 son observación
      
      return {
        day: index + 1,
        dayName: days[index],
        budget: daySpend.toFixed(2),
        increase: `+${((multiplier - 1) * 100).toFixed(0)}%`,
        action: isObservation ? '👀 OBSERVAR' : '📈 INCREMENTAR',
        description: isObservation 
          ? 'Mantener mismo presupuesto. Monitorear estabilidad de métricas.'
          : `Aumentar presupuesto a $${daySpend.toFixed(2)}. Validar que ROAS se mantiene.`,
        successCriteria: isObservation
          ? `ROAS estable (±5% vs día ${index})`
          : `ROAS > ${(campaign.roas * 0.85).toFixed(2)}x`,
        ifFails: 'Revertir al presupuesto del día anterior'
      };
    });
  }
  
  /**
   * 🎯 CALCULAR % DE INCREMENTO SEGURO
   */
  calculateSafeIncreasePercentage(campaign) {
    // Mientras más alto el readiness score, más agresivo podemos ser
    if (campaign.readinessScore >= 90) return 100; // +100% (doblar)
    if (campaign.readinessScore >= 85) return 75;
    if (campaign.readinessScore >= 80) return 50;
    return 30; // Conservador
  }
  
  calculateProjectedROI(spend, roas) {
    const revenue = spend * roas;
    const roi = ((revenue - spend) / spend) * 100;
    return roi.toFixed(2) + '%';
  }
  
  /**
   * 🌍 RECOMENDACIONES GLOBALES
   */
  generateGlobalRecommendations(plans, aiInsights) {
    const totalCurrentSpend = plans.reduce((sum, p) => sum + parseFloat(p.currentMetrics.dailySpend), 0);
    const totalTargetSpend = plans.reduce((sum, p) => sum + parseFloat(p.scalingStrategy.targetDailySpend), 0);
    
    return {
      budget: {
        currentTotal: totalCurrentSpend.toFixed(2),
        targetTotal: totalTargetSpend.toFixed(2),
        totalIncrease: ((totalTargetSpend - totalCurrentSpend) / totalCurrentSpend * 100).toFixed(0) + '%'
      },
      timing: aiInsights?.scaling_windows?.best_time || 'Lunes-Jueves (evitar viernes-domingo)',
      riskManagement: [
        '🔄 Escalar 1-2 campañas por vez (no todas juntas)',
        '⏰ Iniciar incrementos en la mañana (8-10 AM)',
        '📊 Tener dashboard en tiempo real configurado',
        '🚨 Preparar plan B si ROAS cae > 15%'
      ]
    };
  }
}

module.exports = new ScalingPlanner();