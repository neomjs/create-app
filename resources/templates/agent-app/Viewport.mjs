import BaseViewport            from '../../../node_modules/neo.mjs/src/container/Viewport.mjs';
import Button                  from '../../../node_modules/neo.mjs/src/button/Base.mjs';
import Component               from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Container               from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import EmptyState              from '../../../node_modules/neo.mjs/src/component/EmptyState.mjs';
import List                    from '../../../node_modules/neo.mjs/src/list/Base.mjs';
import SearchField             from '../../../node_modules/neo.mjs/src/form/field/Search.mjs';
import ThemeSwitcher           from '../../../node_modules/neo.mjs/src/button/ThemeSwitcher.mjs';
import Toolbar                 from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import ViewportController      from './ViewportController.mjs';
import ViewportStateProvider   from './ViewportStateProvider.mjs';

/**
 * @summary Multi-view Neural Link workspace with a dashboard of reactive metrics, a filterable items list and an
 * inspector for the selected record. Every interactive control is a named controller method and every landmark has
 * a semantic `reference`, so an agent can query and operate the live app through the Neural Link.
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
         * @member {String[]} cls=['agent-app-viewport']
         * @reactive
         */
        cls: ['agent-app-viewport'],
        /**
         * @member {Neo.controller.Component} controller=ViewportController
         * @reactive
         */
        controller: ViewportController,
        /**
         * @member {Object} layout={ntype:'hbox',align:'stretch'}
         * @reactive
         */
        layout: {ntype: 'hbox', align: 'stretch'},
        /**
         * @member {Object} stateProvider=ViewportStateProvider
         * @reactive
         */
        stateProvider: ViewportStateProvider,
        /**
         * @member {Object[]} items
         * @reactive
         */
        items: [{
            module: Container,
            cls   : ['agent-app-sidebar'],
            flex  : 'none',
            layout: {ntype: 'vbox', align: 'stretch'},

            items: [{
                module   : Component,
                tag      : 'h1',
                cls      : ['agent-app-brand'],
                text     : '__APP_NAME__',
                reference: 'app-brand'
            }, {
                module   : Component,
                tag      : 'p',
                cls      : ['agent-app-tagline'],
                text     : 'Neural Link live workspace',
                reference: 'app-tagline'
            }, {
                module   : Button,
                cls      : ['agent-app-nav-button'],
                handler  : 'onShowDashboardClick',
                reference: 'nav-dashboard',
                text     : 'Dashboard',
                ui       : 'ghost'
            }, {
                module   : Button,
                cls      : ['agent-app-nav-button'],
                handler  : 'onShowItemsClick',
                reference: 'nav-items',
                text     : 'Items',
                ui       : 'ghost'
            }, {
                module: Component,
                cls   : ['agent-app-sidebar-spacer'],
                flex  : 1
            }, {
                module   : Component,
                tag      : 'p',
                cls      : ['agent-app-sidebar-note'],
                text     : 'Open AGENT_PROMPTS.md to drive this view through the Neural Link.',
                reference: 'sidebar-note'
            }]
        }, {
            module: Container,
            cls   : ['agent-app-main'],
            flex  : 1,
            layout: {ntype: 'vbox', align: 'stretch'},

            items: [{
                module      : Toolbar,
                cls         : ['agent-app-toolbar'],
                flex        : 'none',
                layout      : {ntype: 'hbox', align: 'center', gap: '8px'},

                items: [{
                    module         : SearchField,
                    clearable      : true,
                    flex           : 1,
                    listeners      : {change: 'onSearchChange'},
                    placeholderText: 'Search title, category, owner or summary',
                    reference      : 'search-field'
                }, {
                    module   : Button,
                    bind     : {pressed: data => data.filterStatus === 'all'},
                    handler  : 'onFilterAllClick',
                    reference: 'filter-all',
                    text     : 'All',
                    ui       : 'ghost'
                }, {
                    module   : Button,
                    bind     : {pressed: data => data.filterStatus === 'open'},
                    handler  : 'onFilterOpenClick',
                    reference: 'filter-open',
                    text     : 'Open',
                    ui       : 'ghost'
                }, {
                    module   : Button,
                    bind     : {pressed: data => data.filterStatus === 'done'},
                    handler  : 'onFilterDoneClick',
                    reference: 'filter-done',
                    text     : 'Done',
                    ui       : 'ghost'
                }, {
                    module   : Button,
                    handler  : 'onResetFiltersClick',
                    reference: 'reset-filters',
                    text     : 'Reset',
                    ui       : 'ghost'
                }, {
                    module   : ThemeSwitcher,
                    reference: 'theme-switcher',
                    showText : false
                }]
            }, {
                module   : Container,
                cls      : ['agent-app-views'],
                flex     : 1,
                layout   : {ntype: 'vbox', align: 'stretch'},
                reference: 'views-container',

                items: [{
                    module    : Container,
                    cls       : ['agent-app-dashboard'],
                    flex      : 1,
                    layout    : {ntype: 'vbox', align: 'stretch'},
                    reference : 'dashboard-view',
                    bind      : {hidden: data => data.activeView !== 'dashboard'},

                    items: [{
                        module   : Component,
                        tag      : 'h2',
                        cls      : ['agent-app-section-title'],
                        text     : 'Workspace metrics',
                        reference: 'dashboard-title'
                    }, {
                        module   : Component,
                        tag      : 'p',
                        cls      : ['agent-app-section-note'],
                        text     : 'These values update from the store and state provider. Mutate them live through the Neural Link.',
                        reference: 'dashboard-note'
                    }, {
                        module: Container,
                        cls   : ['agent-app-cards'],
                        flex  : 'none',
                        layout: {ntype: 'hbox', align: 'stretch', gap: '16px'},

                        items: [{
                            module: Container,
                            cls   : ['agent-app-card'],
                            flex  : 1,
                            layout: {ntype: 'vbox', align: 'stretch'},

                            items: [{
                                module   : Component,
                                tag      : 'span',
                                cls      : ['agent-app-card-label'],
                                text     : 'Visible items',
                                reference: 'metric-visible-label'
                            }, {
                                module   : Component,
                                tag      : 'strong',
                                cls      : ['agent-app-card-value'],
                                reference: 'metric-visible',
                                bind     : {text: data => String(data.visibleCount)}
                            }]
                        }, {
                            module: Container,
                            cls   : ['agent-app-card'],
                            flex  : 1,
                            layout: {ntype: 'vbox', align: 'stretch'},

                            items: [{
                                module   : Component,
                                tag      : 'span',
                                cls      : ['agent-app-card-label'],
                                text     : 'Total items',
                                reference: 'metric-total-label'
                            }, {
                                module   : Component,
                                tag      : 'strong',
                                cls      : ['agent-app-card-value'],
                                reference: 'metric-total',
                                bind     : {text: data => String(data.totalCount)}
                            }]
                        }, {
                            module: Container,
                            cls   : ['agent-app-card'],
                            flex  : 1,
                            layout: {ntype: 'vbox', align: 'stretch'},

                            items: [{
                                module   : Component,
                                tag      : 'span',
                                cls      : ['agent-app-card-label'],
                                text     : 'Open',
                                reference: 'metric-open-label'
                            }, {
                                module   : Component,
                                tag      : 'strong',
                                cls      : ['agent-app-card-value'],
                                reference: 'metric-open',
                                bind     : {text: data => String(data.openCount)}
                            }]
                        }, {
                            module: Container,
                            cls   : ['agent-app-card'],
                            flex  : 1,
                            layout: {ntype: 'vbox', align: 'stretch'},

                            items: [{
                                module   : Component,
                                tag      : 'span',
                                cls      : ['agent-app-card-label'],
                                text     : 'Done',
                                reference: 'metric-done-label'
                            }, {
                                module   : Component,
                                tag      : 'strong',
                                cls      : ['agent-app-card-value'],
                                reference: 'metric-done',
                                bind     : {text: data => String(data.doneCount)}
                            }]
                        }]
                    }, {
                        module   : Component,
                        tag      : 'p',
                        cls      : ['agent-app-dashboard-summary'],
                        reference: 'dashboard-summary',
                        bind     : {text: data => data.metricsText}
                    }, {
                        module   : Button,
                        cls      : ['agent-app-dashboard-action'],
                        handler  : 'onShowItemsClick',
                        reference: 'dashboard-open-items',
                        text     : 'Open the items view',
                        ui       : 'primary'
                    }]
                }, {
                    module    : Container,
                    cls       : ['agent-app-items'],
                    flex      : 1,
                    layout    : {ntype: 'hbox', align: 'stretch', gap: '16px'},
                    reference : 'items-view',
                    bind      : {hidden: data => data.activeView !== 'items'},

                    items: [{
                        module      : List,
                        cls         : ['agent-app-list'],
                        flex        : 1,
                        displayField: 'title',
                        reference   : 'items-list',
                        bind        : {hidden: data => data.isEmpty, store: 'stores.items'},
                        selectionModel: {
                            ntype     : 'selection-listmodel',
                            listeners : {selectionChange: 'onItemSelectionChange'}
                        }
                    }, {
                        module       : EmptyState,
                        cls          : ['agent-app-empty'],
                        flex         : 1,
                        reference    : 'items-empty-state',
                        actionHandler: 'onResetFiltersClick',
                        actionText   : 'Reset filters',
                        description  : 'Adjust the search text or choose another status filter.',
                        text         : 'No items match the current filters',
                        bind         : {hidden: data => !data.isEmpty}
                    }, {
                        module   : Container,
                        cls      : ['agent-app-detail'],
                        flex     : 'none',
                        layout   : {ntype: 'vbox', align: 'stretch'},
                        reference: 'items-detail',

                        items: [{
                            module   : Component,
                            tag      : 'h2',
                            cls      : ['agent-app-detail-title'],
                            reference: 'selected-title',
                            bind     : {text: data => data.selectedTitle}
                        }, {
                            module   : Component,
                            tag      : 'p',
                            cls      : ['agent-app-detail-meta'],
                            reference: 'selected-meta',
                            bind     : {text: data => data.selectedMeta}
                        }, {
                            module   : Component,
                            tag      : 'p',
                            cls      : ['agent-app-detail-summary'],
                            reference: 'selected-summary',
                            bind     : {text: data => data['selectedItem.summary'] || 'Select an item to inspect its live record.'}
                        }, {
                            module   : Button,
                            handler  : 'onAddItemClick',
                            reference: 'add-item-button',
                            text     : 'Add item',
                            ui       : 'secondary'
                        }, {
                            module   : Button,
                            handler  : 'onToggleStatusClick',
                            reference: 'toggle-status-button',
                            bind     : {hidden: data => !data.hasSelection},
                            text     : 'Toggle status',
                            ui       : 'primary'
                        }, {
                            module   : Button,
                            handler  : 'onRefreshMetricsClick',
                            reference: 'refresh-metrics-button',
                            text     : 'Refresh metrics',
                            ui       : 'ghost'
                        }]
                    }]
                }]
            }, {
                module   : Component,
                tag      : 'p',
                cls      : ['agent-app-status'],
                role     : 'status',
                reference: 'status-message',
                bind     : {text: data => data.statusMessage}
            }]
        }]
    }
}

export default Neo.setupClass(Viewport);
