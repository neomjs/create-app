import Button    from '../../../node_modules/neo.mjs/src/button/Base.mjs';
import Component from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Container from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Select    from '../../../node_modules/neo.mjs/src/form/field/Select.mjs';
import TextArea  from '../../../node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';

const
    priorityOptions = ['High', 'Medium', 'Low'],
    statusOptions   = ['Active', 'In Review', 'Ready', 'Blocked'];

/**
 * @summary Live inspector panel that moves intact between the primary and detached windows via `Neo.plugin.Popout`.
 *
 * Binds directly to the shared `Neo.data.Store` instance so it keeps the exact same record reference and live update
 * listeners regardless of which browser window hosts it.
 *
 * @class __APP_NAME__.view.DetachablePanel
 * @extends Neo.container.Base
 */
class DetachablePanel extends Container {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.DetachablePanel'
         * @protected
         */
        className: '__APP_NAME__.view.DetachablePanel',
        /**
         * @member {String[]} cls=['mw-panel']
         * @reactive
         */
        cls: ['mw-panel'],
        /**
         * Reflects whether the panel has actually transferred to the detached window (`popout` / `popin`).
         * @member {Boolean} detached_=false
         * @reactive
         */
        detached_: false,
        /**
         * @member {Object[]} items
         * @reactive
         */
        items: [{
            ntype : 'container',
            cls   : ['mw-panel-header'],
            layout: null,
            items : [{
                ntype : 'container',
                cls   : ['mw-panel-heading'],
                layout: null,
                items : [{
                    module: Component,
                    cls   : ['mw-panel-title'],
                    tag   : 'h2',
                    text  : 'Live Inspector'
                }, {
                    module   : Component,
                    cls      : ['mw-panel-badge'],
                    reference: 'mode-badge',
                    role     : 'status',
                    tag      : 'span',
                    text     : 'Docked in Primary Window'
                }]
            }, {
                module   : Button,
                cls      : ['mw-reattach-btn'],
                handler  : 'up.onReattachButtonClick',
                hidden   : true,
                reference: 'panel-reattach-button',
                text     : 'Re-attach'
            }]
        }, {
            module   : Component,
            cls      : ['mw-panel-meta'],
            reference: 'item-meta',
            tag      : 'p',
            text     : 'Select an item to edit its shared record.'
        }, {
            ntype : 'container',
            cls   : ['mw-panel-form'],
            layout: null,
            items : [{
                module       : TextField,
                clearable    : false,
                cls          : ['mw-field'],
                labelPosition: 'top',
                labelText    : 'Title',
                listeners    : {userChange: 'up.onTitleUserChange'},
                reference    : 'title-field'
            }, {
                ntype : 'container',
                cls   : ['mw-field-row'],
                layout: null,
                items : [{
                    module       : Select,
                    cls          : ['mw-field'],
                    labelPosition: 'top',
                    labelText    : 'Status',
                    listeners    : {userChange: 'up.onStatusUserChange'},
                    options      : statusOptions,
                    reference    : 'status-field'
                }, {
                    module       : Select,
                    cls          : ['mw-field'],
                    labelPosition: 'top',
                    labelText    : 'Priority',
                    listeners    : {userChange: 'up.onPriorityUserChange'},
                    options      : priorityOptions,
                    reference    : 'priority-field'
                }]
            }, {
                module       : TextField,
                clearable    : false,
                cls          : ['mw-field'],
                labelPosition: 'top',
                labelText    : 'Owner',
                listeners    : {userChange: 'up.onOwnerUserChange'},
                reference    : 'owner-field'
            }, {
                module       : TextArea,
                cls          : ['mw-field'],
                labelPosition: 'top',
                labelText    : 'Notes',
                listeners    : {userChange: 'up.onNotesUserChange'},
                reference    : 'notes-field',
                rows         : 4
            }]
        }, {
            module: Component,
            cls   : ['mw-panel-footer'],
            tag   : 'p',
            text  : 'Edits mutate one SharedWorker Neo.data.Store instance directly in shared worker memory.'
        }],
        /**
         * @member {Object|null} layout=null
         * @reactive
         */
        layout: null,
        /**
         * Record key currently loaded into the inspector form.
         * @member {String|null} selectedRecordId_=null
         * @reactive
         */
        selectedRecordId_: null,
        /**
         * Shared store instance borrowed from the primary workspace.
         * @member {Neo.data.Store|null} store_=null
         * @reactive
         */
        store_: null
    }

    /**
     * @summary Updates the panel chrome after transfer between primary and detached windows.
     * @param {Boolean} value    New detached state
     * @param {Boolean} oldValue Previous detached state
     * @protected
     */
    afterSetDetached(value, oldValue) {
        if (oldValue !== undefined) {
            this.syncDetachedPresentation()
        }
    }

    /**
     * @summary Refreshes form values when a different record is selected.
     * @param {String|null} value    New selected record key
     * @param {String|null} oldValue Previous selected record key
     * @protected
     */
    afterSetSelectedRecordId(value, oldValue) {
        if (oldValue !== undefined) {
            this.syncFromStore()
        }
    }

    /**
     * @summary Subscribes to the single SharedWorker store instance and detaches any prior listener.
     * @param {Neo.data.Store|null} value    New shared store instance
     * @param {Neo.data.Store|null} oldValue Previous store instance
     * @protected
     */
    afterSetStore(value, oldValue) {
        let me = this;

        oldValue?.un({
            load        : me.onStoreSync,
            mutate      : me.onStoreSync,
            recordChange: me.onStoreSync,
            scope       : me
        });

        value?.on({
            load        : me.onStoreSync,
            mutate      : me.onStoreSync,
            recordChange: me.onStoreSync,
            scope       : me
        });

        me.syncFromStore()
    }

    /**
     * @summary Writes a user edit from an inspector field directly onto the shared store record.
     * @param {String} fieldName Record field name
     * @param {*}      value     Updated field value
     * @protected
     */
    applyFieldEdit(fieldName, value) {
        let record = this.getSelectedRecord();

        if (record && record[fieldName] !== value) {
            record[fieldName] = value ?? ''
        }
    }

    /**
     * @summary Detaches store listeners before tearing down the panel.
     * @param {...*} args Destroy arguments forwarded to superclass
     */
    destroy(...args) {
        let me = this;

        me.store?.un({
            load        : me.onStoreSync,
            mutate      : me.onStoreSync,
            recordChange: me.onStoreSync,
            scope       : me
        });

        super.destroy(...args)
    }

    /**
     * @summary Returns the currently inspected record from the shared store.
     * @returns {Object|null}
     */
    getSelectedRecord() {
        let me = this;

        return me.store && me.selectedRecordId ? me.store.get(me.selectedRecordId) || null : null
    }

    /**
     * @summary Synchronizes initial chrome and field values once child components are ready.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.syncDetachedPresentation();
        me.syncFromStore()
    }

    /**
     * @summary Propagates user edits in the notes textarea to the shared store.
     * @param {Object} data       Field userChange payload
     * @param {String} data.value Updated notes text
     */
    onNotesUserChange({value}) {
        this.applyFieldEdit('notes', value ?? '')
    }

    /**
     * @summary Propagates user edits in the owner input to the shared store.
     * @param {Object} data       Field userChange payload
     * @param {String} data.value Updated owner name
     */
    onOwnerUserChange({value}) {
        this.applyFieldEdit('owner', value ?? '')
    }

    /**
     * @summary Propagates user changes in the priority select to the shared store.
     * @param {Object} data       Field userChange payload
     * @param {String} data.value Updated priority value
     */
    onPriorityUserChange({value}) {
        value && this.applyFieldEdit('priority', value)
    }

    /**
     * @summary Requests the primary workspace controller to close the secondary window and re-attach this panel.
     */
    onReattachButtonClick() {
        this.fire('reattachRequest', {component: this})
    }

    /**
     * @summary Propagates user changes in the status select to the shared store.
     * @param {Object} data       Field userChange payload
     * @param {String} data.value Updated status value
     */
    onStatusUserChange({value}) {
        value && this.applyFieldEdit('status', value)
    }

    /**
     * @summary Keeps the inspector form synchronized whenever either window mutates the shared store.
     */
    onStoreSync() {
        this.syncFromStore()
    }

    /**
     * @summary Propagates user edits in the title input to the shared store.
     * @param {Object} data       Field userChange payload
     * @param {String} data.value Updated title text
     */
    onTitleUserChange({value}) {
        this.applyFieldEdit('title', value ?? '')
    }

    /**
     * @summary Reflects the panel's attached or detached embodiment in its badge, class list, and action button.
     * @protected
     */
    syncDetachedPresentation() {
        let me             = this,
            detached       = Boolean(me.detached),
            modeBadge      = me.down({reference: 'mode-badge'}),
            reattachButton = me.down({reference: 'panel-reattach-button'});

        if (me.isDestroyed) {
            return
        }

        me.toggleCls('mw-panel-detached', detached);

        if (modeBadge) {
            modeBadge.text = detached
                ? 'Detached Window · Live SharedWorker Store'
                : 'Docked in Primary Window'
        }

        if (reattachButton) {
            reattachButton.hidden = !detached
        }
    }

    /**
     * @summary Updates each inspector input from the live record without clobbering matching values.
     * @protected
     */
    syncFromStore() {
        let me            = this,
            itemMeta      = me.down({reference: 'item-meta'}),
            notesField    = me.down({reference: 'notes-field'}),
            ownerField    = me.down({reference: 'owner-field'}),
            priorityField = me.down({reference: 'priority-field'}),
            statusField   = me.down({reference: 'status-field'}),
            titleField    = me.down({reference: 'title-field'}),
            record;

        if (me.isDestroyed || !titleField) {
            return
        }

        record = me.getSelectedRecord();

        if (!record) {
            itemMeta && (itemMeta.text = 'Select an item to edit its shared record.');
            return
        }

        if (itemMeta) {
            itemMeta.text = `Record ${record.id} · ${record.status || 'Active'} · ${record.priority || 'Medium'} priority`
        }

        if ((titleField.value ?? '') !== (record.title ?? '')) {
            titleField.value = record.title ?? ''
        }

        if (statusField && statusField.value !== record.status) {
            statusField.value = record.status || 'Active'
        }

        if (priorityField && priorityField.value !== record.priority) {
            priorityField.value = record.priority || 'Medium'
        }

        if (ownerField && (ownerField.value ?? '') !== (record.owner ?? '')) {
            ownerField.value = record.owner ?? ''
        }

        if (notesField && (notesField.value ?? '') !== (record.notes ?? '')) {
            notesField.value = record.notes ?? ''
        }
    }
}

export default Neo.setupClass(DetachablePanel);
