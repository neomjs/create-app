export default {
    init(folder, fs, os, path, __dirname) {
        if (!fs.existsSync(path.join(folder, 'src/main/addon'))) {
            fs.mkdirpSync(path.join(folder, 'src/main/addon'));
        }

        const loaderFile   = path.join(folder, 'src/MicroLoader.mjs'),
              engineLoader = path.join(folder, 'node_modules/neo.mjs/src/MicroLoader.mjs');

        if (!fs.existsSync(loaderFile)) {
            fs.copySync(
                fs.existsSync(engineLoader) ? engineLoader : path.join(__dirname, '../resources/MicroLoader.mjs'),
                loaderFile
            );
        }

        const readmeContent = [
            "# Drop custom main thread addons into this folder",
            "Example: you create a file here called `MyAddon.mjs`.",
            "Then you can drop it into the `neo-config.json` files inside the root level of your apps",
            "using a 'WS/' prefix.",
            "",
            '"mainThreadAddons": ["DragDrop", "Stylesheet", "WS/MyAddon"]'
        ].join(os.EOL);

        const readmeFile = path.join(folder, 'src/main/addon/README.md');

        if (!fs.existsSync(readmeFile)) {
            fs.writeFileSync(readmeFile, readmeContent);
        }
    }
};
