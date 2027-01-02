import Model from '../../../node_modules/neo.mjs/src/data/Model.mjs';

/**
 * @summary Record schema for the 50,000-row Grid Workbench with pure calculated `lineTotal` and `status` fields.
 *
 * Declares explicit `depends` lists so `MainStore` can run in Turbo Mode (`autoInitRecords: false`), keeping untouched
 * rows as lightweight plain objects while resolving derived values for filtering, sorting, and inline cell edits.
 *
 * @class __APP_NAME__.model.MainModel
 * @extends Neo.data.Model
 */
class MainModel extends Model {
    /**
     * Maximum standard order quantity before a row is flagged for review.
     * @member {Number} maxStandardQty=50
     * @static
     */
    static maxStandardQty = 50

    static config = {
        /**
         * @member {String} className='__APP_NAME__.model.MainModel'
         * @protected
         */
        className: '__APP_NAME__.model.MainModel',
        /**
         * @member {Object[]} fields
         * @reactive
         */
        fields: [{
            name: 'account',
            type: 'String'
        }, {
            name: 'category',
            type: 'String'
        }, {
            name: 'item',
            type: 'String'
        }, {
            calculate: data => MainModel.computeLineTotal(data.quantity, data.unitPrice),
            depends  : ['quantity', 'unitPrice'],
            name     : 'lineTotal',
            type     : 'Float'
        }, {
            name: 'orderId',
            type: 'String'
        }, {
            name: 'quantity',
            type: 'Int'
        }, {
            calculate: data => MainModel.computeStatus(data.quantity),
            depends  : ['quantity'],
            name     : 'status',
            type     : 'String'
        }, {
            name: 'unitPrice',
            type: 'Float'
        }],
        /**
         * @member {String} keyProperty='orderId'
         * @reactive
         */
        keyProperty: 'orderId'
    }

    /**
     * @summary Calculates the rounded extended value for an order line from quantity and unit price.
     * @param {Number} quantity  Item quantity
     * @param {Number} unitPrice Price per unit in USD
     * @returns {Number}
     * @static
     */
    static computeLineTotal(quantity, unitPrice) {
        let safeQuantity = Math.max(0, Number(quantity) || 0),
            safePrice    = Number(unitPrice) || 0;

        return Math.round(safeQuantity * safePrice * 100) / 100
    }

    /**
     * @summary Derives the operational review status from the order quantity.
     * @param {Number} quantity Item quantity
     * @returns {'Approved'|'Backorder'|'Review'}
     * @static
     */
    static computeStatus(quantity) {
        let qty = Number(quantity) || 0;

        if (qty < 1) {
            return 'Backorder'
        }

        if (qty > MainModel.maxStandardQty) {
            return 'Review'
        }

        return 'Approved'
    }
}

export default Neo.setupClass(MainModel);
