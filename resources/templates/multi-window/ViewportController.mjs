import Component from '../../../node_modules/neo.mjs/src/controller/Component.mjs';

const statusCycle = ['Active', 'In Review', 'Ready', 'Blocked'];

/**
 * @summary Coordinates the shared live store, primary quick-edit controls, and `Neo.plugin.Popout` window transfers.
 *
 * Tracks `popout` and `popin` events on the popout host as the authoritative source of detached state rather than
 * assuming `open()` or `close()` completion means the child window has connected or disconnected.
 *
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
     * Direct reference to the live inspector instance so selection sync works even while detached in window 2.
     * @member {__APP_NAME__.view.DetachablePanel|null} detachablePanel=null
     * @protected
     */
    detachablePanel = null
    /**
     * Placeholder shown in the primary dock only after `popout` confirms the panel moved into the child window.
     * @member {Neo.container.Base|null} detachedPlaceholder=null
     * @protected
     */
    detachedPlaceholder = null
    /**
     * Primary window master list bound to the shared store.
     * @member {__APP_NAME__.view.ItemList|null} itemList=null
     * @protected
     */
    itemList = null
    /**
     * Running sequence number for newly added workspace items.
     * @member {Number} nextItemNumber=6
     * @protected
     */
    nextItemNumber = 6
    /**
     * Single-child container owning `Neo.plugin.Popout`.
     * @member {Neo.container.Base|null} popoutHost=null
     * @protected
     */
    popoutHost = null
    /**
     * Quick title input in the primary window so edits can originate from either window.
     * @member {Neo.form.field.Text|null} primaryTitleField=null
     * @protected
     */
    primaryTitleField = null
    /**
     * Single `Neo.data.Store` instance shared between primary and secondary windows in the App SharedWorker.
     * @member {Neo.data.Store|null} store=null
     * @protected
     */
    store = null

    /**
     * @summary Removes store, list, and panel listeners before destroying the controller.
     * @param {...*} args Destroy arguments forwarded to superclass
     */
    destroy(...args) {
        let me = this;

        me.store?.un({
            load        : me.onStoreMutation,
            mutate      : me.onStoreMutation,
            recordChange: me.onStoreMutation,
            scope       : me
        });

        me.itemList?.selectionModel?.un('selectionChange', me.onListSelectionChange, me);
        me.detachablePanel?.un('reattachRequest', me.onReattachClick, me);

        super.destroy(...args)
    }

    /**
     * @summary Resolves the currently selected record from the shared store.
     * @returns {Object|null}
     */
    getSelectedRecord() {
        let me = this,
            id = me.getState('selectedRecordId');

        return me.store && id ? me.store.get(id) || null : null
    }

    /**
     * @summary Appends a new record to the shared store and selects it across both windows.
     */
    onAddItemClick() {
        let me      = this,
            {store} = me,
            index, number, record;

        if (!store) {
            return
        }

        number = me.nextItemNumber++;
        store.add({
            id      : `item-${number}`,
            notes   : 'Created in the primary window and visible immediately through the shared App SharedWorker store.',
            owner   : 'Alex',
            priority: 'Medium',
            status  : 'Active',
            title   : `Workspace item ${number}`
        });

        record = store.get(`item-${number}`);
        index  = store.indexOf(record);

        if (record) {
            me.itemList?.selectionModel?.selectAt(index);
            me.selectRecord(record)
        }
    }

    /**
     * @summary Wires the single shared store instance into both the master list and the detachable panel.
     */
    onComponentConstructed() {
        let me    = this,
            store = me.getStore('workspaceItems'),
            first;

        me.set({
            detachablePanel    : me.getReference('detachable-panel'),
            detachedPlaceholder: me.getReference('detached-placeholder'),
            itemList           : me.getReference('item-list'),
            popoutHost         : me.getReference('popout-host'),
            primaryTitleField  : me.getReference('primary-title-field'),
            store
        });

        if (me.detachablePanel) {
            me.detachablePanel.store = store;
            me.detachablePanel.on('reattachRequest', me.onReattachClick, me)
        }

        me.itemList?.selectionModel?.on('selectionChange', me.onListSelectionChange, me);

        store?.on({
            load        : me.onStoreMutation,
            mutate      : me.onStoreMutation,
            recordChange: me.onStoreMutation,
            scope       : me
        });

        if (!Neo.config.useSharedWorkers) {
            me.setState({
                statusMessage: 'Single-window fallback active (SharedWorkers disabled). All workspace controls stay live in this window.',
                statusTone   : 'warning'
            })
        }

        first = store?.getAt(0) || null;
        me.syncStoreSummary();
        first && me.selectRecord(first)
    }

    /**
     * @summary Cycles the selected record's status directly in the shared store.
     */
    onCycleStatusClick() {
        let record = this.getSelectedRecord(),
            nextIndex;

        if (!record) {
            return
        }

        nextIndex     = (statusCycle.indexOf(record.status) + 1) % statusCycle.length;
        record.status = statusCycle[nextIndex]
    }

    /**
     * @summary Focuses the already-detached secondary window via `Neo.plugin.Popout#open()`.
     * @returns {Promise<Boolean>}
     */
    async onFocusDetachedClick() {
        let plugin = this.popoutHost?.getPlugin('popout');

        return plugin ? plugin.open() : false
    }

    /**
     * @summary Synchronizes the primary quick-edit field and the inspector when list selection changes.
     * @param {Object}   data           Selection model payload
     * @param {String[]} data.selection Selected DOM item ids
     */
    onListSelectionChange({selection}) {
        let me       = this,
            itemId   = selection?.[0],
            recordId = itemId && me.itemList ? me.itemList.getItemRecordId(itemId) : null,
            record   = recordId && me.store ? me.store.get(recordId) : null;

        record && me.selectRecord(record)
    }

    /**
     * @summary Restores docked state after `Neo.plugin.Popout` moves the panel back on child disconnect.
     */
    onPanelPopin() {
        let me = this;

        if (me.detachedPlaceholder) {
            me.detachedPlaceholder.hidden = true
        }

        if (me.popoutHost) {
            me.popoutHost.hidden = false
        }

        if (me.detachablePanel) {
            me.detachablePanel.detached = false
        }

        me.setState({
            isDetached   : false,
            statusMessage: 'Inspector re-attached to the primary window — all live store edits preserved.',
            statusTone   : 'ready'
        })
    }

    /**
     * @summary Marks the inspector detached only after `Neo.plugin.Popout` confirms transfer on matching child connect.
     * @param {Object}             data        Popout event payload
     * @param {Neo.container.Base} data.target Detached child viewport now hosting the panel
     */
    onPanelPopout({target}) {
        let me = this;

        if (me.popoutHost) {
            me.popoutHost.hidden = true
        }

        if (me.detachedPlaceholder) {
            me.detachedPlaceholder.hidden = false
        }

        if (me.detachablePanel) {
            me.detachablePanel.detached = true
        }

        me.setState({
            isDetached   : true,
            statusMessage: 'Inspector detached in its own browser window — both windows share one live Neo.data.Store in the App SharedWorker.',
            statusTone   : 'detached'
        })
    }

    /**
     * @summary Writes quick-title edits made in the primary window directly to the shared store record.
     * @param {Object} data       Field userChange payload
     * @param {String} data.value Updated title text
     */
    onPrimaryTitleUserChange({value}) {
        let record = this.getSelectedRecord(),
            next   = value ?? '';

        if (record && record.title !== next) {
            record.title = next
        }
    }

    /**
     * @summary Requests the secondary window to close; detached UI waits for `popin` before flipping back.
     * @returns {Promise<Boolean>}
     */
    async onReattachClick() {
        let me     = this,
            plugin = me.popoutHost?.getPlugin('popout'),
            closed;

        if (!plugin) {
            return false
        }

        closed = await plugin.close();

        if (closed && !me.isDestroyed && me.getState('isDetached')) {
            me.setState({
                statusMessage: 'Closing secondary window — waiting for the inspector to re-attach…',
                statusTone   : 'pending'
            })
        }

        return closed
    }

    /**
     * @summary Refreshes primary summary counts and quick-edit input whenever either window mutates the store.
     */
    onStoreMutation() {
        let me = this;

        me.syncStoreSummary();
        me.syncPrimaryQuickEdit()
    }

    /**
     * @summary Opens the secondary window when docked or requests re-attach when `popout` has moved the panel.
     * @returns {Promise<Boolean>}
     */
    async onToggleDetachClick() {
        let me = this,
            opened, plugin;

        if (me.getState('isDetached')) {
            return me.onReattachClick()
        }

        if (!Neo.config.useSharedWorkers) {
            me.setState({
                statusMessage: 'Popout requires SharedWorkers (useSharedWorkers: true). Keep editing here in single-window mode.',
                statusTone   : 'warning'
            });

            return false
        }

        plugin = me.popoutHost?.getPlugin('popout');

        if (!plugin) {
            return false
        }

        opened = await plugin.open();

        if (me.isDestroyed) {
            return false
        }

        if (!opened) {
            me.setState({
                statusMessage: 'Popup blocked by the browser. Allow popups for this origin to detach, or keep editing right here in single-window mode.',
                statusTone   : 'warning'
            });

            return false
        }

        if (!me.getState('isDetached')) {
            me.setState({
                statusMessage: 'Secondary window opened — waiting for it to connect to the SharedWorker…',
                statusTone   : 'pending'
            })
        }

        return true
    }

    /**
     * @summary Selects a record across both the primary quick-edit field and the detachable inspector.
     * @param {Object} record Shared store record to inspect
     */
    selectRecord(record) {
        let me = this,
            id = record?.id || null;

        me.setState({selectedRecordId: id});

        if (me.detachablePanel) {
            me.detachablePanel.selectedRecordId = id
        }

        me.syncPrimaryQuickEdit()
    }

    /**
     * @summary Keeps the primary quick-title input aligned with the selected shared record.
     * @protected
     */
    syncPrimaryQuickEdit() {
        let me     = this,
            field  = me.primaryTitleField,
            record = me.getSelectedRecord(),
            next;

        if (!field || !record) {
            return
        }

        next = record.title ?? '';

        if ((field.value ?? '') !== next) {
            field.value = next
        }
    }

    /**
     * @summary Recomputes live item and active counts from the shared store.
     * @protected
     */
    syncStoreSummary() {
        let me          = this,
            {store}     = me,
            activeCount = 0,
            totalCount  = store ? store.getCount() : 0;

        store?.forEach(record => {
            if (record.status === 'Active') {
                activeCount++
            }
        });

        me.setState({
            activeCount,
            totalCount
        })
    }
}

export default Neo.setupClass(ViewportController);
