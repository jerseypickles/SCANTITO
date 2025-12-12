// inventarioRoutes.js
const express = require('express');
const { ObjectId } = require('mongodb');
const { connectDB } = require('./mongoClient');

const router = express.Router();

// Función para registrar logs
async function logAction(action, details) {
    const db = await connectDB();
    const logEntry = {
        action,
        ...details,
        fecha: new Date()
    };
    await db.collection('inventario_logs').insertOne(logEntry);
}

// GET /api/inventario
router.get('/', async (req, res) => {
    try {
        const db = await connectDB();
        const items = await db.collection('inventario').find({}).toArray();
        res.json(items);
    } catch (error) {
        console.error('Error al obtener inventario:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/inventario (agregar ítem rápido)
router.post('/', async (req, res) => {
    const { barcode } = req.body;
    if (!barcode) return res.status(400).json({ error: 'barcode es requerido' });
    
    const user = 'Admin'; // Usuario fijo por ahora
    try {
        const db = await connectDB();
        const quantity = 1;
        const result = await db.collection('inventario').insertOne({ barcode, quantity });
        
        // Log: se agregó un ítem sin nombre conocido, cantidad_cambiada = +1
        await logAction('agregado', {
            producto: 'desconocido',
            barcode,
            cantidad_cambiada: quantity,
            usuario: user
        });

        res.json({ insertedId: result.insertedId });
    } catch (error) {
        console.error('Error al agregar ítem:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// DELETE /api/inventario/:id (eliminar ítem)
router.delete('/:id', async (req, res) => {
    const { id } = req.params;
    const user = 'Admin'; // Usuario fijo
    try {
        const db = await connectDB();
        const item = await db.collection('inventario').findOne({ _id: new ObjectId(id) });
        if (!item) {
            return res.status(404).json({ error: 'No se encontró el ítem' });
        }
        const result = await db.collection('inventario').deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount === 0) return res.status(404).json({ error: 'No se encontró el ítem' });
        
        // Log: producto eliminado, cantidad_cambiada = -item.quantity
        await logAction('eliminado', {
            producto: item.name || 'desconocido',
            barcode: item.barcode || 'desconocido',
            cantidad_cambiada: - (item.quantity || 0),
            usuario: user
        });

        res.json({ success: true });
    } catch (error) {
        console.error('Error al eliminar ítem:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/inventario/nuevo (agregar producto completo)
router.post('/nuevo', async (req, res) => {
    const { name, barcode, location, imageUrl } = req.body;
    if (!name || !barcode || !location || !imageUrl) {
        return res.status(400).json({ error: 'Todos los campos son obligatorios' });
    }
    const user = 'Admin';

    try {
        const db = await connectDB();
        const quantity = 1;
        const newProduct = { 
          name, 
          barcode, 
          location, 
          imageUrl, 
          quantity, 
          createdAt: new Date() 
        };
        const result = await db.collection('inventario').insertOne(newProduct);
        
        // Log: producto agregado con cantidad_cambiada = +1
        await logAction('agregado', {
            producto: name,
            barcode,
            cantidad_cambiada: quantity,
            usuario: user
        });

        res.json({ insertedId: result.insertedId, product: newProduct });
    } catch (error) {
        console.error('Error al agregar producto completo:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// PUT /api/inventario/:id/cantidad (actualizar cantidad)
router.put('/:id/cantidad', async (req, res) => {
    const { id } = req.params;
    const { quantity } = req.body;
    const user = 'Admin';

    console.log('Recibido PUT /api/inventario/:id/cantidad');
    console.log('ID recibido:', id);
    console.log('Quantity recibido:', quantity, 'tipo:', typeof quantity);

    if (typeof quantity !== 'number' || quantity < 0) {
        console.error('Quantity inválido');
        return res.status(400).json({ error: 'quantity debe ser un número no negativo' });
    }

    try {
        const db = await connectDB();
        const item = await db.collection('inventario').findOne({ _id: new ObjectId(id) });
        if (!item) {
            console.error('Producto no encontrado antes de actualizar cantidad');
            return res.status(404).json({ error: 'No se encontró el producto' });
        }

        const result = await db.collection('inventario').updateOne(
            { _id: new ObjectId(id) },
            { $set: { quantity } }
        );
        if (result.matchedCount === 0) {
            console.error('Producto no encontrado al actualizar');
            return res.status(404).json({ error: 'No se encontró el producto' });
        }
        console.log('Cantidad actualizada con éxito');

        // calcular la diferencia
        const diferencia = quantity - (item.quantity || 0);
        // Si diferencia > 0 se agregaron unidades, si < 0 se quitaron unidades.
        // "cantidad_cambiada" = diferencia
        await logAction('cantidad_actualizada', {
            producto: item.name || 'desconocido',
            barcode: item.barcode || 'desconocido',
            cantidad_cambiada: diferencia,
            usuario: user
        });

        res.json({ success: true });
    } catch (error) {
        console.error('Error al actualizar cantidad:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// GET /api/inventario/logs
router.get('/logs', async (req, res) => {
    try {
        const db = await connectDB();
        const logs = await db.collection('inventario_logs').find({}).sort({ fecha: -1 }).toArray();
        res.json(logs);
    } catch (error) {
        console.error('Error al obtener logs:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// PUT /api/inventario/:id
router.put('/:id', async (req, res) => {
    const { id } = req.params;
    const { name, barcode } = req.body;
    const db = await connectDB();

    try {
        const result = await db.collection('inventario').updateOne(
            { _id: new ObjectId(id) },
            { $set: { name, barcode } }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({ error: 'Producto no encontrado' });
        }

        res.json({ success: true });
    } catch (error) {
        console.error('Error al actualizar el producto:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});


module.exports = router;





