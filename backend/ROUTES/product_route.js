const express = require('express');

const router = express.Router();
const product_controller = require('./../CONTROLLERS/product_controller')
const auth_controller = require('../CONTROLLERS/auth_controller');
router.route('/add-product/:branchid')
    .post(auth_controller.protect_owner, product_controller.add_product);
router.route('/bulk-add-products/:branchid')
    .post(auth_controller.protect_owner, product_controller.bulk_add_products);

router.route('/update-product/:branchid/:productcode')
    .patch(auth_controller.protect_owner, product_controller.update_product_information);
router.route('/get-products/:branchid').get(
    auth_controller.protect_owner,
    product_controller.get_products
);
// Change these two routes
router.route('/update-quantity/:branch_id/:business_code')
    .patch(auth_controller.protect_owner, product_controller.updatequantity);

router.route('/delete-product/:business_code/:branch_id')
    .delete(auth_controller.protect_owner, product_controller.delete_product_information);
router.route('/add-measurable-product/:business_code/:branchid/').post(auth_controller.protect_owner,product_controller.add_measured_product);
router.route('/get-measured-products/:branch_id')
    .get(auth_controller.protect_owner, product_controller.get_measured_products);

module.exports = router;