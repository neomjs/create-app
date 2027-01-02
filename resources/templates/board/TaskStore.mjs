import Store     from '../../../node_modules/neo.mjs/src/data/Store.mjs';
import TaskModel from '../model/TaskModel.mjs';

// Invented demo tasks spread across the four board columns; task-1..task-8 stay stable across reloads.
const seedTasks = [
    {id: 'task-1', title: 'Draft onboarding checklist',          description: 'List the first-week setup steps for a new workspace.', status: 'backlog',     order: 1000, tags: ['docs'],     progress: 0},
    {id: 'task-2', title: 'Collect board keyboard shortcuts',    description: 'Document drag, Ctrl+Arrow move and Enter editing.',     status: 'backlog',     order: 2000, tags: ['a11y'],     progress: 10},
    {id: 'task-3', title: 'Wire the column count pills',         description: 'Bind live card counts to the state provider.',          status: 'backlog',     order: 3000, tags: ['state'],    progress: 0},
    {id: 'task-4', title: 'Build the add-card form',             description: 'Inline title field, column select and Add button.',     status: 'in-progress', order: 1000, tags: ['ui'],       progress: 60},
    {id: 'task-5', title: 'Polish card editor labels',           description: 'Keep the shared CardEditor fields focused.',            status: 'in-progress', order: 2000, tags: ['ui', 'docs'], progress: 35},
    {id: 'task-6', title: 'Review drag between columns',         description: 'Check the store update and live column counts.',        status: 'review',      order: 1000, tags: ['qa'],       progress: 80},
    {id: 'task-7', title: 'Verify keyboard card movement',       description: 'Tab to a card and use Ctrl+Arrow across columns.',      status: 'review',      order: 2000, tags: ['a11y', 'qa'], progress: 70},
    {id: 'task-8', title: 'Ship the board starter',              description: 'Generate the workspace and check the first run.',       status: 'done',        order: 1000, tags: ['release'],  progress: 100}
];

/**
 * @summary The board's single store of task records, seeded with a small four-column workflow.
 * @class __APP_NAME__.store.TaskStore
 * @extends Neo.data.Store
 */
class TaskStore extends Store {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.store.TaskStore'
         * @protected
         */
        className: '__APP_NAME__.store.TaskStore',
        /**
         * @member {String} keyProperty='id'
         */
        keyProperty: 'id',
        /**
         * @member {Neo.data.Model} model=TaskModel
         */
        model: TaskModel
    }

    /**
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        if (!this.items?.length) {
            this.add(seedTasks.map(task => ({...task, tags: [...task.tags]})));
        }
    }

    /**
     * @summary Appends a new task at the end of its column, with the next stable `task-N` key.
     * @param {Object} data
     * @param {String} data.title
     * @param {String} data.status
     * @returns {Neo.data.Model|undefined} The new task record
     */
    addTask({title, status='backlog'}) {
        const
            tasks   = this.allItems?.items || this.items || [],
            numbers = tasks.map(task => Number.parseInt(String(task.id).replace(/^task-/, ''), 10)).filter(Number.isFinite),
            id      = `task-${(numbers.length ? Math.max(...numbers) : 0) + 1}`,
            order   = tasks.filter(task => task.status === status)
                .reduce((max, task) => Math.max(max, Number(task.order) || 0), 0) + 1000;

        return this.add({id, title, status, order, tags: [], progress: 0})[0];
    }
}

export default Neo.setupClass(TaskStore);
