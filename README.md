# Research Insight Studio

Small static site to explore survey CSVs in-browser. Upload your dataset, pick a question, and view response distributions or raw tables.

## Run locally
1. From this folder, start a simple server (avoids CORS issues when loading files):
   ```bash
   python3 -m http.server 8000
   ```
2. Visit [http://localhost:8000](http://localhost:8000) in your browser.
3. Click **Upload CSV** to load your data, or **Load sample data** to see the built-in demo.

## Expected CSV format
- Supports Qualtrics-style exports with 3 header rows. The first 17 metadata columns are ignored automatically.
- Standard one-header CSVs are also supported.
- The “Question to analyze” dropdown lists all remaining columns; the filter dropdown is optional.

## Deployment (free options)
1. **GitHub Pages**  
   - Push this folder to a GitHub repository.  
   - In repo settings → Pages, choose branch `main` and folder `/` (root).  
   - Your site appears at `https://<username>.github.io/<repo>/`.
2. **Netlify Drop**  
   - Zip the folder and drop it on https://app.netlify.com/drop.  
   - Netlify hosts it and gives you a URL instantly.
3. **Vercel**  
   - `npm i -g vercel` (if you use Node), then `vercel` in this folder.  
   - Accept defaults; Vercel deploys a static site for free.

## Customizing analyses
- Add/remove columns in your CSV; the UI will pick up new questions automatically.
- Update logic in `script.js` to change metrics or add new charts. The main entry points are `renderChart` and `renderStats`.
