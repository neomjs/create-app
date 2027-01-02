import Component from '../../../node_modules/neo.mjs/src/controller/Component.mjs';

const statusCycle = ['Active', 'In Review', 'Ready', 'Blocked'];

/**
 * @summary Handles task mutations and `Neo.plugin.Popout` transfers while `StateProvider` bindings sync both windows.
 *
 * Detached state flips exclusively in `onPanelPopout` and `onPanelPopin` so status stays truthful if a popup is blocked
 * or closes before joining the SharedWorker.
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

    /** @member {Number} nextTaskNumber=6 @protected */
    nextTaskNumber = 6

    /** @summary Returns the `Neo.plugin.Popout` instance attached to the inspector dock. @protected */
    getPopout() {
        return this.getReference('popout-host')?.getPlugin('popout') || null
    }

    /** @summary Appends a new task to the shared store and selects it across both windows. */
    onAddTaskClick() {
        let store  = this.getStore('workspaceItems'),
            number = this.nextTaskNumber++,
            id     = `task-${number}`;

        if (!store) return;

        store.add({
            id,
            notes   : 'Added from the main window and synced immediately through the shared App SharedWorker store.',
            owner   : 'Alex',
            priority: 'Medium',
            status  : 'Active',
            title   : `Follow-up task ${number}`
        });

        this.selectTask(store.get(id))
    }

    /** @summary Seeds initial selection and shows a fallback notice when SharedWorkers are disabled. */
    onComponentConstructed() {
        this.selectTask(this.getStore('workspaceItems')?.getAt(0));

        if (!Neo.config.useSharedWorkers) {
            this.setStatus('Single-window fallback active (SharedWorkers disabled). All controls stay live in this window.', 'warning')
        }
    }

    /** @summary Cycles the selected task's status directly in the shared store. */
    onCycleStatusClick() {
        let record = this.getState('selected');
        if (record) record.status = statusCycle[(statusCycle.indexOf(record.status) + 1) % statusCycle.length]
    }

    /** @summary Writes any user field edit from either window directly onto the selected store record. */
    onFieldChange({component, value}) {
        let record = this.getState('selected'),
            next   = value ?? '';

        if (!record || !component.name || (component.ntype === 'selectfield' && !value)) return;
        if (record[component.name] !== next) record[component.name] = next
    }

    /** @summary Brings the detached secondary window to the front. */
    onFocusDetachedClick() {
        return this.getPopout()?.open() ?? false
    }

    /** @summary Updates shared `selected` state when the user picks a task row. */
    onListSelect({record}) {
        record && this.setState('selected', record)
    }

    /** @summary Restores docked state after `Neo.plugin.Popout` moves the panel back on child disconnect. */
    onPanelPopin() {
        this.setStatus('Inspector re-attached to the main window — all live store edits preserved.', 'ready', {isDetached: false})
    }

    /** @summary Marks the inspector detached and bridges the child window's controller lookup back to this controller. */
    onPanelPopout({target}) {
        target.controller ??= {parent: this};
        this.setStatus('Inspector is in its own window — both windows share one live Neo.data.Store in the App SharedWorker.', 'detached', {isDetached: true})
    }

    /** @summary Requests the secondary window to close; detached state waits for `popin`. */
    async onReattachClick() {
        let closed = (await this.getPopout()?.close()) ?? false;

        if (closed && !this.isDestroyed && this.getState('isDetached')) {
            this.setStatus('Closing secondary window — waiting for the inspector to re-attach…', 'pending')
        }

        return closed
    }

    /** @summary Opens the secondary window when docked or requests re-attach when detached. */
    async onToggleDetachClick() {
        if (this.getState('isDetached')) return this.onReattachClick();

        if (!Neo.config.useSharedWorkers) {
            this.setStatus('Popout requires SharedWorkers (useSharedWorkers: true). Keep editing here in single-window mode.', 'warning');
            return false
        }

        let opened = (await this.getPopout()?.open()) ?? false;
        if (this.isDestroyed) return false;

        if (!opened) {
            this.setStatus('Popup blocked by the browser. Allow popups for this origin to detach, or keep editing here.', 'warning');
            return false
        }

        if (!this.getState('isDetached')) {
            this.setStatus('Secondary window opened — waiting for it to connect to the SharedWorker…', 'pending')
        }

        return true
    }

    /** @summary Highlights a record in the task list and binds it as shared `selected` state. @protected */
    selectTask(record) {
        if (!record) return;
        this.getReference('item-list')?.selectItem(record);
        this.setState('selected', record)
    }

    /** @summary Updates the shared status banner text, tone, and optional extra state keys atomically. @protected */
    setStatus(statusMessage, statusTone, extra={}) {
        this.setState({...extra, statusMessage, statusTone})
    }
}

export default Neo.setupClass(ViewportController);
