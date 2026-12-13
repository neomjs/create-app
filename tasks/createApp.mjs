export default {
    init(appName, folder, fs, os, path) {
        const appContent = [
            "import Viewport from './view/Viewport.mjs';",
            "",
            "export const onStart = () => Neo.app({",
            "    mainView: Viewport,",
            "    name    : '" + appName + "'",
            "});"
        ].join(os.EOL);

        const file = path.join(folder, 'app.mjs');

        if (!fs.existsSync(file)) {
            fs.writeFileSync(file, appContent);
        }
    }
};
