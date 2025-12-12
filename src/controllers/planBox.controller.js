const PlanBox = require('../models/planBox.model');
const { createShopifyContract, updateShopifyContract } = require('../services/shopifySubs.service');

/**
 * 🧩 Crear nueva suscripción (Build Your Box)
 */
exports.createPlanBox = async (req, res) => {
  try {
    const { customerId, planType, boxVariantId, boxTitle, boxItems } = req.body;

    // Crear contrato en Shopify
    const shopifyData = await createShopifyContract({ customerId, planType, boxItems });

    // Guardar registro en MongoDB
    const newBox = await PlanBox.create({
      customerId,
      shopifyContractId: shopifyData.id,
      planType,
      boxVariantId,
      boxTitle,
      boxItems,
      nextBillingDate: shopifyData.nextBillingDate,
      status: 'active'
    });

    res.status(201).json(newBox);
  } catch (err) {
    console.error('❌ Error creando PlanBox:', err.response?.data || err.message);
    res.status(500).json({ error: 'No se pudo crear la suscripción' });
  }
};

/**
 * 📦 Obtener todas las suscripciones de un cliente
 */
exports.getUserPlans = async (req, res) => {
  try {
    const { customerId } = req.params;
    const plans = await PlanBox.find({ customerId }).sort({ createdAt: -1 });
    res.json(plans);
  } catch (err) {
    console.error('❌ Error obteniendo planes:', err);
    res.status(500).json({ error: 'Error obteniendo planes' });
  }
};

/**
 * ✏️ Actualizar productos o información de una suscripción
 */
exports.updatePlanBox = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    // Buscar suscripción
    const existingPlan = await PlanBox.findById(id);
    if (!existingPlan) {
      return res.status(404).json({ message: 'Suscripción no encontrada' });
    }

    // Si se mandan nuevos productos, actualiza también en Shopify
    if (updates.boxItems && existingPlan.shopifyContractId) {
      await updateShopifyContract({
        contractId: existingPlan.shopifyContractId,
        updatedItems: updates.boxItems
      });
    }

    // Actualizar en MongoDB
    const plan = await PlanBox.findByIdAndUpdate(id, updates, { new: true });
    res.json(plan);
  } catch (err) {
    console.error('❌ Error actualizando PlanBox:', err.response?.data || err.message);
    res.status(500).json({ error: 'No se pudo actualizar la suscripción' });
  }
};

/**
 * ❌ Cancelar una suscripción
 */
exports.cancelPlanBox = async (req, res) => {
  try {
    const { id } = req.params;

    const plan = await PlanBox.findById(id);
    if (!plan) {
      return res.status(404).json({ message: 'Suscripción no encontrada' });
    }

    // (Opcional) Aquí podrías llamar a Shopify para cancelar el contrato real
    // Ejemplo:
    // await cancelShopifyContract(plan.shopifyContractId);

    plan.status = 'cancelled';
    await plan.save();

    res.json({ message: 'Suscripción cancelada correctamente', plan });
  } catch (err) {
    console.error('❌ Error cancelando PlanBox:', err.response?.data || err.message);
    res.status(500).json({ error: 'No se pudo cancelar la suscripción' });
  }
};
