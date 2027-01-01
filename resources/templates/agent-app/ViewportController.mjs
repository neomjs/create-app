import Component from '../../../node_modules/neo.mjs/src/controller/Component.mjs';

/**
 * @summary Named controller methods of the workspace: view switching, search and status filters, item selection,
 * record edits and metric refreshes. Every interactive control points at one of these methods, and none of them is
 * an anonymous closure, so the Neural Link can read and hot-patch them by name.
 * @class __APP_NAME__.view.ViewportController
 * @extends Neo.controller.Component
 */
class ViewportController extends Component {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.ViewportController'
         * @protected
         */
        className: '__APP_NAME__.view.ViewportController'
    }

    /**
     * The id the next item created from the workspace receives.
     * @member {Number} nextItemId=7
     */
    nextItemId = 7

    /**
     * @summary Switches the workspace to the dashboard view.
     */
    onShowDashboardClick() {
        this.setState({
            activeView   : 'dashboard',
            statusMessage: 'Switched to the dashboard view.'
        })
    }

    /**
     * @summary Switches the workspace to the items view.
     */
    onShowItemsClick() {
        this.setState({
            activeView   : 'items',
            statusMessage: 'Switched to the items view.'
        })
    }

    /**
     * @summary Stores the trimmed search text; the state provider re-filters the items store.
     * @param {Object} data
     * @param {String|null} data.value
     */
    onSearchChange({value}) {
        const query = (value || '').trim();

        this.setState({
            query        : query,
            statusMessage: query ? `Filtering items by "${query}".` : 'Search cleared.'
        })
    }

    /**
     * @summary Shows items of every status.
     */
    onFilterAllClick() {
        this.setState({
            filterStatus : 'all',
            statusMessage: 'Showing every item.'
        })
    }

    /**
     * @summary Shows the open items.
     */
    onFilterOpenClick() {
        this.setState({
            filterStatus : 'open',
            statusMessage: 'Showing open items.'
        })
    }

    /**
     * @summary Shows the done items.
     */
    onFilterDoneClick() {
        this.setState({
            filterStatus : 'done',
            statusMessage: 'Showing done items.'
        })
    }

    /**
     * @summary Clears the search field and the status filter, returning focus to the search field.
     */
    onResetFiltersClick() {
        const searchField = this.getReference('search-field');

        if (searchField) {
            searchField.value = null
        }

        this.setState({
            filterStatus : 'all',
            query        : '',
            statusMessage: 'Search and status filters reset.'
        })
    }

    /**
     * @summary Tracks the selected items-list record on the state provider.
     * @param {Object} data
     * @param {Neo.data.Record[]} [data.records]
     */
    onItemSelectionChange({records}) {
        const record = records?.[0] || null;

        this.setState({
            selectedItem : record,
            statusMessage: record ? `Selected "${record.title}".` : 'Selection cleared.'
        })
    }

    /**
     * @summary Adds a new open item to the store and selects its record.
     */
    onAddItemClick() {
        const me    = this,
              store = me.getStore('items'),
              id    = `item-${me.nextItemId++}`;

        store.add({
            category: 'general',
            id,
            owner   : 'Neo agent',
            status  : 'open',
            summary : 'Created live through the workspace controller.',
            title   : `New item ${id}`
        });

        // A filter can hide the new record, so resolve it from the unfiltered projection too.
        const record = store.get(id) || (store.allItems || store).get(id) || null;

        me.setState({
            selectedItem : record,
            statusMessage: `Added "${record ? record.title : id}".`
        })
    }

    /**
     * @summary Toggles the selected record between `open` and `done`.
     */
    onToggleStatusClick() {
        const record = this.getState('selectedItem');

        if (!record?.isRecord) {
            this.setState({statusMessage: 'Select an item before toggling its status.'});
            return
        }

        const status = record.status === 'done' ? 'open' : 'done';

        record.set({status});

        this.setState({
            statusMessage: `Set "${record.title}" to ${status}.`
        })
    }

    /**
     * @summary Recomputes the dashboard metrics from the items store.
     */
    onRefreshMetricsClick() {
        const me = this;

        me.getStateProvider().refreshMetrics();
        me.setState({statusMessage: 'Dashboard metrics refreshed from the live store.'})
    }
}

export default Neo.setupClass(ViewportController);
