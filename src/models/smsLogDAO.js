const { connectDB } = require('../../mongoClient');

async function getSmsLogCollection() {
  const db = await connectDB();
  return db.collection('sms_logs');
}

/**
 * Creates a log entry for a scheduled SMS.
 * @param {Object} logData - { phone, messageType, scheduledSend, messageBody, customString }
 */
async function createSmsLog(logData) {
  const collection = await getSmsLogCollection();
  const logEntry = {
    phone: logData.phone,
    messageType: logData.messageType,
    scheduledSend: logData.scheduledSend,
    messageBody: logData.messageBody,
    customString: logData.customString,
    status: 'scheduled', // Possible values: scheduled, sent, failed
    createdAt: new Date(),
    sentAt: null,
    error: null,
  };
  const result = await collection.insertOne(logEntry);
  return result.insertedId;
}

/**
 * Update an SMS log entry (not used in current flows but can be useful for future updates).
 */
async function updateSmsLog(logId, updateData) {
  const collection = await getSmsLogCollection();
  await collection.updateOne(
    { _id: logId },
    { $set: updateData }
  );
}

module.exports = {
  createSmsLog,
  updateSmsLog
};
