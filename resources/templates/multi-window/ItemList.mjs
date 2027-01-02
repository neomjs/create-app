import List from '../../../node_modules/neo.mjs/src/list/Base.mjs';

/**
 * @summary Master list bound to the SharedWorker store so edits from any window render immediately.
 *
 * @class __APP_NAME__.view.ItemList
 * @extends Neo.list.Base
 */
class ItemList extends List {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.ItemList'
         * @protected
         */
        className: '__APP_NAME__.view.ItemList',
        /**
         * @member {String[]} cls=['mw-item-list']
         * @reactive
         */
        cls: ['mw-item-list'],
        /**
         * @member {String} displayField='title'
         */
        displayField: 'title',
        /**
         * @member {Number|null} selectedIndex=0
         * @reactive
         */
        selectedIndex: 0
    }

    /**
     * @summary Builds the VDOM content for a single workspace item row.
     * @param {Object} record Store record to render
     * @returns {Object[]}
     */
    createItemContent(record) {
        let statusSlug   = String(record.status || 'active').toLowerCase().replace(/\s+/g, '-'),
            prioritySlug = String(record.priority || 'medium').toLowerCase();

        return [{
            cls: ['mw-item-row-top'],
            cn : [
                {tag: 'span', cls: ['mw-item-title'], text: record.title || 'Untitled item'},
                {tag: 'span', cls: ['mw-pill', `mw-status-pill-${statusSlug}`], text: record.status || 'Active'}
            ]
        }, {
            cls: ['mw-item-row-meta'],
            cn : [
                {tag: 'span', cls: ['mw-item-owner'], text: `Owner: ${record.owner || 'Unassigned'}`},
                {tag: 'span', cls: ['mw-item-priority', `mw-priority-${prioritySlug}`], text: `${record.priority || 'Medium'} priority`}
            ]
        }]
    }
}

export default Neo.setupClass(ItemList);
