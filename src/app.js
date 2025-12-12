// src/app.js
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const apiRoutes = require('./routes/api');
require('dotenv').config();

const app = express();

// Configurar CORS para permitir solicitudes desde el frontend
app.use(cors({
    origin: 'http://localhost:3000', // Reemplaza con el dominio de tu frontend en producción
}));

// Middleware para parsear JSON
app.use(express.json());

// Configurar Rate Limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 100, // límite de 100 solicitudes por IP
    message: 'Demasiadas solicitudes desde esta IP, por favor intenta nuevamente más tarde.',
});

app.use(limiter);

// Rutas
app.use('/api', apiRoutes);

// Ruta de prueba
app.get('/', (req, res) => {
    res.send('API de Scan Pick para Shopify está funcionando');
});

// Iniciar el servidor
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Servidor corriendo en el puerto ${PORT}`);
});
