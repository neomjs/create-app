import BaseViewport       from '../../../node_modules/neo.mjs/src/container/Viewport.mjs';
import Button             from '../../../node_modules/neo.mjs/src/button/Base.mjs';
import Component          from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import DetachablePanel    from './DetachablePanel.mjs';
import ItemList           from './ItemList.mjs';
import Popout             from '../../../node_modules/neo.mjs/src/plugin/Popout.mjs';
import SharedStore        from '../store/SharedStore.mjs';
import StateProvider      from '../../../node_modules/neo.mjs/src/state/Provider.mjs';
import TextField          from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import ViewportController from './ViewportController.mjs';

/**
 * @summary Primary SharedWorker workspace hosting a live store list and a detachable inspector panel.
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
         * @member {String[]} cls=['mw-viewport']
         * @reactive
         */
        cls: ['mw-viewport'],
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
            ntype : 'container',
            cls   : ['mw-header'],
            layout: null,
            tag   : 'header',
            items : [{
                ntype : 'container',
                cls   : ['mw-brand'],
                layout: null,
                items : [{
                    module: Component,
                    cls   : ['mw-eyebrow'],
                    tag   : 'span',
                    text  : 'SharedWorker Multi-Window Starter'
                }, {
                    module: Component,
                    cls   : ['mw-title'],
                    tag   : 'h1',
                    text  : '__APP_NAME__'
                }]
            }, {
                ntype : 'container',
                cls   : ['mw-header-actions'],
                layout: null,
                items : [{
                    module   : Component,
                    bind     : {text: data => data.storeSummaryText},
                    cls      : ['mw-store-summary'],
                    reference: 'store-summary',
                    tag      : 'span'
                }, {
                    module   : Button,
                    bind     : {text: data => data.detachButtonText},
                    cls      : ['mw-detach-btn'],
                    handler  : 'onToggleDetachClick',
                    reference: 'detach-button'
                }]
            }]
        }, {
            module   : Component,
            bind     : {
                cls : data => ['mw-status-banner', `mw-status-${data.statusTone}`],
                text: data => data.statusMessage
            },
            reference: 'status-banner',
            role     : 'status',
            tag      : 'p'
        }, {
            ntype : 'container',
            cls   : ['mw-workspace'],
            layout: null,
            tag   : 'main',
            items : [{
                ntype : 'container',
                cls   : ['mw-master-pane'],
                layout: null,
                tag   : 'section',
                items : [{
                    ntype : 'container',
                    cls   : ['mw-pane-header'],
                    layout: null,
                    items : [{
                        module: Component,
                        cls   : ['mw-pane-title'],
                        tag   : 'h2',
                        text  : 'Shared Store Items'
                    }, {
                        ntype : 'container',
                        cls   : ['mw-pane-actions'],
                        layout: null,
                        items : [{
                            module   : Button,
                            cls      : ['mw-secondary-btn'],
                            handler  : 'onCycleStatusClick',
                            reference: 'cycle-status-button',
                            text     : 'Cycle Status'
                        }, {
                            module   : Button,
                            cls      : ['mw-primary-btn'],
                            handler  : 'onAddItemClick',
                            reference: 'add-item-button',
                            text     : 'Add Item'
                        }]
                    }]
                }, {
                    module       : TextField,
                    clearable    : false,
                    cls          : ['mw-quick-edit'],
                    labelPosition: 'top',
                    labelText    : 'Quick edit selected title (primary window)',
                    listeners    : {userChange: 'onPrimaryTitleUserChange'},
                    reference    : 'primary-title-field'
                }, {
                    module   : ItemList,
                    bind     : {store: 'stores.workspaceItems'},
                    reference: 'item-list'
                }]
            }, {
                ntype : 'container',
                cls   : ['mw-detail-column'],
                layout: null,
                tag   : 'section',
                items : [{
                    ntype    : 'container',
                    cls      : ['mw-popout-host'],
                    layout   : {ntype: 'fit'},
                    listeners: {
                        popin : 'onPanelPopin',
                        popout: 'onPanelPopout'
                    },
                    plugins  : [{
                        module: Popout,
                        url   : './childapps/detail/index.html'
                    }],
                    reference: 'popout-host',
                    items    : [{
                        module   : DetachablePanel,
                        reference: 'detachable-panel'
                    }]
                }, {
                    ntype    : 'container',
                    cls      : ['mw-detached-placeholder'],
                    hidden   : true,
                    layout   : null,
                    reference: 'detached-placeholder',
                    items    : [{
                        module: Component,
                        cls   : ['mw-placeholder-badge'],
                        tag   : 'span',
                        text  : 'Detached in Secondary Window'
                    }, {
                        module: Component,
                        cls   : ['mw-placeholder-title'],
                        tag   : 'h2',
                        text  : 'Inspector is running in its own browser window'
                    }, {
                        module: Component,
                        cls   : ['mw-placeholder-copy'],
                        tag   : 'p',
                        text  : 'Edit items here or in the secondary window — both views observe the exact same Neo.data.Store in the App SharedWorker. Closing that window restores the panel here automatically.'
                    }, {
                        ntype : 'container',
                        cls   : ['mw-placeholder-actions'],
                        layout: null,
                        items : [{
                            module   : Button,
                            cls      : ['mw-secondary-btn'],
                            handler  : 'onFocusDetachedClick',
                            reference: 'focus-window-button',
                            text     : 'Focus Window'
                        }, {
                            module   : Button,
                            cls      : ['mw-primary-btn'],
                            handler  : 'onReattachClick',
                            reference: 'placeholder-reattach-button',
                            text     : 'Re-attach'
                        }]
                    }]
                }]
            }]
        }],
        /**
         * @member {Object|null} layout=null
         * @reactive
         */
        layout: null,
        /**
         * @member {Object} stateProvider
         * @reactive
         */
        stateProvider: {
            module: StateProvider,
            data  : {
                activeCount     : 0,
                isDetached      : false,
                selectedRecordId: null,
                statusMessage   : 'Inspector docked in this window. Open it in a new window to watch one SharedWorker store sync live across both windows.',
                statusTone      : 'ready',
                totalCount      : 0
            },
            formulas: {
                detachButtonText: data => data.isDetached ? 'Re-attach' : 'Open in New Window',
                storeSummaryText: data => `${data.totalCount} items · ${data.activeCount} active`
            },
            stores: {
                workspaceItems: {
                    module: SharedStore
                }
            }
        }
    }
}

export default Neo.setupClass(Viewport);
