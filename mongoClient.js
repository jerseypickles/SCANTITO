// mongoClient.js
require('dotenv').config(); // Asegurate que esto esté presente si no lo tienes en server.js
const { MongoClient } = require('mongodb');

console.log('MONGODB_URI:', process.env.MONGODB_URI); // Verifica valor

const uri = process.env.MONGODB_URI;
if (!uri) {
    throw new Error('MONGODB_URI no está definida en las variables de entorno');
}

const client = new MongoClient(uri);
let db;

async function connectDB() {
    if (!db) {
        await client.connect();
        db = client.db(); // si el nombre de la BD está en la URI, se usará esa. De lo contrario, db('NombreDeTuBD').
        console.log('Conectado a MongoDB');
    }
    return db;
}

module.exports = { connectDB };



