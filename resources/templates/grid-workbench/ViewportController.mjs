import ComponentController from '../../../node_modules/neo.mjs/src/controller/Component.mjs';

const currencyFormatter = new Intl.NumberFormat('en-US', {
    currency             : 'USD',
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
    style                : 'currency'
});

const integerFormatter = new Intl.NumberFormat('en-US');

/**
 * @summary Coordinates live search and category/status filtering, non-hydrating summary aggregation,
 * `Neo.data.StoreHistory` Undo/Redo actions, and light/dark theme switching for the Grid Workbench.
 *
 * Subscribes to `MainStore` lifecycle events (`filter`, `load`, `recordChange`, `rowsChange`) and observes
 * `store.history.canUndo` / `canRedo` reactively so toolbar controls and summary metrics stay truthful across edits
 * and history replays without hydrating untouched Turbo rows.
 *
 * @class __APP_NAME__.view.ViewportController
 * @extends Neo.controller.Component
 */
class ViewportController extends ComponentController {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.ViewportController'
         * @protected
         */
        className: '__APP_NAME__.view.ViewportController'
    }

    /**
     * Suppresses intermediate filter callbacks while clearing all toolbar filter controls together.
     * @member {Boolean} clearingFilters=false
     * @protected
     */
    clearingFilters = false

    /**
     * @summary Detaches store listeners before controller teardown.
     * @param {...*} args Arguments forwarded to `super.destroy()`
     */
    destroy(...args) {
        let me    = this,
            store = me.getStore('items');

        store?.un({
            filter      : me.onStoreFilter,
            load        : me.onStoreLoad,
            recordChange: me.onStoreRecordChange,
            rowsChange  : me.onStoreRowsChange,
            scope       : me
        });

        super.destroy(...args)
    }

    /**
     * @summary Applies the selected category filter value to `MainStore`.
     * @param {Object}      data       SelectField change payload
     * @param {String|null} data.value Selected category or null for all categories
     */
    onCategoryChange({value}) {
        let me = this;

        if (me.clearingFilters) {
            return
        }

        let store  = me.getStore('items'),
            filter = store?.getFilter('category'),
            next   = value || null;

        if (filter && filter.value !== next) {
            filter.value = next
        }

        me.syncSummary(next ? `Filtered category: ${next}.` : 'Showing all categories.')
    }

    /**
     * @summary Resets search, category, and status filters back to the full 50,000-row view.
     */
    onClearFiltersClick() {
        let me            = this,
            store         = me.getStore('items'),
            searchField   = me.getReference('searchField'),
            categoryField = me.getReference('categoryField'),
            statusField   = me.getReference('statusField');

        me.clearingFilters = true;

        try {
            if (searchField?.value) {
                searchField.value = ''
            }

            if (categoryField?.value !== null && categoryField?.value !== undefined) {
                categoryField.value = null
            }

            if (statusField?.value !== null && statusField?.value !== undefined) {
                statusField.value = null
            }

            if (store) {
                let searchFilter   = store.getSearchFilter(),
                    categoryFilter = store.getFilter('category'),
                    statusFilter   = store.getFilter('status');

                if (searchFilter?.value) {
                    searchFilter.value = ''
                }

                if (categoryFilter?.value !== null && categoryFilter?.value !== undefined) {
                    categoryFilter.value = null
                }

                if (statusFilter?.value !== null && statusFilter?.value !== undefined) {
                    statusFilter.value = null
                }
            }
        } finally {
            me.clearingFilters = false
        }

        me.syncSummary('Cleared all filters — showing all 50,000 rows.')
    }

    /**
     * @summary Wires store and history observers once the viewport, state provider, and toolbar references exist.
     */
    onComponentConstructed() {
        super.onComponentConstructed();

        let me      = this,
            store   = me.getStore('items'),
            history = store?.history;

        store?.on({
            filter      : me.onStoreFilter,
            load        : me.onStoreLoad,
            recordChange: me.onStoreRecordChange,
            rowsChange  : me.onStoreRowsChange,
            scope       : me
        });

        if (history) {
            me.observeConfig(history, 'canUndo', me.syncHistoryState.bind(me));
            me.observeConfig(history, 'canRedo', me.syncHistoryState.bind(me))
        }

        me.syncSummary();
        me.syncHistoryState();
        me.syncThemeButton()
    }

    /**
     * @summary Reapplies the next undone edit in `MainStore` history.
     */
    onRedoClick() {
        let me     = this,
            store  = me.getStore('items'),
            result = store?.history?.redo();

        if (result?.status === 'committed') {
            me.syncHistoryState();
            me.syncSummary(`Reapplied edit (${integerFormatter.format(store.count)} visible rows).`)
        }
    }

    /**
     * @summary Updates the live multi-field `SearchFilter` from the toolbar search input.
     * @param {Object}      data       SearchField change payload
     * @param {String|null} data.value Current search text
     */
    onSearchChange({value}) {
        let me = this;

        if (me.clearingFilters) {
            return
        }

        let store  = me.getStore('items'),
            filter = store?.getSearchFilter(),
            query  = String(value ?? '').trim();

        if (filter && filter.value !== query) {
            filter.value = query
        }

        me.syncSummary(query ? `Filtered by "${query}".` : 'Cleared search query.')
    }

    /**
     * @summary Applies the selected derived status filter value to `MainStore`.
     * @param {Object}      data       SelectField change payload
     * @param {String|null} data.value Selected status or null for all statuses
     */
    onStatusChange({value}) {
        let me = this;

        if (me.clearingFilters) {
            return
        }

        let store  = me.getStore('items'),
            filter = store?.getFilter('status'),
            next   = value || null;

        if (filter && filter.value !== next) {
            filter.value = next
        }

        me.syncSummary(next ? `Filtered status: ${next}.` : 'Showing all statuses.')
    }

    /**
     * @summary Refreshes summary metrics whenever filter membership changes outside an in-progress row batch.
     */
    onStoreFilter() {
        let me    = this,
            store = me.getStore('items');

        if (!me.clearingFilters && !store?.isUpdatingRows) {
            me.syncSummary()
        }
    }

    /**
     * @summary Refreshes summary metrics when the store finishes loading data.
     */
    onStoreLoad() {
        this.syncSummary()
    }

    /**
     * @summary Updates summary metrics and the live receipt line after a single inline cell edit commits.
     * @param {Object}          data        Store `recordChange` payload
     * @param {Object[]}        data.fields Changed field descriptors
     * @param {Neo.data.Record} data.record Updated record
     */
    onStoreRecordChange({fields, record}) {
        let me    = this,
            store = me.getStore('items');

        if (!store || store.isUpdatingRows) {
            return
        }

        let primary = fields?.find(field => field.name !== 'lineTotal' && field.name !== 'status') || fields?.[0],
            detail  = primary ? `${primary.name}: ${primary.oldValue} → ${primary.value}` : 'Updated',
            total   = currencyFormatter.format(record.lineTotal);

        me.syncHistoryState();
        me.syncSummary(`${record.orderId} · ${detail} · Line Total ${total} · Status ${record.status}.`)
    }

    /**
     * @summary Refreshes summary metrics and history button flags after a batch update or Undo/Redo replay settles.
     * @param {Object}   data        Store `rowsChange` payload
     * @param {String[]} data.keys   Updated record keys
     * @param {String}   data.origin Write origin (`'history'`, `'local'`, etc.)
     */
    onStoreRowsChange({keys, origin}) {
        let me    = this,
            label = origin === 'history' ? 'History replay applied' : 'Updated rows',
            count = keys?.length || 0;

        me.syncHistoryState();
        me.syncSummary(`${label} (${count} ${count === 1 ? 'row' : 'rows'}).`)
    }

    /**
     * @summary Toggles the viewport theme between `neo-theme-neo-light` and `neo-theme-neo-dark`.
     */
    onThemeToggleClick() {
        let me   = this,
            view = me.component;

        view.theme = view.getTheme() === 'neo-theme-neo-dark' ? 'neo-theme-neo-light' : 'neo-theme-neo-dark';
        me.syncThemeButton()
    }

    /**
     * @summary Reverts the most recent edit recorded by `MainStore` history.
     */
    onUndoClick() {
        let me     = this,
            store  = me.getStore('items'),
            result = store?.history?.undo();

        if (result?.status === 'committed') {
            me.syncHistoryState();
            me.syncSummary(`Reverted last edit (${integerFormatter.format(store.count)} visible rows).`)
        }
    }

    /**
     * @summary Copies reactive `canUndo` and `canRedo` flags from `StoreHistory` into the viewport state provider.
     * @protected
     */
    syncHistoryState() {
        let me      = this,
            history = me.getStore('items')?.history;

        if (!me.component || me.component.isDestroyed) {
            return
        }

        me.setState({
            canRedo: Boolean(history?.canRedo),
            canUndo: Boolean(history?.canUndo)
        })
    }

    /**
     * @summary Aggregates raw-item store totals into state provider metrics without hydrating untouched Turbo rows.
     * @param {String|null} [statusMessage=null] Optional status banner receipt text
     * @protected
     */
    syncSummary(statusMessage=null) {
        let me    = this,
            store = me.getStore('items');

        if (!store || !me.component || me.component.isDestroyed) {
            return
        }

        let summary = store.getSummary(),
            next    = {
                hasActiveFilters: store.hasActiveFilters(),
                reviewCount     : summary.reviewCount,
                totalRows       : summary.totalRows,
                totalUnits      : summary.totalUnits,
                totalValue      : summary.totalValue,
                visibleRows     : summary.visibleRows
            };

        if (statusMessage !== null) {
            next.statusMessage = statusMessage
        }

        me.setState(next)
    }

    /**
     * @summary Synchronizes the theme switcher button label and icon to describe the opposite theme.
     * @protected
     */
    syncThemeButton() {
        let me     = this,
            dark   = me.component.getTheme() === 'neo-theme-neo-dark',
            button = me.getReference('themeButton');

        button?.set({
            iconCls: dark ? 'fa-solid fa-sun' : 'fa-solid fa-moon',
            text   : dark ? 'Light theme' : 'Dark theme'
        })
    }
}

export default Neo.setupClass(ViewportController);
