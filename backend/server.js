require('dotenv').config();
const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const morgan      = require('morgan');
const compression = require('compression');
const rateLimit   = require('express-rate-limit');
const { initBlockchain } = require('./config/blockchain');

const app = express();

app.use(cors({
  origin: [process.env.FRONTEND_URL || 'http://localhost:3000', 'http://localhost:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(helmet({ 
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: false,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
if (process.env.NODE_ENV !== 'production') app.use(morgan('dev'));

app.use('/api/products',   require('./routes/products'));
app.use('/api/blockchain', require('./routes/blockchain'));

app.get('/health', (req, res) => res.json({ status: 'OK', service: 'BlockShop API', time: new Date() }));
app.use('*', (req, res) => res.status(404).json({ success: false, message: `${req.originalUrl} not found` }));
app.use((err, req, res, next) => res.status(err.status || 500).json({ success: false, message: err.message }));

const PORT = process.env.PORT || 5001;
async function start() {
  console.log('🔧 Starting server...');
  await initBlockchain();
  console.log('📡 Calling app.listen()...');
  const server = app.listen(PORT, '127.0.0.1', () => {
    console.log(`\n  ╔══════════════════════════════════════════╗`);
    console.log(`  ║  🔗 BlockShop API  │  Port ${PORT}          ║`);
    console.log(`  ╚══════════════════════════════════════════╝\n`);
  });
  
  server.on('error', (err) => {
    console.error('❌ Server error:', err);
  });
  
  // Confirm server is listening
  setTimeout(() => {
    if (server.listening) {
      console.log('✅ Server is listening!');
    } else {
      console.error('❌ Server failed to listen!');
    }
  }, 1000);
}
start().catch(err => {
  console.error('❌ Failed to start:', err);
  process.exit(1);
});
module.exports = app;
