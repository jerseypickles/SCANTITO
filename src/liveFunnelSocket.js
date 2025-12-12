let io = null;
const { getFunnelCounts } = require('./liveFunnelState');

function initLiveFunnelSocket(server) {
  const socketIO = require('socket.io')(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
  });

  io = socketIO;

  io.on('connection', (socket) => {
    console.log('📡 Funnel admin connected');
    socket.emit('funnelUpdate', getFunnelCounts());
  });
}

module.exports = { initLiveFunnelSocket, io };
