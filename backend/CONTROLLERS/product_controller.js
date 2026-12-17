const mongoose = require('mongoose');
const product = require('./../MODELS/product');
const Mproduct = require('./../MODELS/measured_product');

function generate_product_code(product_name, product_per_unit_price) {
    return `${product_name}${product_per_unit_price}`;
}

function compute_inclusion_date() {
    const now = new Date();
    const day = now.getDate().toString().padStart('2',0);
    const month = (now.getMonth()+1).toString().padStart('2',0);
    const year = now.getFullYear().toString().padStart('2',0);
    return `${day}/${month}/${year}`;
}

function generate_measured_product_code(product_name,unit,selling_price) {
    const unitCode = unit === "kilograms" ? "kg" : "g";
    return `${product_name}${unitCode}${selling_price}`;
}

function validateProduct(product, index) {
    if (!product || typeof product !== 'object') {
        return `Product ${index + 1} must be an object`;
    }
    const product_name = typeof product.product_name === 'string'
        ? product.product_name.trim()
        : '';
    if (product.cost_price === undefined || product.cost_price === null || product.cost_price === ''
        || product.selling_price === undefined || product.selling_price === null || product.selling_price === ''
        || product.quantity === undefined || product.quantity === null || product.quantity === '') {
        return `Product ${index + 1} must include cost price, selling price, and quantity`;
    }
    const cost_price = Number(product.cost_price);
    const selling_price = Number(product.selling_price);
    const quantity = Number(product.quantity);

    if (!product_name || !Number.isFinite(cost_price) || cost_price < 0
        || !Number.isFinite(selling_price) || selling_price < 0
        || !Number.isFinite(quantity) || quantity < 0) {
        return `Product ${index + 1} must have a name and non-negative numeric prices and quantity`;
    }

    return {
        product_name,
        product_code: generate_product_code(product_name, selling_price),
        cost_price,
        selling_price,
        quantity,
        inclusion_date: compute_inclusion_date()
    };
}

exports.add_product = async(req,res,next)=>{
    try{
        const {branchid} = req.params;

        if(!mongoose.Types.ObjectId.isValid(branchid)) {
            return res.status(400).json({
                status:'failure',
                message:'invalid branch id'
            })
        }
        const branch_id = new mongoose.Types.ObjectId(branchid);
        const product_information = validateProduct(req.body, 0);
        if (typeof product_information === 'string') {
            return res.status(400).json({ status:'failure', message:product_information });
        }
        product_information.branch_id = branch_id;
        const product_data = await product.create(product_information);
        res.status(200).json({
            status:'success',
            product_data
        })
    }catch(error) {
        console.log("error detected->",error);
        res.status(500).json({
            status:'internal server error',
            message:error.message
        })
    }
}

exports.bulk_add_products = async(req,res)=>{
    try {
        const { branchid } = req.params;
        const { products } = req.body;

        if (!mongoose.Types.ObjectId.isValid(branchid)) {
            return res.status(400).json({ status:'failure', message:'invalid branch id' });
        }
        if (!Array.isArray(products) || products.length === 0 || products.length > 500) {
            return res.status(400).json({
                status:'failure',
                message:'Provide between 1 and 500 products'
            });
        }

        const validatedProducts = products.map(validateProduct);
        const invalidIndex = validatedProducts.findIndex(item => typeof item === 'string');
        if (invalidIndex !== -1) {
            return res.status(400).json({
                status:'failure',
                message:validatedProducts[invalidIndex]
            });
        }

        const branch_id = new mongoose.Types.ObjectId(branchid);
        const product_data = await product.insertMany(
            validatedProducts.map(item => ({ ...item, branch_id })),
            { ordered:true }
        );
        return res.status(201).json({
            status:'success',
            count:product_data.length,
            products:product_data
        });
    } catch (error) {
        return res.status(500).json({ status:'failure', message:error.message });
    }
};


exports.update_product_information = async(req,res,next)=>{
    try{
     
      const {branchid,productcode} = req.params;
      const product_code = productcode;
      if(!mongoose.Types.ObjectId.isValid(branchid)) {
        return res.status(400).json({
            status:'failure',
            message:'invalid branch id'
        })
      }
      const branch_id = new mongoose.Types.ObjectId(branchid);
      const { quantity, cost_price, selling_price } = req.body;
      if ([quantity, cost_price, selling_price].every(value => value === undefined)) {
        return res.status(400).json({
            status:'failure',
            message:'Provide at least one product field to update'
        });
      }
      if (quantity !== undefined && (quantity === null || quantity === ''
          || !Number.isFinite(Number(quantity)) || Number(quantity) < 0)) {
        return res.status(400).json({ status:'failure', message:'invalid quantity' });
      }
      if (cost_price !== undefined && (cost_price === null || cost_price === ''
          || !Number.isFinite(Number(cost_price)) || Number(cost_price) < 0)) {
        return res.status(400).json({ status:'failure', message:'invalid cost price' });
      }
      if (selling_price !== undefined && (selling_price === null || selling_price === ''
          || !Number.isFinite(Number(selling_price)) || Number(selling_price) < 0)) {
        return res.status(400).json({ status:'failure', message:'invalid selling price' });
      }

      const update = { $set:{ updation_date:compute_inclusion_date() } };
      if (quantity !== undefined) update.$inc = { quantity:Number(quantity) };
      if (cost_price !== undefined) update.$set.cost_price = Number(cost_price);
      if (selling_price !== undefined) update.$set.selling_price = Number(selling_price);
      const updated_data = await product.findOneAndUpdate(
        { branch_id, product_code },
        update,
        { new:true, runValidators:true }
      );
      if (!updated_data) {
        return res.status(404).json({ status:'failure', message:'product not found' });
      }
      res.status(200).json({
        status:'success',
        updated_data
      })
    }catch(error) {
        console.log("error detected->",error);
        res.status(500).json({
            status:'internal server error',
            message:error.message
        })
    }
}

exports.get_products = async (req, res) => {
    try {
        const { branchid } = req.params;
        if (!mongoose.Types.ObjectId.isValid(branchid)) {
            return res.status(400).json({ status:'failure', message:'invalid branch id' });
        }
        const branch_id = new mongoose.Types.ObjectId(branchid);
        const products  = await product.find({ branch_id }).sort({ inclusion_date: -1 });
        res.status(200).json({ status:'success', products });
    } catch (error) {
        res.status(500).json({ status:'failure', message: error.message });
    }
};

// exports.updatequantity = async(req,res,next)=>{
//     try{
//       const {branch_id,business_code} = req.params; 
//       const {product_code} = req.query
//       const {new_quantity} = req.body 
//       if(new_quantity == null || new_quantity < 0) return res.status(400).json({ status:'failure', message:'invalid quantity' });
//        const branch_id_obj = mongoose.Types.ObjectId.isValid(branch_id)
//     ? new mongoose.Types.ObjectId(branch_id)
//     : branch_id;
//       const updated_product_quantity = await product.findOneAndUpdate(
//         {branch_id_obj,business_code,product_code},
//         {$set:{quantity:new_quantity,updation_date:compute_inclusion_date()}},
//         {new:true,runValidators:true}
//         )
//        if(!updated_product_quantity) {
//           return res.status(404).json({ status:'failure', message:'product not found' });
//        }
//        res.status(200).json({
//         status:'success',
//         information:updated_product_quantity
//        })
//     } catch(error) {
//          res.status(500).json({
//             status:'failure',
//             message:error.message
//         })
//     }
// }

// exports.delete_product_information = async(req,res,next)=>{
//     try{
//         const {business_code,branch_id} = req.params;
//         const {product_code} = req.query
//         const branch_id_obj = mongoose.Types.ObjectId.isValid(branch_id)
//        ? new mongoose.Types.ObjectId(branch_id)
//        : branch_id;
//         const delete_product = await product.findOneAndDelete({business_code,branch_id_obj,product_code});
//         if(!delete_product) {
//             return res.status(404).json({ status:'failure', message:'product not found' });
//         }
//         return res.status(200).json({
//             status:'success',
//             information:delete_product,
//             message:'product deleted successfully'
//         })
//     } catch(error) {
//         res.status(500).json({
//             status:'failure',
//             message:error.message
//         })
//     }
// }


exports.updatequantity = async (req, res, next) => {
    try {
        const { branch_id } = req.params;
        const { product_code } = req.query;    // ← from query string
        const { new_quantity }  = req.body;

        if (!product_code) {
            return res.status(400).json({
                status: 'failure', message: 'product_code is required'
            });
        }
        if (new_quantity == null || new_quantity === ''
            || !Number.isFinite(Number(new_quantity)) || Number(new_quantity) < 0) {
            return res.status(400).json({
                status: 'failure', message: 'invalid quantity'
            });
        }

        if (!mongoose.Types.ObjectId.isValid(branch_id)) {
            return res.status(400).json({ status:'failure', message:'invalid branch id' });
        }
        const branch_obj = new mongoose.Types.ObjectId(branch_id);

        const updated = await product.findOneAndUpdate(
            { branch_id: branch_obj, product_code },
            { $set: { quantity: Number(new_quantity), updation_date: compute_inclusion_date() } },
            { new: true, runValidators: true }
        );

        if (!updated) {
            return res.status(404).json({
                status: 'failure',
                message: `Product "${product_code}" not found in this branch`
            });
        }

        res.status(200).json({ status: 'success', information: updated });

    } catch (error) {
        res.status(500).json({ status: 'failure', message: error.message });
    }
};

exports.delete_product_information = async (req, res, next) => {
    try {
        const { branch_id } = req.params;
        const { product_code } = req.query;    // ← from query string

        if (!product_code) {
            return res.status(400).json({
                status: 'failure', message: 'product_code is required'
            });
        }

        if (!mongoose.Types.ObjectId.isValid(branch_id)) {
            return res.status(400).json({ status:'failure', message:'invalid branch id' });
        }
        const branch_obj = new mongoose.Types.ObjectId(branch_id);

        const deleted = await product.findOneAndDelete({
            branch_id: branch_obj,
            product_code
        });

        if (!deleted) {
            return res.status(404).json({
                status: 'failure',
                message: `Product "${product_code}" not found`
            });
        }

        res.status(200).json({
            status:      'success',
            information: deleted,
            message:     'product deleted successfully'
        });

    } catch (error) {
        res.status(500).json({ status: 'failure', message: error.message });
    }
};

exports.add_measured_product = async(req,res,next)=>{
    try{
       const {branchid} = req.params;
       const {business_code,product_name,unit,quantity,cost_price,selling_price} = req.body;
       if (!mongoose.Types.ObjectId.isValid(branchid)) {
            return res.status(400).json({ status:'failure', message:'invalid branch id' });
        }
       const normalizedName = typeof product_name === 'string' ? product_name.trim() : '';
       if (quantity == null || quantity === '' || cost_price == null || cost_price === ''
           || selling_price == null || selling_price === '') {
            return res.status(400).json({
                status:'failure',
                message:'Quantity and prices are required'
            });
       }
       const values = [quantity, cost_price, selling_price].map(Number);
       if (!normalizedName || !['kilograms', 'grams'].includes(unit)
           || !values.every(Number.isFinite) || values[0] <= 0
           || values[1] < 0 || values[2] < 0) {
            return res.status(400).json({
                status:'failure',
                message:'Provide a name, valid unit, positive quantity, and non-negative prices'
            });
       }
       const payload = {
        business_code,
        branchid:new mongoose.Types.ObjectId(branchid),
        product_name:normalizedName,
        product_code:generate_measured_product_code(normalizedName,unit,values[2]),
        unit,
        quantity:values[0],
        cost_price:values[1],
        selling_price:values[2],
        date_of_inclusion:compute_inclusion_date()
       }

        const new_product_data = await Mproduct.create(payload);
        res.status(200).json({
            status:'success',
            information:new_product_data
        })

    }catch(error) {
        res.status(500).json({
            status:'failure',
            message:error.message
        })
    }
}

exports.get_measured_products = async(req,res,next)=>{
    try{
        const {branch_id} = req.params;

         const branch_obj = mongoose.Types.ObjectId.isValid(branch_id)
            ? new mongoose.Types.ObjectId(branch_id)
            : branch_id;

         if (!mongoose.Types.ObjectId.isValid(branch_id)) {
             return res.status(400).json({ status:'failure', message:'invalid branch id' });
        }
         const measured_product_data = await Mproduct.find({ branchid:branch_obj });

        res.status(200).json({
            status:'success',
            information:measured_product_data
        })

    } catch(err) {
        res.status(500).json({
            status:'failure',
            message:err.message
        })
    }
}