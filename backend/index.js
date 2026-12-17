
const dotenv = require('dotenv');
const path  = require('path')
const envFile = process.env.NODE_ENV === 'production' ? '.env.production' : '.env.development'

dotenv.config({ path: path.resolve(__dirname,envFile)});

console.log(`env running on ${process.env.NODE_ENV || 'development'} mode`)
console.log(`ml service running on ${process.env.ML_SERVICE_URL}`);
console.log(`frontend service running on ${process.env.FRONTEND_URL}`);

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');


const auth_router = require('./ROUTES/auth_routes');
const owner_router = require('./ROUTES/owner_routes');
const customer_router = require('./ROUTES/customer_routes');
const branch_router = require('./ROUTES/branch_routes');
const product_router = require('./ROUTES/product_route');
const credit_router = require('./ROUTES/credit_router');
const sales_router = require('./ROUTES/sales_routes');
const ml_routes = require('./ROUTES/ml_routes');

const app = express();

/* ─────────────────────────── CORS CONFIG ─────────────────────────── */

const allowedOrigin = process.env.NODE_ENV === 'production' ? [process.env.FRONTEND_URL,/\.vercel\.app$/] : ['http://localhost:5173','http://localhost:3000']

app.use(cors({
  origin:allowedOrigin,
  credentials:true,
  methods:['GET','POST','PATCH','PUT','DELETE','OPTIONS'],
  allowedHeaders:['Content-Type','Authorization']
}))


/* ─────────────────────────── MIDDLEWARE ─────────────────────────── */

app.use(express.json());

/* ─────────────────────────── ROUTES ─────────────────────────── */

app.use('/msme', auth_router);
app.use('/msme', owner_router);
app.use('/msme', customer_router);
app.use('/msme', branch_router);
app.use('/msme', product_router);
app.use('/msme', credit_router);
app.use('/msme', sales_router);
app.use('/api/v1/ml', ml_routes);

app.get('/', (req, res) => {
  res.send("API RUNNING");
});

/* ─────────────────────────── DATABASE ─────────────────────────── */

console.log('Connecting to database');

mongoose.connect(process.env.MONGO_URL)
  .then(() => {
    console.log('Database connected successfully');
    console.log('DB name:', mongoose.connection.name);
  })
  .catch((error) => {
    console.log('Database connection error:', error.message);
  });

/* ─────────────────────────── SERVER ─────────────────────────── */

const PORT = process.env.PORT || 10000;

app.listen(PORT, () => {
  console.log('Server running on port:', PORT);
});