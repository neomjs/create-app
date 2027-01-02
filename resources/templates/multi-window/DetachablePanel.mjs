import Button        from '../../../node_modules/neo.mjs/src/button/Base.mjs';
import Component     from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Container     from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import FormContainer from '../../../node_modules/neo.mjs/src/form/Container.mjs';
import Select        from '../../../node_modules/neo.mjs/src/form/field/Select.mjs';
import TextArea      from '../../../node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField     from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';

const
    priorityOptions = ['High', 'Medium', 'Low'],
    statusOptions   = ['Active', 'In Review', 'Ready', 'Blocked'];

/**
 * @summary Live task inspector that moves intact between the main and detached windows via `Neo.plugin.Popout`.
 *
 * Every field, badge, and button binds directly to the shared `StateProvider`, so moving this instance into the
 * secondary window keeps all reactivity alive with zero manual syncing.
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
         * @member {Object} bind
         * @reactive
         */
        bind: {
            cls: data => data.isDetached ? ['mw-panel', 'mw-panel-detached'] : ['mw-panel']
        },
        /**
         * @member {String[]} cls=['mw-panel']
         * @reactive
         */
        cls: ['mw-panel'],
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
                items : [
                    {module: Component, cls: ['mw-panel-title'], tag: 'h2', text: 'Task Inspector'},
                    {
                        module   : Component,
                        bind     : {text: data => data.isDetached ? 'In its own window' : 'In the main window'},
                        cls      : ['mw-panel-badge'],
                        reference: 'mode-badge',
                        role     : 'status',
                        tag      : 'span'
                    }
                ]
            }, {
                module   : Button,
                bind     : {hidden: data => !data.isDetached},
                cls      : ['mw-reattach-btn'],
                handler  : 'onReattachClick',
                reference: 'panel-reattach-button',
                text     : 'Re-attach'
            }]
        }, {
            module   : Component,
            bind     : {
                text: data => data.selected
                    ? `${data['selected.id']} · ${data['selected.status']} · ${data['selected.priority']} priority`
                    : 'Select a task to edit its details.'
            },
            cls      : ['mw-panel-meta'],
            reference: 'item-meta',
            tag      : 'p'
        }, {
            module       : FormContainer,
            cls          : ['mw-panel-form'],
            fieldDefaults: {cls: ['mw-field'], labelPosition: 'top'},
            layout       : null,
            listeners    : {fieldUserChange: 'onFieldChange'},
            items        : [{
                module   : TextField,
                bind     : {value: 'selected.title'},
                clearable: false,
                labelText: 'Title',
                name     : 'title',
                reference: 'title-field'
            }, {
                ntype : 'container',
                cls   : ['mw-field-row'],
                layout: null,
                items : [
                    {module: Select, bind: {value: 'selected.status'},   labelText: 'Status',   name: 'status',   options: statusOptions,   reference: 'status-field'},
                    {module: Select, bind: {value: 'selected.priority'}, labelText: 'Priority', name: 'priority', options: priorityOptions, reference: 'priority-field'}
                ]
            }, {
                module   : TextField,
                bind     : {value: 'selected.owner'},
                clearable: false,
                labelText: 'Owner',
                name     : 'owner',
                reference: 'owner-field'
            }, {
                module   : TextArea,
                bind     : {value: 'selected.notes'},
                labelText: 'Notes',
                name     : 'notes',
                reference: 'notes-field',
                rows     : 4
            }]
        }, {
            module: Component,
            cls   : ['mw-panel-footer'],
            tag   : 'p',
            text  : 'Edits update one SharedWorker Neo.data.Store directly in shared worker memory.'
        }],
        /**
         * @member {Object|null} layout=null
         * @reactive
         */
        layout: null
    }
}

export default Neo.setupClass(DetachablePanel);
