const Ticket = require('../models/Ticket');
const nodemailer = require('nodemailer');

// Fallback dinámico de URL según entorno
const SERVER_URL =
  process.env.NODE_ENV === 'production'
    ? 'https://picker-backend-ffa2d0c892f5.herokuapp.com'
    : 'http://localhost:5000';

/**
 * POST /api/tickets
 * Asume que Multer ya guardó los archivos en ./uploads/
 * y que `upload.array('attachments')` los puso en req.files
 */
exports.createTicket = async (req, res) => {
  try {
    // 🔎 Validar si ya existe un ticket con ese número de orden
    const existing = await Ticket.findOne({ orderNumber: req.body.orderNumber });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: 'A ticket has already been submitted for this order number.'
      });
    }

    // ✅ Mapear attachments (Cloudinary URLs)
    const attachments = (req.files || []).map(file => ({
      uri:  file.path,
      type: file.mimetype,
      name: file.originalname
    }));

    // 🧾 Crear datos del ticket
    const ticketData = {
      ...req.body,
      attachments
    };

    const ticket = new Ticket(ticketData);
    await ticket.save();

    return res.status(201).json({ success: true, ticket });

  } catch (error) {
    console.error('❌ Error al guardar ticket:', error);
    return res.status(500).json({
      success: false,
      message: 'Error saving ticket',
      error: error.message,
    });
  }
};


/**
 * GET /api/tickets
 * Añade el prefijo SERVER_URL a cada attachment.uri
 */
exports.getTickets = async (req, res) => {
  try {
    const tickets = await Ticket.find().sort({ createdAt: -1 });

    const ticketsWithFullUri = tickets.map(t => ({
      ...t._doc,
      attachments: t.attachments.map(att => ({
        ...att.toObject(),
        uri: att.uri.startsWith('http')
             ? att.uri
             : `${SERVER_URL}${att.uri}`
      }))
    }));

    return res.json({ success: true, tickets: ticketsWithFullUri });
  } catch (error) {
    console.error('❌ Error al obtener tickets:', error);
    return res.status(500).json({ success: false, message: 'Error fetching tickets' });
  }
};

/**
 * GET /api/tickets/user?email=xxx@example.com
 */
exports.getTicketsByEmail = async (req, res) => {
  const { email } = req.query;

  if (!email) {
    return res.status(400).json({ success: false, message: 'Missing email' });
  }

  try {
    const tickets = await Ticket.find({ email }).sort({ createdAt: -1 });

    return res.json({
      success: true,
      tickets
    });
  } catch (error) {
    console.error('❌ Error al obtener tickets por email:', error);
    return res.status(500).json({ success: false, message: 'Error fetching user tickets' });
  }
};

/**
 * PATCH /api/tickets/:id/status
 */
exports.updateTicketStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const ALLOWED = ['open','in_progress','closed'];

  if (!ALLOWED.includes(status)) {
    return res.status(400).json({
      success: false,
      message: `Estado inválido: debe ser uno de ${ALLOWED.join(', ')}`
    });
  }

  try {
    const ticket = await Ticket.findByIdAndUpdate(
      id,
      { status },
      { new: true, runValidators: true }
    );
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Ticket no encontrado' });
    }
    return res.json({ success: true, ticket });
  } catch (error) {
    console.error('❌ Error al actualizar estado de ticket:', error);
    return res.status(500).json({ success: false, message: 'Error updating ticket status' });
  }
};

/**
 * POST /api/tickets/:id/reply
 */
exports.replyTicket = async (req, res) => {
  const { id } = req.params;
  const { message, status: newStatus } = req.body;

  try {
    const ticket = await Ticket.findById(id);
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }

    // 📩 Enviar email al cliente
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.GMAIL_USER,
      to: ticket.email,
      subject: `Re: Ticket #${ticket.orderNumber}`,
      text: message,
    });

    // ✅ Guardar respuesta y fecha en el ticket
    ticket.responseMessage = message;
    ticket.responseAt = new Date();

    // 🔁 Cambiar estado si se pasó uno nuevo válido
    if (newStatus && ['open', 'in_progress', 'closed'].includes(newStatus)) {
      ticket.status = newStatus;
    }

    await ticket.save();

    return res.json({ success: true, message: 'Reply sent' });

  } catch (error) {
    console.error('❌ Error al responder ticket:', error);
    return res.status(500).json({ success: false, message: 'Error sending reply' });
  }
};





