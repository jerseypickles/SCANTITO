/**
 * ========================================
 * CART PROXY ROUTES - Jersey Pickles
 * Proxy para operaciones de carrito con lógica automática
 * ========================================
 */

const express = require('express');
const router = express.Router();
const cartService = require('../services/cartService');

// Rate limiting simple por IP
const rateLimiter = new Map();
const RATE_LIMIT_WINDOW = 1000; // 1 segundo
const RATE_LIMIT_MAX = 10; // máximo 10 requests por segundo

const checkRateLimit = (req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    
    if (!rateLimiter.has(ip)) {
        rateLimiter.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
        return next();
    }
    
    const limiter = rateLimiter.get(ip);
    
    if (now > limiter.resetTime) {
        limiter.count = 1;
        limiter.resetTime = now + RATE_LIMIT_WINDOW;
        return next();
    }
    
    if (limiter.count >= RATE_LIMIT_MAX) {
        return res.status(429).json({
            success: false,
            error: 'Too many requests. Please slow down.'
        });
    }
    
    limiter.count++;
    next();
};

// Limpiar rate limiter cada minuto
setInterval(() => {
    const now = Date.now();
    for (const [ip, limiter] of rateLimiter.entries()) {
        if (now > limiter.resetTime + 60000) {
            rateLimiter.delete(ip);
        }
    }
}, 60000);

/**
 * POST /api/cart/process
 * Procesa el carrito actual y retorna operaciones necesarias
 * El frontend envía el carrito actual, el backend calcula qué ajustes hacer
 */
router.post('/process', checkRateLimit, async (req, res) => {
    try {
        const { cart } = req.body;
        
        if (!cart || !Array.isArray(cart.items)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid cart data'
            });
        }

        console.log(`[CartProxy] Processing cart with ${cart.items.length} items`);

        const result = await cartService.processCart(cart);
        
        console.log(`[CartProxy] Result: ${result.operations.length} operations needed`);
        
        res.json({
            success: true,
            ...result
        });

    } catch (error) {
        console.error('[CartProxy] Error processing cart:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Error processing cart'
        });
    }
});

/**
 * POST /api/cart/validate
 * Valida el carrito antes del checkout
 */
router.post('/validate', checkRateLimit, async (req, res) => {
    try {
        const { cart } = req.body;
        
        if (!cart || !Array.isArray(cart.items)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid cart data'
            });
        }

        console.log(`[CartProxy] Validating cart for checkout`);

        const validation = await cartService.validateForCheckout(cart);
        
        res.json({
            success: true,
            ...validation
        });

    } catch (error) {
        console.error('[CartProxy] Error validating cart:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Error validating cart'
        });
    }
});

/**
 * GET /api/cart/config
 * Retorna la configuración actual (thresholds, variantes, etc.)
 * Útil para que el frontend tenga los valores actualizados
 */
router.get('/config', (req, res) => {
    res.json({
        success: true,
        config: {
            minimumOrderAmount: cartService.config.MINIMUM_ORDER_AMOUNT,
            thresholdAmount: cartService.config.THRESHOLD_AMOUNT,
            insuranceVariantUnder100: cartService.config.INSURANCE_VARIANT_UNDER_100,
            insuranceVariantOver100: cartService.config.INSURANCE_VARIANT_OVER_100,
            thresholdVariant: cartService.config.THRESHOLD_VARIANT
        }
    });
});

/**
 * POST /api/cart/cleanup
 * Limpia duplicados y items huérfanos del carrito
 * Llamar esto al abrir el carrito para asegurar estado limpio
 */
router.post('/cleanup', checkRateLimit, async (req, res) => {
    try {
        const { cart } = req.body;
        
        if (!cart || !Array.isArray(cart.items)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid cart data'
            });
        }

        const items = cart.items;
        const operations = [];

        // Encontrar duplicados de insurance
        const insuranceItems = items.filter(item => cartService.isInsuranceItem(item));
        if (insuranceItems.length > 1) {
            // Remover todos excepto el primero
            for (let i = 1; i < insuranceItems.length; i++) {
                operations.push({
                    action: 'remove',
                    key: insuranceItems[i].key,
                    reason: 'Duplicate insurance cleanup'
                });
            }
        }

        // Encontrar duplicados de threshold gift
        const thresholdItems = items.filter(item => cartService.isThresholdItem(item));
        if (thresholdItems.length > 1) {
            for (let i = 1; i < thresholdItems.length; i++) {
                operations.push({
                    action: 'remove',
                    key: thresholdItems[i].key,
                    reason: 'Duplicate gift cleanup'
                });
            }
        }

        // Verificar items huérfanos (insurance/gift sin items regulares)
        const hasRegularItems = items.some(item => cartService.isRegularItem(item));
        
        if (!hasRegularItems) {
            // Remover todos los items especiales
            for (const item of [...insuranceItems, ...thresholdItems]) {
                if (!operations.find(op => op.key === item.key)) {
                    operations.push({
                        action: 'remove',
                        key: item.key,
                        reason: 'Orphaned special item'
                    });
                }
            }
        }

        console.log(`[CartProxy] Cleanup: ${operations.length} operations needed`);

        res.json({
            success: true,
            operations,
            cleaned: operations.length > 0
        });

    } catch (error) {
        console.error('[CartProxy] Error cleaning cart:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Error cleaning cart'
        });
    }
});

/**
 * POST /api/cart/sync
 * Sincroniza el estado del carrito - versión completa
 * Hace cleanup + process en una sola llamada
 */
router.post('/sync', checkRateLimit, async (req, res) => {
    try {
        const { cart } = req.body;
        
        if (!cart || !Array.isArray(cart.items)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid cart data'
            });
        }

        console.log(`[CartProxy] Full sync for cart with ${cart.items.length} items`);

        // Procesar el carrito completo
        const result = await cartService.processCart(cart);
        
        // Validar para checkout
        const validation = await cartService.validateForCheckout(cart);

        res.json({
            success: true,
            operations: result.operations,
            validation: {
                valid: validation.valid,
                errors: validation.errors,
                warnings: validation.warnings
            },
            summary: result.summary
        });

    } catch (error) {
        console.error('[CartProxy] Error syncing cart:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Error syncing cart'
        });
    }
});

module.exports = router;