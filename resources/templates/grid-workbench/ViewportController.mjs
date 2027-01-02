import ComponentController from '../../../node_modules/neo.mjs/src/controller/Component.mjs';

const currencyFormatter = new Intl.NumberFormat('en-US', {
    currency             : 'USD',
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
    style                : 'currency'
});

const integerFormatter = new Intl.NumberFormat('en-US');

/**
 * @summary Coordinates toolbar filtering, non-hydrating summary aggregation, `Neo.data.StoreHistory` Undo/Redo,
 * and light/dark theme switching for the Grid Workbench.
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

    /** @summary Executes a `StoreHistory` undo/redo step and updates state when committed. @protected */
    applyHistory(action, label) {
        let store = this.getStore('items');

        if (store?.history?.[action]()?.status === 'committed') {
            this.syncHistoryState();
            this.syncSummary(`${label} (${integerFormatter.format(store.count)} visible rows).`)
        }
    }

    /** @summary Detaches store listeners before controller teardown. @param {...*} args */
    destroy(...args) {
        this.getStore('items')?.un(this.getStoreListeners());
        super.destroy(...args)
    }

    /** @summary Returns the store event listener map shared by setup and teardown. @protected */
    getStoreListeners() {
        return {
            filter      : this.onStoreFilter,
            load        : this.syncSummary,
            recordChange: this.onStoreRecordChange,
            rowsChange  : this.onStoreRowsChange,
            scope       : this
        }
    }

    /** @summary Clears the search, category, and status fields to restore all rows. */
    onClearFiltersClick() {
        for (const ref of ['searchField', 'categoryField', 'statusField']) {
            let field = this.getReference(ref);
            if (field) field.value = null
        }
    }

    /** @summary Wires store and history observers once the viewport and toolbar references exist. */
    onComponentConstructed() {
        super.onComponentConstructed();

        let me      = this,
            store   = me.getStore('items'),
            history = store?.history;

        store?.on(me.getStoreListeners());

        if (history) {
            me.observeConfig(history, 'canUndo', me.syncHistoryState.bind(me));
            me.observeConfig(history, 'canRedo', me.syncHistoryState.bind(me))
        }

        me.syncSummary();
        me.syncHistoryState();
        me.syncThemeButton()
    }

    /** @summary Applies any toolbar filter field (`search`, `category`, `status`) to `MainStore`. */
    onFilterChange({component, value}) {
        let me     = this,
            name   = component?.name,
            store  = me.getStore('items'),
            filter = name === 'search' ? store?.getSearchFilter() : store?.getFilter(name),
            next   = name === 'search' ? String(value ?? '').trim() : (value || null);

        if (filter && filter.value !== next) filter.value = next;
        if (!store) return;

        let visible = store.count,
            message = visible === 0
                ? 'No orders match the current filters.'
                : store.hasActiveFilters()
                    ? `Showing ${integerFormatter.format(visible)} matching ${visible === 1 ? 'order' : 'orders'}.`
                    : `Showing all ${integerFormatter.format(visible)} orders.`;

        me.syncSummary(message)
    }

    /** @summary Reapplies the next undone edit in `MainStore` history. */
    onRedoClick() {
        this.applyHistory('redo', 'Reapplied edit')
    }

    /** @summary Refreshes summary metrics whenever filter membership changes outside an active row batch. */
    onStoreFilter() {
        if (!this.getStore('items')?.isUpdatingRows) this.syncSummary()
    }

    /** @summary Updates summary metrics and the live receipt after an inline cell edit commits. */
    onStoreRecordChange({fields, record}) {
        let store = this.getStore('items');
        if (!store || store.isUpdatingRows) return;

        let primary = fields?.find(field => field.name !== 'lineTotal' && field.name !== 'status') || fields?.[0],
            detail  = primary ? `${primary.name}: ${primary.oldValue} → ${primary.value}` : 'Updated';

        this.syncHistoryState();
        this.syncSummary(`${record.orderId} · ${detail} · Line Total ${currencyFormatter.format(record.lineTotal)} · Status ${record.status}.`)
    }

    /** @summary Refreshes summary metrics and history flags after a batch update or Undo/Redo replay. */
    onStoreRowsChange({keys, origin}) {
        let label = origin === 'history' ? 'History replay applied' : 'Updated rows',
            count = keys?.length || 0;

        this.syncHistoryState();
        this.syncSummary(`${label} (${count} ${count === 1 ? 'row' : 'rows'}).`)
    }

    /** @summary Toggles the viewport theme between `neo-theme-neo-light` and `neo-theme-neo-dark`. */
    onThemeToggleClick() {
        let view = this.component;
        view.theme = view.getTheme() === 'neo-theme-neo-dark' ? 'neo-theme-neo-light' : 'neo-theme-neo-dark';
        this.syncThemeButton()
    }

    /** @summary Reverts the most recent edit recorded by `MainStore` history. */
    onUndoClick() {
        this.applyHistory('undo', 'Reverted last edit')
    }

    /** @summary Copies reactive `canUndo` and `canRedo` flags from `StoreHistory` into state. @protected */
    syncHistoryState() {
        let history = this.getStore('items')?.history;
        if (!this.component || this.component.isDestroyed) return;

        this.setState({canRedo: Boolean(history?.canRedo), canUndo: Boolean(history?.canUndo)})
    }

    /** @summary Aggregates raw-item store totals into state without hydrating untouched Turbo rows. @protected */
    syncSummary(statusMessage=null) {
        let store = this.getStore('items');
        if (!store || !this.component || this.component.isDestroyed) return;

        let next = {hasActiveFilters: store.hasActiveFilters(), ...store.getSummary()};
        if (typeof statusMessage === 'string') next.statusMessage = statusMessage;

        this.setState(next)
    }

    /** @summary Synchronizes the theme button label and icon to describe the opposite theme. @protected */
    syncThemeButton() {
        let dark = this.component.getTheme() === 'neo-theme-neo-dark';

        this.getReference('themeButton')?.set({
            iconCls: dark ? 'fa-solid fa-sun' : 'fa-solid fa-moon',
            text   : dark ? 'Light theme' : 'Dark theme'
        })
    }
}

export default Neo.setupClass(ViewportController);
