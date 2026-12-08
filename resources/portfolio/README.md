# Publish your Neo portfolio on GitHub Pages

This is your workspace. Start with one project that someone can try, then share the site from your own GitHub profile.

## Make it yours

1. If your local preview is closed, run `npm install` and `npm run server-start` from this folder. The server opens your app in the browser.
2. Edit [your profile](apps/__APP_PATH__/profile.mjs). Set your name, role and introduction. You can leave the email address empty. Add your first entry to `projects`. For example:

   ```js
   projects: [{
       title: 'Order review desk',
       description: 'Open the exceptions queue and fix an order to see its count change.',
       url: 'https://example.com/my-demo/'
   }]
   ```

   Replace the example URL with your own working demo or source repository. Reload your local preview and try the link. Add more entries as your work grows. Set the browser tab title in [the app entry](apps/__APP_PATH__/index.html).
3. To change the layout or remix the interactive type specimen, edit [the view](apps/__APP_PATH__/view/Viewport.mjs). Its [stylesheet](resources/css/src/apps/__APP_PATH__/Viewport.css) controls typography, color and spacing. After changing CSS, run `npm run build-themes -- -n -e dev` and refresh.

## Publish from your repository

Run `npm run build-all` once locally to check the production build. Its first run adds the build tools to your package manifest and lockfile. Commit both so GitHub uses the versions you tested.

Create an empty **public** repository named `portfolio` on GitHub. From this workspace, run the following commands, replacing `YOUR-USERNAME` with your GitHub login:

```sh
git init -b main
git add .
git commit -m "Start my portfolio"
git remote add origin https://github.com/YOUR-USERNAME/portfolio.git
git push -u origin main
```

In the repository, open **Settings → Pages → Build and deployment** and select **GitHub Actions** as the source. Open **Actions → Deploy portfolio to GitHub Pages → Run workflow**, select your default branch and run it. The included workflow installs the locked dependencies, builds the site and publishes its production files.

When the deploy job succeeds, open its `github-pages` environment link. For this repository the shareable address is **`https://YOUR-USERNAME.github.io/portfolio/`**. Open it in a fresh browser window, check your name, and try a project. If you already use a repository named `YOUR-USERNAME.github.io`, GitHub serves that site's root at `https://YOUR-USERNAME.github.io/`. [GitHub Pages site types](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

## Publish your next edit

Change a project title in `apps/__APP_PATH__/profile.mjs`, commit it and push:

```sh
git add apps/__APP_PATH__/profile.mjs
git commit -m "Update my featured project"
git push
```

The push to the default branch starts the workflow again. After it succeeds, reopen the same public address and confirm your new title. That URL is ready to add to your profile.
