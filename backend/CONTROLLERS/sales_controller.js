const sales_schema = require('./../MODELS/sales');
const sales_count = require('./../MODELS/sales_counter');
const product_data = require('./../MODELS/product'); 
const measured_product_data = require('./../MODELS/measured_product');
const mongoose = require('mongoose');
const { handleSale } = require('../ETL/etl_processor');
const Branch = require('../MODELS/branch');

function issuedate() {
   const now = new Date();
    const year = now.getFullYear().toString().padStart(2,'0');

    const month = (now.getMonth()+1).toString().padStart(2,'0');

    const date = now.getDate().toString().padStart(2,'0'); 

    return `${date}/${month}/${year}`;
}

async function create_count(sales_date_string) {
    const counter = await sales_count.findOneAndUpdate(
        {sales_date_string},
        {$inc:{seq:1}},
        {new:true,upsert:true}
    )
    return counter.seq;
 }

 async function create_sales_code(branch_code) {
   const now = new Date();
    const year = now.getFullYear().toString().padStart(2,'0');

    const month = (now.getMonth()+1).toString().padStart(2,'0');

    const date = now.getDate().toString().padStart(2,'0');
    
    const sales_date_String = `${branch_code}-${date}-${month}-${year}`;

    const count = await create_count(sales_date_String);
    return `${sales_date_String}-${count}`;
 }


 exports.add_sales = async(req,res,next)=>{
   const {branch_id,branch_code} = req.params;
    let items;
    let idempotency_key;

   try{
       ({ items, idempotency_key } = req.body || {});
      if(!mongoose.Types.ObjectId.isValid(branch_id)) {
         return res.status(400).json({ status:'failure', message:'invalid branch id' });
      }
      if(!branch_code || !Array.isArray(items) || items.length === 0
          || typeof idempotency_key !== 'string' || !idempotency_key.trim()) {
         return res.status(400).json({ status:'failure', message:'invalid sale input' });
      }

      const branchObjectId = new mongoose.Types.ObjectId(branch_id);
      const existing = await sales_schema.findOne({idempotency_key});
      if(existing) {
         return res.status(200).json({ status:'success (retry)', data:existing });
      }

      const branchData = await Branch
         .findOne({ _id:branchObjectId, branch_code })
         .select('business_code')
         .lean();
      if (!branchData) {
         return res.status(404).json({ status:'failure', message:'branch not found' });
      }

      const merged = new Map();
      for(const item of items) {
         if (!item || typeof item !== 'object') {
             return res.status(400).json({ status:'failure', message:'sale item must be an object' });
         }
         const product_type = item.product_type || 'standard';
         const quantity = Number(item.quantity);
         if(typeof item.product_code !== 'string' || !item.product_code.trim()
             || !['standard', 'measured'].includes(product_type)
             || !Number.isFinite(quantity) || quantity <= 0
             || (product_type === 'standard' && !Number.isInteger(quantity))) {
             return res.status(400).json({
                 status:'failure',
                 message:`invalid item: ${item.product_code || 'unknown'}`
             });
         }
         const key = `${product_type}:${item.product_code}`;
         const previous = merged.get(key);
         merged.set(key, {
             product_code:item.product_code,
             product_type,
             quantity:quantity + (previous?.quantity || 0)
         });
         if (!Number.isFinite(merged.get(key).quantity)) {
             return res.status(400).json({
                 status:'failure',
                 message:`invalid quantity: ${item.product_code}`
             });
         }
      }
      const normalizedItems = Array.from(merged.values());
      const beforeStockMap = new Map();
      const stockChanges = [];
      let total_sale_cost = 0;
      let total_profit = 0;
      const formattedItems = [];

      try {
         for (const item of normalizedItems) {
             const inventory = item.product_type === 'measured'
                 ? measured_product_data
                 : product_data;
             const branchField = item.product_type === 'measured' ? 'branchid' : 'branch_id';
             const filter = {
                 [branchField]:branchObjectId,
                 product_code:item.product_code,
                 quantity:{ $gte:item.quantity }
             };
             const current = await inventory.findOne({
                 [branchField]:branchObjectId,
                 product_code:item.product_code
             });
             if (!current) {
                 const error = new Error(`product not found: ${item.product_code}`);
                 error.statusCode = 404;
                 throw error;
             }
             if (current.quantity < item.quantity) {
                 const error = new Error(`insufficient stock: ${item.product_code}`);
                 error.statusCode = 409;
                 throw error;
             }

             const updated = await inventory.findOneAndUpdate(
                 filter,
                 { $inc:{ quantity:-item.quantity } },
                 { new:true, runValidators:true }
             );
             if (!updated) {
                 const error = new Error(`insufficient stock: ${item.product_code}`);
                 error.statusCode = 409;
                 throw error;
             }

             const mapKey = `${item.product_type}:${item.product_code}`;
             beforeStockMap.set(mapKey, current.quantity);
             stockChanges.push({ inventory, id:current._id, quantity:item.quantity });

             const total_cost = current.selling_price * item.quantity;
             formattedItems.push({
                 product_code:item.product_code,
                 product_type:item.product_type,
                 quantity:item.quantity,
                 total_cost
             });
             total_sale_cost += total_cost;
             total_profit += total_cost - current.cost_price * item.quantity;
         }

         const sales_code = await create_sales_code(branch_code);
         const sales_data = await sales_schema.create({
             branch_code,
             items:formattedItems,
             issueDate:issuedate(),
             total_sale_cost,
             total_profit,
             sales_code,
             idempotency_key
         });

         handleSale(
             sales_data,
             beforeStockMap,
             branch_code,
             branchData.business_code
         ).catch(err => console.error("ETL Sales Error:", err));

         return res.status(200).json({ status:'success', data:sales_data });
      } catch (error) {
         for (const change of stockChanges) {
             await change.inventory.updateOne(
                 { _id:change.id },
                 { $inc:{ quantity:change.quantity } }
             );
         }
         throw error;
      }
   } catch(error) {
     console.error("Sale processing error:", error.message);
    if(error.code === 11000 && error.keyPattern?.idempotency_key) {
        const existing = await sales_schema.findOne({idempotency_key}) ;
         if (existing) {
            return res.status(200).json({
                 status:'success (retry)',
                data: existing
            })
         }
    }

    res.status(error.statusCode || 500).json({
        status:'failure',
        message:error.message
    })
   }
 }
 exports.get_sales = async (req, res) => {
    try {
        const { branch_code } = req.params;
        const { limit = 50, page = 1 } = req.query;
        const skip = (Number(page) - 1) * Number(limit);

        const sales = await sales_schema.find({ branch_code })
            .sort({ _id: -1 })
            .skip(skip)
            .limit(Number(limit));

        const total = await sales_schema.countDocuments({ branch_code });

        res.status(200).json({
            status: 'success',
            total,
            page: Number(page),
            data: sales
        });
    } catch (error) {
        res.status(500).json({ status: 'failure', message: error.message });
    }
};

exports.search_products = async (req, res) => {
    try {
        const { branchid } = req.params;
        const { q } = req.query;

        if (typeof q !== 'string' || q.trim().length < 1) {
            return res.status(200).json({ status: 'success', products: [] });
        }
        if (!mongoose.Types.ObjectId.isValid(branchid)) {
            return res.status(400).json({ status: 'failure', message: 'invalid branch id' });
        }

        const branch_id = new mongoose.Types.ObjectId(branchid);
        const searchTerm = q.trim().slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const searchFilter = {
            $or: [
                { product_name: { $regex: searchTerm, $options: 'i' } },
                { product_code: { $regex: searchTerm, $options: 'i' } },
            ]
        };
        const [standardProducts, measuredProducts] = await Promise.all([
            product_data.find({ branch_id, ...searchFilter })
                .select('product_name product_code selling_price cost_price quantity')
                .limit(8)
                .lean(),
            measured_product_data.find({ branchid:branch_id, ...searchFilter })
                .select('product_name product_code selling_price cost_price quantity unit')
                .limit(8)
                .lean()
        ]);
        const products = [
            ...standardProducts.map(item => ({ ...item, product_type:'standard' })),
            ...measuredProducts.map(item => ({ ...item, product_type:'measured' }))
        ];
        res.status(200).json({ status: 'success', products });
    } catch (error) {
        res.status(500).json({ status: 'failure', message: error.message });
    }
};