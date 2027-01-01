import ItemsStore     from '../store/ItemsStore.mjs';
import SearchFilter   from '../../../node_modules/neo.mjs/src/collection/SearchFilter.mjs';
import StateProvider  from '../../../node_modules/neo.mjs/src/state/Provider.mjs';

/**
 * @summary Holds the workspace view, filters, selection, live metrics and the items store. The dashboard counts and
 * selection labels are reactive formulas over the provider data; changing state or store records through the Neural
 * Link updates them without touching the view code.
 * @class __APP_NAME__.view.ViewportStateProvider
 * @extends Neo.state.Provider
 */
class ViewportStateProvider extends StateProvider {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.ViewportStateProvider'
         * @protected
         */
        className: '__APP_NAME__.view.ViewportStateProvider',
        /**
         * @member {Object} data
         */
        data: {
            activeView   : 'dashboard',
            doneCount    : 0,
            filterStatus : 'all',
            openCount    : 0,
            query        : '',
            selectedItem : null,
            statusMessage: 'Ready. Open AGENT_PROMPTS.md to drive this workspace through the Neural Link.',
            totalCount   : 0,
            visibleCount : 0
        },
        /**
         * @member {Object} formulas
         */
        formulas: {
            hasSelection : data => Boolean(data['selectedItem.id']),
            isEmpty      : data => data.visibleCount === 0,
            metricsText  : data => `${data.visibleCount} of ${data.totalCount} items shown · ${data.openCount} open · ${data.doneCount} done`,
            selectedMeta : data => data.hasSelection
                ? `${data['selectedItem.category'] || 'general'} · ${data['selectedItem.status'] || 'unknown'} · ${data['selectedItem.owner'] || 'unassigned'}`
                : 'Select an item to inspect its live record.',
            selectedTitle: data => data['selectedItem.title'] || 'No item selected'
        },
        /**
         * @member {Object} stores
         */
        stores: {
            items: {
                module   : ItemsStore,
                listeners: {
                    filter      : 'onItemsStoreChange',
                    load        : 'onItemsStoreChange',
                    recordChange: 'onItemsStoreChange'
                }
            }
        }
    }

    /**
     * @summary Applies the status and search filters to the items store.
     */
    applyItemFilters() {
        const status  = this.getData('filterStatus'),
              query   = this.getData('query'),
              filters = [];

        if (status !== 'all') {
            filters.push({
                operator              : '===',
                ownerRole             : 'items-status',
                property              : 'status',
                reapplyOnRecordChange : true,
                value                 : status
            })
        }

        if (query) {
            filters.push({
                fields                : ['title', 'category', 'owner', 'summary'],
                module                : SearchFilter,
                ownerRole             : 'items-search',
                property              : null,
                reapplyOnRecordChange : true,
                value                 : query
            })
        }

        this.getStore('items').filters = filters
    }

    /**
     * @summary Recomputes every dashboard counter from the unfiltered and visible store populations.
     */
    refreshMetrics() {
        const store = this.getStore('items');

        if (!store) {
            return
        }

        const allItems = (store.allItems || store).items;

        this.setData({
            doneCount   : allItems.filter(item => item.status === 'done').length,
            openCount   : allItems.filter(item => item.status === 'open').length,
            totalCount  : allItems.length,
            visibleCount: store.getCount()
        })
    }

    /**
     * @summary Keeps the metrics in sync after the items store loads, filters or changes a record.
     */
    onItemsStoreChange() {
        this.refreshMetrics()
    }

    /**
     * @summary Runs the initial metric scan once the provider and its store are constructed.
     */
    onConstructed() {
        super.onConstructed();

        this.refreshMetrics()
    }

    /**
     * @summary Re-applies the store filters whenever one of the filter state keys changes, including through the
     * Neural Link's `modify_state_provider`.
     * @param {String} key
     * @param {*} value
     * @param {*} oldValue
     * @protected
     */
    onDataPropertyChange(key, value, oldValue) {
        super.onDataPropertyChange(key, value, oldValue);

        if (key === 'filterStatus' || key === 'query') {
            this.applyItemFilters()
        }
    }
}

export default Neo.setupClass(ViewportStateProvider);
