# Dialkeepers website

The site for [dialkeepers.pro](https://dialkeepers.pro). Plain HTML, CSS and JS in `public/`, a blog stored in MongoDB, an admin panel at `/admin`, and a small Node server that emails the audit form to you.

## Run locally

```bash
npm install
cp .env.example .env   # fill in the values
npm start              # http://localhost:3000
```

Without `MONGODB_URI` the site still works. The blog shows a "short break" page and the slider stays hidden.

## Files

| Path | What it is |
| --- | --- |
| `public/` | The static pages. Edit `index.html` to change the home page copy. |
| `public/admin.html` | The admin panel: analytics, and writing, editing and deleting blog posts. |
| `public/assets/js/track.js` | The analytics tracker on every page, and the cookie banner for EU/EEA/UK/CH visitors. Data goes to MongoDB (`lib/analytics.js`), kept 13 months. |
| `lib/` | Server code: the audit form (`lead.js`), the blog pages (`blog.js`), the admin API (`admin.js`), login (`auth.js`), posts and images in MongoDB (`posts.js`, `images.js`, `db.js`) and the page shell for the blog (`layout.js`). |
| `vercel.json` | Vercel settings: the `public/` folder, clean URLs and no-index headers for `/admin`. |
| `server.js` | The app server, and the only place routes are defined. Vercel runs it, and `npm start` runs it locally. |

If you change the header, footer or tracking scripts, change them in the static pages **and** in `lib/layout.js`.

## Writing posts

Go to `/admin` and log in with `ADMIN_USERNAME` and `ADMIN_PASSWORD`. Posts are written in Markdown. Use **Heading** for section headings, and **Image** to upload a picture into the post. Large images are shrunk in the browser before upload. A post is only public once its status is **Published**. Published changes appear on the site within about a minute.

## Deploy to Vercel

1. **MongoDB:** either add **MongoDB Atlas** from Vercel's Marketplace (it sets `MONGODB_URI` for you), or use your own Atlas cluster: set `MONGODB_URI` to the cluster address (`mongodb+srv://cluster0.xxxxx.mongodb.net/`) and `MONGODB_USER` / `MONGODB_PASS` to the database user. With your own cluster, allow access from anywhere (`0.0.0.0/0`) under Network Access, because Vercel has no fixed IP.
2. **Environment variables:** under Settings > Environment Variables, add:
   - `ADMIN_USERNAME` and `ADMIN_PASSWORD`: the admin login. The password needs at least 12 characters.
   - `CLARITY_ID` (optional): Microsoft Clarity is on by default (project `zkqy7dj7s2`). Set another id to switch projects, or `off` to turn it off.
   - `SMTP_USER`, `SMTP_PASS` and `LEAD_EMAIL_TO`, for the audit form. For Gmail, `SMTP_PASS` must be an App Password.
3. **Redeploy** so the new variables are picked up.
