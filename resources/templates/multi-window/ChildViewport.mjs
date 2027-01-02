import BaseViewport from '../../../../../node_modules/neo.mjs/src/container/Viewport.mjs';

/**
 * @summary Empty SharedWorker child viewport that receives the live detached inspector via `Neo.plugin.Popout`.
 *
 * @class __APP_NAME__Detail.view.Viewport
 * @extends Neo.container.Viewport
 */
class Viewport extends BaseViewport {
    static config = {
        /**
         * @member {String} className='__APP_NAME__Detail.view.Viewport'
         * @protected
         */
        className: '__APP_NAME__Detail.view.Viewport',
        /**
         * @member {String[]} cls=['mw-child-viewport']
         * @reactive
         */
        cls: ['mw-child-viewport'],
        /**
         * @member {Object} layout={ntype:'fit'}
         * @reactive
         */
        layout: {ntype: 'fit'}
    }
}

export default Neo.setupClass(Viewport);
