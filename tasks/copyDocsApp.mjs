export default {
    init(fs, os, path, workspace) {
        const docsPath = path.join(workspace, 'docs');

        const copyMissing = (srcDir, destDir, copiedFiles = null) => {
            fs.mkdirpSync(destDir);
            for (const entry of fs.readdirSync(srcDir, {withFileTypes: true})) {
                const srcItem  = path.join(srcDir, entry.name),
                      destItem = path.join(destDir, entry.name);
                if (entry.isDirectory()) {
                    copyMissing(srcItem, destItem, copiedFiles);
                } else if (!fs.existsSync(destItem)) {
                    fs.copySync(srcItem, destItem);
                    copiedFiles?.add(destItem);
                }
            }
        };

        const copiedDocsFiles = new Set();

        // copy only missing files so existing workspace docs edits stay intact
        copyMissing(path.join(workspace, 'node_modules/neo.mjs/docs'), docsPath, copiedDocsFiles);

        // copy the resources folder
        const docsDevPath = path.join(workspace, 'dist/development/docs/resources');
        copyMissing(path.join(workspace, 'node_modules/neo.mjs/docs/resources'), docsDevPath);

        // copy the resources folder
        const docsProdPath = path.join(workspace, 'dist/production/docs/resources');
        copyMissing(path.join(workspace, 'node_modules/neo.mjs/docs/resources'), docsProdPath);

        // copy Highlight.js stylesheets and license for the source viewer
        const engineLibPath = path.join(workspace, 'node_modules/neo.mjs/resources/lib');
        if (fs.existsSync(engineLibPath)) {
            const workspaceLibPath = path.join(workspace, 'resources/lib');
            fs.mkdirpSync(workspaceLibPath);
            for (const file of [
                'highlightjs-LICENSE',
                'highlightjs-custom-dark-theme.css',
                'highlightjs-custom-github-theme.css',
                'highlightjs-line-numbers.css'
            ]) {
                const srcFile  = path.join(engineLibPath, file),
                      destFile = path.join(workspaceLibPath, file);
                if (fs.existsSync(srcFile) && !fs.existsSync(destFile)) {
                    fs.copySync(srcFile, destFile);
                }
            }
        }

        const configPath = path.join(docsPath, 'neo-config.json');
        if (copiedDocsFiles.has(configPath)) {
            const configData = JSON.parse(fs.readFileSync(configPath, 'utf8'));

            Object.assign(configData, {
                appPath       : '../../docs/app.mjs',
                mainPath      : '../node_modules/neo.mjs/src/Main.mjs',
                workerBasePath: '../node_modules/neo.mjs/src/worker/'
            });

            fs.writeFileSync(configPath, JSON.stringify(configData, null, 4));
        }

        const srcPath  = [
                  '../../node_modules/neo.mjs/src/',
                  '../../../node_modules/neo.mjs/src/',
                  '../../../../node_modules/neo.mjs/src/'
              ],
              srcRegex = [
                  /..\/..\/src\//gi,
                  /..\/..\/..\/src\//gi,
                  /..\/..\/..\/..\/src\//gi
              ];

        const isFile = fileName => fs.lstatSync(fileName).isFile();

        const parseFolder = (folderPath, index) => {
            if (!fs.existsSync(folderPath)) return;

            fs.readdirSync(folderPath).forEach(itemName => {
                const itemPath = path.join(folderPath, itemName);

                if (isFile(itemPath)) {
                    if (itemName.endsWith('.mjs') && copiedDocsFiles.has(itemPath)) {
                        fs.writeFileSync(itemPath, fs.readFileSync(itemPath, 'utf8').replace(srcRegex[index], srcPath[index]), 'utf8');
                    }
                } else {
                    parseFolder(itemPath, index + 1);
                }
            });
        };

        parseFolder(path.join(docsPath, 'app'), 0);

        const examplesSrc   = path.join(docsPath, 'examples.json'),
              examplesRegex = /..\/..\/..\/examples\//gi,
              examplesPath  = '../../../node_modules/neo.mjs/examples/';

        if (copiedDocsFiles.has(examplesSrc)) {
            fs.writeFileSync(examplesSrc, fs.readFileSync(examplesSrc, 'utf8').replace(examplesRegex, examplesPath), 'utf8');
        }
    }
};
