export default {
    /**
     * @summary Seeds the default viewport's controller once. A repeat run preserves the app's own handlers.
     * @param {String} appName
     * @param {String} folder
     * @param {Object} fs
     * @param {Object} os
     * @param {Object} path
     */
    init(appName, folder, fs, os, path) {
        const file = path.join(folder, 'view/ViewportController.mjs');

        if (fs.existsSync(file)) return;

        const controllerContent = [
            "import Component from '../../../node_modules/neo.mjs/src/controller/Component.mjs';",
            "",
            "/**",
            " * @class " + appName + ".view.ViewportController",
            " * @extends Neo.controller.Component",
            " */",
            "class ViewportController extends Component {",
            "    static config = {",
            "        /**",
            "         * @member {String} className='" + appName + ".view.ViewportController'",
            "         * @protected",
            "         */",
            "        className: '" + appName + ".view.ViewportController'",
            "    }",
            "}",
            "",
            "export default Neo.setupClass(ViewportController);"
        ].join(os.EOL);

        fs.writeFileSync(file, controllerContent, {flag: 'wx'});
    }
};
