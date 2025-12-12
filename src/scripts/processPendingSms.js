// processPendingSms.js
require('dotenv').config();
const axios = require('axios');
const dayjs = require('dayjs');
const { ObjectId } = require('mongodb');
const { connectDB } = require('./mongoClient');
const { updateSmsLog } = require('./src/models/smsLogDAO');

// Función para obtener los registros pendientes (esto lo podrías agregar en smsLogDAO.js también)
async function getPendingSmsLogs() {
  const db = await connectDB();
  const collection = db.collection('sms_logs');
  // Buscamos los SMS con status 'scheduled' cuya fecha programada es anterior al momento actual.
  const now = new Date();
  return await collection.find({ status: 'scheduled', scheduledSend: { $lt: now } }).toArray();
}

async function processPendingSmsLogs() {
  try {
    const pendingLogs = await getPendingSmsLogs();
    console.log(`Found ${pendingLogs.length} pending SMS logs to process.`);
    
    for (const log of pendingLogs) {
      try {
        // Reutilizamos el endpoint de ClickSend para reenviar el SMS
        const endpoint = 'https://rest.clicksend.com/v3/sms/send';
        const data = {
          messages: [
            {
              from: process.env.CLICKSEND_SENDER_ID,
              to: log.phone,
              body: log.messageBody,
              // Reutilizamos la fecha programada original o la actualizamos
              schedule: dayjs(log.scheduledSend).format('YYYY-MM-DD HH:mm:ss'),
              custom_string: log.customString,
            }
          ]
        };

        const clickSendResponse = await axios.post(endpoint, data, {
          auth: {
            username: process.env.CLICKSEND_USERNAME,
            password: process.env.CLICKSEND_API_KEY,
          },
          headers: { 'Content-Type': 'application/json' },
        });

        console.log(`Re-sent SMS for log ${log._id}:`, clickSendResponse.data);
        // Actualizamos el registro como enviado
        await updateSmsLog(log._id, { status: 'sent', sentAt: new Date() });
      } catch (err) {
        console.error(`Error re-sending SMS for log ${log._id}:`, err.message);
        // Actualizamos el registro con el error
        await updateSmsLog(log._id, { status: 'failed', error: err.message });
      }
    }
  } catch (error) {
    console.error('Error processing pending SMS logs:', error.message);
  }
}

// Ejecuta el proceso
processPendingSmsLogs().then(() => {
  console.log('Pending SMS logs processed.');
  process.exit(0);
});
