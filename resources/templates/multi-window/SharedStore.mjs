import Store from '../../../node_modules/neo.mjs/src/data/Store.mjs';

const seedTasks = [{
    id      : 'task-1',
    notes   : 'Confirm billing webhooks, status page banner, and rollback contacts before Friday release.',
    owner   : 'Maya',
    priority: 'High',
    status  : 'Active',
    title   : 'Finalize Q3 launch checklist'
}, {
    id      : 'task-2',
    notes   : 'Tighten the welcome steps and add a link to the quick-start video for new workspace invites.',
    owner   : 'Sam',
    priority: 'Medium',
    status  : 'In Review',
    title   : 'Review onboarding email copy'
}, {
    id      : 'task-3',
    notes   : 'Line items beyond 12 rows split the totals block across pages; keep the summary footer together.',
    owner   : 'Jordan',
    priority: 'High',
    status  : 'Active',
    title   : 'Fix invoice PDF page break'
}, {
    id      : 'task-4',
    notes   : 'Update annual seat discount wording and add examples for mid-cycle plan upgrades.',
    owner   : 'Taylor',
    priority: 'Low',
    status  : 'Ready',
    title   : 'Refresh customer pricing FAQ'
}, {
    id      : 'task-5',
    notes   : 'Waiting on read-only snapshot credentials from infrastructure to verify restore timing.',
    owner   : 'Morgan',
    priority: 'Medium',
    status  : 'Blocked',
    title   : 'Audit staging database backups'
}];

/**
 * @summary Single live task store shared across browser windows inside the App SharedWorker.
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
         * Initial team tasks loaded into the SharedWorker store.
         * @member {Object[]} data
         * @reactive
         */
        data: seedTasks,
        /**
         * @member {String} keyProperty='id'
         */
        keyProperty: 'id',
        /**
         * Record schema for shared team tasks.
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
