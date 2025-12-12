const { connectDB } = require('../../mongoClient');
const { ObjectId } = require('mongodb');

async function getAbandonedCartCollection() {
  const db = await connectDB();
  return db.collection('abandoned_carts');
}

/**
 * Crea un registro de carrito abandonado
 */
async function createAbandonedCart({
  phone,
  scheduledSend,
  checkoutUrl,
  discountCode = null
}) {
  const collection = await getAbandonedCartCollection();

  // Conviértelo a mayúsculas para uniformar
  const normalizedDiscount = discountCode
    ? discountCode.toUpperCase()
    : null;

  const doc = {
    phone,
    scheduledSend,
    actualSend: null,
    completedPurchase: false,
    purchaseAmount: 0,
    checkoutUrl,
    discountCode: normalizedDiscount,
    createdAt: new Date()
  };
  const result = await collection.insertOne(doc);
  return result.insertedId;
}

/**
 * Marca el envío como realizado (actualSend = new Date())
 */
async function markCartAsSent(cartId) {
  const collection = await getAbandonedCartCollection();
  await collection.updateOne(
    { _id: typeof cartId === 'string' ? new ObjectId(cartId) : cartId },
    { $set: { actualSend: new Date() } }
  );
}

/**
 * Marca como completada la compra y registra monto
 */
async function markCartAsCompleted(cartId, amount) {
  const collection = await getAbandonedCartCollection();
  await collection.updateOne(
    { _id: typeof cartId === 'string' ? new ObjectId(cartId) : cartId },
    {
      $set: {
        completedPurchase: true,
        purchaseAmount: amount || 0
      }
    }
  );
}

/**
 * Busca un carrito abandonado por su discountCode (en mayúsculas).
 */
async function findAbandonedCartByDiscountCode(discountCode) {
  const collection = await getAbandonedCartCollection();

  // Asegúrate de buscar en mayúsculas
  const normalized = discountCode.toUpperCase();

  // LOG: para depurar en caso de no encontrar nada
  console.log("findAbandonedCartByDiscountCode() buscando:", normalized);

  return collection.findOne({ discountCode: normalized });
}

/**
 * Obtiene carritos abandonados aplicando filtros opcionales.
 */
async function getAbandonedCarts(filter = {}) {
  const collection = await getAbandonedCartCollection();

  const mongoQuery = {};

  if (filter.sent === 'true') {
    mongoQuery.actualSend = { $ne: null };
  } else if (filter.sent === 'false') {
    mongoQuery.actualSend = null;
  }

  if (filter.purchase === 'true') {
    mongoQuery.completedPurchase = true;
  } else if (filter.purchase === 'false') {
    mongoQuery.completedPurchase = false;
  }

  return collection
    .find(mongoQuery)
    .sort({ scheduledSend: 1 })
    .toArray();
}

module.exports = {
  createAbandonedCart,
  markCartAsSent,
  markCartAsCompleted,
  getAbandonedCarts,
  findAbandonedCartByDiscountCode
};


