// authRoutes.js
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');

// Variables de entorno para el usuario ADMIN
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'ADMIN';
// Hash de la contraseña del admin (generado previamente con bcrypt)
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || '$2b$10$z6RSrdVOeYRYXRiGJ/8zE.4L8qFoeWArOseweICKNn9Akc31urfKa';  
// Clave secreta para firmar el JWT
const JWT_SECRET = process.env.JWT_SECRET || 'b86978ee343c0f39c90006067a7fe67fcaa230b02de65abc42672e60134733e7792baaea34fa792c9518c05ab4254056df42451a1e7b5cc49f07a7f7b4231fb9';

// Endpoint para el login
router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  // Depuración: muestra los datos recibidos
  console.log('Intento de login con datos:', req.body);

  // Verifica que el usuario sea el esperado (case-sensitive)
  if (username !== ADMIN_USERNAME) {
    console.warn(`Usuario incorrecto: recibido "${username}" pero se esperaba "${ADMIN_USERNAME}"`);
    return res.status(401).json({ message: 'Credenciales incorrectas' });
  }

  try {
    // Compara la contraseña enviada con el hash almacenado
    const valid = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
    console.log('Resultado de comparación de contraseña:', valid);

    if (!valid) {
      console.warn('Contraseña incorrecta.');
      return res.status(401).json({ message: 'Credenciales incorrectas' });
    }

    // Genera el token JWT válido por 1 hora
    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '1h' });
    return res.json({ token });
  } catch (err) {
    console.error('Error en el endpoint /login:', err);
    return res.status(500).json({ message: 'Error interno del servidor' });
  }
});

module.exports = router;


