import Board from '../../../node_modules/neo.mjs/src/board/Container.mjs';

/**
 * @summary The board's four columns, shared by the board, its filter pills and the state provider's counts.
 * @member {Object[]} COLUMNS
 */
export const COLUMNS = [
    {status: 'backlog',     title: 'Backlog'},
    {status: 'in-progress', title: 'In Progress'},
    {status: 'review',      title: 'Review'},
    {status: 'done',        title: 'Done'}
];

/**
 * @summary The task board: one store of cards projected into four columns, with drag moves, keyboard moves and the
 * shared card editor.
 * @class __APP_NAME__.view.BoardContainer
 * @extends Neo.board.Container
 */
class BoardContainer extends Board {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.BoardContainer'
         * @protected
         */
        className: '__APP_NAME__.view.BoardContainer',
        /**
         * @member {String} ariaLabel='Task board'
         */
        ariaLabel: 'Task board',
        /**
         * @member {Object} bind
         */
        bind: {store: 'stores.tasks'},
        /**
         * @member {Object[]} cardItems
         */
        cardItems: [{type: 'title'}, {type: 'tags'}, {type: 'progress'}],
        /**
         * @member {Object} cardEditorConfig
         */
        cardEditorConfig: {title: 'Edit task'},
        /**
         * @member {Object[]} columns
         */
        columns: COLUMNS,
        /**
         * @member {Boolean} columnsResortable=false
         */
        columnsResortable: false
    }
}

export default Neo.setupClass(BoardContainer);
