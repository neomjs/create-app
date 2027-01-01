import SearchFilter from '../../../node_modules/neo.mjs/src/collection/SearchFilter.mjs';
import Store        from '../../../node_modules/neo.mjs/src/data/Store.mjs';

/**
 * @summary The workspace items: the records an agent can inspect, filter and mutate through the Neural Link.
 * The store declares one columnless `SearchFilter` slot; the state provider owns the active status and search terms.
 * @class __APP_NAME__.store.ItemsStore
 * @extends Neo.data.Store
 */
class ItemsStore extends Store {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.store.ItemsStore'
         * @protected
         */
        className: '__APP_NAME__.store.ItemsStore',
        /**
         * @member {Object[]} data
         */
        data: [{
            category: 'agent',
            id      : 'item-1',
            owner   : 'Ada',
            status  : 'open',
            summary : 'Ask the running app for its component tree and VDOM before you change anything.',
            title   : 'Inspect the live workspace'
        }, {
            category: 'agent',
            id      : 'item-2',
            owner   : 'Euclid',
            status  : 'open',
            summary : 'Use inspect_state_provider and modify_state_provider to read and change this dashboard live.',
            title   : 'Mutate the state provider'
        }, {
            category: 'store',
            id      : 'item-3',
            owner   : 'Emmy',
            status  : 'done',
            summary : 'Change a filter on the items store and verify the rendered list with query_vdom.',
            title   : 'Filter the items store'
        }, {
            category: 'code',
            id      : 'item-4',
            owner   : 'Julia',
            status  : 'open',
            summary : 'Read a named controller method with get_method_source, then patch it live with patch_code.',
            title   : 'Hot-patch a controller method'
        }, {
            category: 'code',
            id      : 'item-5',
            owner   : 'Maryam',
            status  : 'done',
            summary : 'Add a new view through create_component and bind it to the same provider state.',
            title   : 'Add a new view'
        }, {
            category: 'agent',
            id      : 'item-6',
            owner   : 'Grace',
            status  : 'open',
            summary : 'Every control in this workspace is one named controller method, so agents can call and patch it.',
            title   : 'Keep the workspace agent-operable'
        }],
        /**
         * @member {Object[]} filters
         * @reactive
         */
        filters: [{
            fields   : ['title', 'category', 'owner', 'summary'],
            module   : SearchFilter,
            ownerRole: 'items-search',
            property : null,
            value    : ''
        }],
        /**
         * @member {String} keyProperty='id'
         */
        keyProperty: 'id',
        /**
         * @member {Object} model
         */
        model: {
            fields: [{
                name: 'category',
                type: 'String'
            }, {
                name: 'id',
                type: 'String'
            }, {
                name: 'owner',
                type: 'String'
            }, {
                name: 'status',
                type: 'String'
            }, {
                name: 'summary',
                type: 'String'
            }, {
                name: 'title',
                type: 'String'
            }]
        }
    }
}

export default Neo.setupClass(ItemsStore);
