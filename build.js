const fs = require("node:fs");
fs.mkdirSync("dist", { recursive: true });
for (const file of ["index.html", "style.css", "example.yml", "LICENSE"]) {
  fs.copyFileSync(file, "dist/" + file);
}
fs.copyFileSync("node_modules/yaml/LICENSE", "dist/yaml-LICENSE.txt");
require("esbuild").buildSync({
  entryPoints: ["app.js"],
  bundle: true,
  minify: true,
  outfile: "dist/app.js",
  define: { FLOWGUARD_STATIC: "true" },
});
