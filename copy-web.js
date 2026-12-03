const fs = require("fs");
const path = require("path");

const root = __dirname;
const out = path.join(root, "www");

const required = [
  "index.html",
  "styles.css",
  "app.js",
  "manifest.webmanifest",
  "sw.js"
];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const name of required) {
  const src = path.join(root, name);

  if (!fs.existsSync(src)) {
    console.error(`Missing required web file: ${name}`);
    process.exit(1);
  }

  fs.copyFileSync(src, path.join(out, name));
}

console.log("Techno Chat web files copied successfully!");
