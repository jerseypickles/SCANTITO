const express = require('express');
const router = express.Router();
const multer = require('multer');
const { storage } = require('../../utils/cloudinary');
const upload = multer({ storage }); // usa CloudinaryStorage

// ✅ Importa también getTicketsByEmail
const {
  createTicket,
  getTickets,
  getTicketsByEmail, // 👈 nueva función
  updateTicketStatus,
  replyTicket
} = require('../controllers/ticketController');

// 🚀 Crear ticket con Cloudinary
router.post('/', upload.array('attachments'), createTicket);

// 📥 Obtener todos los tickets (admin)
router.get('/', getTickets);

// 📧 Obtener tickets por email del usuario
router.get('/user', getTicketsByEmail); // 👈 NUEVA RUTA

// 🔁 Cambiar estado del ticket
router.patch('/:id/status', updateTicketStatus);

// 📩 Responder a un ticket
router.post('/:id/reply', replyTicket);

module.exports = router;




