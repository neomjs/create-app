import BaseViewport          from '../../../node_modules/neo.mjs/src/container/Viewport.mjs';
import Button                from '../../../node_modules/neo.mjs/src/button/Base.mjs';
import BoardContainer, {COLUMNS} from './BoardContainer.mjs';
import Component             from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Select                from '../../../node_modules/neo.mjs/src/form/field/Select.mjs';
import TextField             from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import ThemeSwitcher         from '../../../node_modules/neo.mjs/src/button/ThemeSwitcher.mjs';
import Toolbar               from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import ViewportController    from './ViewportController.mjs';
import ViewportStateProvider from './ViewportStateProvider.mjs';

const
    statusOptions = COLUMNS.map(({status, title}) => ({id: status, name: title})),
    // Each filter pill binds its pressed state and live count to the shared state provider.
    filterPills   = [{
        module   : Button,
        cls      : ['board-filter-pill'],
        handler  : 'onFilterAll',
        reference: 'filter-all',
        text     : 'All',
        bind     : {pressed: data => data.statusFilter === 'all', text: data => `All (${data.counts.all})`}
    }, ...COLUMNS.map(({status, title}) => ({
        module   : Button,
        cls      : ['board-filter-pill'],
        handler  : status === 'backlog'     ? 'onFilterBacklog'
                 : status === 'in-progress' ? 'onFilterInProgress'
                 : status === 'review'      ? 'onFilterReview'
                 :                            'onFilterDone',
        reference: `filter-${status}`,
        text     : title,
        bind     : {pressed: data => data.statusFilter === status, text: data => `${title} (${data.counts[status]})`}
    }))];

/**
 * @summary A four-column Kanban board: drag or move cards by keyboard, add and edit cards in the store, and filter
 * columns while the pills and counts follow the state provider.
 * @class __APP_NAME__.view.Viewport
 * @extends Neo.container.Viewport
 */
class Viewport extends BaseViewport {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.Viewport'
         * @protected
         */
        className: '__APP_NAME__.view.Viewport',
        /**
         * @member {String[]} cls=['board-viewport']
         * @reactive
         */
        cls: ['board-viewport'],
        /**
         * @member {Neo.controller.Component} controller=ViewportController
         * @reactive
         */
        controller: ViewportController,
        /**
         * @member {Object} layout={ntype:'vbox',align:'stretch'}
         * @reactive
         */
        layout: {ntype: 'vbox', align: 'stretch'},
        /**
         * @member {Neo.state.Provider} stateProvider=ViewportStateProvider
         * @reactive
         */
        stateProvider: ViewportStateProvider,
        /**
         * @member {Object[]} items
         * @reactive
         */
        items: [{
            module: Toolbar,
            cls   : ['board-toolbar'],
            flex  : 'none',
            items : [{
                module: Component,
                tag   : 'span',
                cls   : ['board-wordmark'],
                text  : 'Task board'
            }, {
                module: Component,
                tag   : 'span',
                cls   : ['board-hint'],
                text  : 'Drag a card, or focus one and press Ctrl+Arrow to move it'
            }, '->',
                ...filterPills,
            {
                module: ThemeSwitcher
            }]
        }, {
            module: Toolbar,
            cls   : ['board-add-bar'],
            flex  : 'none',
            items : [{
                module        : TextField,
                cls           : ['board-add-title'],
                flex          : 1,
                clearable     : false,
                placeholderText: 'New card title',
                reference     : 'newCardTitle',
                domListeners  : [{keydown: 'onAddTitleKeyDown'}]
            }, {
                module      : Select,
                cls         : ['board-add-status'],
                flex        : 'none',
                labelText   : 'Column',
                options     : statusOptions,
                reference   : 'newCardStatus',
                value       : 'backlog',
                width       : 190
            }, {
                module   : Button,
                cls      : ['board-add-button'],
                handler  : 'onAddCard',
                reference: 'add-card-button',
                text     : 'Add card',
                ui       : 'primary'
            }]
        }, {
            module   : BoardContainer,
            flex     : 1,
            reference: 'board'
        }]
    }
}

export default Neo.setupClass(Viewport);
