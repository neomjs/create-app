import MainModel    from '../model/MainModel.mjs';
import SearchFilter from '../../../node_modules/neo.mjs/src/collection/SearchFilter.mjs';
import Store        from '../../../node_modules/neo.mjs/src/data/Store.mjs';
import StoreHistory from '../../../node_modules/neo.mjs/src/data/StoreHistory.mjs';

const accounts = Object.freeze([
    'Nordhavn Marine Lab',
    'Helvetia Precision',
    'Kansai Photonics',
    'Cascadia Robotics',
    'Solent Harbor Systems',
    'Aarhus Wind Telemetry',
    'Atacama Array Lab',
    'Vltava Optical Works',
    'Singapura Fab Logistics',
    'Skagerrak Subsea',
    'Montreal Cryo Works',
    'Boreal Motion Dynamics'
]);

const catalog = Object.freeze([
    Object.freeze({category: 'Robotics',   item: 'EtherCAT Servo Coupler',   unitPrice: 185}),
    Object.freeze({category: 'Optics',     item: 'Bragg Grating Strain Kit', unitPrice: 340}),
    Object.freeze({category: 'Compute',    item: 'Edge Inference Blade',     unitPrice: 490}),
    Object.freeze({category: 'Networking', item: '10G SFP+ Optical Module',  unitPrice: 125}),
    Object.freeze({category: 'Robotics',   item: 'Absolute Rotary Encoder',  unitPrice: 275}),
    Object.freeze({category: 'Optics',     item: 'Collimated Laser Diode',   unitPrice: 220}),
    Object.freeze({category: 'Compute',    item: '24-Bit Telemetry Card',    unitPrice: 410}),
    Object.freeze({category: 'Networking', item: 'DIN-Rail PoE++ Switch',    unitPrice: 160})
]);

const categories = Object.freeze(['Compute', 'Networking', 'Optics', 'Robotics']);

const statuses = Object.freeze(['Approved', 'Review', 'Backorder']);

const seededOverrides = new Map([
    [2,     74],
    [6,     68],
    [14,    0],
    [249,   82],
    [1499,  64],
    [12499, 0],
    [24999, 91],
    [49994, 58]
]);

/**
 * @summary Local Turbo-mode store holding 50,000 deterministic order rows with live re-evaluated filters and
 * `Neo.data.StoreHistory` Undo/Redo support.
 *
 * Untouched rows stay as plain JavaScript objects (`autoInitRecords: false`), and {@link #getSummary} aggregates
 * counts and totals directly from raw store items without hydrating untouched records.
 *
 * @class __APP_NAME__.store.MainStore
 * @extends Neo.data.Store
 */
class MainStore extends Store {
    /**
     * Product categories exposed to the toolbar filter.
     * @member {ReadonlyArray<String>} categories
     * @static
     */
    static categories = categories
    /**
     * Default number of deterministic rows generated for the workbench.
     * @member {Number} defaultRowCount=50000
     * @static
     */
    static defaultRowCount = 50000
    /**
     * Operational status values exposed to the toolbar filter.
     * @member {ReadonlyArray<String>} statuses
     * @static
     */
    static statuses = statuses

    static config = {
        /**
         * @member {String} className='__APP_NAME__.store.MainStore'
         * @protected
         */
        className: '__APP_NAME__.store.MainStore',
        /**
         * Keeps untouched rows as lightweight plain objects until rendered or edited.
         * @member {Boolean} autoInitRecords=false
         */
        autoInitRecords: false,
        /**
         * Opt-in `reapplyOnRecordChange` keeps live search, category, and derived status membership accurate across
         * inline edits and Undo/Redo replays.
         * @member {Object[]} filters
         * @reactive
         */
        filters: [{
            module               : SearchFilter,
            fields               : ['orderId', 'account', 'item', 'category', 'status'],
            ownerRole            : 'workbench-search',
            reapplyOnRecordChange: true,
            value                : ''
        }, {
            operator             : '===',
            property             : 'category',
            reapplyOnRecordChange: true,
            value                : null
        }, {
            operator             : '===',
            property             : 'status',
            reapplyOnRecordChange: true,
            value                : null
        }],
        /**
         * Explicitly imports and binds `Neo.data.StoreHistory` so field edits record reversible Undo/Redo steps.
         * @member {Object} history
         * @reactive
         */
        history: {
            module: StoreHistory
        },
        /**
         * @member {String} keyProperty='orderId'
         */
        keyProperty: 'orderId',
        /**
         * @member {Neo.data.Model} model=MainModel
         * @reactive
         */
        model: MainModel
    }

    /**
     * @summary Populates the default 50,000 deterministic rows when no custom initial dataset is supplied.
     * @param {Object} config Initial store configuration
     */
    construct(config) {
        super.construct(config);

        if (!config?.data && this.count === 0) {
            this.data = MainStore.generateRows()
        }
    }

    /**
     * @summary Generates `count` deterministic plain-object order rows suitable for Turbo Mode.
     * @param {Number} [count=MainStore.defaultRowCount] Number of rows to generate
     * @returns {Object[]}
     * @static
     */
    static generateRows(count=MainStore.defaultRowCount) {
        let rows       = new Array(count),
            accountLen = accounts.length,
            catalogLen = catalog.length,
            i          = 0,
            entry, overrideQty, quantity;

        for (; i < count; i++) {
            entry       = catalog[(i * 3 + 2) % catalogLen];
            overrideQty = seededOverrides.get(i);
            quantity    = overrideQty !== undefined ? overrideQty : ((i * 7 + 3) % 42) + 1;

            rows[i] = {
                account  : accounts[(i * 5 + 1) % accountLen],
                category : entry.category,
                item     : entry.item,
                orderId  : `ORD-${String(i + 1).padStart(6, '0')}`,
                quantity,
                unitPrice: entry.unitPrice
            }
        }

        return rows
    }

    /**
     * @summary Returns the multi-field search filter managed by the toolbar.
     * @returns {Neo.collection.SearchFilter|null}
     */
    getSearchFilter() {
        return this.getFilter(null, 'workbench-search')
    }

    /**
     * @summary Computes visible and overall workbench totals directly from raw items without hydrating Turbo records.
     * @returns {{reviewCount: Number, totalRows: Number, totalUnits: Number, totalValue: Number, visibleRows: Number}}
     */
    getSummary() {
        let me           = this,
            visibleItems = me.items || [],
            allItems     = (me.allItems || me).items || [],
            totalUnits   = 0,
            totalValue   = 0,
            reviewCount  = 0,
            i, len, quantity, row;

        for (i = 0, len = visibleItems.length; i < len; i++) {
            row         = visibleItems[i];
            quantity    = Math.max(0, Number(row.quantity) || 0);
            totalUnits += quantity;
            totalValue += MainModel.computeLineTotal(quantity, row.unitPrice)
        }

        for (i = 0, len = allItems.length; i < len; i++) {
            if (MainModel.computeStatus(allItems[i].quantity) === 'Review') {
                reviewCount++
            }
        }

        return {
            reviewCount,
            totalRows  : allItems.length,
            totalUnits,
            totalValue : Math.round(totalValue * 100) / 100,
            visibleRows: visibleItems.length
        }
    }

    /**
     * @summary Returns true while any search, category, or status filter is narrowing the store.
     * @returns {Boolean}
     */
    hasActiveFilters() {
        return this.filters.some(filter => filter.effective)
    }
}

export default Neo.setupClass(MainStore);
