import StateProvider from '../../../node_modules/neo.mjs/src/state/Provider.mjs';
import TaskStore     from '../store/TaskStore.mjs';
import {COLUMNS}     from './BoardContainer.mjs';

const
    initialCounts = {all: 0, ...Object.fromEntries(COLUMNS.map(({status}) => [status, 0]))};

/**
 * @summary Live board state: the active column filter and the per-column card counts, both bound into the toolbar,
 * while the task store lives in the same provider.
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
            counts      : {...initialCounts},
            statusFilter: 'all'
        },
        /**
         * @member {Object} stores
         */
        stores: {
            tasks: {
                module   : TaskStore,
                listeners: {
                    filter      : 'onTasksChange',
                    load        : 'onTasksChange',
                    recordChange: 'onTasksChange'
                }
            }
        }
    }

    /**
     * @summary Computes the initial counts once the seeded store exists.
     * @protected
     */
    onConstructed() {
        super.onConstructed();
        this.syncCounts();
    }

    /**
     * @summary Applies the active column filter whenever `statusFilter` changes.
     * @param {String}      key
     * @param {*}           value
     * @param {*}           oldValue
     * @protected
     */
    onDataPropertyChange(key, value, oldValue) {
        super.onDataPropertyChange(key, value, oldValue);

        if (key === 'statusFilter' && oldValue !== undefined) {
            this.applyStatusFilter(value);
        }
    }

    /**
     * @summary Narrows the task store to one column, or clears the filter for `all`.
     * @param {String} status Filter value: `'all'` or a column status
     */
    applyStatusFilter(status) {
        const store = this.getStore('tasks');

        if (!store) {
            return;
        }

        store.filters = status === 'all' ? [] : [{
            operator             : '===',
            property             : 'status',
            reapplyOnRecordChange: true,
            value                : status
        }];
    }

    /**
     * @summary Recomputes the per-column card counts from the unfiltered records and writes them to reactive state.
     * @param {...*} args Ignored store event payload
     */
    onTasksChange(...args) {
        this.syncCounts();
    }

    /**
     * @summary Refreshes `counts` so the bound filter pills show live column totals after adds, edits, moves and filters.
     */
    syncCounts() {
        const
            store  = this.getStore('tasks'),
            tasks  = (store?.allItems || store)?.items || [],
            counts = {all: tasks.length, ...Object.fromEntries(COLUMNS.map(({status}) => [status, 0]))};

        tasks.forEach(task => {
            const status = task?.status;

            if (status !== 'all' && Object.hasOwn(counts, status)) {
                counts[status]++;
            }
        });

        this.setData('counts', counts);
    }
}

export default Neo.setupClass(ViewportStateProvider);
