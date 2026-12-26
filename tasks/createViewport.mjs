export default {
    /**
     * @summary Creates the default app's view folder and writes its controller-bound viewport.
     * @param {String} appName
     * @param {String} folder
     * @param {Object} fs
     * @param {Object} os
     * @param {Object} path
     */
    init(appName, folder, fs, os, path) {
        const viewportContent = [
            "import BaseViewport       from '../../../node_modules/neo.mjs/src/container/Viewport.mjs';",
            "import Component          from '../../../node_modules/neo.mjs/src/component/Base.mjs';",
            "import TabContainer       from '../../../node_modules/neo.mjs/src/tab/Container.mjs';",
            "import ViewportController from './ViewportController.mjs';",
            "",
            "/**",
            " * @class " + appName + ".view.Viewport",
            " * @extends Neo.container.Viewport",
            " */",
            "class Viewport extends BaseViewport {",
            "    static config = {",
            "        /**",
            "         * @member {String} className='" + appName + ".view.Viewport'",
            "         * @protected",
            "         */",
            "        className: '" + appName + ".view.Viewport',",
            "        /**",
            "         * @member {Neo.controller.Component} controller=ViewportController",
            "         * @reactive",
            "         */",
            "        controller: ViewportController,",
            "        /**",
            "         * @member {Object} layout={ntype:'fit'}",
            "         * @reactive",
            "         */",
            "        layout: {ntype: 'fit'},",
            "",
            "        /**",
            "         * @member {Object[]} items",
            "         * @reactive",
            "         */",
            "        items: [{",
            "            module: TabContainer,",
            "            height: 300,",
            "            width : 500,",
            "            style : {flex: 'none', margin: '20px'},",
            "",
            "            itemDefaults: {",
            "                module: Component,",
            "                cls   : ['neo-examples-tab-component'],",
            "                style : {padding: '20px'},",
            "            },",
            "",
            "            items: [{",
            "                header: {",
            "                    iconCls: 'fa fa-home',",
            "                    text   : 'Tab 1'",
            "                },",
            "                text: 'Welcome to your new Neo.mjs App.'",
            "            }, {",
            "                header: {",
            "                    iconCls: 'fa fa-play-circle',",
            "                    text   : 'Tab 2'",
            "                },",
            "                text: 'Have fun creating something awesome!'",
            "            }]",
            "        }]",
            "    }",
            "}",
            "",
            "export default Neo.setupClass(Viewport);"
        ].join(os.EOL);

        if (!fs.existsSync(path.join(folder, 'view'))) {
            fs.mkdirSync(path.join(folder, 'view'));
        }

        const file = path.join(folder, 'view/Viewport.mjs');

        if (!fs.existsSync(file)) {
            fs.writeFileSync(file, viewportContent);
        }
    }
};
