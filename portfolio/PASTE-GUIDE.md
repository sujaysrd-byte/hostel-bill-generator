# Google Sites paste guide

Each page of the portfolio is one self-contained file in `portfolio/dist/`.

## For each page

1. Create the page in Google Sites with the name in the table (the name sets its web address).
2. Run that page's copy command in PowerShell. The whole file is now on your clipboard.
3. In Google Sites: **Insert → Embed → Embed code**, press Ctrl+V, then **Next → Insert**.
4. Drag the embed box to the full width of the page, then drag its bottom edge down to the height in the table.
5. Optional, for a seamless look: **Themes → pick a dark theme** and remove the page's header banner.

| # | Google Sites page name | Height (px) | Copy command (PowerShell) |
|---|---|---|---|
| 1 | Home | 2630 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\01-home.html" \| Set-Clipboard` |
| 2 | About me | 2760 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\02-about-me.html" \| Set-Clipboard` |
| 3 | HTML | 3530 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\03-html.html" \| Set-Clipboard` |
| 4 | CSS | 3420 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\04-css.html" \| Set-Clipboard` |
| 5 | JavaScript | 3290 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\05-javascript.html" \| Set-Clipboard` |
| 6 | Node Express | 4090 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\06-node-express.html" \| Set-Clipboard` |
| 7 | MongoDB | 3550 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\07-mongodb.html" \| Set-Clipboard` |
| 8 | Project | 6850 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\08-project.html" \| Set-Clipboard` |
| 9 | Learning outcomes | 3350 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\09-learning-outcomes.html" \| Set-Clipboard` |
| 10 | Conclusion | 2500 | `Get-Content -Raw "D:\Virtual Studio Code\HTML-CSS\WT\hostel-bill-generator\portfolio\dist\10-conclusion.html" \| Set-Clipboard` |

Heights are measured at laptop width. On phones the content is taller and scrolls inside the box.

## Making the in-page buttons open your pages

The chapter cards and "Next chapter" buttons stay inactive until your site address is set:

1. Publish the site and copy its address, e.g. `https://sites.google.com/view/your-site`.
2. Put it in `SITE_URL` near the top of `portfolio/build.js`.
3. Run `node portfolio/build.js` from the project folder, then paste the pages again.

Page web addresses must match: `home`, `about-me`, `html`, `css`, `javascript`, `node-express`, `mongodb`, `project`, `learning-outcomes`, `conclusion`.

## Editing

Edit the files in `portfolio/src/pages/` (shared styles: `portfolio/src/base.css`), then run `node portfolio/build.js` to regenerate `dist/`.
