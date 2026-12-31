const $ = (id) => document.getElementById(id);
const src = $("src"),
  historyStack = [];
let timer,
  version = 0;
function load(value, name) {
  if (src.value) historyStack.push([src.value, $("name").textContent]);
  src.value = value;
  $("name").textContent = name;
  update();
}
async function example() {
  load(await (await fetch("./example.yml")).text(), "checkout-ci.yml");
}
$("reset").onclick = example;
$("undo").onclick = () => {
  const [v, n] = historyStack.pop();
  src.value = v;
  $("name").textContent = n;
  update();
};
$("open").onclick = () => $("file").click();
$("scan").onclick = () => update(true);
$("file").onchange = async (e) => {
  const file = e.target.files[0];
  if (file) load(await file.text(), file.name);
  e.target.value = "";
};
$("save").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([src.value]));
  a.download = $("name").textContent.replace(/\.ya?ml$/i, "") + ".reviewed.yml";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
src.onscroll = () => ($("nums").scrollTop = src.scrollTop);
src.oninput = () => {
  historyStack.length = 0;
  update();
};
async function review(source) {
  if (typeof FLOWGUARD_STATIC !== "undefined") return require("./engine").scan(source);
  const res = await fetch("/scan", {
    method: "POST",
    headers: { "Content-Type": "application/yaml" },
    body: source,
  });
  if (!res.ok) throw Error(await res.text());
  return res.json();
}
function update(manual = false) {
  const id = ++version,
    lines = src.value.split("\n");
  $("nums").textContent = lines.map((_, i) => i + 1).join("\n");
  src.onscroll();
  $("count").textContent = lines.length + " lines";
  $("undo").disabled = !historyStack.length;
  $("save").disabled = true;
  $("results").replaceChildren();
  $("total").textContent = "…";
  $("status").textContent = "Checking…";
  $("scan").disabled = true;
  $("scan").textContent = "Scanning…";
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const issues = await review(src.value);
      if (id !== version) return;
      $("save").disabled = false;
      $("total").textContent = issues.length;
      $("status").textContent = "Scan complete";
      if (!issues.length)
        $("results").innerHTML =
          '<article class="card"><label>✓ CHECKS PASSED</label><h2>No findings</h2><p>Review the resulting YAML and run your tests before merging.</p></article>';
      for (const issue of issues) {
        const card = document
          .querySelector("template")
          .content.firstElementChild.cloneNode(true);
        const q = (s) => card.querySelector(s);
        q("label").textContent = issue.id + " · " + issue.scope;
        q("h2").textContent = issue.title;
        q("p").textContent = issue.why;
        q(".line").textContent = "Line " + issue.line + " ↗";
        q(".line").onclick = () => {
          const start = lines
            .slice(0, issue.line - 1)
            .reduce((n, l) => n + l.length + 1, 0);
          src.focus();
          src.setSelectionRange(start, start + lines[issue.line - 1].length);
          src.scrollTop = (issue.line - 4) * 25;
        };
        q("pre").textContent = issue.preview;
        q(".review").onclick = () => {
          const hide = !q("pre").hidden;
          q("pre").hidden = q(".apply").hidden = hide;
          q(".review").textContent = hide ? "Review fix →" : "Close";
        };
        q(".apply").onclick = () => load(issue.fixed, $("name").textContent);
        $("results").append(card);
      }
    } catch (e) {
      if (id === version) {
        $("total").textContent = "–";
        $("status").textContent = "Scan unavailable";
        $("results").textContent = e.message;
      }
    } finally {
      if (id === version) {
        $("scan").disabled = false;
        $("scan").textContent = "Scan YAML";
        if (manual) $("status").scrollIntoView({ block: "nearest" });
      }
    }
  }, manual ? 0 : 170);
}
example();
