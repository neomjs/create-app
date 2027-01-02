import Model from '../../../node_modules/neo.mjs/src/data/Model.mjs';

/**
 * @summary The schema of one task card: its column (`status`), rank inside the column (`order`) and card fields.
 * @class __APP_NAME__.model.TaskModel
 * @extends Neo.data.Model
 */
class TaskModel extends Model {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.model.TaskModel'
         * @protected
         */
        className: '__APP_NAME__.model.TaskModel',
        /**
         * @member {Object[]} fields
         */
        fields: [{
            name: 'id',
            type: 'String'
        }, {
            name: 'title',
            type: 'String'
        }, {
            name: 'description',
            type: 'String',
            defaultValue: ''
        }, {
            name: 'status',
            type: 'String',
            defaultValue: 'backlog'
        }, {
            name: 'order',
            type: 'Float'
        }, {
            name: 'tags',
            type: 'Array',
            defaultValue: () => []
        }, {
            name: 'progress',
            type: 'Int',
            defaultValue: 0
        }],
        /**
         * @member {String} keyProperty='id'
         */
        keyProperty: 'id'
    }
}

export default Neo.setupClass(TaskModel);
