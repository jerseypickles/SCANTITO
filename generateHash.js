// generateHash.js
const bcrypt = require('bcrypt');

const password = 'Jerseypickles2025'; // Asegúrate de que coincide exactamente
const saltRounds = 10;

bcrypt.hash(password, saltRounds, (err, hash) => {
  if (err) {
    console.error('Error generando hash:', err);
    process.exit(1);
  }
  console.log('Hash generado:', hash);
});

