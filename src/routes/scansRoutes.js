const express = require('express');
const router = express.Router();
const Scan = require('../models/Scan'); // Ajusta la ruta de tu modelo Scan si es necesario

// ============================
// 1. POST /api/scans
//    Guarda en la base de datos un documento con la información del escaneo.
// ============================
router.post('/', async (req, res) => {
  // Configurar headers CORS explícitamente
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  try {
    const { orderId, trackingNumber, lineItems } = req.body;
    
    console.log(`[${new Date().toISOString()}] Guardando nuevo escaneo para tracking: ${trackingNumber}`);
    
    // Crea un documento usando el modelo Scan y los datos enviados
    const newScan = await Scan.create({
      orderId,
      trackingNumber,
      lineItems,
      createdAt: new Date() // Asegurarse de que tenga timestamp
    });
    
    res.status(201).json({
      message: 'Escaneo guardado correctamente',
      scan: newScan,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error al guardar escaneo:', error);
    res.status(500).json({ 
      error: 'Hubo un error al guardar el escaneo',
      details: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// ============================
// Manejo específico para OPTIONS
// ============================
router.options('/check', (req, res) => {
  console.log(`[${new Date().toISOString()}] Recibida petición OPTIONS para /check`);
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.sendStatus(204); // No content
});

// ============================
// 2. GET /api/scans/check
//    Verifica si ya existe un escaneo con el trackingNumber dado
//    Parámetro de query: ?trackingNumber=XXXX
//    Respuesta JSON: { alreadyScanned: true/false }
// ============================
router.get('/check', async (req, res) => {
  // Configurar headers CORS explícitamente
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  // IMPORTANTE: Desactivar caché para esta respuesta
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  try {
    const { trackingNumber } = req.query;
    if (!trackingNumber) {
      return res.status(400).json({ 
        error: 'Falta trackingNumber en query',
        timestamp: new Date().toISOString()
      });
    }

    console.log(`[${new Date().toISOString()}] Verificando si existe escaneo para tracking: ${trackingNumber}`);

    // Buscamos si existe un documento con ese trackingNumber
    const existingScan = await Scan.findOne({ trackingNumber });
    
    // Log para depuración
    if (existingScan) {
      console.log(`[${new Date().toISOString()}] Tracking ${trackingNumber} YA fue escaneado previamente.`);
    } else {
      console.log(`[${new Date().toISOString()}] Tracking ${trackingNumber} NO ha sido escaneado previamente.`);
    }
    
    // Siempre usar status 200 (no 304) para evitar problemas de caché
    return res.status(200).json({ 
      alreadyScanned: !!existingScan,
      timestamp: new Date().toISOString() // Agregar timestamp para evitar caché
    });
  } catch (error) {
    console.error(`[${new Date().toISOString()}] Error al verificar si ya fue escaneada la orden:`, error);
    res.status(500).json({ 
      error: 'Error al verificar escaneo',
      details: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

module.exports = router;



