// routes/account.js
const express = require('express');
const router = express.Router();
const nodemailer = require('nodemailer'); // opcional si quieres enviar mail

// Middleware de autenticación
const authMiddleware = require('../middleware/requireAuth');

// Modelo del usuario (MongoDB, Sequelize, etc.)
const User = require('../models/User');

// POST /request-delete-account
router.post('/request-delete-account', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;

    // Opcional: desactiva usuario
    await User.findByIdAndUpdate(userId, {
      active: false,
      delete_requested: true,
      deleted_at: new Date(),
    });

    // Opcional: enviar notificación por correo
    /*
    const transporter = nodemailer.createTransport({ /* SMTP CONFIG });
    await transporter.sendMail({
      from: 'noreply@tuapp.com',
      to: 'admin@tuempresa.com',
      subject: 'Solicitud de eliminación de cuenta',
      text: `El usuario con ID ${userId} solicitó eliminar su cuenta.`,
    });
    */

    return res.status(200).json({ message: 'Solicitud de eliminación registrada.' });
  } catch (error) {
    console.error('Error al solicitar eliminación:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
