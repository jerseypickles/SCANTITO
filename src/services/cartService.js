/**
 * ========================================
 * CART SERVICE - Jersey Pickles
 * Manejo atómico de carrito con auto-insurance y auto-gift
 * ========================================
 */

const shopifyAPI = require('../../utils/shopifyClient');

class CartService {
    constructor() {
        // Configuración de variantes
        this.config = {
            // Insurance variants
            INSURANCE_VARIANT_UNDER_100: parseInt(process.env.INSURANCE_VARIANT_UNDER_100) || 49736091468051,
            INSURANCE_VARIANT_OVER_100: parseInt(process.env.INSURANCE_VARIANT_OVER_100) || 49972251951379,
            
            // Free gift threshold
            THRESHOLD_VARIANT: parseInt(process.env.THRESHOLD_VARIANT) || 52738104951059,
            THRESHOLD_AMOUNT: parseInt(process.env.THRESHOLD_AMOUNT) || 6500, // $65.00 en centavos
            
            // Minimum order
            MINIMUM_ORDER_AMOUNT: parseInt(process.env.MINIMUM_ORDER_AMOUNT) || 2500, // $25.00 en centavos
        };

        // Lock para prevenir operaciones simultáneas por carrito
        this.cartLocks = new Map();
        
        console.log('🛒 CartService initialized with config:', this.config);
    }

    /**
     * Obtener lock para un carrito específico
     */
    async acquireLock(cartToken, timeout = 10000) {
        const startTime = Date.now();
        
        while (this.cartLocks.get(cartToken)) {
            if (Date.now() - startTime > timeout) {
                throw new Error('Cart operation timeout - please try again');
            }
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        this.cartLocks.set(cartToken, true);
        
        // Auto-release después de 30 segundos por seguridad
        setTimeout(() => {
            this.cartLocks.delete(cartToken);
        }, 30000);
    }

    /**
     * Liberar lock
     */
    releaseLock(cartToken) {
        this.cartLocks.delete(cartToken);
    }

    /**
     * Verificar si un item es insurance
     */
    isInsuranceItem(item) {
        const variantId = item.variant_id || item.id;
        return variantId === this.config.INSURANCE_VARIANT_UNDER_100 || 
               variantId === this.config.INSURANCE_VARIANT_OVER_100 ||
               (item.properties && item.properties.insurance === 'true');
    }

    /**
     * Verificar si un item es el regalo threshold
     */
    isThresholdItem(item) {
        const variantId = item.variant_id || item.id;
        return variantId === this.config.THRESHOLD_VARIANT || 
               (item.properties && item.properties._threshold_gift === 'true');
    }

    /**
     * Verificar si un item es "regular" (no insurance ni gift)
     */
    isRegularItem(item) {
        return !this.isInsuranceItem(item) && !this.isThresholdItem(item);
    }

    /**
     * Calcular total excluyendo insurance y threshold gift
     */
    calculateRegularTotal(items) {
        return items
            .filter(item => this.isRegularItem(item))
            .reduce((sum, item) => {
                const price = item.final_line_price || (item.price * item.quantity);
                return sum + price;
            }, 0);
    }

    /**
     * Obtener carrito desde Shopify usando Storefront API o cart token
     */
    async getCart(cartToken) {
        try {
            // Nota: Shopify Admin API no tiene endpoint directo para carritos
            // Usamos el cart token para hacer fetch desde el storefront
            const response = await shopifyAPI.get(`/cart.json`, {
                headers: {
                    'Cookie': `cart=${cartToken}`
                }
            });
            return response.data;
        } catch (error) {
            console.error('[CartService] Error fetching cart:', error.message);
            throw error;
        }
    }

    /**
     * Agregar item al carrito vía Storefront
     */
    async addItemToCart(cartToken, variantId, quantity = 1, properties = {}) {
        try {
            const payload = {
                items: [{
                    id: parseInt(variantId),
                    quantity: quantity,
                    properties: Object.keys(properties).length ? properties : undefined
                }]
            };

            // Esta llamada se hace desde el frontend, aquí solo validamos
            return { success: true, payload };
        } catch (error) {
            console.error('[CartService] Error adding item:', error.message);
            throw error;
        }
    }

    /**
     * Procesar carrito y ajustar insurance/gift automáticamente
     * Esta es la función principal que se llama después de cada operación
     */
    async processCart(cartData) {
        const cartToken = cartData.token;
        
        try {
            await this.acquireLock(cartToken);
            
            const items = cartData.items || [];
            const operations = [];

            // 1. Calcular totales
            const regularTotal = this.calculateRegularTotal(items);
            const hasRegularItems = items.some(item => this.isRegularItem(item));
            
            // 2. Encontrar items especiales actuales
            const insuranceItems = items.filter(item => this.isInsuranceItem(item));
            const thresholdItems = items.filter(item => this.isThresholdItem(item));
            
            console.log(`[CartService] Processing cart: regularTotal=$${(regularTotal/100).toFixed(2)}, hasRegular=${hasRegularItems}, insurance=${insuranceItems.length}, threshold=${thresholdItems.length}`);

            // 3. LÓGICA DE INSURANCE
            const insuranceOperations = await this.processInsuranceLogic(
                items, 
                regularTotal, 
                hasRegularItems, 
                insuranceItems
            );
            operations.push(...insuranceOperations);

            // 4. LÓGICA DE THRESHOLD GIFT
            const thresholdOperations = await this.processThresholdLogic(
                items,
                regularTotal,
                hasRegularItems,
                thresholdItems
            );
            operations.push(...thresholdOperations);

            return {
                success: true,
                operations,
                summary: {
                    regularTotal,
                    hasRegularItems,
                    minimumMet: regularTotal >= this.config.MINIMUM_ORDER_AMOUNT,
                    thresholdMet: regularTotal >= this.config.THRESHOLD_AMOUNT,
                    insuranceCount: insuranceItems.length,
                    thresholdCount: thresholdItems.length
                }
            };

        } catch (error) {
            console.error('[CartService] Error processing cart:', error);
            throw error;
        } finally {
            this.releaseLock(cartToken);
        }
    }

    /**
     * Procesar lógica de insurance
     */
    async processInsuranceLogic(items, regularTotal, hasRegularItems, insuranceItems) {
        const operations = [];

        // Determinar qué variante de insurance debería estar
        const correctInsuranceVariant = regularTotal < 10000 
            ? this.config.INSURANCE_VARIANT_UNDER_100 
            : this.config.INSURANCE_VARIANT_OVER_100;

        // Caso 1: No hay items regulares - remover todo insurance
        if (!hasRegularItems) {
            for (const item of insuranceItems) {
                operations.push({
                    action: 'remove',
                    key: item.key,
                    reason: 'No regular items in cart'
                });
            }
            return operations;
        }

        // Caso 2: Hay duplicados de insurance - remover extras
        if (insuranceItems.length > 1) {
            console.log(`[CartService] Found ${insuranceItems.length} insurance items, removing duplicates`);
            
            // Mantener solo el correcto, remover el resto
            let keptCorrect = false;
            for (const item of insuranceItems) {
                const variantId = item.variant_id || item.id;
                
                if (variantId === correctInsuranceVariant && !keptCorrect) {
                    keptCorrect = true;
                    continue; // Mantener este
                }
                
                operations.push({
                    action: 'remove',
                    key: item.key,
                    reason: 'Duplicate or wrong insurance variant'
                });
            }
            
            // Si no mantuvimos ninguno correcto, agregar el correcto
            if (!keptCorrect) {
                operations.push({
                    action: 'add',
                    variantId: correctInsuranceVariant,
                    quantity: 1,
                    reason: 'Adding correct insurance variant'
                });
            }
            
            return operations;
        }

        // Caso 3: Hay exactamente 1 insurance - verificar si es el correcto
        if (insuranceItems.length === 1) {
            const currentVariant = insuranceItems[0].variant_id || insuranceItems[0].id;
            
            if (currentVariant !== correctInsuranceVariant) {
                // Cambiar al insurance correcto
                operations.push({
                    action: 'remove',
                    key: insuranceItems[0].key,
                    reason: 'Wrong insurance tier'
                });
                operations.push({
                    action: 'add',
                    variantId: correctInsuranceVariant,
                    quantity: 1,
                    reason: 'Adding correct insurance tier'
                });
            }
            
            return operations;
        }

        // Caso 4: No hay insurance y debería haber
        if (insuranceItems.length === 0 && hasRegularItems) {
            operations.push({
                action: 'add',
                variantId: correctInsuranceVariant,
                quantity: 1,
                properties: { insurance: 'true' },
                reason: 'Auto-adding insurance'
            });
        }

        return operations;
    }

    /**
     * Procesar lógica de threshold gift ($65)
     */
    async processThresholdLogic(items, regularTotal, hasRegularItems, thresholdItems) {
        const operations = [];

        // Caso 1: Remover duplicados
        if (thresholdItems.length > 1) {
            console.log(`[CartService] Found ${thresholdItems.length} threshold items, removing duplicates`);
            
            // Mantener solo 1
            for (let i = 1; i < thresholdItems.length; i++) {
                operations.push({
                    action: 'remove',
                    key: thresholdItems[i].key,
                    reason: 'Duplicate threshold gift'
                });
            }
            
            // Si no cumple el threshold, remover el que quedó también
            if (regularTotal < this.config.THRESHOLD_AMOUNT || !hasRegularItems) {
                operations.push({
                    action: 'remove',
                    key: thresholdItems[0].key,
                    reason: 'Threshold not met'
                });
            }
            
            return operations;
        }

        // Caso 2: No hay items regulares - remover gift
        if (!hasRegularItems && thresholdItems.length > 0) {
            operations.push({
                action: 'remove',
                key: thresholdItems[0].key,
                reason: 'No regular items in cart'
            });
            return operations;
        }

        // Caso 3: Threshold no alcanzado - remover gift
        if (regularTotal < this.config.THRESHOLD_AMOUNT && thresholdItems.length > 0) {
            operations.push({
                action: 'remove',
                key: thresholdItems[0].key,
                reason: 'Threshold not met'
            });
            return operations;
        }

        // Caso 4: Threshold alcanzado y no hay gift - agregar
        if (regularTotal >= this.config.THRESHOLD_AMOUNT && thresholdItems.length === 0 && hasRegularItems) {
            operations.push({
                action: 'add',
                variantId: this.config.THRESHOLD_VARIANT,
                quantity: 1,
                properties: {
                    '_threshold_gift': 'true',
                    '_gift_type': 'Free Gift - $65 Threshold'
                },
                reason: 'Threshold reached - adding free gift'
            });
        }

        return operations;
    }

    /**
     * Validar carrito antes de checkout
     */
    async validateForCheckout(cartData) {
        const items = cartData.items || [];
        const regularTotal = this.calculateRegularTotal(items);
        const hasRegularItems = items.some(item => this.isRegularItem(item));
        
        const errors = [];
        const warnings = [];

        // Verificar mínimo
        if (regularTotal < this.config.MINIMUM_ORDER_AMOUNT) {
            const remaining = this.config.MINIMUM_ORDER_AMOUNT - regularTotal;
            errors.push({
                code: 'MINIMUM_NOT_MET',
                message: `Add $${(remaining/100).toFixed(2)} more to checkout`,
                remaining
            });
        }

        // Verificar que hay items regulares
        if (!hasRegularItems) {
            errors.push({
                code: 'NO_REGULAR_ITEMS',
                message: 'Your cart only contains special items'
            });
        }

        // Verificar duplicados
        const insuranceItems = items.filter(item => this.isInsuranceItem(item));
        const thresholdItems = items.filter(item => this.isThresholdItem(item));

        if (insuranceItems.length > 1) {
            warnings.push({
                code: 'DUPLICATE_INSURANCE',
                message: 'Multiple insurance items detected'
            });
        }

        if (thresholdItems.length > 1) {
            warnings.push({
                code: 'DUPLICATE_GIFT',
                message: 'Multiple gift items detected'
            });
        }

        return {
            valid: errors.length === 0,
            errors,
            warnings,
            summary: {
                regularTotal,
                hasRegularItems,
                minimumMet: regularTotal >= this.config.MINIMUM_ORDER_AMOUNT,
                thresholdMet: regularTotal >= this.config.THRESHOLD_AMOUNT
            }
        };
    }
}

// Singleton
module.exports = new CartService();