import BaseViewport       from '../../../node_modules/neo.mjs/src/container/Viewport.mjs';
import Button             from '../../../node_modules/neo.mjs/src/button/Base.mjs';
import Component          from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Container          from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import GridContainer      from './GridContainer.mjs';
import Label              from '../../../node_modules/neo.mjs/src/component/Label.mjs';
import MainStore          from '../store/MainStore.mjs';
import SearchField        from '../../../node_modules/neo.mjs/src/form/field/Search.mjs';
import SelectField        from '../../../node_modules/neo.mjs/src/form/field/Select.mjs';
import StateProvider      from '../../../node_modules/neo.mjs/src/state/Provider.mjs';
import ViewportController from './ViewportController.mjs';

const currencyFormatter = new Intl.NumberFormat('en-US', {
    currency             : 'USD',
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
    style                : 'currency'
});

const integerFormatter = new Intl.NumberFormat('en-US');

/**
 * @summary Root viewport for the 50,000-row Grid Workbench starter, combining live search and category/status filters,
 * reactive summary metrics, `Neo.data.StoreHistory` Undo/Redo controls, a light/dark theme switcher, and a Turbo-mode
 * buffered Data Grid.
 *
 * All workbench state flows through `Neo.state.Provider` and `MainStore` (`autoInitRecords: false`) in the App Worker
 * while visual styling lives in `resources/css/src/apps/__APP_PATH__/Viewport.css`.
 *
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
         * @member {String[]} cls=['gw-viewport']
         * @reactive
         */
        cls: ['gw-viewport'],
        /**
         * @member {Neo.controller.Component} controller=ViewportController
         * @reactive
         */
        controller: ViewportController,
        /**
         * @member {Object[]} items
         * @reactive
         */
        items: [{
            module: Container,
            cls   : ['gw-header'],
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
            items : [{
                module: Component,
                cls   : ['gw-heading'],
                flex  : 1,
                vdom  : {cn: [
                    {tag: 'p',  cls: ['gw-eyebrow'],  text: '50,000-Row Turbo Grid · StoreHistory'},
                    {tag: 'h1', cls: ['gw-title'],    text: '__APP_NAME__'},
                    {tag: 'p',  cls: ['gw-subtitle'], text: 'Filter across 50,000 off-main-thread rows, edit cells inline, and replay changes with Undo/Redo.'}
                ]}
            }, {
                module: Container,
                cls   : ['gw-header-actions'],
                flex  : 'none',
                layout: {ntype: 'hbox', align: 'center'},
                items : [{
                    module   : Label,
                    cls      : ['gw-review-pill'],
                    flex     : 'none',
                    reference: 'reviewPill',
                    bind     : {
                        cls : data => data.reviewCount > 0
                            ? ['gw-review-pill', 'has-review']
                            : ['gw-review-pill', 'is-clear'],
                        text: data => data.reviewCount > 0
                            ? `${integerFormatter.format(data.reviewCount)} in review`
                            : '0 in review'
                    }
                }, {
                    module         : Button,
                    cls            : ['gw-btn', 'gw-theme-btn'],
                    flex           : 'none',
                    handler        : 'onThemeToggleClick',
                    iconCls        : 'fa-solid fa-moon',
                    reference      : 'themeButton',
                    text           : 'Dark theme',
                    tooltip        : 'Switch between light and dark theme',
                    useRippleEffect: false
                }]
            }]
        }, {
            module: Container,
            cls   : ['gw-summary-strip'],
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'stretch', wrap: 'wrap'},
            items : [{
                module: Container,
                cls   : ['gw-metric-card'],
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{
                    module: Label,
                    cls   : ['gw-metric-label'],
                    text  : 'Visible Rows'
                }, {
                    module   : Label,
                    cls      : ['gw-metric-value'],
                    reference: 'visibleRowsMetric',
                    bind     : {
                        text: data => `${integerFormatter.format(data.visibleRows)} / ${integerFormatter.format(data.totalRows)}`
                    }
                }]
            }, {
                module: Container,
                cls   : ['gw-metric-card'],
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{
                    module: Label,
                    cls   : ['gw-metric-label'],
                    text  : 'Visible Units'
                }, {
                    module   : Label,
                    cls      : ['gw-metric-value'],
                    reference: 'totalUnitsMetric',
                    bind     : {
                        text: data => integerFormatter.format(data.totalUnits)
                    }
                }]
            }, {
                module: Container,
                cls   : ['gw-metric-card'],
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{
                    module: Label,
                    cls   : ['gw-metric-label'],
                    text  : 'Visible Value'
                }, {
                    module   : Label,
                    cls      : ['gw-metric-value'],
                    reference: 'totalValueMetric',
                    bind     : {
                        text: data => currencyFormatter.format(data.totalValue)
                    }
                }]
            }, {
                module: Container,
                cls   : ['gw-metric-card'],
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{
                    module: Label,
                    cls   : ['gw-metric-label'],
                    text  : 'Review Queue (> 50 qty)'
                }, {
                    module   : Label,
                    cls      : ['gw-metric-value'],
                    reference: 'reviewMetric',
                    bind     : {
                        text: data => integerFormatter.format(data.reviewCount)
                    }
                }]
            }]
        }, {
            module: Container,
            cls   : ['gw-toolbar'],
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
            items : [{
                module         : SearchField,
                clearable      : true,
                cls            : ['gw-search-field'],
                flex           : 'none',
                labelText      : 'Search orders',
                listeners      : {change: 'onFilterChange'},
                name           : 'search',
                placeholderText: 'Search order, account, item…',
                reference      : 'searchField'
            }, {
                module         : SelectField,
                cls            : ['gw-select-field'],
                flex           : 'none',
                hideLabel      : true,
                labelText      : 'Category',
                listeners      : {change: 'onFilterChange'},
                name           : 'category',
                options        : MainStore.categories,
                placeholderText: 'All categories',
                reference      : 'categoryField'
            }, {
                module         : SelectField,
                cls            : ['gw-select-field'],
                flex           : 'none',
                hideLabel      : true,
                labelText      : 'Status',
                listeners      : {change: 'onFilterChange'},
                name           : 'status',
                options        : MainStore.statuses,
                placeholderText: 'All statuses',
                reference      : 'statusField'
            }, {
                module         : Button,
                cls            : ['gw-btn', 'gw-clear-btn'],
                flex           : 'none',
                handler        : 'onClearFiltersClick',
                reference      : 'clearFiltersButton',
                text           : 'Clear filters',
                useRippleEffect: false,
                bind           : {
                    disabled: data => !data.hasActiveFilters
                }
            }, {
                module: Container,
                cls   : ['gw-history-actions'],
                flex  : 'none',
                layout: {ntype: 'hbox', align: 'center'},
                items : [{
                    module         : Button,
                    cls            : ['gw-btn', 'gw-undo-btn'],
                    flex           : 'none',
                    handler        : 'onUndoClick',
                    iconCls        : 'fa-solid fa-rotate-left',
                    reference      : 'undoButton',
                    text           : 'Undo',
                    useRippleEffect: false,
                    bind           : {
                        disabled: data => !data.canUndo
                    }
                }, {
                    module         : Button,
                    cls            : ['gw-btn', 'gw-redo-btn'],
                    flex           : 'none',
                    handler        : 'onRedoClick',
                    iconCls        : 'fa-solid fa-rotate-right',
                    reference      : 'redoButton',
                    text           : 'Redo',
                    useRippleEffect: false,
                    bind           : {
                        disabled: data => !data.canRedo
                    }
                }]
            }]
        }, {
            module   : Label,
            cls      : ['gw-status-bar'],
            flex     : 'none',
            reference: 'statusBar',
            vdom     : {role: 'status', 'aria-live': 'polite'},
            bind     : {
                text: data => data.statusMessage
            }
        }, {
            module: Container,
            cls   : ['gw-grid-stage'],
            flex  : 1,
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module   : GridContainer,
                flex     : 1,
                reference: 'grid',
                bind     : {
                    store: 'stores.items'
                }
            }, {
                module   : Container,
                cls      : ['gw-empty-state'],
                flex     : 'none',
                layout   : {ntype: 'vbox', align: 'center', pack: 'center'},
                reference: 'emptyState',
                vdom     : {role: 'status', 'aria-live': 'polite'},
                bind     : {
                    hidden: data => data.visibleRows > 0
                },
                items: [{
                    module: Container,
                    cls   : ['gw-empty-card'],
                    flex  : 'none',
                    layout: {ntype: 'vbox', align: 'center'},
                    items : [{
                        module: Component,
                        cls   : ['gw-empty-title'],
                        tag   : 'p',
                        text  : 'No orders match the current filters.'
                    }, {
                        module: Component,
                        cls   : ['gw-empty-copy'],
                        tag   : 'p',
                        text  : 'Try another search term or clear filters to restore all 50,000 rows.'
                    }, {
                        module         : Button,
                        cls            : ['gw-btn', 'gw-empty-clear-btn'],
                        flex           : 'none',
                        handler        : 'onClearFiltersClick',
                        reference      : 'emptyClearButton',
                        text           : 'Clear filters',
                        useRippleEffect: false
                    }]
                }]
            }]
        }],
        /**
         * @member {Object} layout={ntype:'vbox',align:'stretch'}
         * @reactive
         */
        layout: {ntype: 'vbox', align: 'stretch'},
        /**
         * @member {Object} stateProvider
         * @reactive
         */
        stateProvider: {
            module: StateProvider,
            data  : {
                canRedo         : false,
                canUndo         : false,
                hasActiveFilters: false,
                reviewCount     : 0,
                statusMessage   : 'Double-click any Account, Item, Quantity, or Unit Price cell to edit inline, then try Undo / Redo.',
                totalRows       : MainStore.defaultRowCount,
                totalUnits      : 0,
                totalValue      : 0,
                visibleRows     : MainStore.defaultRowCount
            },
            stores: {
                items: {
                    module: MainStore
                }
            }
        }
    }
}

export default Neo.setupClass(Viewport);
