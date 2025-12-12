const LoyaltyCustomer = require('../models/LoyaltyCustomer');
const dayjs = require('dayjs');
const { shopifyAPI } = require('../../server');

// === CONFIGURACIÓN ===
const POINTS_PER_SCAN = Number(process.env.LOYALTY_POINTS_PER_SCAN || 10);
const COOLDOWN_MIN = Number(process.env.LOYALTY_SCAN_COOLDOWN_MINUTES || 120);
const REWARD_OPTIONS = {
  discount10: { points: 100, type: 'DISCOUNT', label: '10% OFF', value: '-10.0', icon: '💰', desc: 'Get 10% discount on your next purchase' },
  freeshipping: { points: 150, type: 'SHIPPING', label: 'Free Shipping', value: '0.0', icon: '🚚', desc: 'Free shipping on any order' },
  tshirt: { points: 250, type: 'PRODUCT', label: 'Free T-Shirt', productHandle: 'jersey-reward-tshirt', icon: '👕', desc: 'Get a premium Jersey T-shirt' },
};

// === ESTILOS GLOBALES ===
const globalStyles = `
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Helvetica Neue', sans-serif;
      background: #ffffff;
      min-height: 100vh;
      padding: 20px;
      color: #1a202c;
      line-height: 1.6;
    }
    
    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 0 20px;
    }
    
    .header {
      text-align: center;
      padding: 40px 0 60px;
      animation: fadeIn 0.6s ease-out;
    }
    
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(-20px); }
      to { opacity: 1; transform: translateY(0); }
    }
    
    .logo-container {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 80px;
      height: 80px;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      border-radius: 20px;
      margin-bottom: 20px;
      box-shadow: 0 10px 30px rgba(102, 126, 234, 0.3);
      animation: float 3s ease-in-out infinite;
    }
    
    @keyframes float {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-10px); }
    }
    
    .logo-icon {
      font-size: 48px;
      line-height: 1;
    }
    
    h1 {
      font-size: 42px;
      font-weight: 800;
      color: #1a202c;
      margin-bottom: 12px;
      letter-spacing: -1px;
    }
    
    .brand-name {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
    }
    
    h2 {
      font-size: 32px;
      font-weight: 700;
      color: #1a202c;
      margin-bottom: 16px;
    }
    
    .subtitle {
      font-size: 18px;
      color: #718096;
      max-width: 600px;
      margin: 0 auto;
    }
    
    .card {
      background: #ffffff;
      border-radius: 24px;
      padding: 48px;
      box-shadow: 0 4px 6px rgba(0, 0, 0, 0.07), 0 10px 20px rgba(0, 0, 0, 0.04);
      border: 1px solid #e2e8f0;
      animation: slideUp 0.5s ease-out;
      margin-bottom: 30px;
    }
    
    @keyframes slideUp {
      from { opacity: 0; transform: translateY(30px); }
      to { opacity: 1; transform: translateY(0); }
    }
    
    .card-header {
      text-align: center;
      margin-bottom: 36px;
      padding-bottom: 24px;
      border-bottom: 2px solid #f7fafc;
    }
    
    .form-wrapper {
      max-width: 480px;
      margin: 0 auto;
    }
    
    .form-group {
      margin-bottom: 24px;
    }
    
    label {
      display: block;
      font-size: 14px;
      font-weight: 600;
      color: #4a5568;
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    
    input[type="text"],
    input[type="tel"] {
      width: 100%;
      padding: 16px 20px;
      border: 2px solid #e2e8f0;
      border-radius: 12px;
      font-size: 16px;
      transition: all 0.3s ease;
      background: #ffffff;
      color: #1a202c;
    }
    
    input:focus {
      outline: none;
      border-color: #667eea;
      box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
    }
    
    input::placeholder {
      color: #cbd5e0;
    }
    
    .btn {
      width: 100%;
      padding: 18px 32px;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      border: none;
      border-radius: 12px;
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.3s ease;
      box-shadow: 0 4px 15px rgba(102, 126, 234, 0.3);
      text-decoration: none;
      display: inline-block;
      text-align: center;
      letter-spacing: 0.3px;
    }
    
    .btn:hover {
      transform: translateY(-2px);
      box-shadow: 0 6px 20px rgba(102, 126, 234, 0.4);
    }
    
    .btn:active {
      transform: translateY(0);
    }
    
    .btn-secondary {
      background: #f7fafc;
      color: #4a5568;
      border: 2px solid #e2e8f0;
      box-shadow: none;
    }
    
    .btn-secondary:hover {
      background: #edf2f7;
      border-color: #cbd5e0;
    }
    
    .points-showcase {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      border-radius: 20px;
      padding: 48px 32px;
      text-align: center;
      color: white;
      box-shadow: 0 20px 60px rgba(102, 126, 234, 0.3);
      margin: 32px 0;
      position: relative;
      overflow: hidden;
    }
    
    .points-showcase::before {
      content: '';
      position: absolute;
      top: -50%;
      right: -50%;
      width: 200%;
      height: 200%;
      background: radial-gradient(circle, rgba(255,255,255,0.1) 0%, transparent 70%);
      animation: pulse 3s ease-in-out infinite;
    }
    
    @keyframes pulse {
      0%, 100% { transform: scale(1); opacity: 0.5; }
      50% { transform: scale(1.1); opacity: 0.8; }
    }
    
    .points-label {
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 2px;
      opacity: 0.9;
      margin-bottom: 12px;
      font-weight: 600;
    }
    
    .points-number {
      font-size: 72px;
      font-weight: 900;
      line-height: 1;
      margin: 16px 0;
      animation: scaleIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1);
      position: relative;
      z-index: 1;
    }
    
    @keyframes scaleIn {
      from { transform: scale(0); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }
    
    .points-subtext {
      font-size: 16px;
      opacity: 0.95;
      margin-top: 8px;
    }
    
    .info-panel {
      background: #f7fafc;
      border-radius: 12px;
      padding: 24px;
      margin: 24px 0;
      border-left: 4px solid #667eea;
    }
    
    .info-panel.success {
      background: #f0fff4;
      border-left-color: #48bb78;
    }
    
    .info-panel.warning {
      background: #fffaf0;
      border-left-color: #ed8936;
    }
    
    .info-panel.error {
      background: #fff5f5;
      border-left-color: #f56565;
    }
    
    .info-panel p {
      margin: 8px 0;
      color: #2d3748;
      font-size: 15px;
    }
    
    .info-panel strong {
      color: #1a202c;
      font-weight: 600;
    }
    
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 16px;
      margin: 32px 0;
    }
    
    .stat-card {
      background: #f7fafc;
      padding: 20px;
      border-radius: 12px;
      text-align: center;
      transition: transform 0.3s ease;
    }
    
    .stat-card:hover {
      transform: translateY(-4px);
    }
    
    .stat-value {
      font-size: 32px;
      font-weight: 800;
      color: #667eea;
      margin-bottom: 4px;
    }
    
    .stat-label {
      font-size: 13px;
      color: #718096;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      font-weight: 600;
    }
    
    .rewards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 24px;
      margin-top: 32px;
    }
    
    .reward-card {
      background: #ffffff;
      border: 2px solid #e2e8f0;
      border-radius: 16px;
      padding: 32px 24px;
      transition: all 0.3s ease;
      position: relative;
      overflow: hidden;
    }
    
    .reward-card::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 4px;
      background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);
      transform: scaleX(0);
      transition: transform 0.3s ease;
    }
    
    .reward-card:hover::before {
      transform: scaleX(1);
    }
    
    .reward-card:hover {
      border-color: #667eea;
      transform: translateY(-8px);
      box-shadow: 0 12px 30px rgba(102, 126, 234, 0.15);
    }
    
    .reward-card.disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    
    .reward-card.disabled:hover {
      transform: none;
      border-color: #e2e8f0;
      box-shadow: none;
    }
    
    .reward-icon {
      font-size: 56px;
      display: block;
      margin-bottom: 16px;
      line-height: 1;
    }
    
    .reward-title {
      font-size: 22px;
      font-weight: 700;
      color: #1a202c;
      margin-bottom: 8px;
    }
    
    .reward-description {
      font-size: 14px;
      color: #718096;
      margin-bottom: 20px;
      min-height: 40px;
    }
    
    .reward-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-top: 20px;
      border-top: 1px solid #f7fafc;
      margin-bottom: 16px;
    }
    
    .reward-points {
      font-size: 18px;
      font-weight: 700;
      color: #667eea;
    }
    
    .reward-status {
      font-size: 13px;
      font-weight: 600;
      padding: 4px 12px;
      border-radius: 20px;
      background: #f0fff4;
      color: #48bb78;
    }
    
    .reward-status.insufficient {
      background: #fff5f5;
      color: #f56565;
    }
    
    .reward-btn {
      width: 100%;
      padding: 14px 24px;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      border: none;
      border-radius: 10px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.3s ease;
    }
    
    .reward-btn:hover:not(:disabled) {
      transform: translateY(-2px);
      box-shadow: 0 6px 20px rgba(102, 126, 234, 0.4);
    }
    
    .reward-btn:disabled {
      background: #e2e8f0;
      color: #a0aec0;
      cursor: not-allowed;
    }
    
    .code-display {
      background: #1a202c;
      color: #48bb78;
      padding: 24px;
      border-radius: 12px;
      text-align: center;
      margin: 32px 0;
      font-family: 'Courier New', 'Monaco', monospace;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: 3px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
      position: relative;
    }
    
    .code-label {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 2px;
      color: #a0aec0;
      margin-bottom: 12px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    
    .divider {
      height: 1px;
      background: linear-gradient(90deg, transparent, #e2e8f0 50%, transparent);
      margin: 32px 0;
    }
    
    .footer {
      text-align: center;
      padding: 40px 20px;
      color: #a0aec0;
      font-size: 14px;
    }
    
    .footer-links {
      margin-top: 12px;
    }
    
    .footer-links a {
      color: #667eea;
      text-decoration: none;
      margin: 0 12px;
      font-weight: 500;
    }
    
    .footer-links a:hover {
      text-decoration: underline;
    }
    
    .success-icon {
      font-size: 80px;
      display: block;
      text-align: center;
      margin-bottom: 20px;
      animation: bounceIn 0.8s ease-out;
    }
    
    .locations-banner {
      background: linear-gradient(135deg, #f7fafc 0%, #edf2f7 100%);
      border-radius: 16px;
      padding: 24px;
      margin: 32px 0;
      text-align: center;
      border: 2px solid #e2e8f0;
    }
    
    .locations-title {
      font-size: 18px;
      font-weight: 700;
      color: #2d3748;
      margin-bottom: 16px;
    }
    
    .locations-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 12px;
      margin-top: 16px;
    }
    
    .location-badge {
      background: white;
      padding: 12px 16px;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 600;
      color: #4a5568;
      border: 2px solid #e2e8f0;
      transition: all 0.3s ease;
    }
    
    .location-badge:hover {
      border-color: #667eea;
      transform: translateY(-2px);
      box-shadow: 0 4px 12px rgba(102, 126, 234, 0.15);
    }
    
    .location-icon {
      font-size: 20px;
      display: block;
      margin-bottom: 4px;
    }
    
    .highlight-box {
      background: linear-gradient(135deg, rgba(102, 126, 234, 0.1) 0%, rgba(118, 75, 162, 0.1) 100%);
      border-left: 4px solid #667eea;
      padding: 20px 24px;
      border-radius: 12px;
      margin: 24px 0;
    }
    
    .highlight-box p {
      margin: 8px 0;
      font-size: 15px;
      color: #2d3748;
      line-height: 1.6;
    }
    
    .highlight-box strong {
      color: #667eea;
    }
    
    @keyframes bounceIn {
      0% { transform: scale(0); opacity: 0; }
      50% { transform: scale(1.1); }
      100% { transform: scale(1); opacity: 1; }
    }
    
    /* Responsive Design */
    @media (max-width: 768px) {
      .container {
        padding: 0 16px;
      }
      
      .header {
        padding: 30px 0 40px;
      }
      
      .logo-container {
        width: 64px;
        height: 64px;
        border-radius: 16px;
      }
      
      .logo-icon {
        font-size: 36px;
      }
      
      h1 {
        font-size: 32px;
      }
      
      h2 {
        font-size: 26px;
      }
      
      .subtitle {
        font-size: 16px;
      }
      
      .card {
        padding: 32px 24px;
        border-radius: 20px;
      }
      
      .points-number {
        font-size: 56px;
      }
      
      .rewards-grid {
        grid-template-columns: 1fr;
        gap: 20px;
      }
      
      .stats-grid {
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
        gap: 12px;
      }
      
      .stat-value {
        font-size: 24px;
      }
      
      .code-display {
        font-size: 20px;
        padding: 20px;
        letter-spacing: 2px;
      }
      
      .locations-grid {
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      }
      
      .locations-banner {
        padding: 20px;
      }
    }
    
    @media (min-width: 769px) and (max-width: 1024px) {
      .rewards-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }
    
    @media (min-width: 1025px) {
      .rewards-grid {
        grid-template-columns: repeat(3, 1fr);
      }
      
      .form-wrapper {
        max-width: 540px;
      }
    }
  </style>
`;

/**
 * 🌐 Universal QR view
 */
exports.renderUniversalQRPage = async (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Jersey Rewards Program</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#667eea">
        ${globalStyles}
      </head>
      <body>
        <div class="container">
          <div class="header">
            <div class="logo-container">
              <span class="logo-icon">🥒</span>
            </div>
            <h1><span class="brand-name">Jersey</span> Rewards</h1>
            <p class="subtitle">Earn points with every purchase at all our partner locations!</p>
          </div>
          
          <div class="locations-banner">
            <div class="locations-title">🏪 Earn Points At These Locations</div>
            <p style="color: #718096; font-size: 14px; margin-bottom: 12px;">Shop at any of our partner stores and scan to earn rewards</p>
            <div class="locations-grid">
              <div class="location-badge">
                <span class="location-icon">🛒</span>
                ShopRite
              </div>
              <div class="location-badge">
                <span class="location-icon">🏪</span>
                Local Markets
              </div>
              <div class="location-badge">
                <span class="location-icon">🍴</span>
                Restaurants
              </div>
              <div class="location-badge">
                <span class="location-icon">📍</span>
                And More!
              </div>
            </div>
          </div>
          
          <div class="card">
            <div class="card-header">
              <h2>Join Our Rewards Program</h2>
              <p class="subtitle">Start earning points today at any location</p>
            </div>
            
            <div class="highlight-box">
              <p><strong>💡 How it works:</strong></p>
              <p>1️⃣ Register once with your information</p>
              <p>2️⃣ Scan the QR code every time you purchase Jersey products</p>
              <p>3️⃣ Earn <strong>${POINTS_PER_SCAN} points</strong> per purchase at <strong>any location</strong></p>
              <p>4️⃣ Redeem points for exclusive rewards!</p>
            </div>
            
            <div class="form-wrapper">
              <form method="POST" action="/api/loyalty/register">
                <div class="form-group">
                  <label>First Name</label>
                  <input type="text" name="nombre" placeholder="Enter your first name" required />
                </div>
                
                <div class="form-group">
                  <label>Last Name</label>
                  <input type="text" name="apellido" placeholder="Enter your last name" required />
                </div>
                
                <div class="form-group">
                  <label>Phone Number</label>
                  <input type="tel" name="telefono" placeholder="+1 (555) 000-0000" required />
                </div>
                
                <button type="submit" class="btn">Submit & Earn ${POINTS_PER_SCAN} Points</button>
              </form>
            </div>
          </div>
          
          <div class="footer">
            <p>Powered by <strong>Jersey Pickles</strong></p>
            <div class="footer-links">
              <a href="#">Terms</a>
              <a href="#">Privacy</a>
              <a href="#">Support</a>
            </div>
          </div>
        </div>
      </body>
    </html>
  `);
};

/**
 * 🧩 Registrar o sumar puntos
 */
exports.registerOrAddPoints = async (req, res) => {
  try {
    const { nombre, apellido, telefono } = req.body;
    if (!nombre || !apellido || !telefono)
      return res.status(400).send('<h3>Incomplete information</h3>');

    let user = await LoyaltyCustomer.findOne({ telefono });
    const now = dayjs();

    if (user) {
      const last = user.lastScanAt ? dayjs(user.lastScanAt) : null;

      if (last && now.diff(last, 'minute') < COOLDOWN_MIN) {
        const minsLeft = COOLDOWN_MIN - now.diff(last, 'minute');
        const hoursLeft = Math.floor(minsLeft / 60);
        const remainingMins = minsLeft % 60;
        const timeText = hoursLeft > 0 
          ? `${hoursLeft}h ${remainingMins}m` 
          : `${Math.ceil(minsLeft)} minutes`;
          
        return res.send(`
          <!DOCTYPE html>
          <html lang="en">
            <head>
              <meta charset="UTF-8">
              <title>Already Registered</title>
              <meta name="viewport" content="width=device-width, initial-scale=1" />
              ${globalStyles}
            </head>
            <body>
              <div class="container">
                <div class="header">
                  <div class="logo-container">
                    <span class="logo-icon">⏰</span>
                  </div>
                  <h1>Welcome Back, ${user.nombre}!</h1>
                </div>
                
                <div class="card">
                  <div class="info-panel warning">
                    <p><strong>Points Already Registered</strong></p>
                    <p>You've already earned points recently. To prevent duplicate entries, please wait ${timeText} before your next scan.</p>
                  </div>
                  
                  <div class="points-showcase">
                    <div class="points-label">Your Current Balance</div>
                    <div class="points-number">${user.puntos}</div>
                    <div class="points-subtext">points</div>
                  </div>
                  
                  <div class="stats-grid">
                    <div class="stat-card">
                      <div class="stat-value">${user.puntos}</div>
                      <div class="stat-label">Total Points</div>
                    </div>
                    <div class="stat-card">
                      <div class="stat-value">${Math.floor(user.puntos / POINTS_PER_SCAN)}</div>
                      <div class="stat-label">Transactions</div>
                    </div>
                  </div>
                  
                  <div class="highlight-box">
                    <p><strong>💡 Did you know?</strong></p>
                    <p>You can earn points at <strong>all our partner locations</strong>: ShopRite, local markets, restaurants, and more! Just scan the QR code every time you shop.</p>
                  </div>
                  
                  <div style="margin-top: 32px;">
                    <a href="/api/loyalty/redeem-center?phone=${user.telefono}" class="btn">View Available Rewards</a>
                  </div>
                </div>
                
                <div class="footer">
                  <p>Powered by <strong>Jersey Pickles</strong></p>
                </div>
              </div>
            </body>
          </html>
        `);
      }

      user.puntos += POINTS_PER_SCAN;
      user.lastScanAt = new Date();
      await user.save();
    } else {
      user = await LoyaltyCustomer.create({
        nombre,
        apellido,
        telefono,
        puntos: POINTS_PER_SCAN,
        lastScanAt: new Date(),
      });
    }

    res.send(`
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="UTF-8">
          <title>Points Added Successfully</title>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          ${globalStyles}
        </head>
        <body>
          <div class="container">
            <div class="header">
              <span class="success-icon">🎉</span>
              <h1>Congratulations, ${user.nombre}!</h1>
              <p class="subtitle">Your points have been added successfully</p>
            </div>
            
            <div class="card">
              <div class="points-showcase">
                <div class="points-label">Points Earned</div>
                <div class="points-number">+${POINTS_PER_SCAN}</div>
              </div>
              
              <div class="stats-grid">
                <div class="stat-card">
                  <div class="stat-value">${user.puntos}</div>
                  <div class="stat-label">Total Points</div>
                </div>
                <div class="stat-card">
                  <div class="stat-value">${Math.floor(user.puntos / POINTS_PER_SCAN)}</div>
                  <div class="stat-label">Transactions</div>
                </div>
              </div>
              
              <div class="info-panel success">
                <p><strong>Account Information</strong></p>
                <p>Name: ${user.nombre} ${user.apellido}</p>
                <p>Phone: ${user.telefono}</p>
              </div>
              
              <div class="highlight-box">
                <p><strong>🎯 Keep Earning Points!</strong></p>
                <p>Remember: You can scan and earn <strong>${POINTS_PER_SCAN} points</strong> at <strong>any of our partner locations</strong>:</p>
                <p>ShopRite • Local Markets • Restaurants • And more!</p>
              </div>
              
              <div style="margin-top: 32px;">
                <a href="/api/loyalty/redeem-center?phone=${user.telefono}" class="btn">Redeem Your Rewards</a>
              </div>
            </div>
            
            <div class="footer">
              <p>Powered by <strong>Jersey Pickles</strong></p>
            </div>
          </div>
        </body>
      </html>
    `);
  } catch (err) {
    console.error('Error in registerOrAddPoints:', err);
    res.status(500).send('<h3>There was an error processing your points</h3>');
  }
};

/**
 * 🎁 Centro de canje
 */
exports.renderRedeemCenter = async (req, res) => {
  try {
    const { phone } = req.query;
    const user = await LoyaltyCustomer.findOne({ telefono: phone });
    if (!user) return res.status(404).send('<h3>User not found</h3>');

    const rewardsHTML = Object.entries(REWARD_OPTIONS)
      .map(([key, val]) => {
        const canRedeem = user.puntos >= val.points;
        const missingPoints = val.points - user.puntos;
        
        return `
          <div class="reward-card ${!canRedeem ? 'disabled' : ''}">
            <span class="reward-icon">${val.icon}</span>
            <div class="reward-title">${val.label}</div>
            <div class="reward-description">${val.desc}</div>
            <div class="reward-footer">
              <span class="reward-points">${val.points} pts</span>
              <span class="reward-status ${!canRedeem ? 'insufficient' : ''}">${canRedeem ? 'Available' : `Need ${missingPoints} more`}</span>
            </div>
            <form method="POST" action="/api/loyalty/redeem">
              <input type="hidden" name="telefono" value="${user.telefono}" />
              <input type="hidden" name="rewardType" value="${key}" />
              <button type="submit" class="reward-btn" ${!canRedeem ? 'disabled' : ''}>
                ${canRedeem ? 'Redeem Now' : 'Not Available'}
              </button>
            </form>
          </div>
        `;
      })
      .join('');

    res.send(`
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="UTF-8">
          <title>Redeem Rewards - Jersey</title>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          ${globalStyles}
        </head>
        <body>
          <div class="container">
            <div class="header">
              <div class="logo-container">
                <span class="logo-icon">🎁</span>
              </div>
              <h1>Your Rewards</h1>
              <p class="subtitle">Choose your reward and start saving</p>
            </div>
            
            <div class="card">
              <div class="card-header">
                <h2>Welcome, ${user.nombre}!</h2>
              </div>
              
              <div class="points-showcase">
                <div class="points-label">Available Balance</div>
                <div class="points-number">${user.puntos}</div>
                <div class="points-subtext">points to spend</div>
              </div>
              
              <div class="divider"></div>
              
              <h2 style="margin-bottom: 8px;">Available Rewards</h2>
              <p class="subtitle" style="margin-bottom: 24px;">Select a reward to redeem with your points</p>
              
              <div class="rewards-grid">
                ${rewardsHTML}
              </div>
              
              <div class="divider"></div>
              
              <div class="highlight-box">
                <p><strong>🌟 Keep Shopping, Keep Earning!</strong></p>
                <p>Visit any of our partner locations and scan the QR code to earn <strong>${POINTS_PER_SCAN} points</strong> per purchase:</p>
                <div class="locations-grid" style="margin-top: 12px;">
                  <div class="location-badge">
                    <span class="location-icon">🛒</span>
                    ShopRite
                  </div>
                  <div class="location-badge">
                    <span class="location-icon">🏪</span>
                    Local Markets
                  </div>
                  <div class="location-badge">
                    <span class="location-icon">🍴</span>
                    Restaurants
                  </div>
                  <div class="location-badge">
                    <span class="location-icon">📍</span>
                    More Stores
                  </div>
                </div>
              </div>
            </div>
            
            <div class="footer">
              <p>Powered by <strong>Jersey Pickles</strong></p>
            </div>
          </div>
        </body>
      </html>
    `);
  } catch (err) {
    console.error('Error rendering redeem center:', err);
    res.status(500).send('<h3>Error loading rewards</h3>');
  }
};

/**
 * 🧧 Canjear recompensa
 */
exports.redeemReward = async (req, res) => {
  try {
    const { telefono, rewardType } = req.body;
    if (!telefono || !rewardType) return res.status(400).send('Missing parameters');

    const user = await LoyaltyCustomer.findOne({ telefono });
    if (!user) return res.status(404).send('User not found');

    const selected = REWARD_OPTIONS[rewardType];
    if (!selected) return res.status(400).send('Invalid reward');
    if (user.puntos < selected.points)
      return res.send(`<h3>Not enough points to redeem ${selected.label}.</h3>`);

    user.puntos -= selected.points;
    await user.save();

    let message = '';
    let codeHTML = '';

    if (selected.type === 'DISCOUNT' || selected.type === 'SHIPPING') {
      const code = `REWARD-${rewardType.toUpperCase()}-${Date.now().toString().slice(-5)}`;
      const discountData = {
        price_rule: {
          title: code,
          target_type: selected.type === 'DISCOUNT' ? 'line_item' : 'shipping_line',
          target_selection: 'all',
          allocation_method: 'across',
          value_type: selected.type === 'DISCOUNT' ? 'percentage' : 'fixed_amount',
          value: selected.value,
          customer_selection: 'all',
          starts_at: new Date().toISOString(),
          once_per_customer: true
        }
      };

      const rule = await shopifyAPI.post('/price_rules.json', discountData);
      await shopifyAPI.post(`/price_rules/${rule.data.price_rule.id}/discount_codes.json`, {
        discount_code: { code }
      });

      message = `Your ${selected.label} reward has been activated! Copy the code below and use it at checkout:`;
      codeHTML = `
        <div class="code-display">
          <div class="code-label">Your Discount Code</div>
          <div>${code}</div>
        </div>
      `;
    }

    if (selected.type === 'PRODUCT') {
      message = `You've successfully redeemed a free ${selected.label}! This will be added to your next order automatically.`;
    }

    res.send(`
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="UTF-8">
          <title>Reward Redeemed - Jersey</title>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          ${globalStyles}
        </head>
        <body>
          <div class="container">
            <div class="header">
              <span class="success-icon">🎊</span>
              <h1>Reward Redeemed!</h1>
              <p class="subtitle">Congratulations, ${user.nombre}!</p>
            </div>
            
            <div class="card">
              <div class="info-panel success">
                <p><strong>${selected.label} Unlocked</strong></p>
                <p>${message}</p>
              </div>
              
              ${codeHTML}
              
              <div class="divider"></div>
              
              <div class="stats-grid">
                <div class="stat-card">
                  <div class="stat-value">${user.puntos}</div>
                  <div class="stat-label">Remaining</div>
                </div>
                <div class="stat-card">
                  <div class="stat-value">${selected.points}</div>
                  <div class="stat-label">Used</div>
                </div>
              </div>
              
              <div style="display: grid; gap: 16px; margin-top: 32px;">
                <a href="/api/loyalty/redeem-center?phone=${user.telefono}" class="btn">View More Rewards</a>
                <a href="/api/loyalty/view" class="btn btn-secondary">Back to Home</a>
              </div>
            </div>
            
            <div class="footer">
              <p>Powered by <strong>Jersey Pickles</strong></p>
            </div>
          </div>
        </body>
      </html>
    `);
  } catch (err) {
    console.error('Error redeeming reward:', err);
    res.status(500).send('<h3>Error processing reward redemption</h3>');
  }
};