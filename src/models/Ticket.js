const mongoose = require('mongoose');

// Sub-schema para los attachments (no genera un _id propio)
const attachmentSchema = new mongoose.Schema({
  uri:  { type: String, required: true },
  type: { type: String, required: true },
  name: { type: String, required: true }
}, { _id: false });

// Esquema principal de Ticket
const ticketSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true },
  issueType:   { type: String, required: true },
  description: { type: String, required: true },
  email:       { type: String, required: true },
  attachments: { type: [attachmentSchema], default: [] },
  
  // ✅ Campos nuevos para respuesta
  responseMessage: { type: String, default: '' },
  responseAt:      { type: Date, default: null },
  responseAttachments: { type: [attachmentSchema], default: [] },

  status: {
    type: String,
    enum: ['open', 'in_progress', 'closed'],
    default: 'open'
  },
  source: {
    type: String,
    enum: ['IOS_APP', 'GMAIL'],
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Exportar modelo (evitar redefinir si ya existe)
module.exports = mongoose.models.Ticket || mongoose.model('Ticket', ticketSchema);





