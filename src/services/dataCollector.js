// services/dataCollector.js
const fs = require('fs');
const path = require('path');

class DataCollector {
  
  constructor() {
    this.dataDir = path.join(process.cwd(), 'data', 'snapshots');
    this.ensureDataDir();
  }
  
  ensureDataDir() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }
  
  async saveSnapshot(campaignId, metrics) {
    const timestamp = Date.now();
    const snapshot = {
      campaignId,
      timestamp,
      date: new Date().toISOString(),
      metrics: {
        spend: parseFloat(metrics.spend || 0),
        revenue: parseFloat(metrics.revenue || 0),
        roas: parseFloat(metrics.roas || 0),
        cpa: parseFloat(metrics.cpa || 0),
        ctr: parseFloat(metrics.ctr || 0),
        cpc: parseFloat(metrics.cpc || 0),
        frequency: parseFloat(metrics.frequency || 0),
        reach: parseInt(metrics.reach || 0),
        purchases: parseInt(metrics.purchases || 0),
        clicks: parseInt(metrics.clicks || 0),
        impressions: parseInt(metrics.impressions || 0)
      }
    };
    
    const filePath = path.join(this.dataDir, `${campaignId}.json`);
    
    let history = [];
    if (fs.existsSync(filePath)) {
      history = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
    
    history.push(snapshot);
    
    // Mantener últimos 90 días
    const ninetyDaysAgo = Date.now() - (90 * 24 * 60 * 60 * 1000);
    history = history.filter(s => s.timestamp >= ninetyDaysAgo);
    
    fs.writeFileSync(filePath, JSON.stringify(history, null, 2));
    
    console.log(`✅ [DataCollector] Snapshot guardado para ${campaignId}`);
    return snapshot;
  }
  
  async getHistoricalData(campaignId, days = 30) {
    const filePath = path.join(this.dataDir, `${campaignId}.json`);
    
    if (!fs.existsSync(filePath)) {
      return [];
    }
    
    const history = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const cutoffTime = Date.now() - (days * 24 * 60 * 60 * 1000);
    
    return history.filter(s => s.timestamp >= cutoffTime);
  }
  
  async calculateTrends(campaignId, days = 7) {
    const data = await this.getHistoricalData(campaignId, days);
    
    if (data.length < 2) {
      return {
        available: false,
        message: 'Insuficiente data histórica'
      };
    }
    
    const firstDay = data[0].metrics;
    const lastDay = data[data.length - 1].metrics;
    
    return {
      available: true,
      period: `${days} días`,
      trends: {
        roas: {
          start: firstDay.roas.toFixed(2),
          end: lastDay.roas.toFixed(2),
          change: ((lastDay.roas - firstDay.roas) / firstDay.roas * 100).toFixed(1) + '%',
          direction: lastDay.roas > firstDay.roas ? '📈 UP' : '📉 DOWN'
        },
        spend: {
          start: firstDay.spend.toFixed(2),
          end: lastDay.spend.toFixed(2),
          change: ((lastDay.spend - firstDay.spend) / firstDay.spend * 100).toFixed(1) + '%'
        },
        cpa: {
          start: firstDay.cpa.toFixed(2),
          end: lastDay.cpa.toFixed(2),
          change: ((lastDay.cpa - firstDay.cpa) / firstDay.cpa * 100).toFixed(1) + '%',
          direction: lastDay.cpa < firstDay.cpa ? '📈 IMPROVING' : '📉 WORSENING'
        }
      }
    };
  }
}

module.exports = new DataCollector();