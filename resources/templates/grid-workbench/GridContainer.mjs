import BaseGridContainer from '../../../node_modules/neo.mjs/src/grid/Container.mjs';
import CellEditing       from '../../../node_modules/neo.mjs/src/grid/plugin/CellEditing.mjs';
import CellModel         from '../../../node_modules/neo.mjs/src/selection/grid/CellModel.mjs';
import NumberField       from '../../../node_modules/neo.mjs/src/form/field/Number.mjs';
import TextField         from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';

/**
 * @summary Buffered 50,000-row Data Grid with locked identifier column, inline text and numeric cell editors, and
 * overridable status/category cell renderers.
 *
 * Uses `Neo.grid.plugin.CellEditing` with `Neo.selection.grid.CellModel` so double-clicking editable cells writes
 * directly to the store record (press Enter or click another cell to save, Escape to cancel) and feeds
 * `Neo.data.StoreHistory`.
 *
 * @class __APP_NAME__.view.GridContainer
 * @extends Neo.grid.Container
 */
class GridContainer extends BaseGridContainer {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.GridContainer'
         * @protected
         */
        className: '__APP_NAME__.view.GridContainer',
        /**
         * @member {String[]} cls=['gw-grid']
         * @reactive
         */
        cls: ['gw-grid'],
        /**
         * @member {Object[]} columns
         * @reactive
         */
        columns: [{
            dataField: 'orderId',
            editable : false,
            locked   : 'start',
            text     : 'Order ID',
            width    : 122
        }, {
            dataField: 'account',
            editable : true,
            editor   : {
                module   : TextField,
                clearable: false,
                required : true
            },
            text : 'Account',
            width: 196
        }, {
            dataField: 'category',
            editable : false,
            renderer : 'up.renderCategory',
            text     : 'Category',
            width    : 130
        }, {
            dataField: 'item',
            editable : true,
            editor   : {
                module   : TextField,
                clearable: false,
                required : true
            },
            flex    : 1,
            minWidth: 210,
            text    : 'Item'
        }, {
            cellAlign: 'right',
            dataField: 'quantity',
            editable : true,
            editor   : {
                module   : NumberField,
                clearable: false,
                maxValue : null,
                minValue : 0,
                required : true,
                wrapValue: false
            },
            renderer: 'up.renderQuantity',
            text    : 'Quantity',
            width   : 112
        }, {
            cellAlign: 'right',
            dataField: 'unitPrice',
            editable : true,
            editor   : {
                module   : NumberField,
                clearable: false,
                maxValue : null,
                minValue : 0,
                required : true,
                stepSize : 0.01,
                wrapValue: false
            },
            text : 'Unit Price',
            type : 'currency',
            width: 128
        }, {
            cellAlign: 'right',
            dataField: 'lineTotal',
            editable : false,
            text     : 'Line Total',
            type     : 'currency',
            width    : 138
        }, {
            dataField: 'status',
            editable : false,
            renderer : 'up.renderStatus',
            text     : 'Status',
            width    : 124
        }],
        /**
         * @member {Array} plugins=[CellEditing]
         * @reactive
         */
        plugins: [CellEditing],
        /**
         * @member {Object} view={selectionModel:CellModel}
         * @reactive
         */
        view: {
            selectionModel: CellModel
        }
    }

    /**
     * @summary Renders a category badge chip inside the Category column.
     * @param {Object} data       Cell renderer payload
     * @param {String} data.value Category name
     * @returns {Object[]}
     */
    renderCategory({value}) {
        let text = String(value ?? ''),
            slug = text.toLowerCase();

        return [{
            tag: 'span',
            cls: ['gw-category-chip', `gw-category-${slug}`],
            text
        }]
    }

    /**
     * @summary Renders the quantity cell with visual emphasis for Review and Backorder rows.
     * @param {Object}          data        Cell renderer payload
     * @param {Neo.data.Record} data.record Active row record
     * @param {Number}          data.value  Current quantity value
     * @returns {Object[]}
     */
    renderQuantity({record, value}) {
        let status = record?.status,
            cls    = ['gw-qty-value'];

        if (status === 'Review') {
            cls.push('is-review')
        } else if (status === 'Backorder') {
            cls.push('is-backorder')
        }

        return [{
            tag : 'span',
            cls,
            text: String(value ?? 0)
        }]
    }

    /**
     * @summary Renders a semantic status pill for Approved, Review, and Backorder rows.
     * @param {Object} data       Cell renderer payload
     * @param {String} data.value Derived row status
     * @returns {Object[]}
     */
    renderStatus({value}) {
        let text = String(value ?? ''),
            slug = text.toLowerCase();

        return [{
            tag: 'span',
            cls: ['gw-status-badge', `is-${slug}`],
            text
        }]
    }
}

export default Neo.setupClass(GridContainer);
