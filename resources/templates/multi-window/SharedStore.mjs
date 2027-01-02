import Store from '../../../node_modules/neo.mjs/src/data/Store.mjs';

const seedItems = [{
    id      : 'item-1',
    notes   : 'Primary and detached windows read and mutate this exact Neo.data.Store instance inside the App SharedWorker.',
    owner   : 'Alex',
    priority: 'High',
    status  : 'Active',
    title   : 'SharedWorker live state sync'
}, {
    id      : 'item-2',
    notes   : 'Neo.plugin.Popout transfers the live inspector instance when the secondary window connects and returns it on close.',
    owner   : 'Sam',
    priority: 'High',
    status  : 'In Review',
    title   : 'Detachable inspector lifecycle'
}, {
    id      : 'item-3',
    notes   : 'The child viewport mirrors the primary window theme automatically as the panel moves across windows.',
    owner   : 'Jordan',
    priority: 'Medium',
    status  : 'Ready',
    title   : 'Cross-window theme handoff'
}, {
    id      : 'item-4',
    notes   : 'If the browser blocks window.open(), the inspector stays docked and fully editable in single-window mode.',
    owner   : 'Taylor',
    priority: 'Medium',
    status  : 'Active',
    title   : 'Popup-blocked inline fallback'
}, {
    id      : 'item-5',
    notes   : 'Editing an item in either window updates both views directly through shared worker memory.',
    owner   : 'Morgan',
    priority: 'Low',
    status  : 'Ready',
    title   : 'Direct worker-memory updates'
}];

/**
 * @summary Single live workspace store shared across browser windows inside the App SharedWorker.
 *
 * @class __APP_NAME__.store.SharedStore
 * @extends Neo.data.Store
 */
class SharedStore extends Store {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.store.SharedStore'
         * @protected
         */
        className: '__APP_NAME__.store.SharedStore',
        /**
         * Initial workspace records loaded into the SharedWorker store.
         * @member {Object[]} data
         * @reactive
         */
        data: seedItems,
        /**
         * @member {String} keyProperty='id'
         */
        keyProperty: 'id',
        /**
         * Record schema for shared workspace items.
         * @member {Object} model
         * @reactive
         */
        model: {
            fields: [{
                name: 'id',
                type: 'String'
            }, {
                name: 'notes',
                type: 'String'
            }, {
                name: 'owner',
                type: 'String'
            }, {
                name: 'priority',
                type: 'String'
            }, {
                name: 'status',
                type: 'String'
            }, {
                name: 'title',
                type: 'String'
            }]
        }
    }
}

export default Neo.setupClass(SharedStore);
