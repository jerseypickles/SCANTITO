// src/db/conversationDAO.js
const { connectDB } = require('../../mongoClient');
const { ObjectId } = require('mongodb'); // Asegúrate de tener mongodb instalado

async function getConversationCollection() {
  const db = await connectDB();
  return db.collection('conversations');
}

/**
 * Inserta un nuevo documento para iniciar una conversación
 */
async function createConversation(phone) {
  const collection = await getConversationCollection();
  const now = new Date();
  
  const doc = {
    phone,
    messages: [],
    createdAt: now,
    updatedAt: now
  };

  const result = await collection.insertOne(doc);
  return result.insertedId;
}

/**
 * Busca una conversación por número de teléfono
 */
async function findConversationByPhone(phone) {
  const collection = await getConversationCollection();
  return collection.findOne({ phone });
}

/**
 * Agrega un mensaje a la conversación
 */
async function addMessageToConversation(phone, message) {
  // message = { role: 'user'|'assistant'|'system', content: '...', timestamp: new Date() }
  const collection = await getConversationCollection();
  const now = new Date();

  await collection.updateOne(
    { phone },
    {
      $push: { messages: message },
      $set: { updatedAt: now }
    },
    { upsert: true } // Crea la conversación si no existe
  );
}

/**
 * Obtiene todas las conversaciones ordenadas por updatedAt desc, con paginación
 */
async function getAllConversations({ page = 1, limit = 10 } = {}) {
  const collection = await getConversationCollection();
  const skip = (page - 1) * limit;
  return collection
    .find({})
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(limit)
    .toArray();
}

/**
 * Obtiene una conversación por su ID
 */
async function getConversationById(id) {
  const collection = await getConversationCollection();
  return collection.findOne({ _id: new ObjectId(id) });
}

module.exports = {
  createConversation,
  findConversationByPhone,
  addMessageToConversation,
  getAllConversations,
  getConversationById,
};

